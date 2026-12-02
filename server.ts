import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { buildAnalystReport } from './src/engine/analyst.ts';
import { runBacktest } from './src/engine/backtest.ts';
import { ALL_TIMEFRAMES } from './src/engine/types.ts';
import type {
  BacktestConfig,
  Candle,
  ConnectionDiagnostics,
  ScannerSettings,
  TelegramCardTheme,
  TelegramMessageFormatSettings,
  TelegramMessageLanguage,
  Timeframe,
} from './src/engine/types.ts';
import { binanceService } from './server/binanceService.ts';
import { scannerRunner } from './server/scannerRunner.ts';
import { scheduler } from './server/scheduler.ts';
import { DEFAULT_TELEGRAM_FORMAT, storage } from './server/storage.ts';
import { renderTelegramSignalCardPng } from './server/telegramCardRenderer.ts';
import {
  formatTelegramAlertText,
  formatTelegramCaptionHtml,
  isValidChatId,
  telegramService,
  type TelegramAlertPayload,
} from './server/telegramService.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '512kb' }));

function isValidSymbol(symbol: string): boolean {
  return /^[A-Z0-9]{2,20}USDT$/.test(symbol.trim().toUpperCase());
}

function isValidTimeframe(tf: string): tf is Timeframe {
  return (ALL_TIMEFRAMES as readonly string[]).includes(tf);
}

// Health & Diagnostics
app.get('/api/diagnostics', (_req, res) => {
  const conn = binanceService.getConnectionInfo();
  const prog = scannerRunner.getProgress();
  const sched = scheduler.getStatus();
  const tgStats = storage.getTelegramStats();
  const logs = storage.getAlertLogs();
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const todayCount = logs.filter(
    (l) => l.timestamp >= startOfDay.getTime() && l.telegramSent
  ).length;

  const diagnostics: ConnectionDiagnostics = {
    binanceRestConnected: conn.binanceRestConnected,
    binanceEndpoint: conn.binanceEndpoint,
    binanceWsConnected: conn.binanceWsConnected,
    wsMode: conn.wsMode,
    lastTickerUpdateAt: conn.lastTickerUpdateAt,
    lastScanCompletedAt: prog.lastCompletedAt,
    lastScanDurationMs: prog.lastDurationMs,
    scannedPairsCount: scannerRunner.getResults().length,
    rateLimitUsedWeight: conn.rateLimitUsedWeight,
    lastApiError: prog.lastError || conn.lastApiError,
    schedulerRunning: sched.schedulerRunning,
    schedulerPaused: sched.schedulerPaused,
    nextScheduledScanAt: sched.nextScheduledScanAt,
    telegramTokenConfigured: telegramService.isTokenConfigured(),
    telegramLastSuccessAt: tgStats.lastSuccessAt,
    telegramLastError: tgStats.lastError,
    telegramTodayCount: todayCount,
    telegramPendingQueue: telegramService.getPendingQueue(),
    alertPipeline: scannerRunner.getAlertPipelineDiagnostics(),
  };

  res.json({ diagnostics, progress: prog });
});

// Latest scan results & progress
app.get('/api/scan/results', (_req, res) => {
  res.json({
    results: scannerRunner.getResults(),
    progress: scannerRunner.getProgress(),
    watchlist: storage.getWatchlist(),
    signalHistory: storage.getSignalHistory().slice(0, 100),
  });
});

// Real-time Server-Sent Events stream for live prices, Entry/TP/SL ladder status, & scan updates
app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, payload: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  sendEvent('ticks', {
    ts: Date.now(),
    ticks: scannerRunner.getLiveTickDeltas(),
    progress: scannerRunner.getProgress(),
  });

  let pendingTickFlush = false;
  const unsubTicker = binanceService.onTickerPulse(() => {
    if (pendingTickFlush) return;
    pendingTickFlush = true;
    setTimeout(() => {
      pendingTickFlush = false;
      sendEvent('ticks', {
        ts: Date.now(),
        ticks: scannerRunner.getLiveTickDeltas(),
        progress: scannerRunner.getProgress(),
      });
    }, 350);
  });

  const unsubScan = scannerRunner.onScanComplete(() => {
    sendEvent('scan_update', {
      ts: Date.now(),
      results: scannerRunner.getResults(),
      progress: scannerRunner.getProgress(),
      alerts: storage.getAlertLogs(),
    });
  });

  const heartbeat = setInterval(() => {
    if (res.writableEnded) return;
    res.write(': keepalive\n\n');
  }, 15_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    unsubTicker();
    unsubScan();
  });
});

// Trigger immediate scan
app.post('/api/scan/run', async (_req, res) => {
  try {
    const results = await scannerRunner.runScan();
    res.json({
      ok: true,
      count: results.length,
      results,
      progress: scannerRunner.getProgress(),
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Scan failed',
      progress: scannerRunner.getProgress(),
    });
  }
});

app.post('/api/scan/stop', (_req, res) => {
  scannerRunner.stopCurrentScan();
  res.json({ ok: true, progress: scannerRunner.getProgress() });
});

// Scheduler controls
app.post('/api/scheduler/pause', (_req, res) => {
  scheduler.pause();
  res.json({ ok: true, ...scheduler.getStatus() });
});

app.post('/api/scheduler/resume', (_req, res) => {
  scheduler.resume();
  res.json({ ok: true, ...scheduler.getStatus() });
});

// Kline candles for detailed chart (excludes unclosed live candle for signals, can include live price bar)
app.get('/api/klines', async (req, res) => {
  const symbol = String(req.query.symbol || '').toUpperCase();
  const interval = String(req.query.interval || '1h');
  const limit = Math.min(500, Math.max(60, Number(req.query.limit) || 240));

  if (!isValidSymbol(symbol)) {
    res.status(400).json({ error: 'Invalid USDT symbol' });
    return;
  }
  if (!isValidTimeframe(interval)) {
    res.status(400).json({ error: 'Invalid timeframe interval' });
    return;
  }

  try {
    const candles = await binanceService.getClosedKlines(
      symbol,
      interval,
      limit
    );
    res.json({ symbol, interval, candles });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to load klines',
    });
  }
});

// Active Binance Spot USDT Symbol Directory (for Analyst Mode & Autocomplete)
app.get('/api/symbols', async (_req, res) => {
  try {
    const symbols = await binanceService.getAllUsdtSymbolNames();
    res.json({ symbols });
  } catch (err) {
    res.status(502).json({
      symbols: [],
      error: err instanceof Error ? err.message : 'Failed to fetch Binance symbols',
    });
  }
});

// Deep Institutional Analyst Mode Inspection for ANY Binance Spot USDT pair
app.post('/api/analyst/inspect', async (req, res) => {
  const symbol = String(req.body?.symbol || '')
    .trim()
    .toUpperCase();
  const timeframeRaw = String(req.body?.timeframe || '1h').trim();

  if (!isValidSymbol(symbol)) {
    res.status(400).json({
      ok: false,
      error: 'Invalid Binance Spot USDT symbol (e.g. BTCUSDT, SOLUSDT)',
    });
    return;
  }
  if (!isValidTimeframe(timeframeRaw)) {
    res.status(400).json({ ok: false, error: 'Invalid timeframe' });
    return;
  }
  const focusTimeframe: Timeframe = timeframeRaw;

  try {
    const { ticker, book } = await binanceService.loadSingleSymbolSnapshot(symbol);
    const tfsToFetch = Array.from(
      new Set<Timeframe>(['5m', '15m', '1h', '4h', '1d', focusTimeframe])
    );

    const klineEntries = await Promise.all(
      tfsToFetch.map(async (tf) => {
        const limit = tf === '1d' ? 365 : 240;
        const candles = await binanceService.getClosedKlines(symbol, tf, limit);
        return [tf, candles] as const;
      })
    );

    const candlesByTf: Partial<Record<Timeframe, Candle[]>> = {};
    for (const [tf, c] of klineEntries) {
      if (c.length >= 25) candlesByTf[tf] = c;
    }

    const focusCandles = candlesByTf[focusTimeframe] || candlesByTf['1h'] || [];
    if (focusCandles.length < 40) {
      res.status(400).json({
        ok: false,
        error: `Not enough closed historical candles on Binance for ${symbol}`,
      });
      return;
    }

    const settings = storage.getSettings();
    const report = buildAnalystReport({
      ticker,
      book,
      focusTimeframe,
      candlesByTf,
      explosionConfig: settings.explosionConfig,
    });

    res.json({
      ok: true,
      report,
      candles: focusCandles,
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : `Failed to analyze ${symbol} on Binance`,
    });
  }
});

// Settings (never exposes or accepts TELEGRAM_BOT_TOKEN)
app.get('/api/settings', (_req, res) => {
  res.json({
    settings: storage.getSettings(),
    telegramTokenConfigured: telegramService.isTokenConfigured(),
  });
});

app.put('/api/settings', (req, res) => {
  const body = req.body as Partial<ScannerSettings> | undefined;
  if (!body || typeof body !== 'object') {
    res.status(400).json({ error: 'Invalid settings payload' });
    return;
  }

  // Validate Chat ID if supplied
  if (body.telegram?.chatId !== undefined) {
    const cid = String(body.telegram.chatId).trim();
    if (cid !== '' && !isValidChatId(cid)) {
      res.status(400).json({
        error: 'Invalid Telegram Chat ID (expected numeric ID such as 123456789 or -100123456789)',
      });
      return;
    }
  }

  const prev = storage.getSettings();
  const updated = storage.updateSettings(body);
  if (
    (body.telegram?.chatId !== undefined &&
      body.telegram.chatId.trim() !== prev.telegram.chatId.trim()) ||
    (!prev.telegram.enabled && updated.telegram.enabled)
  ) {
    storage.clearDedupMap();
  }
  scheduler.reschedule();
  res.json({
    ok: true,
    settings: updated,
    telegramTokenConfigured: telegramService.isTokenConfigured(),
  });
});

// Watchlist
app.get('/api/watchlist', (_req, res) => {
  res.json({ watchlist: storage.getWatchlist() });
});

app.post('/api/watchlist/toggle', (req, res) => {
  const symbol = String(req.body?.symbol || '').toUpperCase();
  if (!isValidSymbol(symbol)) {
    res.status(400).json({ error: 'Invalid symbol' });
    return;
  }
  const watchlist = storage.toggleWatchlist(symbol);
  res.json({ ok: true, watchlist });
});

// Alerts log
app.get('/api/alerts', (_req, res) => {
  res.json({
    alerts: storage.getAlertLogs(),
    signalHistory: storage.getSignalHistory(),
  });
});

app.delete('/api/alerts', (_req, res) => {
  storage.clearAlertLogs();
  res.json({ ok: true });
});

// Telegram Bot Discovery (returns public @username & recent authorized chats, never exposes token)
app.get('/api/telegram/bot-info', async (_req, res) => {
  const discovery = await telegramService.getBotDiscovery();
  res.json(discovery);
});

// Telegram Signal Card PNG Preview (live scanned symbol or sample fallback + live format overrides)
function buildSampleTelegramPayload(symbolQuery?: string): TelegramAlertPayload {
  const sym = symbolQuery || 'SOLUSDT';
  return {
    symbol: sym,
    strategy: 'scalpingExplosion',
    alertType: 'IGNITION ENTRY (ALL STRATEGIES)',
    score: 91,
    price: 185.4,
    priceChangePercent: 6.42,
    closedCandlePrice: 185.15,
    entryPrice: 184.95,
    stopLoss: 181.6,
    tp1: 188.8,
    tp2: 192.4,
    tp3: 197.2,
    riskRewardRatio: 2.28,
    rsi: 61.2,
    bbWidthPercentile: 14,
    volumeRatio: 2.38,
    takerBuyPct: 64.5,
    tradesSurgeRatio: 2.8,
    spreadPct: 0.036,
    alignedStrategiesCount: 6,
    totalStrategies: 8,
    reliabilityScore: 87,
    reliabilityLabel: 'Elite High-Reliability',
    entryProximity: 'جاهز ضمن نطاق الدخول (+0.24%)',
    timeframe: '5m',
    status: 'Ignition Entry Ready',
    indicatorsSummary: 'RSI 61.2 | BB P14 | Vol 2.38x',
    reason: 'BB squeeze release + 2.4x volume surge + 6/8 strategy confluence',
    riskFactors: 'Technical monitoring only — not financial advice',
    binanceUrl: `https://www.binance.com/en/trade/${sym.replace('USDT', '')}_USDT?type=spot`,
  };
}

app.get('/api/telegram/preview-card', (req, res) => {
  const symbolQuery =
    typeof req.query.symbol === 'string' && isValidSymbol(req.query.symbol)
      ? req.query.symbol.trim().toUpperCase()
      : undefined;

  const livePayload = scannerRunner.buildPreviewPayload(symbolQuery);
  const payload: TelegramAlertPayload =
    livePayload || buildSampleTelegramPayload(symbolQuery);

  const savedFmt: TelegramMessageFormatSettings = {
    ...DEFAULT_TELEGRAM_FORMAT,
    ...(storage.getSettings().telegram.format || {}),
  };

  const validThemes: TelegramCardTheme[] = [
    'obsidian_gold',
    'emerald_pro',
    'terminal_slate',
  ];
  const validLangs: TelegramMessageLanguage[] = ['ar', 'en', 'bilingual'];

  const themeQ = typeof req.query.theme === 'string' ? req.query.theme : '';
  const langQ = typeof req.query.lang === 'string' ? req.query.lang : '';

  const formatOverride: TelegramMessageFormatSettings = {
    ...savedFmt,
    cardTheme: validThemes.includes(themeQ as TelegramCardTheme)
      ? (themeQ as TelegramCardTheme)
      : savedFmt.cardTheme,
    messageLanguage: validLangs.includes(langQ as TelegramMessageLanguage)
      ? (langQ as TelegramMessageLanguage)
      : savedFmt.messageLanguage,
    includeEntryExitMatrix:
      req.query.showLevels !== undefined
        ? req.query.showLevels !== 'false'
        : savedFmt.includeEntryExitMatrix,
    includeIndicators:
      req.query.showIndicators !== undefined
        ? req.query.showIndicators !== 'false'
        : savedFmt.includeIndicators,
    includeStrategyConfluence:
      req.query.showConfluence !== undefined
        ? req.query.showConfluence !== 'false'
        : savedFmt.includeStrategyConfluence,
    customHeaderTag:
      req.query.headerTag !== undefined
        ? String(req.query.headerTag).slice(0, 48)
        : savedFmt.customHeaderTag,
    customFooterNote:
      req.query.footerNote !== undefined
        ? String(req.query.footerNote).slice(0, 120)
        : savedFmt.customFooterNote,
  };

  try {
    const png = renderTelegramSignalCardPng(payload, formatOverride);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.send(png);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to render preview card',
    });
  }
});

// Live HTML message text preview reflecting Telegram Message Format Designer
app.post('/api/telegram/preview-text', (req, res) => {
  const symbolQuery =
    typeof req.body?.symbol === 'string' && isValidSymbol(req.body.symbol)
      ? req.body.symbol.trim().toUpperCase()
      : undefined;

  const livePayload = scannerRunner.buildPreviewPayload(symbolQuery);
  const payload: TelegramAlertPayload =
    livePayload || buildSampleTelegramPayload(symbolQuery);

  const savedFmt: TelegramMessageFormatSettings = {
    ...DEFAULT_TELEGRAM_FORMAT,
    ...(storage.getSettings().telegram.format || {}),
  };
  const bodyFmt = (req.body?.format || {}) as Partial<TelegramMessageFormatSettings>;
  const mergedFmt: TelegramMessageFormatSettings = {
    ...savedFmt,
    ...bodyFmt,
  };

  const captionHtml = formatTelegramCaptionHtml(payload, mergedFmt);
  const fullHtml = formatTelegramAlertText(payload, mergedFmt);

  res.json({
    ok: true,
    symbol: payload.symbol,
    captionHtml,
    fullHtml,
    charCount:
      mergedFmt.deliveryMode === 'text_only' ? fullHtml.length : captionHtml.length,
  });
});

// Direct Dispatch of any Symbol's Signal Card from Analyst Mode or Scanner
app.post('/api/telegram/send-symbol', async (req, res) => {
  const symbol = String(req.body?.symbol || '')
    .trim()
    .toUpperCase();
  const timeframeRaw = String(req.body?.timeframe || '1h').trim();
  const chatId =
    typeof req.body?.chatId === 'string' && req.body.chatId.trim()
      ? req.body.chatId.trim()
      : undefined;

  if (!isValidSymbol(symbol)) {
    res.status(400).json({ ok: false, error: 'Invalid USDT symbol' });
    return;
  }
  if (chatId && !isValidChatId(chatId)) {
    res.status(400).json({ ok: false, error: 'Invalid Telegram Chat ID format' });
    return;
  }
  const focusTf: Timeframe = isValidTimeframe(timeframeRaw) ? timeframeRaw : '1h';

  try {
    let payload = scannerRunner.buildPreviewPayload(symbol);
    if (!payload) {
      const { ticker, book } = await binanceService.loadSingleSymbolSnapshot(symbol);
      const tfs = Array.from(new Set<Timeframe>(['5m', '15m', '1h', '4h', '1d', focusTf]));
      const klineEntries = await Promise.all(
        tfs.map(async (tf) => {
          const candles = await binanceService.getClosedKlines(
            symbol,
            tf,
            tf === '1d' ? 365 : 230
          );
          return [tf, candles] as const;
        })
      );
      const candlesByTf: Partial<Record<Timeframe, Candle[]>> = {};
      for (const [tf, c] of klineEntries) {
        if (c.length >= 25) candlesByTf[tf] = c;
      }
      const settings = storage.getSettings();
      const report = buildAnalystReport({
        ticker,
        book,
        focusTimeframe: focusTf,
        candlesByTf,
        explosionConfig: settings.explosionConfig,
      });
      const plan = report.entryPlans[0];
      payload = {
        symbol: report.symbol,
        strategy: 'scalpingExplosion',
        alertType: `ANALYST MODE · ${report.bias.toUpperCase()}`,
        score: report.totalScore,
        price: report.price,
        priceChangePercent: report.priceChangePercent,
        closedCandlePrice: report.referenceLevels.closedCandlePrice,
        entryPrice: plan?.optimalEntry ?? report.referenceLevels.entryPrice,
        stopLoss: plan?.stopLoss ?? report.referenceLevels.stopLoss,
        tp1: plan?.tp1 ?? report.referenceLevels.tp1,
        tp2: plan?.tp2 ?? report.referenceLevels.tp2,
        tp3: plan?.tp3 ?? report.referenceLevels.tp3,
        riskRewardRatio: plan?.riskRewardRatio ?? report.referenceLevels.riskRewardRatio,
        rsi: report.focusIndicators.rsi,
        bbWidthPercentile: report.focusIndicators.bollinger.widthPercentile,
        volumeRatio: report.focusIndicators.volumeRatio20,
        takerBuyPct: report.ignition.takerBuyPct,
        tradesSurgeRatio: report.ignition.tradesSurgeRatio,
        spreadPct: report.ignition.spreadPct,
        alignedStrategiesCount: report.ignition.alignedStrategiesCount,
        totalStrategies: report.ignition.totalStrategies,
        reliabilityScore: report.reliabilityScore,
        reliabilityLabel: report.reliabilityLabelEn,
        entryProximity: report.ignition.entryProximityAr,
        strategyVotes: report.ignition.strategyVotes,
        candles: candlesByTf[focusTf]?.slice(-45),
        timeframe: focusTf,
        status: `${report.verdictTitleEn}`,
        indicatorsSummary: `RSI ${report.focusIndicators.rsi.toFixed(1)} | ADX ${report.structure.adx} | Vol ${report.focusIndicators.volumeRatio20.toFixed(2)}x`,
        reason: report.strengthsEn.slice(0, 3).join(' + ') || report.verdictSummaryEn,
        riskFactors: report.risksEn.slice(0, 2).join('; ') || report.riskLevelEn,
        binanceUrl: report.binanceUrl,
      };
    }

    const result = await telegramService.sendCustomSignal(payload, chatId);
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to prepare symbol alert',
    });
  }
});

// Real Telegram Test endpoint (delivers real PNG Signal Card)
app.post('/api/telegram/test', async (req, res) => {
  const chatId =
    typeof req.body?.chatId === 'string' ? req.body.chatId.trim() : undefined;
  const symbol =
    typeof req.body?.symbol === 'string' && isValidSymbol(req.body.symbol)
      ? req.body.symbol.trim().toUpperCase()
      : undefined;

  if (chatId && !isValidChatId(chatId)) {
    res.status(400).json({
      ok: false,
      error: 'Invalid Telegram Chat ID format',
    });
    return;
  }
  const preview = scannerRunner.buildPreviewPayload(symbol);
  const result = await telegramService.sendTestMessage(chatId, preview);
  res.status(result.ok ? 200 : 400).json(result);
});

// Historical Backtest endpoint (uses real closed Binance Klines)
app.post('/api/backtest', async (req, res) => {
  const body = req.body as Partial<BacktestConfig> | undefined;
  const symbol = String(body?.symbol || 'BTCUSDT').toUpperCase();
  const timeframe = String(body?.timeframe || '1h');
  const strategy = body?.strategy || 'earlyDetection';
  const lookbackBars = Math.min(1000, Math.max(120, Number(body?.lookbackBars) || 500));
  const holdingBars = Math.min(48, Math.max(1, Number(body?.holdingBars) || 8));
  const feePct = Math.min(1, Math.max(0, Number(body?.feePct) ?? 0.1));
  const slippagePct = Math.min(1, Math.max(0, Number(body?.slippagePct) ?? 0.05));
  const minScore = Math.min(100, Math.max(20, Number(body?.minScore) || 65));

  if (!isValidSymbol(symbol) || !isValidTimeframe(timeframe)) {
    res.status(400).json({ error: 'Invalid symbol or timeframe' });
    return;
  }

  try {
    const candles = await binanceService.getClosedKlines(
      symbol,
      timeframe,
      lookbackBars
    );
    if (candles.length < 90) {
      res.status(400).json({
        error: 'Not enough closed historical candles returned for backtest',
      });
      return;
    }

    const settings = storage.getSettings();
    const summary = runBacktest(
      candles,
      {
        symbol,
        strategy,
        timeframe,
        lookbackBars: candles.length,
        holdingBars,
        feePct,
        slippagePct,
        minScore,
      },
      settings.explosionConfig
    );

    res.json({ ok: true, summary, candles });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Backtest failed fetching Binance data',
    });
  }
});

// Vite dev middleware or static production assets
async function bootstrap() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd && fs.existsSync(path.resolve(process.cwd(), 'vite.config.ts'))) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BINANCE SMART SCANNER AI server running on port ${PORT}`);
    scheduler.start();
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
