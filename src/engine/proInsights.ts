import type {
  PlatformStrategy,
  StrategyVersionEntry,
  UnifiedStrategyLifecycleStatus,
} from './platformTypes.ts';
import type {
  BtcRegimeSnapshot,
  ScannerSettings,
  Timeframe,
  UnifiedScanResult,
} from './types.ts';

export type ProOpportunityGrade = 'A' | 'B' | 'C' | 'REJECT';

export interface UnifiedStrategyDefinition {
  id: string;
  runtimeKey?: string;
  nameAr: string;
  nameEn: string;
  category: 'entry' | 'composite' | 'filter';
  status: UnifiedStrategyLifecycleStatus;
  version: string;
  versionHistory: StrategyVersionEntry[];
  defaultTimeframe: Timeframe;
  indicators: string[];
  inclusionRulesAr: string[];
  inclusionRulesEn: string[];
  exclusionRulesAr: string[];
  exclusionRulesEn: string[];
  backtestReference: string;
  sourceFile: string;
  config: Record<string, unknown>;
}

export interface UnifiedStrategyVote {
  id: string;
  nameAr: string;
  nameEn: string;
  version: string;
  status: UnifiedStrategyLifecycleStatus;
  timeframe: Timeframe;
  score: number;
  aligned: boolean;
  conflicting: boolean;
  insufficientData: boolean;
  summaryAr: string;
  summaryEn: string;
}

export interface ProBtcContextSnapshot {
  regime: BtcRegimeSnapshot['regime'] | 'unavailable';
  labelAr: string;
  labelEn: string;
  trend5m: 'bullish' | 'bearish' | 'neutral';
  trend15m: 'bullish' | 'bearish' | 'neutral';
  trend1h: 'bullish' | 'bearish' | 'neutral';
  change5mPct: number;
  change15mPct: number;
  change1hPct: number;
  blocksNewEntries: boolean;
}

export interface ProOpportunityInsight {
  symbol: string;
  baseAsset: string;
  grade: ProOpportunityGrade;
  gradeLabelAr: string;
  gradeLabelEn: string;
  compositeScore: number;
  reliabilityScore: number;
  preExplosionScore: number;
  primaryTimeframe: Timeframe;
  price: number;
  priceChangePercent: number;
  quoteVolume: number;
  liquidityQualified: boolean;
  spreadPct: number | null;
  spreadAcceptable: boolean;
  unusualVolume: boolean;
  volumeRatio20: number;
  takerBuyPct: number;
  rsi: number;
  alignedStrategies: UnifiedStrategyVote[];
  conflictingStrategies: UnifiedStrategyVote[];
  pausedOrDisabledCount: number;
  testingVotesCount: number;
  strategyVotes: UnifiedStrategyVote[];
  btcContext: ProBtcContextSnapshot;
  watchZone: {
    low: number;
    high: number;
  };
  levels: {
    entry: number;
    sl: number;
    tp1: number;
    tp2: number;
    tp3: number;
    rr: number;
  };
  paperEligible: boolean;
  lifecycleStageEn: string;
  lifecycleStageAr: string;
  reasonsAr: string[];
  reasonsEn: string[];
  rejectionReasonsAr: string[];
  rejectionReasonsEn: string[];
  warningsAr: string[];
  warningsEn: string[];
  missingDataFields: string[];
  educationalNoteAr: string;
  educationalNoteEn: string;
  dataSource: 'LIVE MARKET DATA';
  evaluatedAt: number;
  isStale: boolean;
  binanceUrl: string;
}

export interface ProInsightsSnapshot {
  generatedAt: number;
  lastScanUpdatedAt: number | null;
  totalAnalyzed: number;
  liquidityQualifiedCount: number;
  unusualVolumeCount: number;
  gradeCounts: Record<ProOpportunityGrade, number>;
  btcContext: ProBtcContextSnapshot;
  marketWarningsAr: string[];
  marketWarningsEn: string[];
  top3: ProOpportunityInsight[];
  items: ProOpportunityInsight[];
  registry: UnifiedStrategyDefinition[];
  dataSource: 'LIVE MARKET DATA';
  isStale: boolean;
}

const CANONICAL_UNIFIED_STRATEGIES: readonly UnifiedStrategyDefinition[] = [
  {
    id: 'scalpingExplosion',
    runtimeKey: 'scalpingExplosion',
    nameAr: 'سكالبينغ قيد الانفجار',
    nameEn: 'Scalping Explosion',
    category: 'entry',
    status: 'ACTIVE',
    version: '1.2.0',
    versionHistory: [
      {
        version: '1.2.0',
        updatedAt: Date.parse('2026-12-01T00:00:00Z'),
        updatedBy: 'system',
        note: 'ATR impulse + EMA9/21 over VWAP + overextension guard (RSI > 79 / ATR > 2.8x)',
        status: 'ACTIVE',
        configSnapshot: { minScore: 65, maxImpulseAtr: 2.8, maxRsi: 79 },
      },
    ],
    defaultTimeframe: '5m',
    indicators: ['ATR', 'VWAP', 'EMA 9/21', 'Bollinger Upper', 'MACD', 'RSI', 'Volume Surge'],
    inclusionRulesAr: [
      'اندفاع سعري مدعوم بتوسع حجم تداول نسبي ≥ 1.5x فوق VWAP',
      'كسر مقاومة دقيقة أو الحد العلوي لبولينجر مع تسارع EMA9 فوق EMA21',
    ],
    inclusionRulesEn: [
      'Impulse expansion backed by relative volume surge >= 1.5x above VWAP',
      'Micro-resistance or upper Bollinger break with EMA9 accelerating over EMA21',
    ],
    exclusionRulesAr: [
      'تُخصم النقاط عند RSI > 79 أو ذيل علوي طويل أو شمعة ممتدة > 2.8 ATR',
      'يُستبعد كدخول فوري عند تصنيف المطاردة المتأخرة (Late Chasing)',
    ],
    exclusionRulesEn: [
      'Penalized when RSI > 79, upper wick ratio is elevated, or bar exceeds 2.8x ATR',
      'Excluded from immediate entry when classified as overextended / late chasing',
    ],
    backtestReference: 'Standard zero-lookahead backtest (src/engine/backtest.ts)',
    sourceFile: 'src/engine/strategies.ts',
    config: { minScore: 65, timeframe: '5m' },
  },
  {
    id: 'earlyDetection',
    runtimeKey: 'earlyDetection',
    nameAr: 'الكشف المبكر المتقدم',
    nameEn: 'Advanced Early Detection',
    category: 'entry',
    status: 'ACTIVE',
    version: '1.3.0',
    versionHistory: [
      {
        version: '1.3.0',
        updatedAt: Date.parse('2026-12-01T00:00:00Z'),
        updatedBy: 'system',
        note: 'Compression + resistance proximity + higher-timeframe 4h confirmation filter',
        status: 'ACTIVE',
        configSnapshot: { minScore: 60, primaryTf: '1h', confirmTf: '4h' },
      },
    ],
    defaultTimeframe: '1h',
    indicators: ['BB Width Percentile', 'Volume Ratio 20/50', 'MACD Histogram', 'RSI', 'Resistance Proximity', 'MTF 4H'],
    inclusionRulesAr: [
      'انضغاط نطاق التذبذب مع تراكم حجم هادئ أسفل مقاومة قريبة',
      'تحسن تدريجي في زخم MACD وتوافق الإطار الأعلى (4H)',
    ],
    inclusionRulesEn: [
      'Bollinger compression paired with gradual volume accumulation below resistance',
      'Improving MACD histogram momentum aligned with 4H confirmation frame',
    ],
    exclusionRulesAr: [
      'يُرفض عند فشل الاختراق (Failed Breakout) أو تعارض الإطار الأعلى',
    ],
    exclusionRulesEn: [
      'Downgraded on Failed Breakout or higher-timeframe bearish conflict',
    ],
    backtestReference: 'Standard + MTF historical backtest (src/engine/backtest.ts)',
    sourceFile: 'src/engine/strategies.ts',
    config: { minScore: 60, primaryTf: '1h', confirmTf: '4h' },
  },
  {
    id: 'preBreakout',
    runtimeKey: 'preBreakout',
    nameAr: 'رادار ما قبل الاختراق',
    nameEn: 'Pre-Breakout Radar',
    category: 'entry',
    status: 'ACTIVE',
    version: '1.1.0',
    versionHistory: [
      {
        version: '1.1.0',
        updatedAt: Date.parse('2026-12-01T00:00:00Z'),
        updatedBy: 'system',
        note: 'Convergence structure + Bollinger squeeze prior to resistance break',
        status: 'ACTIVE',
        configSnapshot: { minScore: 60, timeframe: '4h' },
      },
    ],
    defaultTimeframe: '4h',
    indicators: ['Bollinger Compression', 'EMA Convergence', 'Resistance Distance', 'MACD Improving'],
    inclusionRulesAr: [
      'تقارب المتوسطات وانضغاط السعر قرب مستوى مقاومة واضح دون مطاردة',
    ],
    inclusionRulesEn: [
      'Moving-average convergence and price coiling tight near defined resistance',
    ],
    exclusionRulesAr: [
      'يُستبعد عند التمدد السعري المسبق أو غياب الانضغاط الحقيقي',
    ],
    exclusionRulesEn: [
      'Excluded when price is already extended or lacking real range contraction',
    ],
    backtestReference: 'Standard zero-lookahead backtest (src/engine/backtest.ts)',
    sourceFile: 'src/engine/strategies.ts',
    config: { minScore: 60, timeframe: '4h' },
  },
  {
    id: 'breakout',
    runtimeKey: 'breakout',
    nameAr: 'الاختراق المؤكد',
    nameEn: 'Breakout Confirmation',
    category: 'entry',
    status: 'ACTIVE',
    version: '1.1.0',
    versionHistory: [
      {
        version: '1.1.0',
        updatedAt: Date.parse('2026-12-01T00:00:00Z'),
        updatedBy: 'system',
        note: 'Closed-candle resistance break with volume and false-breakout wick guard',
        status: 'ACTIVE',
        configSnapshot: { minScore: 62, timeframe: '1h' },
      },
    ],
    defaultTimeframe: '1h',
    indicators: ['Prior High Break', 'Volume Ratio 20', 'ATR Expansion', 'EMA Alignment', 'Upper Wick Guard'],
    inclusionRulesAr: [
      'إغلاق شمعة واضح فوق المقاومة مع حجم داعم وتوسع سعري منضبط',
    ],
    inclusionRulesEn: [
      'Confirmed candle close above resistance supported by volume expansion',
    ],
    exclusionRulesAr: [
      'إشارة تحذير false_breakout_risk عند ذيل علوي طويل أو حجم ضعيف عند الاختراق',
    ],
    exclusionRulesEn: [
      'Flags false_breakout_risk when upper wick rejects or breakout lacks volume',
    ],
    backtestReference: 'Standard zero-lookahead backtest (src/engine/backtest.ts)',
    sourceFile: 'src/engine/strategies.ts',
    config: { minScore: 62, timeframe: '1h' },
  },
  {
    id: 'momentum',
    runtimeKey: 'momentum',
    nameAr: 'الزخم الاتجاهي',
    nameEn: 'Momentum Continuation',
    category: 'entry',
    status: 'ACTIVE',
    version: '1.0.0',
    versionHistory: [
      {
        version: '1.0.0',
        updatedAt: Date.parse('2026-12-01T00:00:00Z'),
        updatedBy: 'system',
        note: 'EMA9/21/50 trend ordering + MACD expansion + volume participation',
        status: 'ACTIVE',
        configSnapshot: { minScore: 60, timeframe: '1h' },
      },
    ],
    defaultTimeframe: '1h',
    indicators: ['EMA 9/21/50', 'MACD Line/Histogram', 'RSI', 'Relative Volume'],
    inclusionRulesAr: [
      'ترتيب إيجابي للمتوسطات EMA مع توسع إيجابي للماكد وزخم حجم داعم',
    ],
    inclusionRulesEn: [
      'Bullish EMA hierarchy with positive MACD expansion and supporting volume',
    ],
    exclusionRulesAr: [
      'يُحذّر من التداخل مع Scalping Explosion؛ يُطلب تأكيد استقلالية السيولة',
    ],
    exclusionRulesEn: [
      'Notes feature overlap with Scalping Explosion; requires independent flow confirmation',
    ],
    backtestReference: 'Standard zero-lookahead backtest (src/engine/backtest.ts)',
    sourceFile: 'src/engine/strategies.ts',
    config: { minScore: 60, timeframe: '1h' },
  },
  {
    id: 'scalping',
    runtimeKey: 'scalping',
    nameAr: 'السكالبينغ اللحظي المنضبط',
    nameEn: 'Quick Intraday Scalping',
    category: 'entry',
    status: 'ACTIVE',
    version: '1.1.0',
    versionHistory: [
      {
        version: '1.1.0',
        updatedAt: Date.parse('2026-12-01T00:00:00Z'),
        updatedBy: 'system',
        note: 'EMA 9/21 + VWAP + EMA200 bias + spread/ATR discipline',
        status: 'ACTIVE',
        configSnapshot: { minScore: 60, timeframe: '5m' },
      },
    ],
    defaultTimeframe: '5m',
    indicators: ['EMA 9/21/200', 'VWAP', 'RSI', 'MACD', 'ATR%'],
    inclusionRulesAr: [
      'تداول أعلى VWAP وEMA200 مع تقاطع صاعد EMA9/21 وسيولة لحظية واضحة',
    ],
    inclusionRulesEn: [
      'Price holding above VWAP and EMA200 with bullish EMA9/21 alignment',
    ],
    exclusionRulesAr: [
      'يُمنع مع السبريد المرتفع (> 0.15%) أو حركة التذبذب العرضي (Chop)',
    ],
    exclusionRulesEn: [
      'Blocked under wide spreads (> 0.15%) or anti-chop range noise',
    ],
    backtestReference: 'Standard zero-lookahead backtest (src/engine/backtest.ts)',
    sourceFile: 'src/engine/strategies.ts',
    config: { minScore: 60, timeframe: '5m' },
  },
  {
    id: 'explosion',
    runtimeKey: 'explosion',
    nameAr: 'الارتداد من التشبع البيعي',
    nameEn: 'Oversold Support Rebound',
    category: 'entry',
    status: 'ACTIVE',
    version: '1.0.0',
    versionHistory: [
      {
        version: '1.0.0',
        updatedAt: Date.parse('2026-12-01T00:00:00Z'),
        updatedBy: 'system',
        note: 'RSI oversold + lower Bollinger retest + hammer/engulfing near support',
        status: 'ACTIVE',
        configSnapshot: { minScore: 58, timeframe: '1h' },
      },
    ],
    defaultTimeframe: '1h',
    indicators: ['RSI Oversold', 'Stoch RSI', 'Lower Bollinger', 'MACD Improving', 'Support Proximity', 'Reversal Candle'],
    inclusionRulesAr: [
      'تشبع بيعي قرب دعم مؤكد مع اختبار الحد السفلي لبولينجر وتحسن MACD وشمعة انعكاس',
    ],
    inclusionRulesEn: [
      'Oversold RSI/Stoch near structural support with improving MACD and reversal candle',
    ],
    exclusionRulesAr: [
      'يفقد الأفضلية في اتجاه هابط عنيف أو كسر دعم بحجم بيعي مرتفع',
    ],
    exclusionRulesEn: [
      'Invalidated if support fails on heavy selling volume',
    ],
    backtestReference: 'Standard zero-lookahead backtest (src/engine/backtest.ts)',
    sourceFile: 'src/engine/strategies.ts',
    config: { minScore: 58, timeframe: '1h' },
  },
  {
    id: 'mtf',
    runtimeKey: 'mtf',
    nameAr: 'توافق الأطر الزمنية (MTF)',
    nameEn: 'Multi-Timeframe Alignment',
    category: 'filter',
    status: 'ACTIVE',
    version: '1.0.0',
    versionHistory: [
      {
        version: '1.0.0',
        updatedAt: Date.parse('2026-12-01T00:00:00Z'),
        updatedBy: 'system',
        note: 'Primary/confirmation timeframe alignment and conflict matrix',
        status: 'ACTIVE',
        configSnapshot: { primaryTf: '1h', confirmTf: '4h' },
      },
    ],
    defaultTimeframe: '1h',
    indicators: ['15m/1h/4h/1d EMA Alignment', 'MACD Positive', 'Above VWAP', 'BB Compression'],
    inclusionRulesAr: [
      'توافق الاتجاه الصاعد بين الإطار التشغيلي والإطار التأكيدي الأعلى',
    ],
    inclusionRulesEn: [
      'Bullish structural agreement between primary frame and higher confirmation frame',
    ],
    exclusionRulesAr: [
      'تُرفع راية تعارض MTF عند هبوط الإطار الأعلى مقابل صعود لحظي قصير',
    ],
    exclusionRulesEn: [
      'Raises MTF conflict warning when higher frame remains bearish against short bounce',
    ],
    backtestReference: 'Integrated inside Early Detection MTF backtest',
    sourceFile: 'src/engine/strategies.ts',
    config: { primaryTf: '1h', confirmTf: '4h' },
  },
  {
    id: 'preExplosion',
    runtimeKey: 'preExplosion',
    nameAr: 'محرك ما قبل الانفجار المركب',
    nameEn: 'Pre-Explosion 7-Pillar Engine',
    category: 'composite',
    status: 'ACTIVE',
    version: '2.0.0',
    versionHistory: [
      {
        version: '2.0.0',
        updatedAt: Date.parse('2026-12-01T00:00:00Z'),
        updatedBy: 'system',
        note: '7-pillar weighted score + closed-candle enforcement + BTC Regime Guard penalty',
        status: 'ACTIVE',
        configSnapshot: { weights: 'accumulation:20,squeeze:15,orderFlow:20,structure:15,momentum:10,mtf:10,liquidity:10' },
      },
    ],
    defaultTimeframe: '1h',
    indicators: ['Accumulation', 'Volatility Squeeze (BB/KC)', 'CVD Order Flow', 'Liquidity Sweep', 'MTF Matrix', 'L2 Book Depth'],
    inclusionRulesAr: [
      'دمج التراكم وانضغاط التذبذب وتدفق السيولة وبنية السوق والـ MTF على شموع مغلقة فقط',
    ],
    inclusionRulesEn: [
      'Weighted confluence of accumulation, BB/KC squeeze, CVD flow, sweeps and MTF on closed candles',
    ],
    exclusionRulesAr: [
      'يخصم نقاطاً عند نقص جودة البيانات أو سيولة ميتة أو خطر سحب البيتكوين',
    ],
    exclusionRulesEn: [
      'Deducts score for partial/insufficient data, dead liquidity, or BTC risk-off drag',
    ],
    backtestReference: 'Standard zero-lookahead backtest + L2 snapshot tracking',
    sourceFile: 'src/engine/preExplosion.ts',
    config: { minScore: 65 },
  },
  {
    id: 'momentumConfirmation',
    runtimeKey: 'momentumConfirmation',
    nameAr: 'تأكيد الزخم المتكامل',
    nameEn: 'Momentum Confirmation Engine',
    category: 'entry',
    status: 'TESTING',
    version: '1.0.0',
    versionHistory: [
      {
        version: '1.0.0',
        updatedAt: Date.parse('2026-12-05T00:00:00Z'),
        updatedBy: 'system',
        note: 'Closed-candle strict evaluation integrating RSI + BB + MACD + Volume + EMA21',
        status: 'TESTING',
        configSnapshot: { requireClosedCandle: true, minVolumeRatio20: 1.25 },
      },
    ],
    defaultTimeframe: '15m',
    indicators: ['RSI Transition', 'Bollinger Mid/Upper', 'MACD Crossover/Histogram', 'Volume Ratio 20 >= 1.25', 'EMA21 Slope'],
    inclusionRulesAr: [
      'شمعة مغلقة فوق EMA21 وخط المنتصف لبولينجر مع تحسن MACD وحجم ≥ 1.25x',
    ],
    inclusionRulesEn: [
      'Closed candle above EMA21 and BB mid with improving MACD and volume >= 1.25x',
    ],
    exclusionRulesAr: [
      'يرفض التقييم تماماً على الشموع غير المغلقة أو عند نقص أي حقل (insufficient_data)',
    ],
    exclusionRulesEn: [
      'Strictly returns insufficient_data if candle is unclosed or any metric is missing',
    ],
    backtestReference: 'Unit-tested contract (src/engine/momentumConfirmationStrategy.test.ts)',
    sourceFile: 'src/engine/momentumConfirmationStrategy.ts',
    config: { minScore: 60, timeframe: '15m' },
  },
  {
    id: 'trendPullbackScalper',
    runtimeKey: 'trendPullbackScalper',
    nameAr: 'سكالبينغ الارتداد مع الاتجاه',
    nameEn: 'Trend Pullback Scalper',
    category: 'entry',
    status: 'PAUSED',
    version: '1.0.0',
    versionHistory: [
      {
        version: '1.0.0',
        updatedAt: Date.parse('2026-12-01T00:00:00Z'),
        updatedBy: 'system',
        note: 'Dedicated 5m/15m pullback scalper; paused by default unless admin activates',
        status: 'PAUSED',
        configSnapshot: { timeframe: '5m', confirmTf: '15m', targetPct: 1 },
      },
    ],
    defaultTimeframe: '5m',
    indicators: ['15m Trend Structure', '5m Pullback EMAs', 'BTC Regime Check', 'Fee-Adjusted Net TP'],
    inclusionRulesAr: [
      'ارتداد منظم على إطار 5m داخل اتجاه صاعد مؤكد على 15m وبعد رسوم التداول',
    ],
    inclusionRulesEn: [
      'Structured 5m pullback inside a confirmed 15m uptrend with positive net fee-adjusted target',
    ],
    exclusionRulesAr: [
      'متوقفة افتراضياً (PAUSED) لحين تفعيلها من الإدارة',
    ],
    exclusionRulesEn: [
      'Paused by default until activated by admin strategy settings',
    ],
    backtestReference: 'Dedicated walk-forward & portfolio backtest (src/engine/strategies/trendPullbackScalper.ts)',
    sourceFile: 'src/engine/strategies/trendPullbackScalper.ts',
    config: { minScore: 65, targetPct: 1 },
  },
  {
    id: 'pumpCandidate',
    runtimeKey: 'pumpCandidate',
    nameAr: 'مصنف مرشح الانطلاق',
    nameEn: 'Pump Candidate Classifier',
    category: 'composite',
    status: 'ACTIVE',
    version: '1.0.0',
    versionHistory: [
      {
        version: '1.0.0',
        updatedAt: Date.parse('2026-12-01T00:00:00Z'),
        updatedBy: 'system',
        note: 'Detects accumulation coil / imminent pump setup while flagging already-pumped traps',
        status: 'ACTIVE',
        configSnapshot: { minScore: 60 },
      },
    ],
    defaultTimeframe: '1h',
    indicators: ['Compression Percentile', 'Taker Buy %', 'Trades Surge', 'Distance To Breakout'],
    inclusionRulesAr: [
      'انضغاط شديد قرب نقطة الاختراق مع ارتفاع سيولة المشتري (Taker Buy > 53%)',
    ],
    inclusionRulesEn: [
      'Tight coil near breakout level paired with elevated buyer aggression (Taker Buy)',
    ],
    exclusionRulesAr: [
      'يُحذّر تلقائياً إذا كانت العملة قد تضخمت بالفعل (already_pumped)',
    ],
    exclusionRulesEn: [
      'Triggers exclusion warning when classified as already_pumped',
    ],
    backtestReference: 'Classifier overlay evaluated on runtime scan stream',
    sourceFile: 'src/engine/strategies.ts',
    config: { minScore: 60 },
  },
];

export function mergeUnifiedStrategyRegistry(
  platformStrategies?: PlatformStrategy[] | null,
  settings?: ScannerSettings | null
): UnifiedStrategyDefinition[] {
  const byKey = new Map<string, PlatformStrategy>();
  for (const ps of platformStrategies || []) {
    byKey.set(ps.strategyKey, ps);
  }

  return CANONICAL_UNIFIED_STRATEGIES.map((base) => {
    const ps = byKey.get(base.id);
    const enabledInSettings =
      settings?.enabledStrategies && base.runtimeKey && base.runtimeKey in settings.enabledStrategies
        ? settings.enabledStrategies[base.runtimeKey as keyof typeof settings.enabledStrategies]
        : undefined;

    let resolvedStatus: UnifiedStrategyLifecycleStatus = base.status;
    if (ps?.status) {
      resolvedStatus = ps.status;
    } else if (ps && ps.isEnabled === false) {
      resolvedStatus = 'DISABLED';
    } else if (ps && ps.isEnabled === true && base.status === 'PAUSED') {
      resolvedStatus = 'ACTIVE';
    } else if (typeof enabledInSettings === 'boolean') {
      if (!enabledInSettings && base.id === 'trendPullbackScalper') {
        resolvedStatus = 'PAUSED';
      } else if (!enabledInSettings) {
        resolvedStatus = 'DISABLED';
      } else if (base.status === 'PAUSED') {
        resolvedStatus = 'ACTIVE';
      }
    }

    return {
      ...base,
      nameAr: ps?.nameAr || base.nameAr,
      nameEn: ps?.nameEn || base.nameEn,
      status: resolvedStatus,
      version: ps?.version || base.version,
      versionHistory:
        ps?.versionHistory && ps.versionHistory.length > 0
          ? ps.versionHistory
          : base.versionHistory,
      config: ps?.config ? { ...base.config, ...ps.config } : base.config,
    };
  });
}

export function buildProBtcContext(btcRegime: BtcRegimeSnapshot | null): ProBtcContextSnapshot {
  if (!btcRegime) {
    return {
      regime: 'unavailable',
      labelAr: 'بيانات BTC غير متاحة',
      labelEn: 'BTC data unavailable',
      trend5m: 'neutral',
      trend15m: 'neutral',
      trend1h: 'neutral',
      change5mPct: 0,
      change15mPct: 0,
      change1hPct: 0,
      blocksNewEntries: false,
    };
  }
  const infer1h: 'bullish' | 'bearish' | 'neutral' =
    btcRegime.trend1h ??
    (btcRegime.aboveEma21 && btcRegime.aboveEma50
      ? 'bullish'
      : !btcRegime.aboveEma21 && !btcRegime.aboveEma50
        ? 'bearish'
        : 'neutral');
  const trend5m = btcRegime.trend5m ?? (btcRegime.regime === 'risk_off' ? 'bearish' : 'neutral');
  const trend15m = btcRegime.trend15m ?? (btcRegime.regime === 'risk_off' ? 'bearish' : infer1h);
  return {
    regime: btcRegime.regime,
    labelAr: btcRegime.labelAr,
    labelEn: btcRegime.labelEn,
    trend5m,
    trend15m,
    trend1h: infer1h,
    change5mPct: btcRegime.change5mPct ?? 0,
    change15mPct: btcRegime.change15mPct ?? 0,
    change1hPct: btcRegime.change1hPct,
    blocksNewEntries: Boolean(btcRegime.blockNewAltcoinAlerts || btcRegime.regime === 'risk_off'),
  };
}

export function evaluateCoinProInsights(
  coin: UnifiedScanResult,
  btcRegime: BtcRegimeSnapshot | null,
  registry: readonly UnifiedStrategyDefinition[] = CANONICAL_UNIFIED_STRATEGIES,
  nowMs = Date.now()
): ProOpportunityInsight {
  const btcContext = buildProBtcContext(btcRegime);
  const byId = new Map(registry.map((item) => [item.id, item]));

  const missingDataFields: string[] = [];
  if (!Number.isFinite(coin.price) || coin.price <= 0) missingDataFields.push('price');
  if (!Number.isFinite(coin.quoteVolume) || coin.quoteVolume <= 0) missingDataFields.push('quoteVolume');
  if (
    !coin.referenceLevels ||
    !Number.isFinite(coin.referenceLevels.entryPrice) ||
    coin.referenceLevels.entryPrice <= 0 ||
    !Number.isFinite(coin.referenceLevels.stopLoss) ||
    coin.referenceLevels.stopLoss <= 0 ||
    !Number.isFinite(coin.referenceLevels.tp1) ||
    coin.referenceLevels.tp1 <= 0
  ) {
    missingDataFields.push('referenceLevels');
  }
  if (coin.preExplosion?.dataQuality === 'insufficient') {
    missingDataFields.push('preExplosionDataQuality');
  }

  const spreadPct =
    typeof coin.ignition?.spreadPct === 'number' && Number.isFinite(coin.ignition.spreadPct)
      ? coin.ignition.spreadPct
      : null;

  const getMinScore = (id: string, fallback: number) => {
    const raw = byId.get(id)?.config?.minScore ?? byId.get(id)?.config?.minPublishScore;
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
  };

  const evaluateVote = (
    id: string,
    score: number | undefined,
    timeframe: Timeframe,
    alignedCondition: boolean,
    conflictingCondition: boolean,
    insufficientCondition: boolean,
    summaryAr: string,
    summaryEn: string
  ): UnifiedStrategyVote => {
    const def = byId.get(id);
    const status = def?.status ?? 'ACTIVE';
    const cleanScore =
      typeof score === 'number' && Number.isFinite(score) && !insufficientCondition
        ? Math.max(0, Math.min(100, Math.round(score)))
        : 0;
    const isExcluded = status === 'DISABLED' || status === 'PAUSED';
    return {
      id,
      nameAr: def?.nameAr || id,
      nameEn: def?.nameEn || id,
      version: def?.version || '1.0.0',
      status,
      timeframe,
      score: cleanScore,
      aligned: !isExcluded && !insufficientCondition && alignedCondition,
      conflicting: !isExcluded && !insufficientCondition && !alignedCondition && conflictingCondition,
      insufficientData: insufficientCondition,
      summaryAr,
      summaryEn,
    };
  };

  const votes: UnifiedStrategyVote[] = [
    evaluateVote(
      'scalpingExplosion',
      coin.scalpingExplosion?.score,
      coin.scalpingExplosion?.timeframe || '5m',
      Boolean(
        coin.scalpingExplosion &&
          coin.scalpingExplosion.score >= getMinScore('scalpingExplosion', 62) &&
          coin.scalpingExplosion.phase !== 'overextended_exhaustion'
      ),
      Boolean(coin.scalpingExplosion?.phase === 'overextended_exhaustion' || (coin.scalpingExplosion?.score ?? 0) < 42),
      !coin.scalpingExplosion,
      coin.scalpingExplosion?.phaseAr || 'غير متاح',
      coin.scalpingExplosion?.phaseEn || 'Unavailable'
    ),
    evaluateVote(
      'earlyDetection',
      coin.earlyDetection?.score,
      coin.earlyDetection?.timeframe || '1h',
      Boolean(
        coin.earlyDetection &&
          coin.earlyDetection.score >= getMinScore('earlyDetection', 60) &&
          coin.earlyDetection.classification !== 'Failed Breakout' &&
          coin.earlyDetection.classification !== 'High Volatility Risk'
      ),
      Boolean(
        coin.earlyDetection?.classification === 'Failed Breakout' ||
          coin.earlyDetection?.classification === 'High Volatility Risk' ||
          coin.earlyDetection?.mtfAligned === false
      ),
      !coin.earlyDetection,
      coin.earlyDetection?.classificationAr || 'غير متاح',
      coin.earlyDetection?.classification || 'Unavailable'
    ),
    evaluateVote(
      'preBreakout',
      coin.preBreakout?.score,
      coin.preBreakout?.timeframe || '4h',
      Boolean(coin.preBreakout && coin.preBreakout.score >= getMinScore('preBreakout', 58) && coin.preBreakout.phase !== 'failed_breakout'),
      Boolean(coin.preBreakout?.phase === 'failed_breakout' || (coin.preBreakout?.score ?? 0) < 40),
      !coin.preBreakout,
      coin.preBreakout?.phaseAr || 'غير متاح',
      coin.preBreakout?.phaseEn || 'Unavailable'
    ),
    evaluateVote(
      'breakout',
      coin.breakout?.score,
      coin.breakout?.timeframe || '1h',
      Boolean(coin.breakout && coin.breakout.score >= getMinScore('breakout', 60) && coin.breakout.phase !== 'false_breakout_risk'),
      Boolean(coin.breakout?.phase === 'false_breakout_risk' || (coin.breakout?.score ?? 0) < 40),
      !coin.breakout,
      coin.breakout?.phaseAr || 'غير متاح',
      coin.breakout?.phaseEn || 'Unavailable'
    ),
    evaluateVote(
      'momentum',
      coin.momentum?.score,
      coin.momentum?.timeframe || '1h',
      Boolean(coin.momentum && coin.momentum.score >= getMinScore('momentum', 58)),
      Boolean(coin.momentum && coin.momentum.score < 42),
      !coin.momentum,
      coin.momentum?.phaseAr || 'غير متاح',
      coin.momentum?.phaseEn || 'Unavailable'
    ),
    evaluateVote(
      'scalping',
      coin.scalping?.score,
      coin.scalping?.timeframe || '5m',
      Boolean(coin.scalping && coin.scalping.score >= getMinScore('scalping', 58)),
      Boolean(coin.scalping && coin.scalping.score < 42),
      !coin.scalping,
      coin.scalping?.phaseAr || 'غير متاح',
      coin.scalping?.phaseEn || 'Unavailable'
    ),
    evaluateVote(
      'explosion',
      coin.explosion?.score,
      coin.explosion?.timeframe || '1h',
      Boolean(coin.explosion && coin.explosion.score >= getMinScore('explosion', 56)),
      Boolean(coin.explosion && coin.explosion.score < 35),
      !coin.explosion,
      coin.explosion?.phaseAr || 'غير متاح',
      coin.explosion?.phaseEn || 'Unavailable'
    ),
    evaluateVote(
      'mtf',
      coin.mtf?.score,
      coin.mtf?.primaryTimeframe || '1h',
      Boolean(coin.mtf && coin.mtf.aligned && coin.mtf.score >= 58),
      Boolean(coin.mtf && !coin.mtf.aligned),
      !coin.mtf,
      coin.mtf?.aligned ? 'توافق الأطر صاعد' : coin.mtf?.conflictSummaryAr || 'تعارض أطر',
      coin.mtf?.aligned ? 'Timeframes aligned' : coin.mtf?.conflictSummaryEn || 'Timeframe conflict'
    ),
    evaluateVote(
      'preExplosion',
      coin.preExplosion?.preExplosionScore,
      coin.preExplosion?.mtfMatrix?.primaryTf || '1h',
      Boolean(
        coin.preExplosion &&
          coin.preExplosion.dataQuality !== 'insufficient' &&
          coin.preExplosion.preExplosionScore >= getMinScore('preExplosion', 62)
      ),
      Boolean(
        coin.preExplosion &&
          (coin.preExplosion.mtfMatrix?.hasConflict ||
            coin.preExplosion.lifecycle?.stage === 'Failed Breakout' ||
            coin.preExplosion.lifecycle?.stage === 'Exhaustion')
      ),
      !coin.preExplosion || coin.preExplosion.dataQuality === 'insufficient',
      coin.preExplosion?.lifecycle?.stageAr || 'غير متاح',
      coin.preExplosion?.lifecycle?.stageEn || 'Unavailable'
    ),
    evaluateVote(
      'momentumConfirmation',
      coin.momentumConfirmation?.score,
      coin.momentumConfirmation?.timeframe || '15m',
      Boolean(
        coin.momentumConfirmation &&
          coin.momentumConfirmation.phase !== 'insufficient_data' &&
          coin.momentumConfirmation.candleClosed &&
          coin.momentumConfirmation.score >= getMinScore('momentumConfirmation', 60)
      ),
      Boolean(coin.momentumConfirmation && coin.momentumConfirmation.phase === 'weak'),
      !coin.momentumConfirmation || coin.momentumConfirmation.phase === 'insufficient_data',
      coin.momentumConfirmation?.phaseAr || 'بانتظار إغلاق الشمعة',
      coin.momentumConfirmation?.phaseEn || 'Awaiting closed candle'
    ),
    evaluateVote(
      'trendPullbackScalper',
      coin.trendPullbackScalper?.score,
      '5m',
      Boolean(coin.trendPullbackScalper?.ok && coin.trendPullbackScalper.score >= getMinScore('trendPullbackScalper', 60)),
      Boolean(coin.trendPullbackScalper && !coin.trendPullbackScalper.ok),
      !coin.trendPullbackScalper,
      coin.trendPullbackScalper?.reasonAr || 'غير مفعلة أو غير متاحة',
      coin.trendPullbackScalper?.reasonEn || 'Paused or unavailable'
    ),
    evaluateVote(
      'pumpCandidate',
      coin.pumpCandidate?.score,
      coin.pumpCandidate?.timeframe || '1h',
      Boolean(
        coin.pumpCandidate &&
          coin.pumpCandidate.stage !== 'already_pumped' &&
          coin.pumpCandidate.score >= getMinScore('pumpCandidate', 58)
      ),
      Boolean(coin.pumpCandidate?.stage === 'already_pumped'),
      !coin.pumpCandidate,
      coin.pumpCandidate?.stageAr || 'غير متاح',
      coin.pumpCandidate?.stageEn || 'Unavailable'
    ),
  ];

  // Separate ACTIVE alignment from TESTING & PAUSED/DISABLED so experimental/paused rules never inflate or distort primary alignment
  const activeAligned = votes.filter((v) => v.status === 'ACTIVE' && v.aligned);
  const activeConflicting = votes.filter((v) => v.status === 'ACTIVE' && v.conflicting);
  const testingAligned = votes.filter((v) => v.status === 'TESTING' && v.aligned);
  const pausedOrDisabledCount = votes.filter((v) => v.status === 'PAUSED' || v.status === 'DISABLED').length;

  const liquidityQualified = Number.isFinite(coin.quoteVolume) && coin.quoteVolume >= 1_000_000;
  const spreadAcceptable = spreadPct !== null && Number.isFinite(spreadPct) ? spreadPct <= 0.15 : false;
  if (spreadPct === null) {
    missingDataFields.push('spreadPct');
  }
  const spreadVeryWide = spreadPct !== null && spreadPct > 0.35;

  const compositeScore = Number.isFinite(coin.totalScore) ? Math.round(coin.totalScore) : 0;
  const reliabilityScore = Number.isFinite(coin.reliabilityScore) ? Math.round(coin.reliabilityScore!) : compositeScore;
  const preExplosionScore = Number.isFinite(coin.preExplosion?.preExplosionScore)
    ? Math.round(coin.preExplosion!.preExplosionScore)
    : 0;
  const rr = Number.isFinite(coin.referenceLevels?.riskRewardRatio) ? coin.referenceLevels.riskRewardRatio : 0;

  const isFailedOrExhausted =
    coin.earlyDetection?.classification === 'Failed Breakout' ||
    coin.scalpingExplosion?.phase === 'overextended_exhaustion' ||
    coin.pumpCandidate?.stage === 'already_pumped' ||
    coin.preExplosion?.lifecycle?.stage === 'Failed Breakout' ||
    coin.preExplosion?.lifecycle?.stage === 'Exhaustion';

  const isLateChasing = coin.ignition?.stage === 'late_chasing';

  const rejectionReasonsAr: string[] = [];
  const rejectionReasonsEn: string[] = [];
  const warningsAr: string[] = [];
  const warningsEn: string[] = [];

  if (missingDataFields.length > 0) {
    rejectionReasonsAr.push(`نقص بيانات أساسية (${missingDataFields.join('، ')}) — لا تُمنح نقاط إيجابية للنقص`);
    rejectionReasonsEn.push(`Missing core market fields (${missingDataFields.join(', ')}) — never scored positive`);
  }
  if (!liquidityQualified) {
    rejectionReasonsAr.push('السيولة اليومية أقل من 1M USDT المطلوبة لتأهيل الفئة A');
    rejectionReasonsEn.push('24h quote volume is below $1M USDT required for Grade A');
  }
  if (spreadPct !== null && !spreadAcceptable) {
    rejectionReasonsAr.push(`اتساع السبريد (${spreadPct.toFixed(2)}%) يتجاوز سقف الأمان 0.15%`);
    rejectionReasonsEn.push(`Bid-Ask spread (${spreadPct.toFixed(2)}%) exceeds 0.15% quality cap`);
  }
  if (btcContext.blocksNewEntries) {
    rejectionReasonsAr.push('البيتكوين في وضع حماية الهبوط (BTC Risk-Off) — يمنع منح الدرجة A');
    rejectionReasonsEn.push('BTC is in Risk-Off dump protection — blocks Grade A classification');
  } else if (btcContext.regime === 'caution' && btcContext.trend5m === 'bearish' && btcContext.trend15m === 'bearish') {
    warningsAr.push('البيتكوين ضعيف على 5m و15m في وضع حذر');
    warningsEn.push('BTC 5m and 15m trends are bearish under caution regime');
  }
  if (isFailedOrExhausted) {
    rejectionReasonsAr.push('حالة فنية سلبية: فشل اختراق أو تشبع/تضخم مفرط');
    rejectionReasonsEn.push('Adverse technical state: Failed Breakout or overextension');
  }
  if (isLateChasing) {
    warningsAr.push('السعر ابتعد عن منطقة الدخول المثالية (خطر المطاردة المتأخرة)');
    warningsEn.push('Price extended past optimal watch zone (late chasing risk)');
  }
  if (activeConflicting.length > activeAligned.length && activeAligned.length > 0) {
    rejectionReasonsAr.push(`تضارب الاستراتيجيات (${activeConflicting.length} مخالفة مقابل ${activeAligned.length} مؤيدة)`);
    rejectionReasonsEn.push(`Strategy conflict outweighs support (${activeConflicting.length} conflicting vs ${activeAligned.length} aligned)`);
  } else if (activeConflicting.length >= 3) {
    warningsAr.push(`يوجد تعارض جزئي في ${activeConflicting.length} محركات نشطة`);
    warningsEn.push(`Partial disagreement detected across ${activeConflicting.length} active engines`);
  }
  if (rr > 0 && rr < 1.25) {
    rejectionReasonsAr.push(`نسبة العائد للمخاطرة (${rr.toFixed(2)}x) دون الحد الأدنى 1.25x`);
    rejectionReasonsEn.push(`Risk/Reward ratio (${rr.toFixed(2)}x) is below 1.25x floor`);
  }
  if (coin.mtf && !coin.mtf.aligned) {
    warningsAr.push(coin.mtf.conflictSummaryAr);
    warningsEn.push(coin.mtf.conflictSummaryEn);
  }
  if (spreadPct === null) {
    warningsAr.push('بيانات عمق السبريد اللحظي غير متاحة في هذه اللقطة');
    warningsEn.push('Live spread snapshot is unavailable in this feed');
  }

  // Deterministic strict A / B / C / REJECT classifier
  // IMPORTANT: Score >= 75 alone can NEVER grant Grade A if any structural gate fails!
  let grade: ProOpportunityGrade = 'REJECT';
  const hasCriticalDataFailure =
    missingDataFields.includes('price') ||
    missingDataFields.includes('referenceLevels') ||
    missingDataFields.includes('quoteVolume');

  const severeLiquidityFail = !Number.isFinite(coin.quoteVolume) || coin.quoteVolume < 300_000;
  const zeroSupport = activeAligned.length === 0 && testingAligned.length === 0;
  const severeConflict = activeConflicting.length > activeAligned.length + 1;

  if (
    hasCriticalDataFailure ||
    severeLiquidityFail ||
    spreadVeryWide ||
    isFailedOrExhausted ||
    zeroSupport ||
    compositeScore < 42 ||
    (btcContext.blocksNewEntries && activeAligned.length < 3) ||
    severeConflict
  ) {
    grade = 'REJECT';
  } else if (
    liquidityQualified &&
    spreadAcceptable &&
    !btcContext.blocksNewEntries &&
    !isLateChasing &&
    rr >= 1.25 &&
    compositeScore >= 75 &&
    reliabilityScore >= 65 &&
    activeAligned.length >= 4 &&
    activeConflicting.length <= 2
  ) {
    grade = 'A';
  } else if (
    coin.quoteVolume >= 500_000 &&
    (spreadPct === null || spreadPct <= 0.25) &&
    !isFailedOrExhausted &&
    compositeScore >= 58 &&
    activeAligned.length >= 2 &&
    activeAligned.length >= activeConflicting.length
  ) {
    grade = 'B';
  } else {
    grade = 'C';
  }

  const gradeLabels: Record<ProOpportunityGrade, { ar: string; en: string }> = {
    A: { ar: 'فرصة مؤهلة من الفئة A', en: 'Grade A · High-Quality Setup' },
    B: { ar: 'فرصة مشروطة من الفئة B', en: 'Grade B · Conditional Setup' },
    C: { ar: 'مراقبة مبكرة / حذر C', en: 'Grade C · Early Watch / Caution' },
    REJECT: { ar: 'مستبعدة من التأهل (REJECT)', en: 'REJECT · Failed Quality Gates' },
  };

  const watchZoneLow = Number.isFinite(coin.referenceLevels?.watchZoneLow) && coin.referenceLevels.watchZoneLow > 0
    ? coin.referenceLevels.watchZoneLow
    : Number((coin.referenceLevels?.entryPrice * 0.995 || coin.price * 0.995).toFixed(8));
  const watchZoneHigh = Number.isFinite(coin.referenceLevels?.watchZoneHigh) && coin.referenceLevels.watchZoneHigh > 0
    ? coin.referenceLevels.watchZoneHigh
    : Number((coin.referenceLevels?.entryPrice * 1.005 || coin.price * 1.005).toFixed(8));

  const reasonsAr = Array.from(new Set([
    ...(coin.appearanceReasonsAr || []),
    ...(coin.ignition?.reasonsAr || []),
  ])).slice(0, 4);
  const reasonsEn = Array.from(new Set([
    ...(coin.appearanceReasonsEn || []),
    ...(coin.ignition?.reasonsEn || []),
  ])).slice(0, 4);

  const stageAr =
    coin.preExplosion?.lifecycle?.stageAr ||
    coin.ignition?.stageAr ||
    coin.earlyDetection?.classificationAr ||
    'قيد الرصد';
  const stageEn =
    coin.preExplosion?.lifecycle?.stageEn ||
    coin.ignition?.stageEn ||
    coin.earlyDetection?.classification ||
    'Watch';

  const educationalNoteAr =
    grade === 'A'
      ? `تتوافق ${activeAligned.length} استراتيجيات نشطة مع سيولة تتجاوز 1M USDT وسياق BTC غير مانع. يلزم الحفاظ على مستوى الإبطال الموضح لتفادي الانعكاسات.`
      : grade === 'B'
        ? `تظهر ${coin.symbol} توافقاً مقبولاً (${activeAligned.length} مؤيدة)، لكنها تنتظر تحسن السيولة/التأكيد أو تراجع تحذير (${rejectionReasonsAr[0] || 'المخاطر المتوسطة'}) قبل ترقيتها للفئة A.`
        : grade === 'C'
          ? `مرحلة مراقبة أولية فقط: الدرجة أو السيولة أو التوافق غير كافٍ للدخول المباشر؛ يُفضّل مراقبة نطاق المراقبة وعدم المطاردة.`
          : `تم استبعاد ${coin.symbol} آلياً من محاكاة الدخول بسبب: ${rejectionReasonsAr[0] || 'عدم استيفاء شروط الجودة والسيولة'}.`;

  const educationalNoteEn =
    grade === 'A'
      ? `${activeAligned.length} active strategies align with >= $1M liquidity and non-blocking BTC context. Respect invalidation levels to manage reversal risk.`
      : grade === 'B'
        ? `${coin.symbol} shows moderate confluence (${activeAligned.length} aligned) with pending confirmation or caution (${rejectionReasonsEn[0] || 'moderate risk'}).`
        : grade === 'C'
          ? `Early watch only: confluence, liquidity, or confirmation is insufficient for immediate virtual execution.`
          : `${coin.symbol} was filtered out automatically due to: ${rejectionReasonsEn[0] || 'unmet quality or liquidity gates'}.`;

  const staleThresholdMs = 5 * 60_000;
  const evaluatedAt = coin.updatedAt || nowMs;
  const isStale = nowMs - evaluatedAt > staleThresholdMs;

  return {
    symbol: coin.symbol,
    baseAsset: coin.baseAsset,
    grade,
    gradeLabelAr: gradeLabels[grade].ar,
    gradeLabelEn: gradeLabels[grade].en,
    compositeScore,
    reliabilityScore,
    preExplosionScore,
    primaryTimeframe: coin.earlyDetection?.timeframe || coin.scalpingExplosion?.timeframe || '1h',
    price: coin.price,
    priceChangePercent: coin.priceChangePercent,
    quoteVolume: coin.quoteVolume,
    liquidityQualified,
    spreadPct,
    spreadAcceptable,
    unusualVolume: Boolean(coin.unusualVolume),
    volumeRatio20: coin.primaryIndicators?.volumeRatio20 ?? 0,
    takerBuyPct: coin.ignition?.takerBuyPct ?? 50,
    rsi: coin.primaryIndicators?.rsi ?? 50,
    alignedStrategies: activeAligned,
    conflictingStrategies: activeConflicting,
    pausedOrDisabledCount,
    testingVotesCount: testingAligned.length,
    strategyVotes: votes,
    btcContext,
    watchZone: { low: watchZoneLow, high: watchZoneHigh },
    levels: {
      entry: coin.referenceLevels?.entryPrice || coin.price,
      sl: coin.referenceLevels?.stopLoss || 0,
      tp1: coin.referenceLevels?.tp1 || 0,
      tp2: coin.referenceLevels?.tp2 || 0,
      tp3: coin.referenceLevels?.tp3 || 0,
      rr,
    },
    paperEligible: grade === 'A' || grade === 'B',
    lifecycleStageEn: stageEn,
    lifecycleStageAr: stageAr,
    reasonsAr,
    reasonsEn,
    rejectionReasonsAr,
    rejectionReasonsEn,
    warningsAr: Array.from(new Set(warningsAr)),
    warningsEn: Array.from(new Set(warningsEn)),
    missingDataFields,
    educationalNoteAr,
    educationalNoteEn,
    dataSource: 'LIVE MARKET DATA',
    evaluatedAt,
    isStale,
    binanceUrl: coin.binanceUrl,
  };
}

const GRADE_RANK: Record<ProOpportunityGrade, number> = {
  A: 4,
  B: 3,
  C: 2,
  REJECT: 1,
};

export function buildProInsightsSnapshot(
  results: UnifiedScanResult[],
  btcRegime: BtcRegimeSnapshot | null,
  options?: {
    platformStrategies?: PlatformStrategy[] | null;
    settings?: ScannerSettings | null;
    nowMs?: number;
  }
): ProInsightsSnapshot {
  const nowMs = options?.nowMs ?? Date.now();
  const registry = mergeUnifiedStrategyRegistry(options?.platformStrategies, options?.settings);
  const btcContext = buildProBtcContext(btcRegime);

  const items = results
    .map((coin) => evaluateCoinProInsights(coin, btcRegime, registry, nowMs))
    .sort((a, b) => {
      const rankDiff = GRADE_RANK[b.grade] - GRADE_RANK[a.grade];
      if (rankDiff !== 0) return rankDiff;
      const scoreDiff = b.compositeScore - a.compositeScore;
      if (scoreDiff !== 0) return scoreDiff;
      return b.quoteVolume - a.quoteVolume;
    });

  const gradeCounts: Record<ProOpportunityGrade, number> = {
    A: 0,
    B: 0,
    C: 0,
    REJECT: 0,
  };
  let liquidityQualifiedCount = 0;
  let unusualVolumeCount = 0;
  let lastScanUpdatedAt: number | null = null;

  for (const item of items) {
    gradeCounts[item.grade]++;
    if (item.liquidityQualified) liquidityQualifiedCount++;
    if (item.unusualVolume) unusualVolumeCount++;
    if (lastScanUpdatedAt === null || item.evaluatedAt > lastScanUpdatedAt) {
      lastScanUpdatedAt = item.evaluatedAt;
    }
  }

  const top3 = items.filter((item) => item.grade !== 'REJECT').slice(0, 3);
  const isStale = lastScanUpdatedAt === null ? true : nowMs - lastScanUpdatedAt > 5 * 60_000;

  const marketWarningsAr: string[] = [];
  const marketWarningsEn: string[] = [];

  if (btcContext.blocksNewEntries) {
    marketWarningsAr.push('تحذير السوق العام: البيتكوين في حالة Risk-Off وتم تعليق تأهيل الفئة A.');
    marketWarningsEn.push('Global market guard: BTC is Risk-Off; Grade A qualification is suspended.');
  } else if (btcContext.regime === 'caution') {
    marketWarningsAr.push('سياق البيتكوين حذر: يُنصح بالاكتفاء بالفرص ذات السيولة العالية والتوافق المتين.');
    marketWarningsEn.push('BTC Caution regime: prioritize high-liquidity setups with tight spreads.');
  }
  if (items.length > 0 && isStale) {
    marketWarningsAr.push('لقطة المسح لم تُحدّث منذ أكثر من 5 دقائق — تحقق من حالة الماسح.');
    marketWarningsEn.push('Latest scan snapshot is older than 5 minutes — verify scanner status.');
  }

  return {
    generatedAt: nowMs,
    lastScanUpdatedAt,
    totalAnalyzed: items.length,
    liquidityQualifiedCount,
    unusualVolumeCount,
    gradeCounts,
    btcContext,
    marketWarningsAr,
    marketWarningsEn,
    top3,
    items,
    registry,
    dataSource: 'LIVE MARKET DATA',
    isStale,
  };
}
