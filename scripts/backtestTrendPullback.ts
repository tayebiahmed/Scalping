import fs from 'fs';
import path from 'path';
import type { Candle } from '../src/engine/types.ts';
import {
  runTrendPullbackPortfolioBacktest,
  selectTopLiquidPairsForTrendPullback,
  type TrendPullbackPortfolioBacktestReport,
} from '../src/engine/strategies/trendPullbackScalper.ts';

const MIRRORS = [
  'https://data-api.binance.vision',
  'https://api.binance.com',
  'https://api1.binance.com',
];

async function fetchJsonWithMirrors<T>(endpointPath: string): Promise<T> {
  let lastErr: Error | null = null;
  for (const base of MIRRORS) {
    try {
      const res = await fetch(`${base}${endpointPath}`, {
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) {
        lastErr = new Error(`HTTP ${res.status} from ${base}`);
        continue;
      }
      return (await res.json()) as T;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastErr || new Error(`Failed to fetch ${endpointPath}`);
}

type RawKlineRow = [
  number, // openTime
  string, // open
  string, // high
  string, // low
  string, // close
  string, // volume
  number, // closeTime
  string, // quoteAssetVolume
  number, // trades
  string, // takerBuyBase
  string, // takerBuyQuote
  string, // ignore
];

async function fetchClosedKlinesRange(
  symbol: string,
  interval: '5m' | '1h',
  startTimeMs: number,
  endTimeMs: number
): Promise<Candle[]> {
  const intervalMs = interval === '5m' ? 300_000 : 3_600_000;
  const out: Candle[] = [];
  let cursor = startTimeMs;

  while (cursor < endTimeMs - intervalMs) {
    const qs = new URLSearchParams({
      symbol,
      interval,
      startTime: String(cursor),
      endTime: String(endTimeMs),
      limit: '1000',
    });
    const rows = await fetchJsonWithMirrors<RawKlineRow[]>(`/api/v3/klines?${qs.toString()}`);
    if (!Array.isArray(rows) || rows.length === 0) break;

    for (const r of rows) {
      const closeTime = Number(r[6]);
      if (closeTime > Date.now() - 1000) continue; // strict closed candles only
      out.push({
        openTime: Number(r[0]),
        o: Number(r[1]),
        h: Number(r[2]),
        l: Number(r[3]),
        c: Number(r[4]),
        v: Number(r[5]),
        closeTime,
        quoteVol: Number(r[7]),
        tradesCount: Number(r[8]),
        takerBuyVol: Number(r[9]),
      });
    }

    const lastClose = Number(rows[rows.length - 1][6]);
    const nextCursor = lastClose + 1;
    if (nextCursor <= cursor) break;
    cursor = nextCursor;
    if (rows.length < 1000) break;
    await new Promise((r) => setTimeout(r, 45));
  }

  // Deduplicate by openTime ascending
  const dedup = new Map<number, Candle>();
  for (const c of out) {
    dedup.set(c.openTime, c);
  }
  return Array.from(dedup.values()).sort((a, b) => a.openTime - b.openTime);
}

function formatMarkdownReport(
  report1pct: TrendPullbackPortfolioBacktestReport,
  report2pct: TrendPullbackPortfolioBacktestReport,
  days: number
): string {
  const fmtStats = (label: string, s: TrendPullbackPortfolioBacktestReport['outOfSample']) =>
    `- **${label}**: Trades=${s.totalTrades}, WinRate=${s.winRatePct}%, AvgWin=+${s.avgWinPct}%, AvgLoss=${s.avgLossPct}%, Expectancy=${s.expectancyPct}%, ProfitFactor=${s.profitFactor}, MaxDD=${s.maxDrawdownPct}%, NetReturn=${s.netProfitPct}%`;

  const lines: string[] = [
    '# Trend Pullback Scalper — 3-Month 70/30 Walk-Forward Backtest Report',
    '',
    `- **Generated At**: ${report1pct.generatedAt}`,
    `- **Window**: ${days} days (~${report1pct.totalBarsPerSymbolAvg} closed 5m candles/symbol)`,
    `- **Universe (Top Liquid USDT Pairs, Spread < 0.05%, Excl. Stables/Leveraged)**: ${report1pct.symbolsTested.join(', ')} (${report1pct.symbolsTested.length} pairs)`,
    `- **Execution Assumptions**: Next closed 5m bar open entry, ${report1pct.feePctPerSide}% fee/side (${(report1pct.feePctPerSide * 2).toFixed(2)}% round-trip), ${report1pct.slippagePctPerSide}% slippage/side, conservative SL-first bar check, 45m (9-bar) time-stop if < half target, Profit Ladder enabled.`,
    '',
    '## Target = 1% Net After Fees (Primary)',
    fmtStats('In-Sample (70%)', report1pct.inSample),
    fmtStats('Out-of-Sample (30% Walk-Forward)', report1pct.outOfSample),
    `- **Activation Gate**: ${report1pct.passedActivation ? 'PASSED — Eligible for 2-week Testnet/Paper forward test' : 'BLOCKED — Strategy remains disabled'}`,
    ...(report1pct.failureReasonsAr.length > 0
      ? [
          `- **Failure Reasons (AR)**: ${report1pct.failureReasonsAr.join(' | ')}`,
          `- **Failure Reasons (EN)**: ${report1pct.failureReasonsEn.join(' | ')}`,
        ]
      : []),
    '',
    '## Symbol Distribution (Target 1%, Out-of-Sample)',
    '| Symbol | Total Trades | OOS Trades | OOS Win Rate | OOS Profit Factor | OOS Net Return % |',
    '|---|---:|---:|---:|---:|---:|',
    ...report1pct.symbolDistribution.map(
      (d) =>
        `| ${d.symbol} | ${d.totalTrades} | ${d.oosTrades} | ${d.oosWinRatePct}% | ${d.oosProfitFactor} | ${d.oosNetProfitPct}% |`
    ),
    '',
    '## Target = 2% Net After Fees (Comparison)',
    fmtStats('In-Sample (70%)', report2pct.inSample),
    fmtStats('Out-of-Sample (30% Walk-Forward)', report2pct.outOfSample),
    `- **Activation Gate**: ${report2pct.passedActivation ? 'PASSED' : 'BLOCKED'}`,
    ...(report2pct.failureReasonsAr.length > 0
      ? [`- **Failure Reasons (AR)**: ${report2pct.failureReasonsAr.join(' | ')}`]
      : []),
    '',
  ];

  return lines.join('\n');
}

async function main() {
  const DAYS = 90;
  const endTimeMs = Date.now() - 60_000;
  const startTimeMs = endTimeMs - DAYS * 24 * 60 * 60 * 1000;

  console.log(`[backtest] Selecting top 25 liquid USDT pairs (spread < 0.05%) over ${DAYS}d...`);

  const [tickers24h, bookTickers] = await Promise.all([
    fetchJsonWithMirrors<Array<{ symbol: string; quoteVolume: string }>>('/api/v3/ticker/24hr'),
    fetchJsonWithMirrors<Array<{ symbol: string; bidPrice: string; askPrice: string }>>(
      '/api/v3/ticker/bookTicker'
    ),
  ]);

  const spreadMap = new Map<string, number>();
  for (const b of bookTickers) {
    const bid = Number(b.bidPrice);
    const ask = Number(b.askPrice);
    if (bid > 0 && ask >= bid) {
      spreadMap.set(b.symbol, ((ask - bid) / bid) * 100);
    }
  }

  const universeInput = tickers24h.map((t) => ({
    symbol: t.symbol,
    quoteVolume: Number(t.quoteVolume) || 0,
    spreadPct: spreadMap.get(t.symbol) ?? null,
  }));
  const topPairs = selectTopLiquidPairsForTrendPullback(universeInput, undefined, 25);
  console.log(`[backtest] Selected ${topPairs.length} pairs: ${topPairs.map((p) => p.symbol).join(', ')}`);

  const cacheDir = '/tmp/trend-pullback-klines';
  if (!fs.existsSync(cacheDir)) {
    fs.mkdirSync(cacheDir, { recursive: true });
  }
  const cacheKey = (sym: string, interval: string) =>
    path.join(cacheDir, `${sym}_${interval}_${DAYS}d.json`);

  console.log('[backtest] Downloading BTCUSDT 1h closed candles...');
  const btcCacheFile = cacheKey('BTCUSDT', '1h');
  let btcCandles1h: Candle[];
  if (fs.existsSync(btcCacheFile)) {
    btcCandles1h = JSON.parse(fs.readFileSync(btcCacheFile, 'utf-8')) as Candle[];
  } else {
    btcCandles1h = await fetchClosedKlinesRange('BTCUSDT', '1h', startTimeMs, endTimeMs);
    fs.writeFileSync(btcCacheFile, JSON.stringify(btcCandles1h), 'utf-8');
  }
  console.log(`[backtest] BTCUSDT 1h bars: ${btcCandles1h.length}`);

  const candlesBySymbol = new Map<string, Candle[]>();
  const BATCH_SIZE = 6;
  for (let startIdx = 0; startIdx < topPairs.length; startIdx += BATCH_SIZE) {
    const batch = topPairs.slice(startIdx, startIdx + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (p, offset) => {
        const sym = p.symbol;
        const idx = startIdx + offset + 1;
        const symCache = cacheKey(sym, '5m');
        if (fs.existsSync(symCache)) {
          const cached = JSON.parse(fs.readFileSync(symCache, 'utf-8')) as Candle[];
          if (cached.length >= 650) {
            console.log(`[backtest] (${idx}/${topPairs.length}) Loaded cached 90d 5m candles for ${sym} (${cached.length} bars)`);
            return { sym, bars: cached };
          }
        }
        console.log(`[backtest] (${idx}/${topPairs.length}) Fetching 90d 5m candles for ${sym}...`);
        try {
          const bars = await fetchClosedKlinesRange(sym, '5m', startTimeMs, endTimeMs);
          if (bars.length >= 650) {
            fs.writeFileSync(symCache, JSON.stringify(bars), 'utf-8');
          }
          return { sym, bars };
        } catch (err) {
          console.warn(
            `[backtest] Failed ${sym}: ${err instanceof Error ? err.message : String(err)}`
          );
          return { sym, bars: [] as Candle[] };
        }
      })
    );
    for (const { sym, bars } of results) {
      if (bars.length >= 650) {
        candlesBySymbol.set(sym, bars);
      } else if (bars.length > 0) {
        console.warn(`[backtest] Skipped ${sym}: only ${bars.length} bars`);
      }
    }
  }

  if (candlesBySymbol.size === 0) {
    throw new Error('Unable to download historical candles for any pair.');
  }

  console.log(`[backtest] Running 70/30 walk-forward backtest across ${candlesBySymbol.size} pairs...`);
  const report1pct = runTrendPullbackPortfolioBacktest(candlesBySymbol, {
    targetPct: 1,
    feePct: 0.1,
    slippagePct: 0.05,
    ladderEnabled: true,
    btcCandles1h,
    minOosTrades: 100,
  });

  const report2pct = runTrendPullbackPortfolioBacktest(candlesBySymbol, {
    targetPct: 2,
    feePct: 0.1,
    slippagePct: 0.05,
    ladderEnabled: true,
    btcCandles1h,
    minOosTrades: 100,
  });

  const reportsDir = path.resolve(process.cwd(), 'reports');
  if (!fs.existsSync(reportsDir)) {
    fs.mkdirSync(reportsDir, { recursive: true });
  }

  const md = formatMarkdownReport(report1pct, report2pct, DAYS);
  fs.writeFileSync(path.join(reportsDir, 'trend-pullback-backtest-report.md'), md, 'utf-8');
  fs.writeFileSync(
    path.join(reportsDir, 'trend-pullback-backtest-report.json'),
    JSON.stringify({ days: DAYS, target1Pct: report1pct, target2Pct: report2pct }, null, 2),
    'utf-8'
  );

  console.log('\n===== WALK-FORWARD BACKTEST SUMMARY (1% TARGET) =====');
  console.log('OOS:', report1pct.outOfSample);
  console.log('PASSED ACTIVATION:', report1pct.passedActivation);
  if (!report1pct.passedActivation) {
    console.log('REASONS:', report1pct.failureReasonsEn);
  }
  console.log('\n===== WALK-FORWARD BACKTEST SUMMARY (2% TARGET) =====');
  console.log('OOS:', report2pct.outOfSample);
  console.log('PASSED ACTIVATION:', report2pct.passedActivation);
}

main().catch((err) => {
  console.error('[backtest] Fatal error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
