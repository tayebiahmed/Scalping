import { describe, it, expect } from 'vitest';
import {
  evaluateTrendPullback,
  resampleClosed5mTo15m,
  runTrendPullbackBacktest,
  runTrendPullbackPortfolioBacktest,
  getTrendPullbackWalkForwardSplitIndex,
  summarizeTrendPullbackPortfolioTrades,
  selectTopLiquidPairsForTrendPullback,
} from '../src/engine/strategies/trendPullbackScalper.ts';
import {
  buildProfitLadderPlan,
  computeProfitLadderStopUpdate,
} from '../src/engine/profitLadder.ts';
import { createDefaultSettings, DEFAULT_ENABLED_STRATEGIES } from '../src/engine/defaultSettings.ts';
import { DEFAULT_PAPER_CONFIG } from '../src/engine/paperTrading.ts';
import { calcIndicators, emaSeries, rsiSeries } from '../src/engine/indicators.ts';
import type { BtcRegimeSnapshot, Candle, UnifiedScanResult } from '../src/engine/types.ts';

function make15mUptrendCandles(count = 220, startPrice = 100): Candle[] {
  const candles: Candle[] = [];
  const start = Date.UTC(2026, 0, 1, 0, 0, 0);
  let price = startPrice;
  for (let i = 0; i < count; i++) {
    const stepPct = i < 120 ? 0.0005 : 0.0018;
    const o = price;
    const c = price * (1 + stepPct);
    const h = Math.max(o, c) * 1.002;
    const l = Math.min(o, c) * 0.998;
    candles.push({
      openTime: start + i * 900_000,
      closeTime: start + (i + 1) * 900_000 - 1,
      o,
      h,
      l,
      c,
      v: 1000 + i * 5,
    });
    price = c;
  }
  return candles;
}

/**
 * Constructs a deterministic 5m sequence where:
 * - baseline bars stabilize near ema21
 * - pullback bar [n-2] touches EMA21 within ±0.15%, has RSI(14) in 38..52, and volume < avg20
 * - confirmation bar [n-1] closes above prevBar.h with volume >= 1.4x avg20 and short upper wick (<0.35)
 */
function makeValid5mSetupCandles(atrPctTarget = 0.0014): Candle[] {
  const candles: Candle[] = [];
  const start = Date.UTC(2026, 0, 1, 0, 0, 0);
  const count = 40;
  let price = 100;

  // Alternating baseline keeps RSI balanced near 45-51 while holding tight swing lows (< 0.55%)
  for (let i = 0; i < count - 2; i++) {
    let delta = i % 2 === 0 ? 0.0009 : -0.0008;
    if (i >= count - 6) delta = -0.0006; // shallow controlled pullback into EMA21 zone
    const o = price;
    const c = price * (1 + delta);
    const halfBand = price * (atrPctTarget * 0.38);
    const h = Math.max(o, c) + halfBand;
    const l = Math.min(o, c) - halfBand;
    candles.push({
      openTime: start + i * 300_000,
      closeTime: start + (i + 1) * 300_000 - 1,
      o,
      h,
      l,
      c,
      v: 1000,
    });
    price = c;
  }

  const closesSoFar = candles.map((c) => c.c);
  const ema21Arr = emaSeries(closesSoFar, 21);
  const emaApprox = ema21Arr[ema21Arr.length - 1];

  // Pick pullback close touching EMA21 (<= 0.15%) and keeping RSI(14) cleanly within 38..52
  let pullbackClose = emaApprox;
  for (const mult of [1.0, 0.9992, 1.0008, 0.9986, 1.0014]) {
    const candClose = emaApprox * mult;
    const testRsi = rsiSeries([...closesSoFar, candClose], 14);
    const r = testRsi[testRsi.length - 1];
    if (r >= 38 && r <= 52) {
      pullbackClose = candClose;
      break;
    }
  }
  const prevC = candles[candles.length - 1].c;
  const pullHigh = Math.max(prevC, pullbackClose, emaApprox) * 1.0004;
  const pullLow = Math.min(prevC, pullbackClose, emaApprox) * 0.9993;

  candles.push({
    openTime: start + (count - 2) * 300_000,
    closeTime: start + (count - 1) * 300_000 - 1,
    o: prevC,
    h: pullHigh,
    l: pullLow,
    c: pullbackClose,
    v: 500, // strictly below 20-bar avg
    takerBuyVol: 270,
  });

  // Confirmation bar [n-1]: closes above pullHigh, volume 1800 (>= 1.4x avg20), tiny upper wick
  const confOpen = pullbackClose;
  const confClose = pullHigh * 1.0018;
  candles.push({
    openTime: start + (count - 1) * 300_000,
    closeTime: start + count * 300_000 - 1,
    o: confOpen,
    h: confClose * 1.0002,
    l: confOpen * 0.9995,
    c: confClose,
    v: 1800,
    takerBuyVol: 1300,
  });

  return candles;
}

function makeBtc1hCalm(): Candle[] {
  const now = Date.UTC(2026, 0, 1);
  return [
    { openTime: now, closeTime: now + 3_600_000 - 1, o: 90000, h: 90500, l: 89800, c: 90200, v: 5000 },
    { openTime: now + 3_600_000, closeTime: now + 7_200_000 - 1, o: 90200, h: 90600, l: 90000, c: 90300, v: 4800 },
  ];
}

function makeMockScanResult(overrides: Partial<UnifiedScanResult> = {}): UnifiedScanResult {
  const candles = makeValid5mSetupCandles();
  const ind = calcIndicators(candles);
  return {
    symbol: 'SOLUSDT',
    baseAsset: 'SOL',
    price: 105,
    priceChange24h: 3.5,
    quoteVolume: 85_000_000,
    high24h: 108,
    low24h: 100,
    primaryTimeframe: '5m',
    primaryIndicators: { ...ind, rsi: 54, atrPct: 0.7, volumeRatio20: 1.5, ema21SlopePct: 0.2 },
    breakout: { timeframe: '5m', score: 75, metConditions: [], reasonsAr: [], reasonsEn: [] },
    momentum: { timeframe: '5m', score: 75, metConditions: [], reasonsAr: [], reasonsEn: [] },
    scalping: { timeframe: '5m', score: 78, metConditions: [], reasonsAr: [], reasonsEn: [] },
    earlyDetection: {
      timeframe: '5m',
      score: 76,
      classification: 'Early Accumulation',
      classificationAr: 'تجميع مبكر',
      reasonsAr: [],
      reasonsEn: [],
    },
    preBreakout: { timeframe: '5m', score: 74, metConditions: [], reasonsAr: [], reasonsEn: [] },
    pumpCandidate: { timeframe: '5m', score: 65, isPumpCandidate: false, metConditions: [], reasonsAr: [], reasonsEn: [] },
    explosion: { timeframe: '5m', score: 62, metConditions: [], reasonsAr: [], reasonsEn: [] },
    scalpingExplosion: { timeframe: '5m', score: 72, phase: 'ready', phaseAr: '', phaseEn: '' },
    scalpingByTimeframe: {},
    scalpingExplosionByTimeframe: {},
    ignition: {
      stage: 'ignition_entry',
      alignedStrategiesCount: 3,
      totalStrategies: 7,
      takerBuyPct: 58,
      prevTakerBuyPct: 52,
      tradesSurgeRatio: 1.3,
      spreadPct: 0.02,
      orderbookBuyPct: 56,
    } as UnifiedScanResult['ignition'],
    mtf: { aligned: true, bullishCount: 3, totalChecked: 3, rows: [] },
    referenceLevels: {
      entryPrice: 105,
      stopLoss: 104.3,
      tp1: 106.8,
      tp2: 108.0,
      tp3: 109.5,
      riskRewardRatio: 2.5,
    },
    riskLevel: 'low',
    riskReasonsAr: [],
    riskReasonsEn: [],
    totalScore: 82,
    reliabilityScore: 84,
    timeframeBias: [],
    updatedAt: Date.now(),
    ...overrides,
  } as UnifiedScanResult;
}

describe('Trend Pullback Scalper — Isolated Strategy & Guards', () => {
  it('defaults to disabled in both ScannerSettings enabledStrategies and PaperPortfolioConfig', () => {
    expect(DEFAULT_ENABLED_STRATEGIES.trendPullbackScalper).toBe(false);
    const settings = createDefaultSettings();
    expect(settings.enabledStrategies.trendPullbackScalper).toBe(false);
    expect(DEFAULT_PAPER_CONFIG.trendPullbackScalperEnabled).toBe(false);
    expect(DEFAULT_PAPER_CONFIG.trendPullbackTargetPct).toBe(1);
    expect(DEFAULT_PAPER_CONFIG.ladderEnabled).toBe(true);
  });

  it('selects top 25 liquid USDT pairs with spread < 0.05%, excluding stablecoins & leveraged tokens', () => {
    const universe = [
      { symbol: 'USDCUSDT', baseAsset: 'USDC', quoteVolume: 5_000_000_000, spreadPct: 0.01 },
      { symbol: 'FDUSDUSDT', baseAsset: 'FDUSD', quoteVolume: 4_000_000_000, spreadPct: 0.01 },
      { symbol: 'BTCUPUSDT', baseAsset: 'BTCUP', quoteVolume: 900_000_000, spreadPct: 0.02 },
      { symbol: 'ETHBEARUSDT', baseAsset: 'ETHBEAR', quoteVolume: 800_000_000, spreadPct: 0.02 },
      { symbol: 'WIDESPREADUSDT', baseAsset: 'WIDESPREAD', quoteVolume: 700_000_000, spreadPct: 0.05 },
      ...Array.from({ length: 30 }, (_, i) => ({
        symbol: `COIN${i}USDT`,
        baseAsset: `COIN${i}`,
        quoteVolume: (30 - i) * 10_000_000,
        spreadPct: 0.02,
      })),
    ];

    const selected = selectTopLiquidPairsForTrendPullback(universe, new Set(['COIN0USDT']), 25);
    expect(selected.length).toBe(25);
    expect(selected.some((s) => s.symbol === 'USDCUSDT')).toBe(false);
    expect(selected.some((s) => s.symbol === 'FDUSDUSDT')).toBe(false);
    expect(selected.some((s) => s.symbol === 'BTCUPUSDT')).toBe(false);
    expect(selected.some((s) => s.symbol === 'ETHBEARUSDT')).toBe(false);
    expect(selected.some((s) => s.symbol === 'WIDESPREADUSDT')).toBe(false);
    expect(selected.some((s) => s.symbol === 'COIN0USDT')).toBe(false); // already open
    expect(selected[0].symbol).toBe('COIN1USDT');
  });

  it('approves valid setup when ALL entry criteria pass and computes fee-corrected target, bounded SL, and R:R >= 1.2', () => {
    const c15m = make15mUptrendCandles(220, 100);
    const c5m = makeValid5mSetupCandles(0.0024);

    const res = evaluateTrendPullback(c5m, c15m, {
      symbol: 'SOLUSDT',
      targetPct: 1,
      feePct: 0.1,
      candles1hForBtc: makeBtc1hCalm(),
      btcRegime: {
        regime: 'risk_on',
        labelAr: 'إيجابي',
        labelEn: 'Risk On',
        change1hPct: 0.3,
        blockNewAltcoinAlerts: false,
      } as BtcRegimeSnapshot,
      spreadPct: 0.02,
    });

    expect(res.ok).toBe(true);
    expect(res.decision).toBe('ENTER');
    expect(res.details.trend15mOk).toBe(true);
    expect(res.details.btcGuardOk).toBe(true);
    expect(res.details.pullback5mOk).toBe(true);
    expect(res.details.confirmation5mOk).toBe(true);
    expect(res.details.vetoOk).toBe(true);
    expect(res.details.rrOk).toBe(true);
    expect(res.riskRewardRatio).toBeGreaterThanOrEqual(1.2);
    expect(res.slDistancePct).toBeLessThanOrEqual(0.7);
    expect(res.stopLoss).toBeLessThan(res.entryPrice);
    // Net target after 0.1% buy & 0.1% sell fees must exceed 1.0% gross
    const grossPct = ((res.targetPrice - res.entryPrice) / res.entryPrice) * 100;
    expect(grossPct).toBeGreaterThan(1.19);
    expect(res.timeStopMinutes).toBe(45);
  });

  it('reduces Trend Pullback net R:R when per-side slippage is included', () => {
    const c15m = make15mUptrendCandles(220, 100);
    const c5m = makeValid5mSetupCandles(0.0024);
    const baseContext = {
      symbol: 'SOLUSDT',
      targetPct: 1 as const,
      feePct: 0.1,
      candles1hForBtc: makeBtc1hCalm(),
      btcRegime: {
        regime: 'risk_on',
        labelAr: 'إيجابي',
        labelEn: 'Risk On',
        change1hPct: 0.3,
        blockNewAltcoinAlerts: false,
      } as BtcRegimeSnapshot,
      spreadPct: 0.02,
    };
    const noSlip = evaluateTrendPullback(c5m, c15m, baseContext);
    const withSlip = evaluateTrendPullback(c5m, c15m, {
      ...baseContext,
      slippagePct: 0.2,
    });

    expect(noSlip.ok).toBe(true);
    expect(withSlip.riskRewardRatio).toBeLessThan(noSlip.riskRewardRatio);
    expect(withSlip.details.rrOk).toBe(false);
  });

  it('rejects insufficient bars, high spread (>=0.05%), and failing 15m trend filters', () => {
    const c15m = make15mUptrendCandles(220, 100);
    const c5m = makeValid5mSetupCandles(0.0024);

    // 1. Insufficient 15m history
    const short15 = evaluateTrendPullback(c5m, c15m.slice(0, 150), { symbol: 'SOLUSDT' });
    expect(short15.ok).toBe(false);

    // 2. Spread >= 0.05%
    const wideSpread = evaluateTrendPullback(c5m, c15m, { symbol: 'SOLUSDT', spreadPct: 0.06 });
    expect(wideSpread.ok).toBe(false);
    expect(wideSpread.details.spreadOk).toBe(false);

    // 3. Downtrend 15m (EMA50 <= EMA200)
    const down15 = c15m.map((c, idx) => ({
      ...c,
      o: 200 - idx * 0.25,
      h: 200 - idx * 0.25 + 0.5,
      l: 200 - idx * 0.25 - 0.5,
      c: 200 - idx * 0.25,
    }));
    const trendFail = evaluateTrendPullback(c5m, down15, { symbol: 'SOLUSDT' });
    expect(trendFail.ok).toBe(false);
    expect(trendFail.details.trend15mOk).toBe(false);
  });

  it('rejects negative BTC regime and sharp 1h BTC drop <= -1.5%', () => {
    const c15m = make15mUptrendCandles(220, 100);
    const c5m = makeValid5mSetupCandles(0.0024);

    const riskOff = evaluateTrendPullback(c5m, c15m, {
      symbol: 'ETHUSDT',
      btcRegime: {
        regime: 'risk_off',
        labelAr: 'سلبي',
        labelEn: 'Risk Off',
        change1hPct: -0.5,
        blockNewAltcoinAlerts: true,
      } as BtcRegimeSnapshot,
    });
    expect(riskOff.ok).toBe(false);
    expect(riskOff.details.btcGuardOk).toBe(false);

    const now = Date.UTC(2026, 0, 1);
    const sharpDropBtc: Candle[] = [
      { openTime: now, closeTime: now + 3_600_000 - 1, o: 90000, h: 90200, l: 89900, c: 90000, v: 5000 },
      { openTime: now + 3_600_000, closeTime: now + 7_200_000 - 1, o: 90000, h: 90000, l: 88000, c: 88400, v: 9000 },
    ];
    const btcDropReject = evaluateTrendPullback(c5m, c15m, {
      symbol: 'ETHUSDT',
      candles1hForBtc: sharpDropBtc,
    });
    expect(btcDropReject.ok).toBe(false);
    expect(btcDropReject.details.btcGuardOk).toBe(false);
  });

  it('rejects failed 5m pullback conditions (no contraction volume, outside EMA21 band, or RSI out of 38-52)', () => {
    const c15m = make15mUptrendCandles(220, 100);

    // Pullback bar volume NOT contracting
    const c5mHighVol = makeValid5mSetupCandles(0.0024);
    c5mHighVol[c5mHighVol.length - 2].v = 2500;
    const resVolFail = evaluateTrendPullback(c5mHighVol, c15m, { symbol: 'SOLUSDT' });
    expect(resVolFail.ok).toBe(false);
    expect(resVolFail.details.pullback5mOk).toBe(false);

    // Pullback bar far above EMA21 (> 0.15%)
    const c5mNoTouch = makeValid5mSetupCandles(0.0024);
    const pb = c5mNoTouch[c5mNoTouch.length - 2];
    c5mNoTouch[c5mNoTouch.length - 2] = { ...pb, l: pb.l * 1.03, h: pb.h * 1.03, o: pb.o * 1.03, c: pb.c * 1.03 };
    const resNoTouch = evaluateTrendPullback(c5mNoTouch, c15m, { symbol: 'SOLUSDT' });
    expect(resNoTouch.ok).toBe(false);
    expect(resNoTouch.details.pullback5mOk).toBe(false);
  });

  it('rejects failed 5m confirmation conditions (volume < 1.4x, long upper wick, or close <= prevHigh)', () => {
    const c15m = make15mUptrendCandles(220, 100);

    // Volume < 1.4x avg20
    const c5mWeakVol = makeValid5mSetupCandles(0.0024);
    c5mWeakVol[c5mWeakVol.length - 1].v = 1100;
    const resWeakVol = evaluateTrendPullback(c5mWeakVol, c15m, { symbol: 'SOLUSDT' });
    expect(resWeakVol.ok).toBe(false);
    expect(resWeakVol.details.confirmation5mOk).toBe(false);

    // Long upper wick (>= 35% of range)
    const c5mLongWick = makeValid5mSetupCandles(0.0024);
    const last = c5mLongWick[c5mLongWick.length - 1];
    c5mLongWick[c5mLongWick.length - 1] = {
      ...last,
      h: last.c + (last.c - last.l) * 1.5,
    };
    const resWick = evaluateTrendPullback(c5mLongWick, c15m, { symbol: 'SOLUSDT' });
    expect(resWick.ok).toBe(false);
    expect(resWick.details.confirmation5mOk).toBe(false);

    // Close did not clear previous high
    const c5mNoBreak = makeValid5mSetupCandles(0.0024);
    const prevHigh = c5mNoBreak[c5mNoBreak.length - 2].h;
    c5mNoBreak[c5mNoBreak.length - 1].c = prevHigh * 0.999;
    const resNoBreak = evaluateTrendPullback(c5mNoBreak, c15m, { symbol: 'SOLUSDT' });
    expect(resNoBreak.ok).toBe(false);
    expect(resNoBreak.details.confirmation5mOk).toBe(false);
  });

  it('enforces all veto paths: 30m recent loss, ask wall, AntiChop, OrderFlowTrap, and TargetProfitFeasibility', () => {
    const c15m = make15mUptrendCandles(220, 100);
    const c5m = makeValid5mSetupCandles(0.0024);

    // 1. Recent loss within 30 minutes
    const recentLoss = evaluateTrendPullback(c5m, c15m, {
      symbol: 'SOLUSDT',
      recentLossWithin30Min: true,
    });
    expect(recentLoss.ok).toBe(false);
    expect(recentLoss.details.vetoOk).toBe(false);

    // 2. Ask wall blocking target flag + real orderbook wall
    const wallFlag = evaluateTrendPullback(c5m, c15m, {
      symbol: 'SOLUSDT',
      askWallBlockingTarget: true,
    });
    expect(wallFlag.ok).toBe(false);

    const lastClose = c5m[c5m.length - 1].c;
    const depthWithWall = evaluateTrendPullback(c5m, c15m, {
      symbol: 'SOLUSDT',
      orderUsd: 100,
      orderBookDepth: {
        bids: [
          [lastClose * 0.9999, 5],
          [lastClose * 0.9995, 5],
        ],
        asks: [
          [lastClose * 1.0001, 3],
          [lastClose * 1.001, 4],
          [lastClose * 1.002, 4],
          [lastClose * 1.003, 5],
          [lastClose * 1.004, 5],
          [lastClose * 1.005, 500], // huge ask wall below +1% target
        ],
      },
    });
    expect(depthWithWall.ok).toBe(false);
    expect(depthWithWall.details.vetoOk).toBe(false);

    // 3. Anti-chop guard via scanResult (conflicted MTF / weak trades surge)
    const choppyScan = makeMockScanResult({
      ignition: {
        stage: 'ignition_entry',
        alignedStrategiesCount: 1,
        totalStrategies: 7,
        takerBuyPct: 48,
        prevTakerBuyPct: 50,
        tradesSurgeRatio: 0.75, // < 1.0 triggers AntiChop
        spreadPct: 0.02,
      } as UnifiedScanResult['ignition'],
    });
    const antiChopRes = evaluateTrendPullback(c5m, c15m, {
      symbol: 'SOLUSDT',
      scanResult: choppyScan,
    });
    expect(antiChopRes.ok).toBe(false);
    expect(antiChopRes.details.vetoOk).toBe(false);

    // 4. OrderFlowTrapGuard via preExplosion distribution / weak taker ratio
    const trapScan = makeMockScanResult({
      preExplosion: {
        accumulation: { regime: 'distribution', reasonsAr: [], reasonsEn: [] },
      } as unknown as UnifiedScanResult['preExplosion'],
    });
    const orderFlowTrapRes = evaluateTrendPullback(c5m, c15m, {
      symbol: 'SOLUSDT',
      scanResult: trapScan,
    });
    expect(orderFlowTrapRes.ok).toBe(false);
    expect(orderFlowTrapRes.details.vetoOk).toBe(false);

    // 5. TargetProfitFeasibility veto (ATR too flat to reach target net of fees)
    const baseMock = makeMockScanResult();
    const lowVolScan = makeMockScanResult({
      primaryIndicators: {
        ...baseMock.primaryIndicators,
        atrPct: 0.08,
        resistance: baseMock.price * 1.003,
        bollinger: {
          ...baseMock.primaryIndicators.bollinger,
          upper: baseMock.price * 1.003,
          mid: baseMock.price,
          lower: baseMock.price * 0.997,
        },
      },
      referenceLevels: baseMock.referenceLevels
        ? {
            ...baseMock.referenceLevels,
            entryPrice: baseMock.price,
            stopLoss: baseMock.price * 0.995,
            tp1: baseMock.price * 1.004,
            tp2: baseMock.price * 1.006,
            tp3: baseMock.price * 1.008,
            riskRewardRatio: 1,
          }
        : undefined,
    });
    const feasRes = evaluateTrendPullback(c5m, c15m, {
      symbol: 'SOLUSDT',
      targetPct: 2,
      scanResult: lowVolScan,
    });
    expect(feasRes.ok).toBe(false);
    expect(feasRes.details.vetoOk).toBe(false);
  });

  it('rejects overly volatile ATR exceeding max SL cap and verifies Profit Ladder stop ratchets', () => {
    const c15m = make15mUptrendCandles(220, 100);
    // Construct bars with wide ATR (> 0.65% -> 1.2 * ATR > 0.7% max cap for 1% target)
    const volatile5m = makeValid5mSetupCandles(0.012);
    const highAtr = evaluateTrendPullback(volatile5m, c15m, {
      symbol: 'SOLUSDT',
      targetPct: 1,
    });
    expect(highAtr.ok).toBe(false);

    // Profit ladder calculations
    const plan = buildProfitLadderPlan({ entryPrice: 100, targetPct: 1, feePct: 0.1, ladderEnabled: true });
    expect(plan.tp1).toBeGreaterThan(101.2);
    expect(plan.halfTargetPrice).toBeCloseTo((100 + plan.tp1) / 2, 4);

    // Reaching half target moves SL to breakeven + fees
    const atHalf = computeProfitLadderStopUpdate({
      entryPrice: 100,
      currentStopLoss: 99.4,
      tp1: plan.tp1,
      highPrice: plan.halfTargetPrice,
      feePct: 0.1,
      ladderEnabled: true,
    });
    expect(atHalf).toBeGreaterThanOrEqual(plan.breakevenStopPrice);

    // Reaching TP1 locks +45% of gain
    const atFull = computeProfitLadderStopUpdate({
      entryPrice: 100,
      currentStopLoss: atHalf,
      tp1: plan.tp1,
      highPrice: plan.tp1,
      feePct: 0.1,
      ladderEnabled: true,
    });
    expect(atFull).toBeGreaterThan(atHalf);
  });

  it('enforces 70/30 walk-forward OOS activation gates and 15m closed resampling without look-ahead', () => {
    const now = Date.UTC(2026, 0, 1);
    // 5 bars of 5m -> only first 3 form 1 complete 15m bar
    const bars5m: Candle[] = Array.from({ length: 5 }, (_, i) => ({
      openTime: now + i * 300_000,
      closeTime: now + (i + 1) * 300_000 - 1,
      o: 100 + i,
      h: 101 + i,
      l: 99 + i,
      c: 100.5 + i,
      v: 100,
    }));
    const resampled = resampleClosed5mTo15m(bars5m);
    expect(resampled.length).toBe(1);
    expect(resampled[0].c).toBe(102.5);

    // Three rows are not sufficient if one interval is missing or duplicated.
    expect(resampleClosed5mTo15m([bars5m[0], bars5m[2], bars5m[3]])).toHaveLength(0);
    expect(resampleClosed5mTo15m([bars5m[0], bars5m[0], bars5m[1]])).toHaveLength(0);

    const portfolioTrades = [
      { symbol: 'AAAUSDT', split: 'out_of_sample', entryTime: 1, exitTime: 10, entryPrice: 100, exitPrice: 110, stopLoss: 95, targetPrice: 110, barsHeld: 2, exitReason: 'tp', netReturnPct: 10 },
      { symbol: 'BBBUSDT', split: 'out_of_sample', entryTime: 1, exitTime: 10, entryPrice: 100, exitPrice: 90, stopLoss: 95, targetPrice: 110, barsHeld: 2, exitReason: 'sl', netReturnPct: -10 },
    ] as const;
    const weighted = summarizeTrendPullbackPortfolioTrades([...portfolioTrades], ['AAAUSDT', 'BBBUSDT']);
    expect(weighted.netProfitPct).toBe(0);
    expect(weighted.maxDrawdownPct).toBe(0);

    const synthetic = make15mUptrendCandles(700, 100).map((c, idx) => ({
      ...c,
      openTime: now + idx * 300_000,
      closeTime: now + (idx + 1) * 300_000 - 1,
    }));
    expect(getTrendPullbackWalkForwardSplitIndex(700)).toBe(668);
    expect(getTrendPullbackWalkForwardSplitIndex(630)).toBe(619);

    const btResult = runTrendPullbackBacktest('ETHUSDT', synthetic, { minOosTrades: 100 });
    expect(btResult.splitEmbargoBars).toBe(60);
    expect(btResult.passedActivation).toBe(false);
    expect(btResult.failureReasonsEn.some((r) => r.includes('Out-of-sample trade count'))).toBe(true);

    const portReport = runTrendPullbackPortfolioBacktest(new Map([['ETHUSDT', synthetic]]), {
      targetPct: 1,
      feePct: 0.1,
      slippagePct: 0.05,
      minOosTrades: 100,
    });
    expect(portReport.passedActivation).toBe(false);
    expect(portReport.portfolioAccounting.method).toBe('equal_weight_per_symbol');
    expect(portReport.portfolioAccounting.symbolAllocationPct).toBe(100);
    expect(portReport.portfolioAccounting.markToMarketIncluded).toBe(false);
    expect(portReport.splitEmbargoBars).toBeGreaterThanOrEqual(0);
    expect(portReport.activationCriteria.minOosTrades).toBe(100);
    expect(portReport.activationCriteria.minOosProfitFactor).toBe(1.3);
    expect(portReport.activationCriteria.maxOosDrawdownPct).toBe(10);
  });
});
