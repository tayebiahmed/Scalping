import { buildAnalystReport } from './analyst.ts';
import { getBacktestWarmupBars, getTimeframeDurationMs, runBacktest } from './backtest.ts';
import { parseClosedKlineRows } from './candleData.ts';
import { applyBtcGuardToPreExplosion, evaluateBtcRegimeGuard } from './btcGuard.ts';
import { createDefaultSettings } from './defaultSettings.ts';
import { calcIndicators } from './indicators.ts';
import { evaluatePreExplosionEngine } from './preExplosion.ts';
import { evaluateMomentumConfirmation } from './momentumConfirmationStrategy.ts';
import { compareSignalsDescending, computeSignalReliability, computeUnifiedScore } from './scoring.ts';
import {
  buildTimeframeBiasRow,
  evaluateBreakout,
  evaluateEarlyDetection,
  evaluateExplosion,
  evaluateIgnitionConfluence,
  evaluateInvestmentOutlook,
  evaluateMomentum,
  evaluateMultiTimeframe,
  evaluatePreBreakout,
  evaluatePumpCandidate,
  evaluateScalping,
  evaluateScalpingExplosion,
} from './strategies.ts';
import type {
  AnalystFullReport,
  BacktestConfig,
  BacktestSummary,
  BinanceTicker24h,
  BookTickerSnapshot,
  BtcRegimeSnapshot,
  Candle,
  ExplosionConfig,
  IndicatorSnapshot,
  ScannerSettings,
  Timeframe,
  TimeframeBiasRow,
  UnifiedScanResult,
} from './types.ts';

const BINANCE_PUBLIC_MIRRORS = [
  'https://api.binance.com',
  'https://api1.binance.com',
  'https://api2.binance.com',
  'https://api3.binance.com',
  'https://data-api.binance.vision',
];

let activeMirrorIndex = 0;
let lastClientBtcRegime: BtcRegimeSnapshot | null = null;
let memorySessionToken: string | null = null;

export function setMemorySessionToken(token: string | null | undefined): void {
  memorySessionToken = token && token.trim() ? token.trim() : null;
}

export function getMemorySessionToken(): string | null {
  return memorySessionToken;
}

export function getLastClientBtcRegime(): BtcRegimeSnapshot | null {
  return lastClientBtcRegime;
}

/**
 * Robust JSON fetcher that safely inspects Content-Type and body to prevent
 * "Unexpected token 'T', 'The page c'... is not valid JSON" errors when endpoints
 * return 404 HTML (e.g. GitHub Pages or proxy error pages).
 */
export async function safeFetchJson<T = unknown>(
  url: string,
  init?: RequestInit,
  timeoutMs = 12000
): Promise<{ ok: boolean; status: number; data?: T; error?: string; isHtml?: boolean }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const isSameOriginApi = url.startsWith('/');
    const authHeaders: Record<string, string> =
      isSameOriginApi && memorySessionToken
        ? { Authorization: `Bearer ${memorySessionToken}` }
        : {};
    const res = await fetch(url, {
      ...init,
      ...(isSameOriginApi ? { credentials: init?.credentials || 'same-origin' } : {}),
      signal: controller.signal,
      headers: {
        Accept: 'application/json, text/plain, */*',
        ...(isSameOriginApi ? { 'X-Requested-With': 'XMLHttpRequest' } : {}),
        ...authHeaders,
        ...(init?.headers || {}),
      },
    });
    clearTimeout(timer);

    const contentType = res.headers.get('content-type') || '';
    const text = await res.text();

    if (!text || text.trim().length === 0) {
      return { ok: res.ok, status: res.status, error: 'Empty response' };
    }

    const trimmed = text.trim();
    const looksLikeHtml =
      contentType.includes('text/html') ||
      trimmed.startsWith('<!DOCTYPE') ||
      trimmed.startsWith('<html') ||
      trimmed.startsWith('<head') ||
      trimmed.startsWith('The page');

    if (looksLikeHtml) {
      return {
        ok: false,
        status: res.status,
        isHtml: true,
        error: `HTML response (${res.status}): ${trimmed.slice(0, 80).replace(/<[^>]+>/g, '')}`,
      };
    }

    try {
      const data = JSON.parse(text) as T;
      return { ok: res.ok, status: res.status, data };
    } catch {
      return {
        ok: false,
        status: res.status,
        error: `Invalid JSON payload from ${url}`,
      };
    }
  } catch (err) {
    clearTimeout(timer);
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Network failure',
    };
  }
}

/**
 * Direct Binance public REST fetcher with automatic mirror failover (CORS enabled).
 */
export async function fetchDirectBinance<T>(apiPath: string): Promise<T> {
  const startIdx = activeMirrorIndex;
  let lastError = 'Binance API unreachable';

  for (let i = 0; i < BINANCE_PUBLIC_MIRRORS.length; i++) {
    const mirror = BINANCE_PUBLIC_MIRRORS[(startIdx + i) % BINANCE_PUBLIC_MIRRORS.length];
    const url = `${mirror}${apiPath}`;

    const res = await safeFetchJson<T>(url, undefined, 10000);
    if (res.ok && res.data) {
      activeMirrorIndex = (startIdx + i) % BINANCE_PUBLIC_MIRRORS.length;
      return res.data;
    }
    if (res.error) lastError = res.error;
  }

  throw new Error(lastError);
}

/**
 * Fetches closed OHLCV klines directly from Binance and excludes unclosed bar.
 */
export async function fetchClosedKlinesClient(
  symbol: string,
  interval: Timeframe,
  limit = 240
): Promise<Candle[]> {
  const safeLimit = Math.min(500, Math.max(60, limit + 1));
  const raw = await fetchDirectBinance<Array<Array<string | number>>>(
    `/api/v3/klines?symbol=${encodeURIComponent(symbol.toUpperCase())}&interval=${encodeURIComponent(interval)}&limit=${safeLimit}`
  );

  if (!Array.isArray(raw) || raw.length < 2) return [];

  return parseClosedKlineRows(raw, Date.now());
}

/**
 * Fetches 24h ticker and orderbook snapshot directly from Binance.
 */
export async function fetchSingleSymbolSnapshotClient(symbol: string): Promise<{
  ticker: BinanceTicker24h;
  book?: BookTickerSnapshot;
}> {
  const upper = symbol.trim().toUpperCase();
  const [rawTicker, rawBook] = await Promise.all([
    fetchDirectBinance<any>(`/api/v3/ticker/24hr?symbol=${encodeURIComponent(upper)}`),
    fetchDirectBinance<any>(`/api/v3/ticker/bookTicker?symbol=${encodeURIComponent(upper)}`).catch(
      () => null
    ),
  ]);

  const lastPrice = Number(rawTicker.lastPrice);
  if (!Number.isFinite(lastPrice) || lastPrice <= 0) {
    throw new Error(`Symbol ${upper} returned invalid spot price from Binance`);
  }

  const baseAsset = upper.replace(/USDT$/, '');
  const ticker: BinanceTicker24h = {
    symbol: upper,
    baseAsset,
    quoteAsset: 'USDT',
    lastPrice,
    priceChangePercent: Number(rawTicker.priceChangePercent) || 0,
    quoteVolume: Number(rawTicker.quoteVolume) || 0,
    volume: Number(rawTicker.volume) || 0,
    highPrice: Number(rawTicker.highPrice) || lastPrice,
    lowPrice: Number(rawTicker.lowPrice) || lastPrice,
    updatedAt: Date.now(),
  };

  let book: BookTickerSnapshot | undefined;
  if (rawBook) {
    const bestBid = Number(rawBook.bidPrice);
    const bestAsk = Number(rawBook.askPrice);
    const bidQty = Number(rawBook.bidQty) || 0;
    const askQty = Number(rawBook.askQty) || 0;
    if (Number.isFinite(bestBid) && bestBid > 0 && Number.isFinite(bestAsk)) {
      const totalQty = bidQty + askQty;
      book = {
        symbol: upper,
        bestBid,
        bidQty,
        bestAsk,
        askQty,
        spreadPct: ((bestAsk - bestBid) / bestBid) * 100,
        orderbookBuyPct: totalQty > 0 ? (bidQty / totalQty) * 100 : 50,
      };
    }
  }

  return { ticker, book };
}

/**
 * Fetches all active USDT spot symbol names from Binance exchangeInfo.
 */
export async function fetchAllUsdtSymbolsClient(): Promise<string[]> {
  try {
    const info = await fetchDirectBinance<{
      symbols: Array<{
        symbol: string;
        status: string;
        isSpotTradingAllowed: boolean;
        quoteAsset: string;
      }>;
    }>('/api/v3/exchangeInfo?permissions=SPOT');

    const out: string[] = [];
    for (const s of info.symbols) {
      if (
        s.status === 'TRADING' &&
        s.isSpotTradingAllowed &&
        s.quoteAsset === 'USDT' &&
        !/(UP|DOWN|BULL|BEAR)USDT$/.test(s.symbol)
      ) {
        out.push(s.symbol);
      }
    }
    return out.sort();
  } catch {
    return [
      'BTCUSDT',
      'ETHUSDT',
      'SOLUSDT',
      'XRPUSDT',
      'BNBUSDT',
      'DOGEUSDT',
      'ADAUSDT',
      'SUIUSDT',
      'PEPEUSDT',
      'AVAXUSDT',
      'LINKUSDT',
      'NEARUSDT',
      'RENDERUSDT',
      'APTUSDT',
      'FETUSDT',
      'SHIBUSDT',
    ];
  }
}

/**
 * Runs complete Institutional Analyst Report client-side directly from Binance data.
 * Works seamlessly even when backend server is not running or on GitHub Pages!
 */
export async function runClientAnalystReport(
  symbol: string,
  focusTimeframe: Timeframe,
  explosionConfig?: ExplosionConfig
): Promise<{ report: AnalystFullReport; candles: Candle[] }> {
  const activeExplosionConfig = explosionConfig || createDefaultSettings().explosionConfig;
  const { ticker, book } = await fetchSingleSymbolSnapshotClient(symbol);
  const tfsToFetch = Array.from(
    new Set<Timeframe>(['5m', '15m', '1h', '4h', '1d', focusTimeframe])
  );

  const klineEntries = await Promise.all(
    tfsToFetch.map(async (tf) => {
      const limit = tf === '1d' ? 365 : 240;
      const candles = await fetchClosedKlinesClient(symbol, tf, limit);
      return [tf, candles] as const;
    })
  );

  const candlesByTf: Partial<Record<Timeframe, Candle[]>> = {};
  for (const [tf, c] of klineEntries) {
    if (c.length >= 25) candlesByTf[tf] = c;
  }

  const focusCandles = candlesByTf[focusTimeframe] || candlesByTf['1h'] || [];
  if (focusCandles.length < 30) {
    throw new Error(`Insufficient historical candles on Binance for ${symbol}`);
  }

  const report = buildAnalystReport({
    ticker,
    book,
    focusTimeframe,
    candlesByTf,
    explosionConfig: activeExplosionConfig,
  });

  return { report, candles: focusCandles };
}

/**
 * Runs market scan client-side directly from Binance Public REST API.
 * Ensures the scanner works 100% on static hosts, GitHub Pages, or when backend is down.
 */
export async function runClientScan(
  settings: ScannerSettings,
  onProgress?: (scanned: number, total: number) => void
): Promise<UnifiedScanResult[]> {
  const rawTickers = await fetchDirectBinance<any[]>('/api/v3/ticker/24hr');
  const excludedSet = new Set(settings.excludedAssets.map((a) => a.toUpperCase()));

  const usdtTickers: BinanceTicker24h[] = [];
  for (const t of rawTickers) {
    if (!t.symbol.endsWith('USDT') || /(UP|DOWN|BULL|BEAR)USDT$/.test(t.symbol)) {
      continue;
    }
    const baseAsset = t.symbol.replace(/USDT$/, '');
    if (excludedSet.has(baseAsset)) continue;

    const quoteVolume = Number(t.quoteVolume);
    const lastPrice = Number(t.lastPrice);
    if (!Number.isFinite(quoteVolume) || !Number.isFinite(lastPrice) || lastPrice <= 0) {
      continue;
    }
    if (quoteVolume < settings.minQuoteVolume) continue;

    usdtTickers.push({
      symbol: t.symbol,
      baseAsset,
      quoteAsset: 'USDT',
      lastPrice,
      priceChangePercent: Number(t.priceChangePercent) || 0,
      quoteVolume,
      volume: Number(t.volume) || 0,
      highPrice: Number(t.highPrice) || lastPrice,
      lowPrice: Number(t.lowPrice) || lastPrice,
      updatedAt: Date.now(),
    });
  }

  usdtTickers.sort((a, b) => b.quoteVolume - a.quoteVolume);
  const targetTickers = settings.pairLimit > 0 ? usdtTickers.slice(0, settings.pairLimit) : usdtTickers.slice(0, 250);

  const total = targetTickers.length;
  let scanned = 0;
  onProgress?.(0, total);

  const results: UnifiedScanResult[] = [];
  const primaryTf = settings?.timeframes?.earlyDetection || '1h';
  const confirmTf = settings?.timeframes?.earlyConfirm || '4h';

  // Run in chunks of 4 concurrent pairs
  const chunkSize = 4;
  for (let i = 0; i < targetTickers.length; i += chunkSize) {
    const chunk = targetTickers.slice(i, i + chunkSize);
    await Promise.all(
      chunk.map(async (ticker) => {
        try {
          const [primaryCandles, confirmCandles, scalpCandles, dailyCandles] = await Promise.all([
            fetchClosedKlinesClient(ticker.symbol, primaryTf, 200),
            fetchClosedKlinesClient(ticker.symbol, confirmTf, 150),
            fetchClosedKlinesClient(ticker.symbol, '5m', 150),
            fetchClosedKlinesClient(ticker.symbol, '1d', 180),
          ]);

          if (primaryCandles.length < 35) return;

          const primaryInd = calcIndicators(primaryCandles);
          const confirmInd = confirmCandles.length >= 25 ? calcIndicators(confirmCandles) : primaryInd;
          const scalpInd = scalpCandles.length >= 25 ? calcIndicators(scalpCandles) : primaryInd;
          const dailyInd = dailyCandles.length >= 20 ? calcIndicators(dailyCandles) : primaryInd;

          const earlyDetection = evaluateEarlyDetection(
            primaryCandles,
            primaryTf,
            primaryInd,
            confirmTf,
            confirmInd
          );

          const expInd = calcIndicators(primaryCandles, {
            bbPeriod: settings?.explosionConfig?.bbPeriod ?? 20,
            bbStdDev: settings?.explosionConfig?.bbStdDev ?? 2,
            stochPeriod: settings?.explosionConfig?.stochPeriod ?? 14,
          });
          const explosion = evaluateExplosion(expInd, settings.explosionConfig);
          const preBreakout = evaluatePreBreakout(primaryCandles, primaryInd, settings?.timeframes?.preBreakout || '4h');
          const momentum = evaluateMomentum(primaryCandles, primaryInd, settings?.timeframes?.momentum || '1h');
          const scalping = evaluateScalping(scalpInd, '5m');
          const scalpingExplosion = evaluateScalpingExplosion(scalpCandles, scalpInd, '5m');
          const breakout = evaluateBreakout(primaryCandles, primaryInd, settings?.timeframes?.breakout || '1h');

          const extraRows: TimeframeBiasRow[] = [
            buildTimeframeBiasRow('5m', scalpInd),
            buildTimeframeBiasRow(primaryTf, primaryInd),
            buildTimeframeBiasRow(confirmTf, confirmInd),
            buildTimeframeBiasRow('1d', dailyInd),
          ];

          const mtf = evaluateMultiTimeframe(primaryTf, confirmTf, primaryInd, confirmInd, extraRows);

          const unified = computeUnifiedScore({
            quoteVolume24h: ticker.quoteVolume,
            primaryIndicators: primaryInd,
            scalpingExplosion,
            earlyDetection,
            explosion,
            preBreakout,
            momentum,
            scalping,
            breakout,
            mtf,
          });

          const ignition = evaluateIgnitionConfluence({
            scalpCandles,
            scalpInd,
            primaryInd,
            scalpingExplosion,
            scalping,
            preBreakout,
            earlyDetection,
            explosion,
            momentum,
            breakout,
            mtf,
            livePrice: ticker.lastPrice,
            entryPrice: unified.referenceLevels.entryPrice,
            referenceLevels: unified.referenceLevels,
          });

          const pumpCandidate = evaluatePumpCandidate({
            candles: primaryCandles,
            ind: primaryInd,
            confirmInd,
            timeframe: primaryTf,
            preBreakout,
            earlyDetection,
            priceChange24hPct: ticker.priceChangePercent,
            takerBuyPct: ignition.takerBuyPct,
            tradesSurgeRatio: ignition.tradesSurgeRatio,
          });

          const investmentOutlook = evaluateInvestmentOutlook(dailyCandles, dailyInd, ticker.quoteVolume);

          const preExplosion = evaluatePreExplosionEngine({
            candles: primaryCandles,
            primaryTf: settings.primaryTimeframe || primaryTf,
            quoteVolume24h: ticker.quoteVolume,
            candlesByTf: {
              '5m': scalpCandles,
              [primaryTf]: primaryCandles,
              [confirmTf]: confirmCandles,
              '1d': dailyCandles,
            },
            indByTf: {
              '5m': scalpInd,
              [primaryTf]: primaryInd,
              [confirmTf]: confirmInd,
              '1d': dailyInd,
            },
            primaryInd,
            scalpingExplosion,
            weights: settings.preExplosionWeights,
          });

          const reliability = computeSignalReliability({
            totalScore: unified.totalScore,
            quoteVolume24h: ticker.quoteVolume,
            riskLevel: unified.riskLevel,
            riskRewardRatio: unified.referenceLevels.riskRewardRatio,
            rsi: primaryInd.rsi,
            mtfAligned: mtf.aligned,
            mtfScore: mtf.score,
            failedBreakout:
              earlyDetection.classification === 'Failed Breakout' ||
              breakout.phase === 'false_breakout_risk',
            alignedStrategiesCount: ignition.alignedStrategiesCount,
            takerBuyPct: ignition.takerBuyPct,
            spreadPct: ignition.spreadPct,
            lateChasing: ignition.stage === 'late_chasing',
          });

          const sparkline = primaryCandles.slice(-24).map((c) => c.c);
          const unusualVolume =
            primaryInd.volumeRatio20 >= 1.85 ||
            (primaryInd.volumeAccumulating && primaryInd.volumeRatio50 >= 1.5);

          const binanceUrl = `https://www.binance.com/en/trade/${ticker.baseAsset}_USDT?type=spot`;

          const mcLastCandle = primaryCandles[primaryCandles.length - 1];
          const momentumConfirmation = evaluateMomentumConfirmation({
            timeframe: primaryTf,
            candleClosed: Boolean(mcLastCandle && mcLastCandle.closeTime <= Date.now()),
            rsi: primaryInd.rsi,
            previousRsi: primaryInd.prevRsi,
            bollingerMid: primaryInd.bollinger.mid,
            bollingerUpper: primaryInd.bollinger.upper,
            bollingerWidth: primaryInd.bollinger.width,
            bollingerAverageWidth: primaryInd.bollinger.avgWidth,
            macdLine: primaryInd.macd.line,
            macdSignal: primaryInd.macd.signal,
            macdHistogram: primaryInd.macd.histogram,
            previousMacdHistogram: primaryInd.macd.prevHistogram,
            volumeRatio20: primaryInd.volumeRatio20,
            close: primaryInd.lastClose,
            ema21: primaryInd.ema21,
            ema21SlopePct: primaryInd.ema21SlopePct,
            bullishCandle: primaryInd.bullCandle,
          });

          results.push({
            symbol: ticker.symbol,
            baseAsset: ticker.baseAsset,
            rank: 0,
            price: ticker.lastPrice,
            priceChangePercent: ticker.priceChangePercent,
            quoteVolume: ticker.quoteVolume,
            volume24h: ticker.volume,
            binanceUrl,
            updatedAt: Date.now(),
            sparkline,
            primaryIndicators: primaryInd,
            scalpingExplosion,
            ignition,
            pumpCandidate,
            investmentOutlook,
            preExplosion,
            earlyDetection,
            explosion,
            preBreakout,
            momentum,
            scalping,
            breakout,
            mtf,
            ...unified,
            ...reliability,
            unusualVolume,
            momentumConfirmation,
          });
        } catch {
          // ignore single symbol error
        } finally {
          scanned++;
          onProgress?.(scanned, total);
        }
      })
    );
  }

  // Evaluate global BTC Regime Guard on 5m, 15m & 1H candles when running client-side fallback
  try {
    const btcTicker = usdtTickers.find((u) => u.symbol === 'BTCUSDT') || null;
    const [btcCandles1h, btcCandles15m, btcCandles5m] = await Promise.all([
      fetchClosedKlinesClient('BTCUSDT', '1h', 120),
      fetchClosedKlinesClient('BTCUSDT', '15m', 60).catch(() => []),
      fetchClosedKlinesClient('BTCUSDT', '5m', 60).catch(() => []),
    ]);
    lastClientBtcRegime = evaluateBtcRegimeGuard(btcCandles1h, btcTicker, Date.now(), {
      candles5m: btcCandles5m,
      candles15m: btcCandles15m,
    });
    if (settings.btcGuardEnabled !== false && lastClientBtcRegime) {
      for (const item of results) {
        if (item.preExplosion) {
          item.preExplosion = applyBtcGuardToPreExplosion(
            item.symbol,
            item.preExplosion,
            lastClientBtcRegime,
            true
          );
        }
      }
    }
  } catch {
    // non-fatal on client fallback
  }

  results.sort(compareSignalsDescending);
  results.forEach((r, idx) => {
    r.rank = idx + 1;
  });

  return results;
}

/**
 * Runs backtest client-side directly using Binance data.
 */
export async function runClientBacktest(
  config: BacktestConfig,
  explosionConfig?: ExplosionConfig
): Promise<{ summary: BacktestSummary; candles: Candle[] }> {
  const candles = await fetchClosedKlinesClient(config.symbol, config.timeframe, config.lookbackBars);
  if (candles.length < 50) {
    throw new Error(`Not enough historical candles on Binance for ${config.symbol}`);
  }
  const expConf = explosionConfig || createDefaultSettings().explosionConfig;
  let confirmationCandles: Candle[] | undefined;
  if (
    config.strategy === 'earlyDetection' &&
    config.confirmTimeframe &&
    config.confirmTimeframe !== config.timeframe
  ) {
    const primaryMs = getTimeframeDurationMs(config.timeframe);
    const confirmMs = getTimeframeDurationMs(config.confirmTimeframe);
    if (confirmMs <= primaryMs) {
      throw new Error('Early Detection confirmation timeframe must be higher than the primary timeframe');
    }
    const confirmLookback = Math.min(
      500,
      Math.max(230, Math.ceil((config.lookbackBars * primaryMs) / confirmMs) + 130)
    );
    confirmationCandles = await fetchClosedKlinesClient(
      config.symbol,
      config.confirmTimeframe,
      confirmLookback
    );
    if (
      confirmationCandles.length <
      getBacktestWarmupBars('earlyDetection', config.confirmTimeframe)
    ) {
      throw new Error('Not enough closed higher-timeframe candles for Early Detection confirmation');
    }
  }
  const summary = runBacktest(candles, config, expConf, confirmationCandles);
  return { summary, candles };
}
