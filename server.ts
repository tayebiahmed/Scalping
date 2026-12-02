import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { buildAnalystReport } from './src/engine/analyst.ts';
import { runBacktest } from './src/engine/backtest.ts';
import { computeTrackedOutcomeStats } from './src/engine/outcomes.ts';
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
  WhaleInspectionReport,
  WhaleOverviewItem,
} from './src/engine/types.ts';
import { analyzeOrderBookDepth, computeCvdMetrics } from './src/engine/whales.ts';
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

  const unsubOutcomes = scannerRunner.onOutcomesUpdate(() => {
    const outcomes = storage.getTrackedSignals();
    sendEvent('outcomes_update', {
      ts: Date.now(),
      outcomes,
      stats: computeTrackedOutcomeStats(outcomes),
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
    unsubOutcomes();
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
  const telegramRelaxedOrActivated =
    (body.telegram?.chatId !== undefined &&
      body.telegram.chatId.trim() !== prev.telegram.chatId.trim()) ||
    (!prev.telegram.enabled && updated.telegram.enabled) ||
    updated.telegram.minScore < prev.telegram.minScore ||
    (prev.telegram.highReliabilityOnly && !updated.telegram.highReliabilityOnly) ||
    updated.telegram.cooldownMinutes < prev.telegram.cooldownMinutes;

  if (telegramRelaxedOrActivated) {
    storage.clearDedupMap();
    telegramService.clearLocalDedup();
  }
  scheduler.reschedule();

  if (
    telegramRelaxedOrActivated &&
    updated.telegram.enabled &&
    updated.telegram.chatId.trim() &&
    telegramService.isTokenConfigured() &&
    scannerRunner.getResults().length > 0
  ) {
    scannerRunner.recheckCurrentAlerts(updated).catch(() => {});
  }

  res.json({
    ok: true,
    settings: updated,
    telegramTokenConfigured: telegramService.isTokenConfigured(),
  });
});

// Reset scanner & Telegram format settings to global pro defaults (preserving connected Chat ID by default)
app.post('/api/settings/reset', (req, res) => {
  const preserveTelegramConnection =
    req.body?.preserveTelegramConnection !== false;
  const reset = storage.resetSettings({ preserveTelegramConnection });
  telegramService.clearLocalDedup();
  scheduler.reschedule();

  res.json({
    ok: true,
    settings: reset,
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

// Tracked Signal Outcomes & App Target-Achievement Stats
app.get('/api/outcomes', (_req, res) => {
  const outcomes = storage.getTrackedSignals();
  res.json({
    ok: true,
    outcomes,
    stats: computeTrackedOutcomeStats(outcomes),
  });
});

app.delete('/api/outcomes', (_req, res) => {
  storage.clearTrackedSignals();
  scannerRunner.emitOutcomesUpdate();
  res.json({
    ok: true,
    outcomes: [],
    stats: computeTrackedOutcomeStats([]),
  });
});

// Standalone Whale Walls & Cumulative Volume Delta (CVD) Market Overview
app.get('/api/whales/overview', (_req, res) => {
  const results = scannerRunner.getResults();
  const resultMap = new Map(results.map((r) => [r.symbol, r]));
  const books = binanceService.getCachedBookTickers();
  const cachedEntries = scannerRunner.getCachedCandleEntries();

  const items: WhaleOverviewItem[] = [];
  for (const entry of cachedEntries) {
    const r = resultMap.get(entry.symbol);
    if (!r) continue;
    const candles = entry.scalp.length >= 10 ? entry.scalp : entry.primary;
    const cvd = computeCvdMetrics(candles);
    const book = books?.get(entry.symbol);

    items.push({
      symbol: r.symbol,
      baseAsset: r.baseAsset,
      price: r.price,
      priceChangePercent: r.priceChangePercent,
      quoteVolume: r.quoteVolume,
      cvd20Usd: cvd.cvd20Usd,
      cvd50Usd: cvd.cvd50Usd,
      recentDeltaUsd: cvd.recentDeltaUsd,
      takerBuyPct: cvd.takerBuyPct,
      orderbookBuyPct: book
        ? Number(book.orderbookBuyPct.toFixed(1))
        : r.ignition.orderbookBuyPct,
      spreadPct: book
        ? Number(book.spreadPct.toFixed(3))
        : r.ignition.spreadPct,
      pressureScore: cvd.pressureScore,
      bias: cvd.bias,
      biasLabelAr: cvd.biasLabelAr,
      biasLabelEn: cvd.biasLabelEn,
    });
  }

  items.sort((a, b) => Math.abs(b.cvd20Usd) - Math.abs(a.cvd20Usd));

  res.json({
    ok: true,
    items,
  });
});

// Live L2 Order-Book Whale Liquidity Walls + Multi-Candle CVD Inspection
app.get('/api/whales/inspect', async (req, res) => {
  const symbol = String(req.query.symbol || 'BTCUSDT')
    .trim()
    .toUpperCase();
  const tfRaw = String(req.query.timeframe || '15m').trim();

  if (!isValidSymbol(symbol)) {
    res.status(400).json({ ok: false, error: 'Invalid USDT symbol' });
    return;
  }
  if (!isValidTimeframe(tfRaw)) {
    res.status(400).json({ ok: false, error: 'Invalid timeframe' });
    return;
  }
  const timeframe: Timeframe = tfRaw;

  try {
    const [{ ticker }, candles, depth] = await Promise.all([
      binanceService.loadSingleSymbolSnapshot(symbol),
      binanceService.getClosedKlines(symbol, timeframe, 80),
      binanceService.getOrderBookDepth(symbol, 100),
    ]);

    const cvd = computeCvdMetrics(candles);
    const orderBook = analyzeOrderBookDepth(
      symbol,
      ticker.lastPrice,
      depth.bids,
      depth.asks
    );

    const report: WhaleInspectionReport = {
      symbol,
      timeframe,
      analyzedAt: Date.now(),
      spotPrice: ticker.lastPrice,
      priceChangePercent: ticker.priceChangePercent,
      quoteVolume: ticker.quoteVolume,
      cvd,
      orderBook,
    };

    res.json({ ok: true, report });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : `Failed to inspect order book & CVD for ${symbol}`,
    });
  }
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
    alertTypeAr: 'بداية انفجار وتوافق شامل',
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
    reliabilityLabel: 'الأكثر نجاحاً واعتمادية',
    entryProximity: 'ضمن الدخول (+0.24%)',
    timeframe: '5m',
    status: 'Ignition Entry Ready',
    statusAr: 'جاهز ضمن نطاق الدخول',
    indicatorsSummary: 'RSI 61.2 | BB P14 | Vol 2.38x',
    reason: 'BB squeeze release + 2.4x volume surge + 6/8 strategy confluence',
    reasonAr: 'انفراج ضغط بولينجر + قفزة سيولة 2.4x + توافق 6 من 8 استراتيجيات',
    riskFactors: 'Technical monitoring only — not financial advice',
    riskFactorsAr: 'إشارة مراقبة فنية فقط — ليست توصية تداول',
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
        alertTypeAr: `تحليل فني متقدم · ${report.verdictTitleAr}`,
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
        statusAr: `${report.verdictTitleAr}`,
        indicatorsSummary: `RSI ${report.focusIndicators.rsi.toFixed(1)} | ADX ${report.structure.adx} | Vol ${report.focusIndicators.volumeRatio20.toFixed(2)}x`,
        reason: report.strengthsEn.slice(0, 3).join(' + ') || report.verdictSummaryEn,
        reasonAr: report.strengthsAr.slice(0, 3).join(' + ') || report.verdictSummaryAr,
        riskFactors: report.risksEn.slice(0, 2).join('; ') || report.riskLevelEn,
        riskFactorsAr: report.risksAr.slice(0, 2).join('؛ ') || report.riskLevelAr,
        binanceUrl: report.binanceUrl,
      };
    }

    const result = await telegramService.sendCustomSignal(payload, chatId);
    if (
      result.ok &&
      payload.entryPrice &&
      payload.stopLoss &&
      payload.tp1 &&
      payload.tp2 &&
      payload.tp3
    ) {
      storage.registerTrackedSignal({
        symbol: payload.symbol,
        baseAsset: payload.symbol.replace(/USDT$/, ''),
        strategy: payload.strategy,
        timeframe: payload.timeframe,
        source: 'telegram',
        score: payload.score,
        reliabilityScore: payload.reliabilityScore ?? payload.score,
        alertType: payload.alertType,
        alertTypeAr: payload.alertTypeAr || payload.alertType,
        entryPrice: payload.entryPrice,
        stopLoss: payload.stopLoss,
        tp1: payload.tp1,
        tp2: payload.tp2,
        tp3: payload.tp3,
        riskRewardRatio: payload.riskRewardRatio ?? 1.8,
        currentPrice: payload.price,
        telegramMessageId: result.messageId,
      });
      scannerRunner.emitOutcomesUpdate();
    }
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

// Evaluate & Dispatch all currently qualifying scan signals to Telegram immediately
app.post('/api/telegram/dispatch-now', async (req, res) => {
  const settings = storage.getSettings();
  const chatId = settings.telegram.chatId.trim();

  if (!telegramService.isTokenConfigured()) {
    res.status(400).json({
      ok: false,
      error: 'TELEGRAM_BOT_TOKEN is not configured on the server',
    });
    return;
  }
  if (!settings.telegram.enabled) {
    res.status(400).json({
      ok: false,
      error: 'Telegram alerts are currently paused — enable Telegram Alerts first',
    });
    return;
  }
  if (!isValidChatId(chatId)) {
    res.status(400).json({
      ok: false,
      error: 'Valid Telegram Chat ID is required before dispatching alerts',
    });
    return;
  }

  try {
    if (req.body?.clearDedup === true) {
      storage.clearDedupMap();
      telegramService.clearLocalDedup();
    }
    const forceScan = req.body?.rescan === true || scannerRunner.getResults().length === 0;
    if (forceScan) {
      await scannerRunner.runScan();
      res.json({
        ok: true,
        rescanned: true,
        scannedPairs: scannerRunner.getResults().length,
        results: scannerRunner.getResults().length,
      });
      return;
    }
    const summary = await scannerRunner.recheckCurrentAlerts(settings);
    res.json({
      ok: true,
      rescanned: false,
      scannedPairs: scannerRunner.getResults().length,
      ...summary,
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to dispatch Telegram alerts',
    });
  }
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

  binanceService.onTickerPulse(() => {
    scannerRunner.evaluateTrackedSignalOutcomes(false).catch(() => {
      // Non-blocking background TP/SL milestone watcher
    });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BINANCE SMART SCANNER AI server running on port ${PORT}`);
    scheduler.start();
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
