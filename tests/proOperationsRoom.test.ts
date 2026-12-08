import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRO_OPERATIONS_CONFIG,
  DEFAULT_TELEGRAM_FORMAT,
  normalizeScannerSettings,
} from '../src/engine/defaultSettings.ts';
import type { ProInsightsSnapshot, ProOpportunityInsight } from '../src/engine/proInsights.ts';
import {
  detectProNotificationEvents,
  isWithinQuietHours,
  mergeNotificationHistory,
  shouldDeliverPopupNotification,
  type ProNotificationEvent,
} from '../src/engine/proNotifications.ts';
import type { AlertLogEntry, ConnectionDiagnostics, ProOperationsAlertCategory } from '../src/engine/types.ts';
import {
  ALERT_CATEGORY_TOKENS,
  ELITE_OPERATIONS_PALETTE,
  GRADE_OPERATIONS_TOKENS,
} from '../src/pro/styles/operationsTokens.ts';
import {
  formatTelegramAlertText,
  formatTelegramCaptionHtml,
  type TelegramAlertPayload,
} from '../server/telegramService.ts';

function makeInsight(
  symbol: string,
  overrides: Partial<ProOpportunityInsight> = {}
): ProOpportunityInsight {
  const baseAsset = symbol.replace(/USDT$/, '');
  return {
    symbol,
    baseAsset,
    grade: 'C',
    gradeLabelAr: 'مبكر',
    gradeLabelEn: 'Early',
    compositeScore: 68,
    reliabilityScore: 72,
    preExplosionScore: 65,
    primaryTimeframe: '15m',
    price: 12.5,
    priceChangePercent: 3.4,
    quoteVolume: 22_000_000,
    liquidityQualified: true,
    spreadPct: 0.04,
    spreadAcceptable: true,
    unusualVolume: false,
    volumeRatio20: 1.8,
    takerBuyPct: 58,
    rsi: 59,
    alignedStrategies: [],
    conflictingStrategies: [],
    pausedOrDisabledCount: 0,
    testingVotesCount: 0,
    strategyVotes: [],
    btcContext: {
      regime: 'risk_on',
      labelAr: 'داعم',
      labelEn: 'Risk-On',
      trend5m: 'bullish',
      trend15m: 'bullish',
      trend1h: 'bullish',
      change5mPct: 0.15,
      change15mPct: 0.35,
      change1hPct: 0.7,
      blocksNewEntries: false,
    },
    watchZone: { low: 12.35, high: 12.55 },
    levels: {
      entry: 12.5,
      sl: 12.1,
      tp1: 12.9,
      tp2: 13.3,
      tp3: 13.8,
      rr: 2.0,
    },
    paperEligible: true,
    lifecycleStageEn: 'Accumulation',
    lifecycleStageAr: 'تجميع',
    reasonsAr: ['تجميع سيولة متدرج'],
    reasonsEn: ['Gradual liquidity accumulation'],
    rejectionReasonsAr: [],
    rejectionReasonsEn: [],
    warningsAr: [],
    warningsEn: [],
    missingDataFields: [],
    educationalNoteAr: 'متابعة التأكيد عند الإغلاق',
    educationalNoteEn: 'Monitor candle close confirmation',
    dataSource: 'LIVE MARKET DATA',
    evaluatedAt: 1_750_000_000_000,
    isStale: false,
    binanceUrl: `https://www.binance.com/en/trade/${baseAsset}_USDT?type=spot`,
    ...overrides,
  };
}

function makeSnapshot(items: ProOpportunityInsight[], isStale = false): ProInsightsSnapshot {
  const gradeCounts = { A: 0, B: 0, C: 0, REJECT: 0 };
  for (const item of items) gradeCounts[item.grade] += 1;
  return {
    generatedAt: 1_750_000_000_000,
    lastScanUpdatedAt: 1_750_000_000_000,
    totalAnalyzed: items.length,
    liquidityQualifiedCount: items.filter((i) => i.liquidityQualified).length,
    unusualVolumeCount: items.filter((i) => i.unusualVolume).length,
    gradeCounts,
    btcContext: {
      regime: 'risk_on',
      labelAr: 'داعم',
      labelEn: 'Risk-On',
      trend5m: 'bullish',
      trend15m: 'bullish',
      trend1h: 'bullish',
      change5mPct: 0.15,
      change15mPct: 0.35,
      change1hPct: 0.7,
      blocksNewEntries: false,
    },
    marketWarningsAr: [],
    marketWarningsEn: [],
    top3: items.slice(0, 3),
    items,
    registry: [],
    dataSource: 'LIVE MARKET DATA',
    isStale,
  };
}

function makeDiagnostics(overrides: Partial<ConnectionDiagnostics> = {}): ConnectionDiagnostics {
  return {
    binanceRestConnected: true,
    binanceEndpoint: 'https://api.binance.com',
    binanceWsConnected: true,
    wsMode: 'websocket',
    lastTickerUpdateAt: 1_750_000_000_000,
    lastScanCompletedAt: 1_750_000_000_000,
    lastScanDurationMs: 420,
    dataFresh: true,
    scannedPairsCount: 150,
    rateLimitUsedWeight: 120,
    lastApiError: null,
    schedulerRunning: true,
    schedulerPaused: false,
    nextScheduledScanAt: 1_750_000_090_000,
    telegramTokenConfigured: true,
    telegramTokenSource: 'env',
    telegramRecipientsCount: 1,
    telegramLastSuccessAt: 1_750_000_000_000,
    telegramLastError: null,
    telegramTodayCount: 2,
    telegramPendingQueue: 0,
    ...overrides,
  };
}

describe('SCALPINGDZ PRO — Elite Operations Room Design & Event Systems', () => {
  it('provides complete Operations Room palette, grade tokens, and all 9 alert category tokens', () => {
    expect(ELITE_OPERATIONS_PALETTE.midnightCanvas).toBe('#050912');
    expect(ELITE_OPERATIONS_PALETTE.emeraldNeon).toBe('#10B981');
    expect(ELITE_OPERATIONS_PALETTE.burgundyReject).toBe('#E11D48');

    expect(Object.keys(GRADE_OPERATIONS_TOKENS).sort()).toEqual(['A', 'B', 'C', 'REJECT']);
    const categories: ProOperationsAlertCategory[] = [
      'high_priority_opportunity',
      'early_activity',
      'momentum_building',
      'breakout_pending',
      'strategy_conflict',
      'signal_invalidated',
      'telegram_success',
      'telegram_failure',
      'system_warning',
    ];
    for (const cat of categories) {
      expect(ALERT_CATEGORY_TOKENS[cat]).toBeDefined();
      expect(ALERT_CATEGORY_TOKENS[cat].titleAr.length).toBeGreaterThan(2);
      expect(ALERT_CATEGORY_TOKENS[cat].titleEn.length).toBeGreaterThan(2);
    }
  });

  it('prevents initial snapshot flooding and detects all real opportunity, telegram, and system transitions with cooldown deduplication', () => {
    const t0 = 1_750_000_000_000;
    const prevSnap = makeSnapshot([
      makeInsight('SOLUSDT', { grade: 'B', lifecycleStageEn: 'Compression' }),
      makeInsight('AVAXUSDT', { grade: 'B', lifecycleStageEn: 'Accumulation' }),
      makeInsight('INJUSDT', { grade: 'C', lifecycleStageEn: 'Compression' }),
      makeInsight('ARBUSDT', { grade: 'C', lifecycleStageEn: 'Compression' }),
      makeInsight('NEARUSDT', { grade: 'B', conflictingStrategies: [] }),
      makeInsight('OPUSDT', { grade: 'C', unusualVolume: false, volumeRatio20: 1.2 }),
    ]);

    const nextSnap = makeSnapshot([
      makeInsight('SOLUSDT', { grade: 'A', compositeScore: 91, lifecycleStageEn: 'Ignition Ready' }),
      makeInsight('AVAXUSDT', {
        grade: 'REJECT',
        lifecycleStageEn: 'Failed Breakout',
        rejectionReasonsAr: ['تجاوز السعر أو فشل الإغلاق'],
        rejectionReasonsEn: ['Failed breakout confirmation'],
      }),
      makeInsight('INJUSDT', { grade: 'B', lifecycleStageEn: 'Pre-Breakout' }),
      makeInsight('ARBUSDT', { grade: 'B', lifecycleStageEn: 'Building Momentum' }),
      makeInsight('NEARUSDT', {
        grade: 'B',
        conflictingStrategies: [
          { id: 'breakout', nameAr: 'كسر', nameEn: 'Breakout', version: '1.0', status: 'ACTIVE', timeframe: '1h', score: 35, aligned: false, conflicting: true, insufficientData: false, summaryAr: 'سلبي', summaryEn: 'Bearish' },
          { id: 'momentum', nameAr: 'زخم', nameEn: 'Momentum', version: '1.0', status: 'ACTIVE', timeframe: '1h', score: 38, aligned: false, conflicting: true, insufficientData: false, summaryAr: 'سلبي', summaryEn: 'Bearish' },
        ],
      }),
      makeInsight('OPUSDT', { grade: 'C', unusualVolume: true, volumeRatio20: 3.4 }),
    ]);

    // First load with prevSnapshot = null should NOT emit noisy snapshot transitions
    const initialBoot = detectProNotificationEvents({
      prevSnapshot: null,
      nextSnapshot: prevSnap,
      incomingAlerts: [],
      seenAlertIds: new Set<string>(),
      prevDiagnostics: null,
      nextDiagnostics: makeDiagnostics(),
      seenSignatures: {},
      nowMs: t0,
    });
    expect(initialBoot.events).toHaveLength(0);

    // Real transition comparison emits all transition categories accurately
    const alerts: AlertLogEntry[] = [
      {
        id: 'al-ok',
        symbol: 'SOLUSDT',
        strategy: 'scalpingExplosion',
        alertType: 'IGNITION ENTRY',
        timeframe: '5m',
        score: 91,
        price: 185,
        statusAtAlert: 'Delivered',
        currentStatus: 'Delivered',
        deduplicated: false,
        rateLimited: false,
        reasonSummary: 'Strong confluence',
        timestamp: t0 + 1000,
        telegramSent: true,
      },
      {
        id: 'al-fail',
        symbol: 'XRPUSDT',
        strategy: 'breakout',
        alertType: 'BREAKOUT',
        timeframe: '15m',
        score: 79,
        price: 2.1,
        statusAtAlert: 'Queued',
        currentStatus: 'Failed',
        deduplicated: false,
        rateLimited: false,
        reasonSummary: 'Breakout level breached',
        timestamp: t0 + 1200,
        telegramSent: false,
        errorMessage: 'Telegram API rate limit 429',
      },
    ];

    const detected = detectProNotificationEvents({
      prevSnapshot: prevSnap,
      nextSnapshot: nextSnap,
      incomingAlerts: alerts,
      seenAlertIds: new Set<string>(),
      prevDiagnostics: makeDiagnostics({ binanceRestConnected: true }),
      nextDiagnostics: makeDiagnostics({ binanceRestConnected: true }),
      seenSignatures: initialBoot.nextSeenSignatures,
      nowMs: t0 + 2000,
    });

    const categories = new Set(detected.events.map((e) => e.category));
    expect(categories.has('high_priority_opportunity')).toBe(true);
    expect(categories.has('signal_invalidated')).toBe(true);
    expect(categories.has('breakout_pending')).toBe(true);
    expect(categories.has('momentum_building')).toBe(true);
    expect(categories.has('strategy_conflict')).toBe(true);
    expect(categories.has('early_activity')).toBe(true);
    expect(categories.has('telegram_success')).toBe(true);
    expect(categories.has('telegram_failure')).toBe(true);

    // Verify retryable flag on telegram failure
    const failEvent = detected.events.find((e) => e.category === 'telegram_failure');
    expect(failEvent?.canRetryTelegram).toBe(true);

    // Re-running same transitions within cooldown deduplicates signatures, while new system_warning still fires
    const deduped = detectProNotificationEvents({
      prevSnapshot: prevSnap,
      nextSnapshot: makeSnapshot(nextSnap.items, true),
      incomingAlerts: alerts,
      seenAlertIds: new Set(detected.newlySeenAlertIds),
      prevDiagnostics: makeDiagnostics({ binanceRestConnected: true }),
      nextDiagnostics: makeDiagnostics({ binanceRestConnected: false, lastApiError: 'HTTP 503' }),
      seenSignatures: detected.nextSeenSignatures,
      nowMs: t0 + 5_000,
      cooldownMs: 60_000,
    });
    expect(deduped.events.some((e) => e.category === 'system_warning')).toBe(true);
    expect(deduped.events.some((e) => e.category === 'high_priority_opportunity')).toBe(false);
  });

  it('enforces quiet hours, mute state, priority thresholds, and merges notification history chronologically', () => {
    const quietCfg = {
      ...DEFAULT_PRO_OPERATIONS_CONFIG,
      quietHoursEnabled: true,
      quietHoursStart: 23,
      quietHoursEnd: 7,
      minAlertPriority: 'high' as const,
    };

    const nightMs = new Date(2026, 5, 10, 2, 30, 0).getTime(); // 02:30 AM local
    const noonMs = new Date(2026, 5, 10, 12, 30, 0).getTime(); // 12:30 PM local

    expect(isWithinQuietHours(quietCfg, nightMs)).toBe(true);
    expect(isWithinQuietHours(quietCfg, noonMs)).toBe(false);

    const highEvt: ProNotificationEvent = {
      id: 'ev-1',
      signature: 'sig-1',
      category: 'momentum_building',
      priority: 'high',
      symbol: 'BTCUSDT',
      timeframe: '15m',
      titleAr: 'زخم',
      titleEn: 'Momentum',
      statusAr: 'نشط',
      statusEn: 'Active',
      adviceAr: 'راقب',
      adviceEn: 'Watch',
      createdAt: noonMs,
      read: false,
      canInspect: true,
    };

    const criticalEvt: ProNotificationEvent = {
      ...highEvt,
      id: 'ev-2',
      signature: 'sig-2',
      category: 'high_priority_opportunity',
      priority: 'critical',
      createdAt: noonMs + 1000,
    };

    expect(shouldDeliverPopupNotification(highEvt, quietCfg, false, nightMs)).toBe(false);
    expect(shouldDeliverPopupNotification(criticalEvt, quietCfg, false, nightMs)).toBe(true);
    expect(shouldDeliverPopupNotification(criticalEvt, quietCfg, true, noonMs)).toBe(false);
    expect(shouldDeliverPopupNotification(highEvt, quietCfg, false, noonMs)).toBe(true);

    const merged = mergeNotificationHistory([highEvt], [criticalEvt], 10);
    expect(merged.map((m) => m.id)).toEqual(['ev-2', 'ev-1']);
  });

  it('formats unified 3-Layer Telegram templates in detailed and compact modes safely under caption limits', () => {
    const payload: TelegramAlertPayload = {
      symbol: 'SOLUSDT',
      strategy: 'scalpingExplosion',
      alertType: 'IGNITION ENTRY (ALL STRATEGIES)',
      alertTypeAr: 'شرارة انطلاق موحدة',
      score: 91,
      price: 185.4,
      priceChangePercent: 6.42,
      closedCandlePrice: 185.1,
      entryPrice: 184.9,
      stopLoss: 181.2,
      tp1: 189.5,
      tp2: 193.0,
      tp3: 198.4,
      riskRewardRatio: 2.19,
      rsi: 61.2,
      bbWidthPercentile: 14,
      volumeRatio: 2.35,
      takerBuyPct: 64.5,
      tradesSurgeRatio: 2.8,
      spreadPct: 0.042,
      quoteVolumeUsd: 88_000_000,
      alignedStrategiesCount: 7,
      totalStrategies: 12,
      reliabilityScore: 88,
      entryProximity: 'ضمن نطاق المراقبة',
      strategySummary: 'ScalpExp 88 · PreBrk 84',
      timeframe: '5m',
      status: 'Ready',
      statusAr: 'جاهز ضمن النطاق',
      indicatorsSummary: 'RSI 61.2 | Vol 2.35x',
      reason: 'Volume surge & aligned engines',
      reasonAr: 'توافق المحركات مع سيولة شراء مرتفعة',
      riskFactors: 'Normal intraday volatility',
      riskFactorsAr: 'تقلب معتاد أثناء الانطلاق',
      binanceUrl: 'https://www.binance.com/en/trade/SOL_USDT?type=spot',
      proGrade: 'A',
      proAlignedCount: 7,
      proConflictingCount: 0,
      proBtcContextText: 'risk_on | 5m:+0.20%',
      dedupKey: 'SOLUSDT-5M-91A',
    };

    const detailed = formatTelegramAlertText(payload, {
      ...DEFAULT_TELEGRAM_FORMAT,
      templateStyle: 'detailed',
      messageLanguage: 'ar',
    });
    expect(detailed).toContain('SCALPINGDZ PRO • INTELLIGENCE');
    expect(detailed).toContain('GRADE A · HIGH PRIORITY');
    expect(detailed).toContain('$88.0M');
    expect(detailed).toContain('خطة المستويات الافتراضية (محاكاة');
    expect(detailed).toContain('نصيحة ScalpingDZ');
    expect(detailed).toContain('SOLUSDT-5M-91A');
    expect(detailed).toContain('LIVE MARKET DATA');

    const compact = formatTelegramAlertText(payload, {
      ...DEFAULT_TELEGRAM_FORMAT,
      templateStyle: 'compact',
      messageLanguage: 'ar',
    });
    expect(compact).toContain('SCALPINGDZ PRO • INTELLIGENCE');
    expect(compact).toContain('خطة المستويات الافتراضية (محاكاة');
    expect(compact).toContain('نصيحة ScalpingDZ');
    expect(compact).not.toContain('المؤشرات وتدفق السيولة');
    expect(compact).not.toContain('تقييم المحركات');

    const compactCap = formatTelegramCaptionHtml(payload, {
      ...DEFAULT_TELEGRAM_FORMAT,
      templateStyle: 'compact',
      messageLanguage: 'bilingual',
    });
    expect(compactCap.length).toBeLessThanOrEqual(1024);
    expect(compactCap).toContain('SCALPINGDZ PRO');
    expect(compactCap).toContain('SOLUSDT-5M-91A');
  });

  it('normalizes legacy settings without losing proOperationsConfig or Telegram templateStyle defaults', () => {
    const normalized = normalizeScannerSettings({
      pairLimit: 80,
      telegram: {
        enabled: true,
        chatId: '123456',
      } as never,
    });
    expect(normalized.pairLimit).toBe(80);
    expect(normalized.proOperationsConfig?.cardDensity).toBe('comfortable');
    expect(normalized.proOperationsConfig?.enabledAlertCategories.high_priority_opportunity).toBe(true);
    expect(normalized.telegram.format?.templateStyle).toBe('detailed');
  });
});
