import { beforeEach, describe, expect, it } from 'vitest';
import {
  createInitialPaperPortfolio,
  evaluatePaperPortfolioTick,
  openPaperPosition,
} from '../src/engine/paperTrading.ts';
import { extractTopStrategyOpportunities } from '../src/engine/scalpingAuto.ts';
import { scannerRunner } from '../server/scannerRunner.ts';
import { platformStore } from '../server/platformStore.ts';
import type { PaperTradePosition, UnifiedScanResult } from '../src/engine/types.ts';

function makeMockScanResult(
  symbol: string,
  overrides: Record<string, unknown> = {}
): UnifiedScanResult {
  const price = typeof overrides.price === 'number' && overrides.price > 0 ? overrides.price : 100;
  const base = {
    symbol,
    baseAsset: symbol.replace(/USDT$/, ''),
    price,
    priceChangePercent: 3.5,
    quoteVolume: 25_000_000,
    totalScore: 82,
    reliabilityScore: 85,
    riskLevel: 'medium',
    gradeEn: 'Strong',
    primaryIndicators: { volumeRatio20: 2.2, rsi: 58 },
    referenceLevels: {
      entryPrice: price,
      stopLoss: Number((price * 0.98).toFixed(6)),
      tp1: Number((price * 1.04).toFixed(6)),
      tp2: Number((price * 1.07).toFixed(6)),
      tp3: Number((price * 1.11).toFixed(6)),
      riskRewardRatio: 2.0,
    },
    preExplosion: {
      preExplosionScore: 80,
      dataQuality: 'complete',
      closedCandlesOnly: true,
      mtfMatrix: { hasConflict: false, alignmentScore: 78 },
      lifecycle: {
        transitionReasonAr: 'تراكم إيجابي',
        transitionReasonEn: 'Pre-breakout accumulation',
      },
    },
    preBreakout: { timeframe: '15m', score: 78, reasonsAr: ['انضغاط'], reasonsEn: ['Compression'] },
    breakout: {
      timeframe: '15m',
      score: 82,
      phase: 'confirmed_breakout',
      phaseAr: 'اختراق مؤكد',
      phaseEn: 'Confirmed Breakout',
      reasonsAr: ['اختراق مقاومة'],
      reasonsEn: ['Resistance breakout'],
    },
    momentum: {
      timeframe: '1h',
      score: 80,
      phase: 'rising',
      phaseAr: 'صاعد',
      phaseEn: 'Rising',
      reasonsAr: ['زخم إيجابي'],
      reasonsEn: ['Positive momentum'],
    },
    scalping: {
      timeframe: '5m',
      score: 86,
      metConditions: Array(6).fill({}),
      reasonsAr: ['توافق سكالبينغ'],
      reasonsEn: ['Scalping confluence'],
    },
    scalpingExplosion: {
      timeframe: '5m',
      score: 84,
      phase: 'exploding_now',
      phaseAr: 'انفجار حالي',
      phaseEn: 'Exploding now',
      reasonsAr: ['قفزة سيولة'],
      reasonsEn: ['Volume spike'],
    },
    earlyDetection: {
      timeframe: '1h',
      score: 72,
      classification: 'Accumulation',
      reasonsAr: ['تجميع هادئ'],
      reasonsEn: ['Quiet accumulation'],
    },
    ignition: {
      stage: 'ignition_entry',
      alignedStrategiesCount: 4,
      totalStrategies: 7,
      takerBuyPct: 58,
      prevTakerBuyPct: 52,
      tradesSurgeRatio: 1.9,
      spreadPct: 0.05,
      orderbookBuyPct: 56,
    },
    mtf: { aligned: true },
    scalpingByTimeframe: {
      '5m': { timeframe: '5m', score: 86, metConditions: Array(6).fill({}) },
    },
    scalpingExplosionByTimeframe: {
      '5m': {
        timeframe: '5m',
        score: 84,
        phase: 'exploding_now',
        volumeSurgeRatio: 1.8,
        impulseAtrMultiple: 1.1,
        rsi: 61,
        macdHistogram: 0.35,
        brokeMicroResistance: true,
        brokeUpperBand: true,
      },
    },
  };
  return { ...base, ...overrides } as unknown as UnifiedScanResult;
}

describe('Intelligent Rotation (التدوير الذكي للعملات) Suite', () => {
  beforeEach(() => {
    // Reset paper portfolio with default clean state
    const cleanPortfolio = createInitialPaperPortfolio({
      intelligentRotationEnabled: true,
      autoTradingEnabled: true,
      targetProfitPct: 3.5,
      minEntryScore: 72,
      positionSizeUsd: 100,
      executionMode: 'paper',
    });
    platformStore.savePaperPortfolio(cleanPortfolio);
    // Clear scanner results & duplicate tracking flag
    (scannerRunner as unknown as { results: UnifiedScanResult[] }).results = [];
    (scannerRunner as unknown as { lastIntelligentRotationClosedId: string | null }).lastIntelligentRotationClosedId = null;
  });

  describe('Requirement 2: Profit-Target Detection', () => {
    it('executes 100% full profit harvest when intelligentRotationEnabled is true upon reaching TP1', () => {
      const portfolio = createInitialPaperPortfolio({
        intelligentRotationEnabled: true,
      });

      const opened = openPaperPosition(portfolio, {
        symbol: 'NEARUSDT',
        timeframe: '5m',
        stageAtEntry: 'MANUAL ENTRY',
        scoreAtEntry: 85,
        entryPrice: 5.0,
        stopLoss: 4.8,
        tp1: 5.2, // +4%
        tp2: 5.4,
        tp3: 5.6,
        nowMs: 1_710_000_000_000,
      });
      expect(opened.ok).toBe(true);
      expect(opened.position?.remainingQty).toBeGreaterThan(0);

      // Price reaches TP1 (5.22 >= 5.20)
      const tick = evaluatePaperPortfolioTick(
        opened.portfolio,
        new Map([['NEARUSDT', 5.22]]),
        1_710_000_010_000
      );

      expect(tick.changed).toBe(true);
      const closed = tick.portfolio.positions[0];
      expect(closed.status).toBe('closed_tp3');
      expect(closed.remainingQty).toBe(0);
      expect(closed.realizedPnlUsd).toBeGreaterThan(0);
      expect(closed.tp1Hit).toBe(true);
      expect(closed.closedAt).toBe(1_710_000_010_000);
      expect(tick.portfolio.cashBalanceUsd).toBeGreaterThan(opened.portfolio.cashBalanceUsd);
    });

    it('does NOT execute 100% full harvest when intelligentRotationEnabled is false on manual trade', () => {
      const portfolio = createInitialPaperPortfolio({
        intelligentRotationEnabled: false,
      });

      const opened = openPaperPosition(portfolio, {
        symbol: 'NEARUSDT',
        timeframe: '5m',
        stageAtEntry: 'MANUAL ENTRY',
        scoreAtEntry: 85,
        entryPrice: 5.0,
        stopLoss: 4.8,
        tp1: 5.2,
        tp2: 5.4,
        tp3: 5.6,
        nowMs: 1_710_000_000_000,
      });

      const tick = evaluatePaperPortfolioTick(
        opened.portfolio,
        new Map([['NEARUSDT', 5.22]]),
        1_710_000_010_000
      );

      const partialPos = tick.portfolio.positions[0];
      // Manual non-rotation trade only executes partial TP1 (40%) and moves SL to breakeven
      expect(partialPos.status).toBe('tp1_partial');
      expect(partialPos.remainingQty).toBeGreaterThan(0);
      expect(partialPos.tp1Hit).toBe(true);
      expect(partialPos.closedAt).toBeUndefined();
    });
  });

  describe('Requirements 1 & 3: Candidate Selection from Opportunity Intelligence', () => {
    it('evaluates and picks the highest-scoring eligible candidate from Opportunity Intelligence', () => {
      const candA = makeMockScanResult('AVAXUSDT', {
        totalScore: 84,
        reliabilityScore: 86,
        price: 30,
        quoteVolume: 35_000_000,
        ignition: {
          stage: 'ignition_entry',
          alignedStrategiesCount: 4,
          spreadPct: 0.04,
          takerBuyPct: 57,
        },
      });

      const candB = makeMockScanResult('LINKUSDT', {
        totalScore: 92,
        reliabilityScore: 93,
        price: 18,
        quoteVolume: 45_000_000,
        ignition: {
          stage: 'ignition_entry',
          alignedStrategiesCount: 5,
          spreadPct: 0.03,
          takerBuyPct: 62,
        },
      });

      const candC = makeMockScanResult('DOTUSDT', {
        totalScore: 76,
        reliabilityScore: 78,
        price: 7,
        quoteVolume: 12_000_000,
        ignition: {
          stage: 'ignition_entry',
          alignedStrategiesCount: 3,
          spreadPct: 0.06,
          takerBuyPct: 53,
        },
      });

      const opportunities = extractTopStrategyOpportunities([candA, candB, candC], {
        mode: 'smart_confluence',
        minScore: 72,
        openSymbols: new Set(['BTCUSDT']),
      });

      expect(opportunities.length).toBeGreaterThan(0);
      expect(opportunities[0].symbol).toBe('LINKUSDT');
      expect(opportunities[0].compositeScore).toBeGreaterThanOrEqual(80);
      expect(opportunities[0].eligibilityState).toBe('ready');
    });

    it('rotates to the best candidate and adds rotation log upon profit target', () => {
      const bestCand = makeMockScanResult('SOLUSDT', {
        totalScore: 90,
        reliabilityScore: 91,
        price: 150,
        quoteVolume: 80_000_000,
        referenceLevels: {
          entryPrice: 150,
          stopLoss: 147,
          tp1: 156,
          tp2: 160,
          tp3: 165,
          riskRewardRatio: 2.0,
        },
      });

      (scannerRunner as unknown as { results: UnifiedScanResult[] }).results = [bestCand];

      const closedPosition: PaperTradePosition = {
        id: 'paper-ETHUSDT-1710000000',
        symbol: 'ETHUSDT',
        baseAsset: 'ETH',
        timeframe: '5m',
        stageAtEntry: 'AUTO:SCALPING 5m',
        scoreAtEntry: 84,
        entryPrice: 3000,
        initialQty: 0.033,
        remainingQty: 0,
        initialNotionalUsd: 100,
        stopLoss: 2940,
        currentStopLoss: 2940,
        tp1: 3060,
        tp2: 3100,
        tp3: 3150,
        tp1Hit: true,
        tp2Hit: true,
        tp3Hit: true,
        currentPrice: 3062,
        realizedPnlUsd: 2.04,
        unrealizedPnlUsd: 0,
        netPnlUsd: 2.04,
        netPnlPct: 2.04,
        feesPaidUsd: 0.2,
        status: 'closed_tp3',
        executionMode: 'paper',
        orderType: 'MARKET',
        openedAt: 1_710_000_000_000,
        closedAt: 1_710_000_060_000,
        updatedAt: 1_710_000_060_000,
      };

      const rotationResult = scannerRunner.maybePerformIntelligentRotation(closedPosition);

      expect(rotationResult.rotated).toBe(true);
      expect(rotationResult.newAsset).toBe('SOLUSDT');

      // Verify rotation log was created
      const updatedPortfolio = platformStore.getPaperPortfolio();
      expect(updatedPortfolio.rotationLogs).toBeDefined();
      expect(updatedPortfolio.rotationLogs?.length).toBeGreaterThan(0);

      const latestLog = updatedPortfolio.rotationLogs![0];
      expect(latestLog.previousAsset).toBe('ETHUSDT');
      expect(latestLog.newAsset).toBe('SOLUSDT');
      expect(latestLog.status).toBe('rotated');
      expect(latestLog.candidateScore).toBeGreaterThanOrEqual(85);
      expect(latestLog.selectionReason).toBeDefined();
      expect(latestLog.profitTargetPct).toBe(3.5);

      // Verify the new position is active in portfolio
      const openPositions = updatedPortfolio.positions.filter((p) => p.status === 'open');
      expect(openPositions.some((p) => p.symbol === 'SOLUSDT')).toBe(true);
    });
  });

  describe('Requirements 3 & 5: Failed Validation & No Candidate Cases', () => {
    it('rejects candidates with excessive spread or low liquidity and remains in cash', () => {
      // High spread candidate (>0.25%)
      const wideSpreadCand = makeMockScanResult('ILLIQUSDT', {
        totalScore: 92,
        quoteVolume: 800_000, // < 1M min liquidity
        ignition: {
          stage: 'ignition_entry',
          alignedStrategiesCount: 4,
          spreadPct: 0.35, // > 0.25% spread threshold
          takerBuyPct: 60,
        },
      });

      (scannerRunner as unknown as { results: UnifiedScanResult[] }).results = [wideSpreadCand];

      const closedPosition: PaperTradePosition = {
        id: 'paper-BNBUSDT-1710000000',
        symbol: 'BNBUSDT',
        baseAsset: 'BNB',
        timeframe: '5m',
        stageAtEntry: 'AUTO:SCALPING 5m',
        scoreAtEntry: 82,
        entryPrice: 500,
        initialQty: 0.2,
        remainingQty: 0,
        initialNotionalUsd: 100,
        stopLoss: 490,
        currentStopLoss: 490,
        tp1: 512,
        tp2: 520,
        tp3: 530,
        tp1Hit: true,
        tp2Hit: true,
        tp3Hit: true,
        currentPrice: 513,
        realizedPnlUsd: 2.4,
        unrealizedPnlUsd: 0,
        netPnlUsd: 2.4,
        netPnlPct: 2.4,
        feesPaidUsd: 0.2,
        status: 'closed_tp3',
        executionMode: 'paper',
        orderType: 'MARKET',
        openedAt: 1_710_000_000_000,
        closedAt: 1_710_000_060_000,
        updatedAt: 1_710_000_060_000,
      };

      const result = scannerRunner.maybePerformIntelligentRotation(closedPosition);

      expect(result.rotated).toBe(false);
      expect(result.newAsset).toBeNull();
      expect(result.reason).toContain('No eligible candidate passed validation');

      // Verify rotation log explains waiting for valid opportunity
      const portfolio = platformStore.getPaperPortfolio();
      const latestLog = portfolio.rotationLogs![0];
      expect(latestLog.previousAsset).toBe('BNBUSDT');
      expect(latestLog.newAsset).toBeNull();
      expect(latestLog.status).toBe('waiting_valid_opportunity');
      expect(latestLog.candidateScore).toBeNull();
      expect(latestLog.selectionReason).toContain('remaining in cash');
    });

    it('remains in cash when scanner results are completely empty', () => {
      (scannerRunner as unknown as { results: UnifiedScanResult[] }).results = [];

      const closedPosition: PaperTradePosition = {
        id: 'paper-ADAUSDT-1710000000',
        symbol: 'ADAUSDT',
        baseAsset: 'ADA',
        timeframe: '5m',
        stageAtEntry: 'AUTO:SCALPING 5m',
        scoreAtEntry: 80,
        entryPrice: 0.5,
        initialQty: 200,
        remainingQty: 0,
        initialNotionalUsd: 100,
        stopLoss: 0.48,
        currentStopLoss: 0.48,
        tp1: 0.52,
        tp2: 0.54,
        tp3: 0.56,
        tp1Hit: true,
        tp2Hit: true,
        tp3Hit: true,
        currentPrice: 0.521,
        realizedPnlUsd: 4.2,
        unrealizedPnlUsd: 0,
        netPnlUsd: 4.2,
        netPnlPct: 4.2,
        feesPaidUsd: 0.2,
        status: 'closed_tp3',
        executionMode: 'paper',
        orderType: 'MARKET',
        openedAt: 1_710_000_000_000,
        closedAt: 1_710_000_060_000,
        updatedAt: 1_710_000_060_000,
      };

      const result = scannerRunner.maybePerformIntelligentRotation(closedPosition);

      expect(result.rotated).toBe(false);
      expect(result.newAsset).toBeNull();

      const portfolio = platformStore.getPaperPortfolio();
      expect(portfolio.rotationLogs![0].status).toBe('waiting_valid_opportunity');
    });
  });

  describe('Requirement 6: Duplicate Rotation & Race Condition Prevention', () => {
    it('prevents duplicate rotation when called multiple times on the same closed position', () => {
      const cand = makeMockScanResult('XRPUSDT', {
        totalScore: 88,
        price: 0.6,
      });
      (scannerRunner as unknown as { results: UnifiedScanResult[] }).results = [cand];

      const closedPosition: PaperTradePosition = {
        id: 'paper-DUPCHECK-1710000000',
        symbol: 'DOGEUSDT',
        baseAsset: 'DOGE',
        timeframe: '5m',
        stageAtEntry: 'AUTO:SCALPING 5m',
        scoreAtEntry: 84,
        entryPrice: 0.1,
        initialQty: 1000,
        remainingQty: 0,
        initialNotionalUsd: 100,
        stopLoss: 0.096,
        currentStopLoss: 0.096,
        tp1: 0.104,
        tp2: 0.108,
        tp3: 0.112,
        tp1Hit: true,
        tp2Hit: true,
        tp3Hit: true,
        currentPrice: 0.1045,
        realizedPnlUsd: 4.5,
        unrealizedPnlUsd: 0,
        netPnlUsd: 4.5,
        netPnlPct: 4.5,
        feesPaidUsd: 0.2,
        status: 'closed_tp3',
        executionMode: 'paper',
        orderType: 'MARKET',
        openedAt: 1_710_000_000_000,
        closedAt: 1_710_000_060_000,
        updatedAt: 1_710_000_060_000,
      };

      // First call should rotate
      const firstCall = scannerRunner.maybePerformIntelligentRotation(closedPosition);
      expect(firstCall.rotated).toBe(true);

      // Second immediate call with the same closed position ID must be blocked
      const secondCall = scannerRunner.maybePerformIntelligentRotation(closedPosition);
      expect(secondCall.rotated).toBe(false);
      expect(secondCall.reason).toContain('Rotation already performed for this closed position');
    });
  });

  describe('Requirements 7 & 10: Live Trading Isolation & Non-Profit Guards', () => {
    it('strictly refuses rotation when portfolio is configured in live_binance executionMode', () => {
      const livePortfolio = createInitialPaperPortfolio({
        intelligentRotationEnabled: true,
        executionMode: 'live_binance',
      });
      platformStore.savePaperPortfolio(livePortfolio);

      const closedPosition: PaperTradePosition = {
        id: 'paper-LIVEGUARD-1710000000',
        symbol: 'SOLUSDT',
        baseAsset: 'SOL',
        timeframe: '5m',
        stageAtEntry: 'AUTO:SCALPING 5m',
        scoreAtEntry: 85,
        entryPrice: 100,
        initialQty: 1,
        remainingQty: 0,
        initialNotionalUsd: 100,
        stopLoss: 96,
        currentStopLoss: 96,
        tp1: 104,
        tp2: 108,
        tp3: 112,
        tp1Hit: true,
        tp2Hit: true,
        tp3Hit: true,
        currentPrice: 104.2,
        realizedPnlUsd: 4.2,
        unrealizedPnlUsd: 0,
        netPnlUsd: 4.2,
        netPnlPct: 4.2,
        feesPaidUsd: 0.2,
        status: 'closed_tp3',
        executionMode: 'live_binance',
        orderType: 'MARKET',
        openedAt: 1_710_000_000_000,
        closedAt: 1_710_000_060_000,
        updatedAt: 1_710_000_060_000,
      };

      const result = scannerRunner.maybePerformIntelligentRotation(closedPosition);
      expect(result.rotated).toBe(false);
      expect(result.reason).toContain('Intelligent Rotation operates in Paper simulation only');
    });

    it('does NOT rotate when position closed at a loss (stop loss)', () => {
      const closedAtLoss: PaperTradePosition = {
        id: 'paper-SL-1710000000',
        symbol: 'AVAXUSDT',
        baseAsset: 'AVAX',
        timeframe: '5m',
        stageAtEntry: 'AUTO:SCALPING 5m',
        scoreAtEntry: 82,
        entryPrice: 40,
        initialQty: 2.5,
        remainingQty: 0,
        initialNotionalUsd: 100,
        stopLoss: 38.5,
        currentStopLoss: 38.5,
        tp1: 42,
        tp2: 44,
        tp3: 46,
        tp1Hit: false,
        tp2Hit: false,
        tp3Hit: false,
        currentPrice: 38.4,
        realizedPnlUsd: -3.75,
        unrealizedPnlUsd: 0,
        netPnlUsd: -3.75,
        netPnlPct: -3.75,
        feesPaidUsd: 0.2,
        status: 'closed_sl',
        executionMode: 'paper',
        orderType: 'MARKET',
        openedAt: 1_710_000_000_000,
        closedAt: 1_710_000_060_000,
        updatedAt: 1_710_000_060_000,
      };

      const result = scannerRunner.maybePerformIntelligentRotation(closedAtLoss);
      expect(result.rotated).toBe(false);
      expect(result.reason).toContain('Position did not exit at profit target');
    });

    it('does NOT rotate when intelligentRotationEnabled is false', () => {
      const disabledPortfolio = createInitialPaperPortfolio({
        intelligentRotationEnabled: false,
      });
      platformStore.savePaperPortfolio(disabledPortfolio);

      const profitableClosed: PaperTradePosition = {
        id: 'paper-DISABLED-1710000000',
        symbol: 'ETHUSDT',
        baseAsset: 'ETH',
        timeframe: '5m',
        stageAtEntry: 'AUTO:SCALPING 5m',
        scoreAtEntry: 85,
        entryPrice: 3000,
        initialQty: 0.033,
        remainingQty: 0,
        initialNotionalUsd: 100,
        stopLoss: 2940,
        currentStopLoss: 2940,
        tp1: 3060,
        tp2: 3100,
        tp3: 3150,
        tp1Hit: true,
        tp2Hit: true,
        tp3Hit: true,
        currentPrice: 3065,
        realizedPnlUsd: 2.1,
        unrealizedPnlUsd: 0,
        netPnlUsd: 2.1,
        netPnlPct: 2.1,
        feesPaidUsd: 0.2,
        status: 'closed_tp3',
        executionMode: 'paper',
        orderType: 'MARKET',
        openedAt: 1_710_000_000_000,
        closedAt: 1_710_000_060_000,
        updatedAt: 1_710_000_060_000,
      };

      const result = scannerRunner.maybePerformIntelligentRotation(profitableClosed);
      expect(result.rotated).toBe(false);
      expect(result.reason).toContain('Intelligent Rotation is disabled');
    });
  });
});
