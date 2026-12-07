/**
 * Canonical, read-only strategy inventory.
 *
 * This catalog documents verified implementations and research candidates.
 * It deliberately does not register evaluators, change scanner behavior,
 * enable strategies, or connect anything to order execution.
 */

export type StrategyCatalogKind =
  | 'implemented_entry_strategy'
  | 'implemented_composite_engine'
  | 'supporting_signal_evaluator'
  | 'supporting_filter_or_feature'
  | 'research_candidate'
  | 'execution_method'
  | 'research_model';

export type StrategyImplementationStatus =
  | 'implemented_and_backtested'
  | 'implemented_dedicated_backtest'
  | 'implemented_not_independently_backtested'
  | 'supporting_component'
  | 'research_only'
  | 'not_verified_in_repository';

export interface StrategyCatalogRecord {
  /** Stable catalog key; not a runtime StrategyId. */
  id: string;
  nameEn: string;
  nameAr: string;
  kind: StrategyCatalogKind;
  status: StrategyImplementationStatus;
  sourceFiles: readonly string[];
  sourceSymbols: readonly string[];
  runtimeStrategyId?: string;
  backtest: 'standard' | 'dedicated' | 'not_standalone' | 'not_implemented';
  descriptionAr: string;
  descriptionEn: string;
  overlapNotesAr?: string;
  overlapNotesEn?: string;
}

export const IMPLEMENTED_STRATEGIES = [
  {
    id: 'scalping-explosion',
    nameEn: 'Scalping Explosion',
    nameAr: 'سكالبينغ الانفجار',
    kind: 'implemented_entry_strategy',
    status: 'implemented_and_backtested',
    sourceFiles: ['src/engine/strategies.ts', 'src/engine/backtest.ts'],
    sourceSymbols: ['evaluateScalpingExplosion', 'runBacktest'],
    runtimeStrategyId: 'scalpingExplosion',
    backtest: 'standard',
    descriptionAr: 'محرك دخول قصير الأجل يقيّم مراحل الانفجار السعري والزخم والحجم والتأكيدات الفنية.',
    descriptionEn: 'Short-horizon entry evaluator for price expansion phases, momentum, volume, and technical confirmation.',
    overlapNotesAr: 'يتشارك بعض أدلة الزخم والحجم مع Momentum وBreakout وPre-Explosion؛ لا تُحسب أصواته كتأكيد مستقل تلقائياً.',
    overlapNotesEn: 'Shares momentum and volume evidence with Momentum, Breakout, and Pre-Explosion; votes must not be assumed independent.',
  },
  {
    id: 'early-detection',
    nameEn: 'Advanced Early Detection',
    nameAr: 'الكشف المبكر المتقدم',
    kind: 'implemented_entry_strategy',
    status: 'implemented_and_backtested',
    sourceFiles: ['src/engine/strategies.ts', 'src/engine/backtest.ts'],
    sourceSymbols: ['evaluateEarlyDetection', 'runBacktest'],
    runtimeStrategyId: 'earlyDetection',
    backtest: 'standard',
    descriptionAr: 'يرصد اقتراب السعر من المقاومة والانضغاط وتحسن الزخم مع فحص إطار تأكيد.',
    descriptionEn: 'Detects resistance proximity, compression, improving momentum, and confirmation-timeframe context.',
  },
  {
    id: 'explosion',
    nameEn: 'Explosion / Oversold Rebound',
    nameAr: 'الانفجار / الارتداد من التشبع البيعي',
    kind: 'implemented_entry_strategy',
    status: 'implemented_and_backtested',
    sourceFiles: ['src/engine/strategies.ts', 'src/engine/backtest.ts'],
    sourceSymbols: ['evaluateExplosion', 'runBacktest'],
    runtimeStrategyId: 'explosion',
    backtest: 'standard',
    descriptionAr: 'يجمع التشبع البيعي واختبار الحد السفلي لبولينجر وتحسن MACD والحجم والشموع الانعكاسية والدعم.',
    descriptionEn: 'Combines oversold conditions, lower Bollinger tests, improving MACD, volume, reversal candles, and support.',
    overlapNotesAr: 'يتداخل مع Mean Reversion وBollinger Bounce كفكرة بحثية؛ لا يعني ذلك أنها مطابقة.',
    overlapNotesEn: 'Conceptually overlaps with Mean Reversion and Bollinger Bounce research, but is not identical.',
  },
  {
    id: 'pre-breakout',
    nameEn: 'Pre-Breakout',
    nameAr: 'ما قبل الاختراق',
    kind: 'implemented_entry_strategy',
    status: 'implemented_and_backtested',
    sourceFiles: ['src/engine/strategies.ts', 'src/engine/backtest.ts'],
    sourceSymbols: ['evaluatePreBreakout', 'runBacktest'],
    runtimeStrategyId: 'preBreakout',
    backtest: 'standard',
    descriptionAr: 'يرصد الانضغاط وتقارب المتوسطات والتمركز قرب المقاومة وتحسن الزخم قبل الاختراق.',
    descriptionEn: 'Detects compression, moving-average convergence, resistance proximity, and improving momentum before a breakout.',
  },
  {
    id: 'momentum',
    nameEn: 'Momentum',
    nameAr: 'الزخم',
    kind: 'implemented_entry_strategy',
    status: 'implemented_and_backtested',
    sourceFiles: ['src/engine/strategies.ts', 'src/engine/backtest.ts'],
    sourceSymbols: ['evaluateMomentum', 'runBacktest'],
    runtimeStrategyId: 'momentum',
    backtest: 'standard',
    descriptionAr: 'يقيّم استمرار الزخم واتجاه المتوسطات وMACD والحجم.',
    descriptionEn: 'Evaluates momentum continuation using moving-average structure, MACD, and volume evidence.',
    overlapNotesAr: 'تداخل مرتفع محتمل مع Scalping Explosion وBreakout؛ يلزم فصل الأدلة الفريدة.',
    overlapNotesEn: 'Potentially high overlap with Scalping Explosion and Breakout; unique evidence must be isolated.',
  },
  {
    id: 'scalping',
    nameEn: 'Scalping',
    nameAr: 'السكالبينغ',
    kind: 'implemented_entry_strategy',
    status: 'implemented_and_backtested',
    sourceFiles: ['src/engine/strategies.ts', 'src/engine/backtest.ts'],
    sourceSymbols: ['evaluateScalping', 'runBacktest'],
    runtimeStrategyId: 'scalping',
    backtest: 'standard',
    descriptionAr: 'تقييم سكالبينغ قصير الأجل يستخدم EMA 9/21 وVWAP وRSI والحجم وMACD وEMA 200 وATR.',
    descriptionEn: 'Short-term scalp evaluator using EMA 9/21, VWAP, RSI, volume, MACD, EMA 200, and ATR.',
  },
  {
    id: 'breakout',
    nameEn: 'Breakout',
    nameAr: 'الاختراق',
    kind: 'implemented_entry_strategy',
    status: 'implemented_and_backtested',
    sourceFiles: ['src/engine/strategies.ts', 'src/engine/backtest.ts'],
    sourceSymbols: ['evaluateBreakout', 'runBacktest'],
    runtimeStrategyId: 'breakout',
    backtest: 'standard',
    descriptionAr: 'يقيّم تجاوز المقاومة مع الحجم والتوسع السعري والزخم وتوافق الاتجاه.',
    descriptionEn: 'Evaluates resistance breaks with volume, price expansion, momentum, and trend alignment.',
  },
  {
    id: 'trend-pullback-scalper',
    nameEn: 'Trend Pullback Scalper',
    nameAr: 'سكالبينغ الارتداد مع الاتجاه',
    kind: 'implemented_entry_strategy',
    status: 'implemented_dedicated_backtest',
    sourceFiles: ['src/engine/strategies/trendPullbackScalper.ts'],
    sourceSymbols: ['evaluateTrendPullback', 'runTrendPullbackBacktest', 'runTrendPullbackPortfolioBacktest'],
    runtimeStrategyId: 'trendPullbackScalper',
    backtest: 'dedicated',
    descriptionAr: 'استراتيجية مستقلة تبحث عن ارتداد منظم داخل اتجاه، ولها اختبار تاريخي مخصص واختبار محفظة.',
    descriptionEn: 'Independent trend-pullback entry strategy with dedicated walk-forward and portfolio backtests.',
    overlapNotesAr: 'موجودة في الكود لكنها معطلة افتراضياً في إعدادات المنصة.',
    overlapNotesEn: 'Implemented but disabled by default in platform settings.',
  },
  {
    id: 'pre-explosion-radar',
    nameEn: 'Pre-Explosion Radar',
    nameAr: 'رادار ما قبل الانفجار',
    kind: 'implemented_composite_engine',
    status: 'implemented_and_backtested',
    sourceFiles: ['src/engine/preExplosion.ts', 'src/engine/backtest.ts', 'server/scannerRunner.ts'],
    sourceSymbols: ['evaluatePreExplosionEngine'],
    backtest: 'standard',
    descriptionAr: 'محرك مركب يدمج التراكم والانضغاط وتدفق الأوامر وبنية السوق والزخم والأطر الزمنية والسيولة.',
    descriptionEn: 'Composite engine combining accumulation, squeeze, order flow, market structure, momentum, timeframe alignment, and liquidity.',
    overlapNotesAr: 'يُحسب محركاً مستقلاً في الجرد، لكن مكوّناته السبعة ليست سبع استراتيجيات منفصلة.',
    overlapNotesEn: 'Counted as one composite engine; its seven evidence pillars are not seven separate strategies.',
  },
] as const satisfies readonly StrategyCatalogRecord[];

export const SUPPORTING_CAPABILITIES = [
  {
    id: 'mtf-alignment',
    nameEn: 'Multi-Timeframe Alignment',
    nameAr: 'توافق الأطر الزمنية',
    kind: 'supporting_filter_or_feature',
    status: 'supporting_component',
    sourceFiles: ['src/engine/strategies.ts'],
    sourceSymbols: ['evaluateMultiTimeframe', 'buildTimeframeBiasRow'],
    runtimeStrategyId: 'mtf',
    backtest: 'not_standalone',
    descriptionAr: 'طبقة تأكيد ومحاذاة بين الأطر الزمنية وليست مولد دخول مستقل.',
    descriptionEn: 'Timeframe alignment and confirmation layer, not an independent entry generator.',
  },
  {
    id: 'pump-candidate',
    nameEn: 'Pump Candidate Classifier',
    nameAr: 'مصنف مرشح الانطلاق',
    kind: 'supporting_signal_evaluator',
    status: 'supporting_component',
    sourceFiles: ['src/engine/strategies.ts'],
    sourceSymbols: ['evaluatePumpCandidate'],
    backtest: 'not_standalone',
    descriptionAr: 'يصنف مرشح الانطلاق ومراحله؛ لا يُعامل وحده كاستراتيجية دخول مستقلة.',
    descriptionEn: 'Classifies pump candidates and stages; not treated as a standalone entry strategy.',
  },
  {
    id: 'ignition-confluence',
    nameEn: 'Ignition Confluence',
    nameAr: 'توافق إشارات الاشتعال',
    kind: 'supporting_signal_evaluator',
    status: 'supporting_component',
    sourceFiles: ['src/engine/strategies.ts'],
    sourceSymbols: ['evaluateIgnitionConfluence'],
    backtest: 'not_standalone',
    descriptionAr: 'يجمع أصوات الاستراتيجيات والأدلة في تقييم توافق، وليس استراتيجية مستقلة.',
    descriptionEn: 'Aggregates strategy votes and evidence into a confluence assessment.',
  },
  {
    id: 'investment-outlook',
    nameEn: 'Investment Outlook',
    nameAr: 'التوقع الاستثماري',
    kind: 'supporting_signal_evaluator',
    status: 'supporting_component',
    sourceFiles: ['src/engine/strategies.ts'],
    sourceSymbols: ['evaluateInvestmentOutlook'],
    backtest: 'not_standalone',
    descriptionAr: 'تقييم أفق استثماري وليس مولد إشارة سكالبينغ.',
    descriptionEn: 'Investment-horizon assessment, not a scalp-entry strategy.',
  },
  {
    id: 'accumulation-detection',
    nameEn: 'Accumulation Detection',
    nameAr: 'كشف التجميع',
    kind: 'supporting_signal_evaluator',
    status: 'supporting_component',
    sourceFiles: ['src/engine/preExplosion.ts'],
    sourceSymbols: ['analyzeAccumulation'],
    backtest: 'not_standalone',
    descriptionAr: 'مكوّن أدلة داخل Pre-Explosion يقيس خصائص التجميع.',
    descriptionEn: 'Evidence component inside Pre-Explosion that measures accumulation characteristics.',
  },
  {
    id: 'volatility-squeeze',
    nameEn: 'Volatility Squeeze Detection',
    nameAr: 'كشف انضغاط التذبذب',
    kind: 'supporting_signal_evaluator',
    status: 'supporting_component',
    sourceFiles: ['src/engine/preExplosion.ts'],
    sourceSymbols: ['analyzeVolatilitySqueeze'],
    backtest: 'not_standalone',
    descriptionAr: 'مكوّن يقيس انضغاط Bollinger/Keltner ولا يحدد اتجاه الصفقة بمفرده.',
    descriptionEn: 'Measures Bollinger/Keltner compression and does not independently determine trade direction.',
  },
  {
    id: 'liquidity-sweep-detection',
    nameEn: 'Liquidity Sweep Detection',
    nameAr: 'كشف كنس السيولة',
    kind: 'supporting_signal_evaluator',
    status: 'supporting_component',
    sourceFiles: ['src/engine/preExplosion.ts'],
    sourceSymbols: ['detectLiquiditySweep'],
    backtest: 'not_standalone',
    descriptionAr: 'كشف كنس السيولة موجود كمكوّن؛ استراتيجية Sweep-Reclaim مستقلة غير مثبتة بعد.',
    descriptionEn: 'Sweep detection exists as a component; a standalone Sweep-Reclaim strategy is not yet verified.',
  },
  {
    id: 'order-flow-intelligence',
    nameEn: 'Order Flow / CVD / Order Book',
    nameAr: 'تدفق الأوامر وCVD ودفتر الأوامر',
    kind: 'supporting_filter_or_feature',
    status: 'supporting_component',
    sourceFiles: ['src/engine/whales.ts'],
    sourceSymbols: ['computeOrderFlowIntelligence', 'computeCvdMetrics', 'analyzeOrderBookDepth'],
    backtest: 'not_standalone',
    descriptionAr: 'مجموعة ميزات ميكروهيكلية للسوق وليست استراتيجية دخول واحدة.',
    descriptionEn: 'Market-microstructure features, not a single entry strategy.',
  },
  {
    id: 'risk-and-entry-guards',
    nameEn: 'Entry Timing, Anti-Chop, Liquidity and BTC Guards',
    nameAr: 'فلاتر التوقيت ومنع التذبذب والسيولة وBTC',
    kind: 'supporting_filter_or_feature',
    status: 'supporting_component',
    sourceFiles: ['src/engine/scalpingAuto.ts', 'src/engine/btcGuard.ts'],
    sourceSymbols: ['evaluateAntiChopGuard', 'evaluateEntryTimingPullback', 'evaluateOrderFlowTrapGuard', 'evaluatePreExecutionLiquidity', 'evaluateBtcRegimeGuard'],
    backtest: 'not_standalone',
    descriptionAr: 'فلاتر قبول أو منع وحماية؛ لا تُحتسب استراتيجيات مستقلة.',
    descriptionEn: 'Eligibility and protection filters; not independent strategies.',
  },
] as const satisfies readonly StrategyCatalogRecord[];

export const RESEARCH_CANDIDATES = [
  ['ema-9-21-retest', 'EMA 9/21 Cross and Retest', 'تقاطع EMA 9/21 وإعادة الاختبار', 'research_candidate', 'منهج تقاطع وإعادة اختبار يحتاج قواعد دخول وإبطال مستقلة.'],
  ['multima-tsl', 'MultiMA TSL', 'MultiMA TSL', 'research_candidate', 'مرشح بحثي؛ لم يثبت وجود منفذ مستقل له في المستودع.'],
  ['supertrend-dynamic-volatility', 'SuperTrend Dynamic Volatility', 'SuperTrend للتذبذب الديناميكي', 'research_candidate', 'مرشح بحثي؛ لا يخلط مع ATR أو مرشحات الاتجاه الحالية.'],
  ['bollinger-stoch-bounce', 'Bollinger + Stochastic Bounce', 'ارتداد بولينجر وStochastic', 'research_candidate', 'مرشح بحثي قريب مفاهيمياً من Explosion لكنه يحتاج مواصفات مستقلة.'],
  ['binhv45', 'BinHV45', 'BinHV45', 'research_candidate', 'مرشح من المراجع؛ لم يثبت وجود تنفيذه في المستودع.'],
  ['clucmay72018', 'ClucMay72018', 'ClucMay72018', 'research_candidate', 'مرشح من المراجع؛ لم يثبت وجود تنفيذه في المستودع.'],
  ['combined-binh-cluc', 'CombinedBinHAndCluc', 'CombinedBinHAndCluc', 'research_candidate', 'استراتيجية مركبة مرشحة تحتاج التحقق من استقلال قواعدها عن BinHV45 وClucMay.'],
  ['orderbook-imbalance-tape-reading', 'Order Book Imbalance and Tape Reading', 'اختلال دفتر الأوامر وقراءة الصفقات', 'research_candidate', 'البيانات الداعمة موجودة جزئياً؛ يلزم تعريف قواعد دخول مستقلة واختبارها.'],
  ['vwap-intraday-confluence', 'VWAP Intraday Confluence / Reclaim', 'توافق VWAP واستعادته', 'research_candidate', 'VWAP مستخدم كميزة/فلتر؛ لم يثبت وجود استراتيجية VWAP مستقلة.'],
  ['session-breakout-ict', 'Session Breakout / ICT Killzones', 'اختراق الجلسات / ICT Killzones', 'research_candidate', 'مرشح بحثي يحتاج تعريف الجلسات والتوقيت والاختبار الملائم.'],
  ['impulse-momentum-continuation', 'Pure Impulse Momentum Continuation', 'استمرار زخم الاندفاع', 'research_candidate', 'مرشح قد يتداخل مع Momentum الحالي؛ يلزم إثبات قواعد مميزة.'],
  ['macd-rsi-cci', 'MACD + RSI + CCI', 'MACD وRSI وCCI', 'research_candidate', 'تركيبة مؤشرات مرشحة وليست منفذة مستقلة حالياً.'],
  ['supertrend-trend-following', 'SuperTrend Trend Following', 'اتباع الاتجاه باستخدام SuperTrend', 'research_candidate', 'لم يثبت وجود SuperTrend evaluator مستقل.'],
  ['extended-turtle', 'Extended Turtle System', 'نظام السلحفاة المطوّر', 'research_candidate', 'مرشح اختراق قنوات يحتاج قواعد حجم ومخاطر وخروج واختبار.'],
  ['ichimoku', 'Ichimoku Cloud', 'سحابة إيشيموكو', 'research_candidate', 'لم يثبت وجود استراتيجية إيشيموكو مستقلة.'],
  ['rsi-divergence', 'RSI Divergence', 'دايفرجنس RSI', 'research_candidate', 'حسابات الدايفرجنس موجودة كميزات؛ استراتيجية مستقلة غير مثبتة.'],
  ['trend-momentum-stack', 'Trend-Momentum Stack', 'تجميعة الاتجاه والزخم', 'research_candidate', 'مرشح مركب قد يتداخل مع Momentum وMTF وVWAP.'],
  ['mean-reversion', 'Mean Reversion', 'العودة إلى المتوسط', 'research_candidate', 'فئة بحثية أوسع من Explosion؛ يجب تحديد شروطها الخاصة.'],
  ['liquidity-sweep-reclaim', 'Liquidity Sweep Reclaim', 'كنس السيولة ثم الاستعادة', 'research_candidate', 'كشف الكنس موجود؛ قواعد reclaim كاستراتيجية مستقلة غير مثبتة.'],
  ['turtle-soup', 'Turtle Soup Pattern', 'نمط Turtle Soup', 'research_candidate', 'مرشح انعكاس بعد اختراق كاذب؛ لم يثبت وجود منفذ مستقل.'],
  ['onchain-news-momentum', 'On-Chain / News Momentum', 'زخم الأخبار وبيانات السلسلة', 'research_candidate', 'يتطلب مصادر بيانات مستقلة؛ لا يثبت وجود تغذية أو تنفيذ في الكود الحالي.'],
] as const;

export const ADDITIONAL_RESEARCH_CANDIDATES = [
  // Additional research families collected for deduplicated review. None are wired to runtime.
  ['time-series-momentum', 'Time-Series Momentum', 'زخم السلسلة الزمنية', 'research_candidate', 'يقيس استمرار عائد الأصل عبر الزمن؛ يجب فصله عن Momentum الحالي بتعريف نافذة وفرضية واختبار مستقل.'],
  ['cross-sectional-momentum', 'Cross-Sectional Momentum', 'الزخم المقارن بين الأصول', 'research_candidate', 'يرتب الأصول نسبياً حسب أدائها؛ مختلف عن قياس زخم الأصل منفرداً.'],
  ['adaptive-trend-following', 'Adaptive Trend Following', 'اتباع الاتجاه التكيفي', 'research_candidate', 'عائلة تتكيف مع تغير الاتجاه والتقلب؛ تحتاج تحديد آلية التكيف ومنع إعادة تسمية فلاتر الاتجاه.'],
  ['donchian-channel-breakout', 'Donchian Channel Breakout', 'اختراق قنوات دونشيان', 'research_candidate', 'تطبيق محدد لفكرة الاختراق؛ يقارن مع Breakout وExtended Turtle قبل اعتباره مستقلاً.'],
  ['adx-dmi-trend', 'ADX / DMI Trend Model', 'نموذج ADX وDMI للاتجاه', 'research_candidate', 'قد يكون مصنف اتجاه أو فلتر قوة؛ لا يُعد دخولاً مستقلاً إلا بوجود قواعد كاملة.'],
  ['aroon-trend', 'Aroon Trend Model', 'نموذج Aroon للاتجاه', 'research_candidate', 'يقيس توقيت القمم والقيعان؛ يحتاج فرضية دخول وإبطال مستقلة.'],
  ['zscore-mean-reversion', 'Z-Score Mean Reversion', 'العودة للمتوسط باستخدام Z-Score', 'research_candidate', 'صياغة إحصائية قابلة للاختبار لفئة Mean Reversion؛ تُدمج معها إن لم تختلف الفرضية.'],
  ['keltner-channel-reversion', 'Keltner Channel Reversion', 'العودة من قنوات Keltner', 'research_candidate', 'مرشح نطاقات تقلب؛ يقارن مع Bollinger Bounce وExplosion لتجنب التكرار.'],
  ['pairs-trading', 'Pairs Trading', 'تداول الأزواج', 'research_candidate', 'يدرس فروق الأسعار بين أصلين مرتبطين؛ يتطلب اختبار استقرار العلاقة وتكاليف التنفيذ.'],
  ['cointegration-spread', 'Cointegration Spread Model', 'نموذج فروق التكامل المشترك', 'research_candidate', 'منهج إحصائي لتحديد علاقة طويلة الأجل بين سلسلتين؛ ليس مرادفاً لكل Pairs Trading.'],
  ['statistical-arbitrage', 'Statistical Arbitrage', 'المراجحة الإحصائية', 'research_candidate', 'عائلة أوسع لاكتشاف الانحرافات الإحصائية؛ تحتاج تعريفاً تشغيلياً قبل تسجيل استراتيجية محددة.'],
  ['basket-relative-value', 'Basket Relative Value', 'القيمة النسبية لسلة أصول', 'research_candidate', 'يقارن سلة أصول أو عوامل؛ يتطلب تعريف أوزان السلة وإعادة التوازن.'],
  ['lead-lag-analysis', 'Lead-Lag Relationship Model', 'نموذج العلاقات القائدة والمتأخرة', 'research_candidate', 'يختبر سبق حركة أصل لحركة آخر؛ يجب ضبط التزامن والسببية الزائفة.'],
  ['market-neutral-spread', 'Market-Neutral Spread Research', 'أبحاث فروق محايدة للسوق', 'research_candidate', 'تصميم بحثي لتقليل التعرض لاتجاه السوق؛ ليس استراتيجية دخول مكتملة بذاته.'],
  ['volatility-regime-classifier', 'Volatility Regime Classifier', 'مصنف أنظمة التقلب', 'research_candidate', 'يصنف بيئات التقلب لاختيار نماذج مناسبة؛ أداة اختيار/تصفية وليست إشارة دخول مستقلة.'],
  ['volatility-expansion', 'Volatility Expansion Model', 'نموذج توسع التقلب', 'research_candidate', 'يدرس الانتقال من انكماش إلى توسع؛ يقارن مع Squeeze وPre-Breakout.'],
  ['regime-switching', 'Regime-Switching Model', 'نموذج تبدل أنظمة السوق', 'research_candidate', 'يقدر انتقال السوق بين حالات؛ يستخدم كطبقة سياق حتى تثبت قواعد مستقلة.'],
  ['change-point-detection', 'Change-Point Detection', 'اكتشاف نقاط تغير النظام', 'research_candidate', 'يكتشف تغير خصائص السلسلة؛ أداة تحليلية تحتاج سياسة قرار مستقلة.'],
  ['tail-risk-model', 'Tail-Risk / Extreme-Move Model', 'نموذج مخاطر الذيل والحركات المتطرفة', 'research_candidate', 'يقيس الأحداث النادرة والمخاطر القصوى؛ يصنف ضمن نماذج المخاطر لا استراتيجيات الدخول.'],
  ['volume-profile-research', 'Volume Profile Research', 'أبحاث ملف الحجم السعري', 'research_candidate', 'يحلل توزيع الحجم حسب مستويات السعر؛ يتطلب قواعد مستقلة إذا أريد تحويله لاستراتيجية.'],
  ['spread-dynamics', 'Bid-Ask Spread Dynamics', 'ديناميكية فارق العرض والطلب', 'research_candidate', 'يدرس تغير الفارق والسيولة؛ مكون ميكروهيكلي وليس إشارة اتجاهية منفردة.'],
  ['market-impact-model', 'Market Impact Model', 'نموذج أثر حجم التداول على السعر', 'research_candidate', 'يقدر أثر الأوامر والسيولة؛ يستخدم في تقييم جودة البيانات والافتراضات.'],
  ['random-forest-classifier', 'Random Forest Classifier', 'مصنف Random Forest', 'research_candidate', 'نموذج تعلم آلي؛ لا يصبح استراتيجية إلا مع ميزات وهدف وقواعد قرار واختبار زمني.'],
  ['xgboost-classifier', 'XGBoost Classifier', 'مصنف XGBoost', 'research_candidate', 'نموذج أشجار معزز؛ يحتاج ضبطاً زمنياً ومقارنة خارج العينة.'],
  ['svm-classifier', 'Support Vector Machine', 'آلة المتجهات الداعمة', 'research_candidate', 'نموذج تصنيف؛ يجب فحص المعايرة والانحياز وتسرب البيانات.'],
  ['hidden-markov-regime', 'Hidden Markov Model', 'نموذج ماركوف المخفي', 'research_candidate', 'نموذج حالات سوق خفية؛ يصنف ضمن نماذج الأنظمة لا استراتيجية دخول جاهزة.'],
  ['bayesian-decision-model', 'Bayesian Decision Model', 'نموذج القرار البايزي', 'research_candidate', 'يحدث تقديرات عدم اليقين مع البيانات؛ يحتاج سياسة قرار محددة.'],
  ['temporal-cnn', 'Temporal Convolutional Network', 'شبكة التفافية زمنية TCN', 'research_candidate', 'بنية تعلم عميق للسلاسل الزمنية؛ نموذج بحثي وليس استراتيجية جاهزة.'],
  ['transformer-time-series', 'Time-Series Transformer', 'Transformer للسلاسل الزمنية', 'research_candidate', 'بنية تعلم عميق؛ تتطلب بيانات كافية واختباراً زمنياً صارماً.'],
  ['ensemble-learning', 'Ensemble Learning', 'التعلم التجميعي', 'research_candidate', 'يجمع نماذج متعددة؛ يجب قياس تنوع أخطائها لا مجرد زيادة عدد الأصوات.'],
  ['network-activity-onchain', 'On-Chain Network Activity', 'نشاط الشبكة على السلسلة', 'research_candidate', 'مؤشرات نشاط الشبكة؛ يتطلب موفري بيانات وتحققاً من التغطية والتأخير.'],
  ['exchange-flow-analysis', 'Exchange Flow Analysis', 'تحليل تدفقات المنصات', 'research_candidate', 'يدرس تدفقات الأصول من وإلى المنصات؛ يحتاج مصدر بيانات موثوقاً.'],
  ['social-sentiment', 'Social Sentiment Analysis', 'تحليل المعنويات الاجتماعية', 'research_candidate', 'يحلل محتوى عاماً؛ يحتاج إزالة الضجيج والتلاعب والروبوتات.'],
  ['news-event-classification', 'News Event Classification', 'تصنيف أحداث الأخبار', 'research_candidate', 'يصنف الأخبار والأحداث؛ يجب قياس وقت النشر والتأخر وأثر الحدث تاريخياً.'],
  ['developer-activity', 'Developer Activity Research', 'أبحاث نشاط المطورين', 'research_candidate', 'عامل أساسي طويل الأفق وليس إشارة سكالبينغ مباشرة.'],
  ['token-supply-analysis', 'Token Supply and Unlock Analysis', 'تحليل العرض وفتح الرموز', 'research_candidate', 'يدرس العرض والتوزيع ومواعيد الفتح؛ عامل سياقي يحتاج مصادر موثقة.'],
  ['variable-moving-average-rule', 'Variable Moving Average Rules', 'قواعد المتوسط المتحرك المتغير', 'research_candidate', 'عائلة قواعد قصيرة الأجل دُرست على بيانات دقيقة؛ تسجل كمتغير بحثي ضمن المتوسطات ولا تعد مستقلة قبل إثبات اختلاف الفرضية.'],
  ['filter-rule-scalping', 'Intraday Filter Rules', 'قواعد الفلترة خلال اليوم', 'research_candidate', 'عائلة قواعد فنية قصيرة الأفق؛ تتداخل مع الزخم والاختراق، وتحتاج تعريفاً مستقلاً قبل فصلها.'],
  ['support-resistance-intraday', 'Intraday Support / Resistance Rules', 'قواعد الدعم والمقاومة اللحظية', 'research_candidate', 'عائلة بحثية للاختراق والارتداد حول مستويات السعر؛ تتداخل مع Breakout وPre-Breakout وMean Reversion.'],
  ['intraday-momentum', 'Intraday Momentum', 'الزخم خلال اليوم', 'research_candidate', 'فرضية زخم قصيرة الأفق موثقة في أبحاث العملات الرقمية؛ تُعامل كنسخة أفق زمني من Momentum لا كصوت مستقل تلقائياً.'],
  ['intraday-reversal', 'Intraday Reversal', 'الانعكاس خلال اليوم', 'research_candidate', 'فرضية انعكاس قصيرة الأفق موثقة في أبحاث العملات الرقمية؛ ترتبط بعائلة Mean Reversion ويجب اختبارها منفصلة زمنياً.'],
  ['intraday-chart-patterns', 'One-Minute Chart Pattern Research', 'أبحاث الأنماط السعرية على إطار الدقيقة', 'research_candidate', 'عائلة أنماط سعرية دُرست على بيانات دقيقة؛ لا تعد استراتيجية مكتملة دون تعريف آلي موحد واختبار خارج العينة.'],
  ['momentum-confirmation-pending-pr70', 'Momentum Confirmation (Pending PR #70)', 'تأكيد الزخم — طلب دمج #70', 'research_candidate', 'تنفيذ بحثي موجود في فرع PR #70 ويجمع RSI وBollinger وMACD والحجم وEMA21؛ غير موجود في main وغير مفعّل، ويظل مرشحاً حتى مراجعة الدمج والاختبارات.'],
] as const;

export const ALL_RESEARCH_CANDIDATES = [
  ...RESEARCH_CANDIDATES,
  ...ADDITIONAL_RESEARCH_CANDIDATES,
] as const;

export const EXECUTION_METHODS = [
  { id: 'time-based-exit', nameEn: 'Time-Based Exit', nameAr: 'الخروج الزمني', descriptionAr: 'قاعدة خروج يمكن إرفاقها باستراتيجية، وليست استراتيجية دخول مستقلة.' },
  { id: 'dca', nameEn: 'Dollar-Cost Averaging (DCA)', nameAr: 'متوسط التكلفة (DCA)', descriptionAr: 'أسلوب توزيع دخول/إضافة مراكز، وليس مولد إشارة مستقل.' },
  { id: 'grid', nameEn: 'Grid Method', nameAr: 'التداول الشبكي', descriptionAr: 'أسلوب إدارة أوامر ضمن نطاق، وليس استراتيجية إشارة اتجاهية.' },
] as const;

export const RESEARCH_MODELS = [
  { id: 'garch', nameEn: 'GARCH(1,1)', nameAr: 'نموذج GARCH(1,1)', descriptionAr: 'نموذج لتقدير التذبذب؛ ليس استراتيجية دخول مستقلة دون قواعد قرار.' },
  { id: 'logistic-regression', nameEn: 'Logistic Regression', nameAr: 'الانحدار اللوجستي', descriptionAr: 'مصنف احتمالي مقترح لإشارات الميزات؛ يحتاج بيانات تدريب واختبار زمني.' },
  { id: 'lstm', nameEn: 'LSTM', nameAr: 'LSTM', descriptionAr: 'بنية تعلم عميق بحثية وليست استراتيجية مكتملة بحد ذاتها.' },
  { id: 'gru', nameEn: 'GRU', nameAr: 'GRU', descriptionAr: 'بنية تعلم عميق بحثية وليست استراتيجية مكتملة بحد ذاتها.' },
  { id: 'dqn', nameEn: 'Deep Q-Network', nameAr: 'التعلم المعزز DQN', descriptionAr: 'نموذج تعلم معزز بحثي؛ لا يساوي استراتيجية جاهزة أو مثبتة.' },
] as const;

export const ALL_STRATEGY_CATALOG_RECORDS = [
  ...IMPLEMENTED_STRATEGIES,
  ...SUPPORTING_CAPABILITIES,
] as const;

const catalogIds = ALL_STRATEGY_CATALOG_RECORDS.map((entry) => entry.id);
if (new Set(catalogIds).size !== catalogIds.length) {
  throw new Error('Duplicate canonical strategy catalog id detected.');
}
