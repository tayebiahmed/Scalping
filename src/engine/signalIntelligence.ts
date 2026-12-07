export type SignalDirection = 'up' | 'down' | 'neutral';
export type SignalLifecycle = 'active' | 'cancelled' | 'expired' | 'closed';
export type ObservedOutcome = 'favorable' | 'adverse' | 'flat' | 'unresolved' | 'cancelled_unobserved';
export type MarketTrend = 'bullish' | 'bearish' | 'neutral';

export interface SignalContextFrame {
  timeframe: string;
  trend: MarketTrend;
  momentum?: number;
  volumeRatio?: number;
  volatilityPct?: number;
  capturedAt: number;
}

export interface SignalContextSnapshot {
  regime: 'trend' | 'range' | 'high_volatility' | 'low_liquidity' | 'unknown';
  frames: SignalContextFrame[];
  marketDataAt: number;
  sourceEnvironment: 'binance_live_market' | 'binance_spot_testnet' | 'other';
  notes?: string[];
}

export interface SignalMarketObservation {
  observedAt: number;
  price: number;
  timeframe?: string;
}

export interface SignalLearningRecord {
  id: string;
  symbol: string;
  source: string;
  strategyId: string;
  strategyFamily: string;
  timeframe: string;
  direction: SignalDirection;
  issuedAt: number;
  baselinePrice: number;
  lifecycle: SignalLifecycle;
  cancellationReason?: string;
  context: SignalContextSnapshot;
  observations: SignalMarketObservation[];
}

export interface SignalEvaluation {
  signalId: string;
  symbol: string;
  strategyId: string;
  strategyFamily: string;
  timeframe: string;
  regime: SignalContextSnapshot['regime'];
  lifecycle: SignalLifecycle;
  outcome: ObservedOutcome;
  observedReturnPct: number | null;
  maxFavorablePct: number | null;
  maxAdversePct: number | null;
  timeframeAgreementPct: number | null;
  sampleEligible: boolean;
  reason: string;
}

export interface ReliabilityGroup {
  key: string;
  sampleCount: number;
  favorableCount: number;
  adverseCount: number;
  flatCount: number;
  observedFavorableRatePct: number | null;
  confidence95: { lowPct: number; highPct: number } | null;
  smallSampleWarning: boolean;
}

export interface SignalIntelligenceReport {
  generatedAt: number;
  totalSignals: number;
  evaluatedSignals: number;
  cancelledSignals: number;
  cancelledUnobservedSignals: number;
  excludedFromOutcomeScoring: number;
  evaluations: SignalEvaluation[];
  byStrategyFamily: ReliabilityGroup[];
  bySymbol: ReliabilityGroup[];
  byTimeframe: ReliabilityGroup[];
  byMarketRegime: ReliabilityGroup[];
  limitations: string[];
}

function wilsonInterval(successes: number, total: number) {
  if (!total) return null;
  const z = 1.96;
  const p = successes / total;
  const z2 = z * z;
  const denominator = 1 + z2 / total;
  const center = p + z2 / (2 * total);
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total);
  return {
    lowPct: Number((Math.max(0, (center - margin) / denominator) * 100).toFixed(1)),
    highPct: Number((Math.min(1, (center + margin) / denominator) * 100).toFixed(1)),
  };
}

function signedReturn(direction: SignalDirection, baseline: number, price: number) {
  if (direction === 'neutral' || baseline <= 0 || price <= 0) return null;
  const raw = ((price - baseline) / baseline) * 100;
  return direction === 'up' ? raw : -raw;
}

export function evaluateSignalLearningRecord(record: SignalLearningRecord): SignalEvaluation {
  const valid = record.observations
    .filter((item) => Number.isFinite(item.price) && item.price > 0 && item.observedAt >= record.issuedAt)
    .slice()
    .sort((a, b) => a.observedAt - b.observedAt);

  const agreementFrames = record.context.frames.filter((frame) => frame.timeframe && frame.trend);
  const matchingFrames = agreementFrames.filter((frame) =>
    record.direction === 'up' ? frame.trend === 'bullish' :
    record.direction === 'down' ? frame.trend === 'bearish' : frame.trend === 'neutral'
  );
  const agreement = agreementFrames.length
    ? Number(((matchingFrames.length / agreementFrames.length) * 100).toFixed(1))
    : null;

  const common = {
    signalId: record.id,
    symbol: record.symbol,
    strategyId: record.strategyId,
    strategyFamily: record.strategyFamily,
    timeframe: record.timeframe,
    regime: record.context.regime,
    lifecycle: record.lifecycle,
    timeframeAgreementPct: agreement,
  };

  if (!valid.length) {
    const cancelled = record.lifecycle === 'cancelled';
    return {
      ...common,
      outcome: cancelled ? 'cancelled_unobserved' : 'unresolved',
      observedReturnPct: null,
      maxFavorablePct: null,
      maxAdversePct: null,
      sampleEligible: false,
      reason: cancelled
        ? 'أُلغيت الإشارة ولا توجد مراقبة سوق لاحقة؛ لا تُحسب نجاحاً ولا فشلاً.'
        : 'لا توجد ملاحظات سعرية صالحة بعد صدور الإشارة.',
    };
  }

  const returns = valid
    .map((item) => signedReturn(record.direction, record.baselinePrice, item.price))
    .filter((value): value is number => value !== null);
  if (!returns.length) {
    return {
      ...common,
      outcome: 'unresolved',
      observedReturnPct: null,
      maxFavorablePct: null,
      maxAdversePct: null,
      sampleEligible: false,
      reason: 'الاتجاه محايد أو السعر المرجعي غير صالح؛ لا يمكن احتساب نتيجة اتجاهية.',
    };
  }

  const finalReturn = returns[returns.length - 1];
  const maxFavorable = Math.max(0, ...returns);
  const maxAdverse = Math.min(0, ...returns);
  const outcome: ObservedOutcome = finalReturn > 0.05 ? 'favorable' : finalReturn < -0.05 ? 'adverse' : 'flat';

  return {
    ...common,
    outcome,
    observedReturnPct: Number(finalReturn.toFixed(3)),
    maxFavorablePct: Number(maxFavorable.toFixed(3)),
    maxAdversePct: Number(maxAdverse.toFixed(3)),
    sampleEligible: true,
    reason: record.lifecycle === 'cancelled'
      ? 'الإشارة ملغاة إدارياً، لكن نتيجة حركة السوق اللاحقة سُجلت بشكل مستقل.'
      : 'تم تقييم النتيجة من الملاحظات السعرية المسجلة بعد وقت الإشارة.',
  };
}

function groupEvaluations(
  evaluations: SignalEvaluation[],
  keyOf: (item: SignalEvaluation) => string,
): ReliabilityGroup[] {
  const groups = new Map<string, SignalEvaluation[]>();
  for (const item of evaluations) {
    if (!item.sampleEligible) continue;
    const key = keyOf(item);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  return [...groups.entries()].map(([key, items]) => {
    const favorableCount = items.filter((item) => item.outcome === 'favorable').length;
    const adverseCount = items.filter((item) => item.outcome === 'adverse').length;
    const flatCount = items.filter((item) => item.outcome === 'flat').length;
    const sampleCount = items.length;
    return {
      key,
      sampleCount,
      favorableCount,
      adverseCount,
      flatCount,
      observedFavorableRatePct: Number(((favorableCount / sampleCount) * 100).toFixed(1)),
      confidence95: wilsonInterval(favorableCount, sampleCount),
      smallSampleWarning: sampleCount < 20,
    };
  }).sort((a, b) => b.sampleCount - a.sampleCount || a.key.localeCompare(b.key));
}

export function buildSignalIntelligenceReport(
  records: SignalLearningRecord[],
  generatedAt = Date.now(),
): SignalIntelligenceReport {
  const evaluations = records.map(evaluateSignalLearningRecord);
  const cancelledSignals = records.filter((item) => item.lifecycle === 'cancelled').length;
  const cancelledUnobservedSignals = evaluations.filter((item) => item.outcome === 'cancelled_unobserved').length;
  const eligible = evaluations.filter((item) => item.sampleEligible);

  return {
    generatedAt,
    totalSignals: records.length,
    evaluatedSignals: eligible.length,
    cancelledSignals,
    cancelledUnobservedSignals,
    excludedFromOutcomeScoring: evaluations.length - eligible.length,
    evaluations,
    byStrategyFamily: groupEvaluations(evaluations, (item) => item.strategyFamily),
    bySymbol: groupEvaluations(evaluations, (item) => item.symbol),
    byTimeframe: groupEvaluations(evaluations, (item) => item.timeframe),
    byMarketRegime: groupEvaluations(evaluations, (item) => item.regime),
    limitations: [
      'المعدل المرصود وصف تاريخي للعينة وليس احتمالاً مضموناً لنجاح الإشارة القادمة.',
      'الإشارات الملغاة بلا مراقبة لاحقة مستبعدة من حساب النتائج، لكنها تبقى محفوظة في السجل.',
      'فواصل الثقة لا تعالج تحيز اختيار الإشارات أو تغيّر ظروف السوق أو ترابط العينات.',
      'يجب تقسيم البيانات زمنياً إلى تدريب واختبار خارج العينة قبل اعتماد أي استنتاج.',
      'لا تُعدّل هذه الوحدة الاستراتيجيات أو إعدادات المحاكي أو تنفّذ أوامر تداول.',
    ],
  };
}
