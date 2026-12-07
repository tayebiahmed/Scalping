import type { StrategyId } from '../../engine/types.ts';

export type StrategyCenterKind =
  | 'entry_strategy'
  | 'composite_engine'
  | 'helper_tool'
  | 'detection_stage'
  | 'research_candidate';

export type DocumentationStatus =
  | 'verified_from_code'
  | 'partial'
  | 'undocumented';

export interface StrategyEvidence {
  file: string;
  symbol: string;
  line: number;
}

export interface StrategyField {
  key: string;
  labelAr: string;
  labelEn: string;
  valueAr: string;
  valueEn: string;
  evidence: StrategyEvidence[];
}

export interface StrategyRegistryRecord {
  id: string;
  strategyIds: StrategyId[];
  nameAr: string;
  nameEn: string;
  kind: StrategyCenterKind;
  documentationStatus: DocumentationStatus;
  defaultEnabled: boolean | null;
  backtestStatus: 'standard_backtest' | 'dedicated_backtest' | 'not_in_standard_backtest' | 'not_applicable';
  timeframesAr: string;
  timeframesEn: string;
  evidence: StrategyEvidence[];
  fields: StrategyField[];
}

const ev = (file: string, symbol: string, line: number): StrategyEvidence => ({ file, symbol, line });
const fld = (
  key: string, labelAr: string, labelEn: string, valueAr: string, valueEn: string,
  file: string, symbol: string, line: number
): StrategyField => ({
  key, labelAr, labelEn, valueAr, valueEn, evidence: [ev(file, symbol, line)],
});

const S = 'src/engine/strategies.ts';
const P = 'src/engine/preExplosion.ts';
const A = 'src/engine/scalpingAuto.ts';
const Q = 'src/engine/quantIntelligence.ts';

export const strategyRegistry: readonly StrategyRegistryRecord[] = [
  {
    id: 'scalpingExplosion', strategyIds: ['scalpingExplosion'],
    nameAr: 'سكالبينغ الانفجار', nameEn: 'Scalping Explosion',
    kind: 'entry_strategy', documentationStatus: 'partial', defaultEnabled: true,
    backtestStatus: 'standard_backtest', timeframesAr: 'إطار السكالبينغ الافتراضي 5m؛ ويُقيّم أيضاً على 3m و15m في مسار السكالبينغ الورقي.',
    timeframesEn: 'Default scalping timeframe 5m; also evaluated on 3m and 15m in the paper-scalping path.',
    evidence: [ev(S, 'evaluateScalpingExplosion', 1023), ev('server/scannerRunner.ts', 'evaluateScalpingExplosion', 1412), ev('src/engine/defaultSettings.ts', 'scalpingExplosion', 53), ev('src/engine/backtest.ts', 'evaluateScalpingExplosion', 232)],
    fields: [
      fld('logic','المنطق','Logic','يرصد اندفاع الشمعة مقارنةً بـ ATR، وارتفاع الحجم، وكسر المقاومة الدقيقة أو الحد العلوي لبولينجر، وتسارع EMA9/EMA21 فوق VWAP.','Scores candle impulse versus ATR, volume surge, micro-resistance/Bollinger break, and EMA9/21 acceleration above VWAP.',S,'evaluateScalpingExplosion',1023),
      fld('indicators','المؤشرات','Indicators','ATR، حجم التداول النسبي، VWAP، EMA9/EMA21، MACD، RSI، مقاومة دقيقة وبولينجر.','ATR, relative volume, VWAP, EMA9/EMA21, MACD, RSI, micro-resistance and Bollinger Bands.',S,'evaluateScalpingExplosion',1030),
      fld('entry','شروط الإشارة','Signal conditions','يُصنّف الانطلاق عند درجة 70 فأكثر مع اندفاع وحجم قويين؛ ويصنّف بداية الاشتعال عند درجة 50 فأكثر مع شروط الحجم. ليست هذه دالة إرسال أمر.','The evaluator labels an impulse as exploding at score >=70 with strong impulse/volume, and ignition-starting at score >=50 with volume conditions. It does not submit orders.',S,'evaluateScalpingExplosion',1152),
      fld('exit','الخروج','Exit','لا توجد قواعد خروج داخل دالة التقييم؛ غير موثق هنا.','No exit rules are implemented in this evaluator; undocumented here.',S,'evaluateScalpingExplosion',1175),
      fld('invalidation','إبطال الإشارة','Invalidation','يخصم من الدرجة عند RSI أعلى من 79، أو ذيل علوي مرتفع، أو شمعة ممتدة أكثر من 2.8 ATR، أو حجم غير كافٍ.','Score penalties apply for RSI >79, a large upper wick, an impulse >2.8 ATR, or insufficient volume.',S,'evaluateScalpingExplosion',1129),
      fld('risk','المخاطر','Risk','يرصد خطر المطاردة والتمدد؛ لا يحسب حجم مركز أو وقف خسارة في هذه الدالة.','Flags chasing/overextension risk; position sizing and stop placement are not handled here.',S,'evaluateScalpingExplosion',1139),
      fld('defaults','الإعداد الافتراضي','Default','مفعّلة افتراضياً؛ الإطار الافتراضي مأخوذ من settings.timeframes.scalping.','Enabled by default; timeframe comes from settings.timeframes.scalping.', 'src/engine/defaultSettings.ts','DEFAULT_ENABLED_STRATEGIES',52),
    ],
  },
  {
    id: 'earlyDetection', strategyIds: ['earlyDetection'],
    nameAr: 'الكشف المبكر المتقدم', nameEn: 'Advanced Early Detection',
    kind: 'detection_stage', documentationStatus: 'partial', defaultEnabled: true,
    backtestStatus: 'standard_backtest', timeframesAr: 'الإطار الأساسي 1h وإطار التأكيد 4h افتراضياً.',
    timeframesEn: 'Primary 1h and confirmation 4h by default.',
    evidence: [ev(S,'evaluateEarlyDetection',800),ev('server/scannerRunner.ts','evaluateEarlyDetection',1377),ev('src/engine/defaultSettings.ts','earlyDetection',97),ev('src/engine/backtest.ts','evaluateEarlyDetection',210)],
    fields: [
      fld('logic','المنطق','Logic','يرصد الانضغاط، تراكم الحجم، تحول الزخم، بنية سعرية أسفل المقاومة، وتأكيد الإطار الأعلى. مخرجاته مراحل مراقبة وليست أمراً تنفيذياً.','Detects compression, volume accumulation, momentum shift, structure below resistance, and higher-timeframe confirmation. It emits stages, not an execution order.',S,'evaluateEarlyDetection',850),
      fld('indicators','المؤشرات','Indicators','بولينجر، نسب الحجم، MACD، RSI، ميول EMA، المقاومة، ATR، وتوافق الإطار الأعلى.','Bollinger, volume ratios, MACD, RSI, EMA slopes, resistance, ATR, and higher-timeframe alignment.',S,'evaluateEarlyDetection',850),
      fld('entry','شروط الإشارة','Signal conditions','يصدر تصنيف Near Breakout عند قرب المقاومة مع تحول الزخم ودرجة 60 فأكثر؛ ويصدر Breakout Confirmed بشروط إغلاق وحجم أقوى.','Emits Near Breakout when near resistance with momentum shift and score >=60; Breakout Confirmed requires stronger close/volume conditions.',S,'evaluateEarlyDetection',943),
      fld('exit','الخروج','Exit','لا توجد قواعد خروج للصفقة داخل هذه الدالة؛ غير موثق.','No trade exit rules in this evaluator; undocumented.',S,'evaluateEarlyDetection',985),
      fld('invalidation','إبطال الإشارة','Invalidation','يخفض الدرجة عند تعارض MTF أو فشل الاختراق أو ارتفاع المخاطر.','Score is reduced for MTF conflict, failed breakout, or high volatility risk.',S,'evaluateEarlyDetection',911),
      fld('defaults','الإعداد الافتراضي','Default','مفعّلة افتراضياً؛ 1h أساسي و4h تأكيد.','Enabled by default; 1h primary and 4h confirmation.','src/engine/defaultSettings.ts','DEFAULT_ENABLED_STRATEGIES',52),
    ],
  },
  {
    id: 'explosion', strategyIds: ['explosion'],
    nameAr: 'ارتداد التشبع والطلب', nameEn: 'Oversold Support Rebound',
    kind: 'entry_strategy', documentationStatus: 'partial', defaultEnabled: true,
    backtestStatus: 'standard_backtest', timeframesAr: 'explosionConfig.timeframe؛ الافتراضي 1h.',
    timeframesEn: 'explosionConfig.timeframe; defaults to 1h.',
    evidence: [ev(S,'evaluateExplosion',48),ev('server/scannerRunner.ts','evaluateExplosion',1392),ev('src/engine/defaultSettings.ts','explosionConfig',107),ev('src/engine/backtest.ts','evaluateExplosion',220)],
    fields: [
      fld('logic','المنطق','Logic','يجمع التشبع البيعي، اختبار الحد السفلي لبولينجر، Stoch RSI، الحجم، تحسن MACD، شمعة انعكاس، والقرب من الدعم.','Scores oversold RSI, lower Bollinger test, Stoch RSI, volume, improving MACD, bullish reversal candle, and support proximity.',S,'evaluateExplosion',52),
      fld('indicators','المؤشرات','Indicators','RSI، Bollinger Bands، Stoch RSI، حجم 20 شمعة، MACD، شموع انعكاس، دعم محلي.','RSI, Bollinger Bands, Stoch RSI, 20-bar volume ratio, MACD, reversal candles, local support.',S,'evaluateExplosion',52),
      fld('entry','شروط الإشارة','Signal conditions','مرحلة rebound_trigger عند درجة 70 فأكثر مع شمعة انعكاس صاعدة؛ وما دون ذلك يبقى مراقبة.','rebound_trigger requires score >=70 and a bullish reversal candle; lower scores remain watch states.',S,'evaluateExplosion',137),
      fld('exit','الخروج','Exit','لا توجد قواعد خروج داخل المقيم؛ غير موثق.','No exit rules in the evaluator; undocumented.',S,'evaluateExplosion',148),
      fld('invalidation','إبطال الإشارة','Invalidation','عوامل سلبية عند بقاء السعر أسفل EMA50 وEMA9 أسفل EMA21، أو غياب شمعة انعكاس، أو ضعف الحجم.','Negative factors include price below EMA50 with EMA9 below EMA21, no reversal candle, or weak volume.',S,'evaluateExplosion',122),
      fld('defaults','الإعداد الافتراضي','Default','مفعّلة؛ RSI threshold=20، Bollinger period=20، StdDev=2، Stoch period=14، relative volume threshold=1.5.','Enabled; RSI threshold 20, Bollinger period 20, StdDev 2, Stoch period 14, relative-volume threshold 1.5.','src/engine/defaultSettings.ts','createDefaultSettings',107),
    ],
  },
  {
    id: 'preBreakout', strategyIds: ['preBreakout'],
    nameAr: 'ما قبل الاختراق', nameEn: 'Pre-Breakout',
    kind: 'detection_stage', documentationStatus: 'partial', defaultEnabled: true,
    backtestStatus: 'standard_backtest', timeframesAr: '4h افتراضياً.',
    timeframesEn: '4h by default.',
    evidence: [ev(S,'evaluatePreBreakout',164),ev('server/scannerRunner.ts','evaluatePreBreakout',1395),ev('src/engine/defaultSettings.ts','preBreakout',98),ev('src/engine/backtest.ts','evaluatePreBreakout',224)],
    fields: [
      fld('logic','المنطق','Logic','يقيس ضغط بولينجر، قرب السعر من المقاومة، تقارب EMA9/21، موضع السعر ضمن نطاق بولينجر، RSI، MACD، الحجم، واستقرار ATR.','Measures Bollinger compression, resistance proximity, EMA9/21 convergence, price location in the band, RSI, MACD, volume, and ATR stability.',S,'evaluatePreBreakout',164),
      fld('indicators','المؤشرات','Indicators','Bollinger width، EMA9/21، RSI، MACD histogram، volume ratio، ATR، المقاومة.','Bollinger width, EMA9/21, RSI, MACD histogram, volume ratio, ATR, resistance.',S,'evaluatePreBreakout',170),
      fld('entry','شروط الإشارة','Signal conditions','يعرض مراحل compression_only وcompression_momentum وnear_breakout وconfirmed_breakout؛ لا يحوّل كل مرحلة إلى دخول.','Emits compression_only, compression_momentum, near_breakout, and confirmed_breakout stages; not every stage is an entry.',S,'evaluatePreBreakout',283),
      fld('exit','الخروج','Exit','لا توجد قواعد خروج للصفقة داخل هذه الدالة؛ غير موثق.','No trade exit rules in this evaluator; undocumented.',S,'evaluatePreBreakout',329),
      fld('invalidation','إبطال الإشارة','Invalidation','يعرف failed_breakout عند رفض السعر والعودة داخل النطاق؛ ويخفض الثقة عند ضعف الضغط أو الحجم.','Flags failed_breakout when price rejects and returns inside the range; weak compression/volume reduce confidence.',S,'evaluatePreBreakout',283),
      fld('defaults','الإعداد الافتراضي','Default','مفعّلة؛ إطار ما قبل الاختراق الافتراضي 4h.','Enabled; default pre-breakout timeframe 4h.','src/engine/defaultSettings.ts','DEFAULT_ENABLED_STRATEGIES',52),
    ],
  },
  {
    id: 'momentum', strategyIds: ['momentum'],
    nameAr: 'الزخم', nameEn: 'Momentum',
    kind: 'entry_strategy', documentationStatus: 'partial', defaultEnabled: true,
    backtestStatus: 'standard_backtest', timeframesAr: '1h افتراضياً.',
    timeframesEn: '1h by default.',
    evidence: [ev(S,'evaluateMomentum',345),ev('server/scannerRunner.ts','evaluateMomentum',1402),ev('src/engine/defaultSettings.ts','momentum',99),ev('src/engine/backtest.ts','evaluateMomentum',228)],
    fields: [
      fld('logic','المنطق','Logic','يقيس ترتيب EMA الصاعد، RSI ضمن نطاق الزخم، MACD الإيجابي المتسارع، الحجم النسبي، السعر فوق VWAP، واختبار قمة 50 شمعة.','Scores bullish EMA stack, RSI momentum zone, positive accelerating MACD, relative volume, price above VWAP, and prior 50-bar high test.',S,'evaluateMomentum',345),
      fld('indicators','المؤشرات','Indicators','EMA9/21/50/200، RSI، MACD، volume ratio، VWAP، قمة 50 شمعة، ATR%.','EMA9/21/50/200, RSI, MACD, volume ratio, VWAP, 50-bar high, ATR%.',S,'evaluateMomentum',365),
      fld('entry','شروط الإشارة','Signal conditions','healthy_momentum عند درجة 70 فأكثر؛ وbuilding مرحلة أقل تأكيداً.','healthy_momentum at score >=70; building is a lower-confirmation state.',S,'evaluateMomentum',441),
      fld('exit','الخروج','Exit','لا توجد قواعد خروج داخل المقيم؛ غير موثق.','No exit rules in evaluator; undocumented.',S,'evaluateMomentum',455),
      fld('invalidation','إبطال الإشارة','Invalidation','يضع تحذيرات عند التمدد الزائد أو ATR أعلى من 4.5%.','Warns on overextension or ATR above 4.5%.',S,'evaluateMomentum',423),
      fld('defaults','الإعداد الافتراضي','Default','مفعّلة؛ إطار الزخم الافتراضي 1h.','Enabled; default momentum timeframe 1h.','src/engine/defaultSettings.ts','DEFAULT_ENABLED_STRATEGIES',52),
    ],
  },
  {
    id: 'scalping', strategyIds: ['scalping'],
    nameAr: 'السكالبينغ', nameEn: 'Scalping Engine',
    kind: 'entry_strategy', documentationStatus: 'partial', defaultEnabled: true,
    backtestStatus: 'standard_backtest', timeframesAr: '5m افتراضياً؛ كما يُقيّم على 3m و5m و15m في نتائج السكالبينغ.',
    timeframesEn: '5m by default; also evaluated at 3m, 5m and 15m in scalping outputs.',
    evidence: [ev(S,'evaluateScalping',471),ev('server/scannerRunner.ts','evaluateScalping',1411),ev('src/engine/defaultSettings.ts','scalping',100),ev('src/engine/backtest.ts','evaluateScalping',236)],
    fields: [
      fld('logic','المنطق','Logic','يقيس توافق EMA9 أعلى EMA21، السعر فوق VWAP، RSI بين 45 و68، حجم نسبي أعلى من 1.3، MACD إيجابي، السعر فوق EMA200، وATR ضمن نطاق السكالبينغ.','Scores EMA9>EMA21, price above VWAP, RSI 45–68, relative volume >1.3, positive MACD, price above EMA200, and scalping-range ATR.',S,'evaluateScalping',471),
      fld('indicators','المؤشرات','Indicators','EMA9/21/200، VWAP، RSI، volume ratio، MACD، ATR%.','EMA9/21/200, VWAP, RSI, volume ratio, MACD, ATR%.',S,'evaluateScalping',475),
      fld('entry','شروط الإشارة','Signal conditions','scalp_ready عند درجة 70 فأكثر؛ scalp_watch عند درجة 45 فأكثر.','scalp_ready at score >=70; scalp_watch at score >=45.',S,'evaluateScalping',552),
      fld('exit','الخروج','Exit','لا توجد قواعد خروج داخل المقيم؛ غير موثق.','No exit rules in evaluator; undocumented.',S,'evaluateScalping',563),
      fld('invalidation','إبطال الإشارة','Invalidation','ATR أقل من 0.08% أو أعلى من 1.5% يضيف عوامل سلبية.','ATR below 0.08% or above 1.5% adds negative factors.',S,'evaluateScalping',541),
      fld('defaults','الإعداد الافتراضي','Default','مفعّلة؛ إطار الإعداد الافتراضي 5m.','Enabled; default setting timeframe 5m.','src/engine/defaultSettings.ts','DEFAULT_ENABLED_STRATEGIES',52),
    ],
  },
  {
    id: 'breakout', strategyIds: ['breakout'],
    nameAr: 'تأكيد الاختراق', nameEn: 'Breakout Confirmation',
    kind: 'entry_strategy', documentationStatus: 'partial', defaultEnabled: true,
    backtestStatus: 'standard_backtest', timeframesAr: '1h افتراضياً.',
    timeframesEn: '1h by default.',
    evidence: [ev(S,'evaluateBreakout',579),ev('server/scannerRunner.ts','evaluateBreakout',1433),ev('src/engine/defaultSettings.ts','breakout',102),ev('src/engine/backtest.ts','evaluateBreakout',240)],
    fields: [
      fld('logic','المنطق','Logic','يتطلب إغلاقاً فوق المقاومة، وحجماً داعماً، واتساع بولينجر، وتحسن MACD، وتوافق EMA50/200، وإغلاقاً نظيفاً.','Requires close above resistance, supporting volume, Bollinger expansion, improving MACD, EMA50/200 trend alignment, and a clean close.',S,'evaluateBreakout',579),
      fld('indicators','المؤشرات','Indicators','المقاومة، volume ratio، Bollinger width، MACD، EMA50/200، الذيول والرفض داخل الشمعة.','Resistance, volume ratio, Bollinger width, MACD, EMA50/200, candle wicks and rejection.',S,'evaluateBreakout',600),
      fld('entry','شروط الإشارة','Signal conditions','breakout_confirmed عندما يغلق السعر فوق المقاومة وتبلغ الدرجة 75 فأكثر.','breakout_confirmed when price closes above resistance with score >=75.',S,'evaluateBreakout',672),
      fld('exit','الخروج','Exit','لا توجد قواعد خروج داخل المقيم؛ غير موثق.','No exit rules in evaluator; undocumented.',S,'evaluateBreakout',690),
      fld('invalidation','إبطال الإشارة','Invalidation','يرصد intrabar rejection والذيل العلوي وضعف الحجم كخطر اختراق كاذب.','Flags intrabar rejection, upper wick, and weak volume as false-breakout risk.',S,'evaluateBreakout',656),
      fld('defaults','الإعداد الافتراضي','Default','مفعّلة؛ إطار الاختراق الافتراضي 1h.','Enabled; default breakout timeframe 1h.','src/engine/defaultSettings.ts','DEFAULT_ENABLED_STRATEGIES',52),
    ],
  },
  {
    id: 'mtf', strategyIds: ['mtf'],
    nameAr: 'توافق الأطر الزمنية', nameEn: 'Multi-Timeframe Alignment',
    kind: 'helper_tool', documentationStatus: 'verified_from_code', defaultEnabled: true,
    backtestStatus: 'not_in_standard_backtest', timeframesAr: 'الإعداد الافتراضي 1h و4h، مع صفوف أطر إضافية عند توفرها.',
    timeframesEn: 'Defaults to 1h and 4h, with additional timeframe rows when available.',
    evidence: [ev(S,'evaluateMultiTimeframe',734),ev('server/scannerRunner.ts','evaluateMultiTimeframe',1444),ev('src/engine/defaultSettings.ts','mtfPrimary',104)],
    fields: [
      fld('logic','المنطق','Logic','يبني انحياز كل إطار من الاتجاه وEMA وMACD وVWAP، ثم يحسب درجة التوافق ويخصم عند التعارض. لا ينشئ دخولاً مستقلاً.','Builds timeframe bias from trend, EMA, MACD and VWAP, then scores alignment and penalizes conflicts. It does not create an independent entry.',S,'evaluateMultiTimeframe',734),
      fld('indicators','المؤشرات','Indicators','EMA alignment، MACD، VWAP، trend bias.','EMA alignment, MACD, VWAP, trend bias.',S,'buildTimeframeBiasRow',706),
      fld('entry','الدخول','Entry','أداة تأكيد/فلترة فقط؛ لا توجد إشارة دخول مستقلة.','Confirmation/filter only; no independent entry signal.',S,'evaluateMultiTimeframe',783),
      fld('exit','الخروج','Exit','غير منطبق.','Not applicable.',S,'evaluateMultiTimeframe',783),
      fld('risk','المخاطر','Risk','يخفض الدرجة عند التعارض بين الإطار الأساسي وإطار التأكيد.','Reduces score when primary and confirmation timeframes conflict.',S,'evaluateMultiTimeframe',769),
    ],
  },
  {
    id: 'trendPullbackScalper', strategyIds: ['trendPullbackScalper'],
    nameAr: 'سكالبينغ التراجع مع الاتجاه', nameEn: 'Trend Pullback Scalper',
    kind: 'entry_strategy', documentationStatus: 'partial', defaultEnabled: false,
    backtestStatus: 'dedicated_backtest', timeframesAr: '5m للدخول مع 15m لتأكيد الاتجاه؛ يحتاج بيانات 5m و15m.',
    timeframesEn: '5m entry with 15m trend confirmation; requires 5m and 15m data.',
    evidence: [ev('src/engine/strategies/trendPullbackScalper.ts','evaluateTrendPullback',263),ev('server/scannerRunner.ts','evaluateTrendPullback',1556),ev('src/engine/defaultSettings.ts','trendPullbackScalper',61)],
    fields: [
      fld('logic','المنطق','Logic','يفحص تراجعاً ضمن اتجاه، ويعيد ok وسبب القرار وسعر الدخول ووقف الخسارة وأهدافاً؛ يتطلب 30 شمعة 5m و200 شمعة 15m على الأقل.','Checks a pullback within a trend and returns ok, reason, entry, stop and targets; requires at least 30 5m candles and 200 15m candles.', 'src/engine/strategies/trendPullbackScalper.ts','evaluateTrendPullback',263),
      fld('indicators','المؤشرات','Indicators','منطق بنية السعر والاتجاه على 5m و15m؛ التفاصيل الكاملة في جسم الدالة.','Price-structure and trend logic on 5m/15m; full conditions are in the function body.','src/engine/strategies/trendPullbackScalper.ts','evaluateTrendPullback',268),
      fld('entry','شروط الدخول','Entry conditions','تنتج الدالة قرار ok وسعر دخول مرجعي بعد اجتياز فحوص الاتجاه والتراجع؛ لا تُعرض شروط غير مقروءة كحقائق.','Returns ok and a reference entry after trend/pullback checks; no unverified conditions are asserted here.','src/engine/strategies/trendPullbackScalper.ts','evaluateTrendPullback',263),
      fld('exit','الخروج','Exit','الدالة تعيد وقفاً وأهدافاً، وتوجد لها اختبارات تاريخية مخصصة؛ يلزم توثيق كل فرع خروج لاحقاً.','Returns stop and targets and has dedicated backtests; each exit branch needs further documentation.', 'src/engine/strategies/trendPullbackScalper.ts','evaluateTrendPullback',263),
      fld('defaults','الإعداد الافتراضي','Default','معطّلة افتراضياً في DEFAULT_ENABLED_STRATEGIES؛ استدعاؤها في الماسح مشروط بتوفر بيانات 5m و15m.','Disabled by default; scanner call is conditional on 5m and 15m data.','src/engine/defaultSettings.ts','DEFAULT_ENABLED_STRATEGIES',52),
    ],
  },
  {
    id: 'preExplosion', strategyIds: [],
    nameAr: 'رادار ما قبل الانفجار', nameEn: 'Pre-Explosion Radar',
    kind: 'composite_engine', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'standard_backtest', timeframesAr: 'الإطار الأساسي من primaryTimeframe أو إطار الكشف المبكر؛ يشتق أطر التوقيت والزخم والماكرو.',
    timeframesEn: 'Primary timeframe from primaryTimeframe or early-detection timeframe; derives timing, momentum and macro timeframes.',
    evidence: [ev(P,'evaluatePreExplosionEngine',599),ev('server/scannerRunner.ts','evaluatePreExplosionEngine',1515),ev('src/engine/backtest.ts','evaluatePreExplosionEngine',196)],
    fields: [
      fld('logic','المنطق','Logic','محرك مركب يوزن التراكم والانضغاط وتدفق الأوامر والبنية والزخم وMTF والسيولة، ثم يطبق عقوبات ويحدد مرحلة دورة الاختراق.','Composite engine weighting accumulation, squeeze, order flow, structure, momentum, MTF and liquidity, then applying penalties and lifecycle classification.',P,'evaluatePreExplosionEngine',599),
      fld('components','المكونات','Components','analyzeAccumulation، analyzeVolatilitySqueeze، computeOrderFlowIntelligence، detectLiquiditySweep، divergence، lifecycle، MTF.','Accumulation, volatility squeeze, order flow, liquidity sweep, divergence, lifecycle and MTF components.',P,'evaluatePreExplosionEngine',599),
      fld('entry','الدخول','Entry','لا يمثل StrategyId مستقلاً؛ يصدر درجة ومرحلة وتصنيفات، ولا ينفذ أمراً.','Not a StrategyId entry evaluator; emits score/stage/categories and does not execute orders.',P,'evaluatePreExplosionEngine',599),
      fld('exit','الخروج','Exit','غير موجود داخل المحرك؛ غير موثق.','No exit logic in this engine; undocumented.',P,'evaluatePreExplosionEngine',599),
      fld('risk','المخاطر','Risk','يعتمد على جودة البيانات والشموع المغلقة والعقوبات، ويمكن تطبيق BTC guard بعد التقييم.','Uses data-quality/closed-candle checks and penalties; BTC guard is applied after evaluation.',P,'evaluatePreExplosionEngine',603),
    ],
  },
  {
    id: 'ignitionConfluence', strategyIds: [],
    nameAr: 'توافق الاشتعال', nameEn: 'Ignition Confluence',
    kind: 'composite_engine', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_in_standard_backtest', timeframesAr: 'يجمع إطار السكالبينغ والإطار الأساسي ومدخلات متعددة من محركات الفحص.',
    timeframesEn: 'Combines scalping and primary timeframes with outputs from multiple scan engines.',
    evidence: [ev(S,'evaluateIgnitionConfluence',1333),ev('server/scannerRunner.ts','evaluateIgnitionConfluence',1465)],
    fields: [
      fld('logic','المنطق','Logic','يجمع تصويتات scalpingExplosion وscalping وpreBreakout وearlyDetection وexplosion وmomentum وbreakout وMTF مع الحجم وتدفق الأوامر والسبريد.','Aggregates votes from the seven signal evaluators plus MTF, volume/order flow and spread.',S,'evaluateIgnitionConfluence',1333),
      fld('entry','الدخول','Entry','مرحلة ignition_entry تتطلب درجة 64 فأكثر وتوافق 4 استراتيجيات على الأقل مع عدم وجود مطاردة/خطر كسر كاذب.','ignition_entry requires score >=64, at least four aligned strategies, and no chasing/false-break risk.',S,'evaluateIgnitionConfluence',1533),
      fld('exit','الخروج','Exit','لا توجد قواعد خروج داخل هذه الدالة؛ غير موثق.','No exit rules in this function; undocumented.',S,'evaluateIgnitionConfluence',1605),
      fld('risk','المخاطر','Risk','يخصم نقاطاً عند التمدد الزائد أو الكسر الكاذب أو السبريد المرتفع أو ضعف Taker Buy.','Penalizes overextension, false-break risk, wide spread and weak taker buying.',S,'evaluateIgnitionConfluence',1495),
    ],
  },
  {
    id: 'pumpCandidate', strategyIds: [],
    nameAr: 'مرشح ما قبل الضخ', nameEn: 'Pre-Pump Candidate',
    kind: 'detection_stage', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_in_standard_backtest', timeframesAr: 'الإطار الأساسي مع إطار تأكيد 4h في الماسح.',
    timeframesEn: 'Primary timeframe with 4h confirmation in the scanner.',
    evidence: [ev(S,'evaluatePumpCandidate',1652),ev('server/scannerRunner.ts','evaluatePumpCandidate',1483)],
    fields: [
      fld('logic','المنطق','Logic','يرصد ضغط التقلب وتراكم الحجم وسيطرة المشترين وتسارع الصفقات والقرب من سقف سعري، ويخصم عند التمدد.','Detects volatility compression, volume accumulation, buyer dominance, trade acceleration and proximity to a price ceiling; penalizes extension.',S,'evaluatePumpCandidate',1652),
      fld('entry','الدخول','Entry','مخرج اكتشاف/مرحلة PRE-PUMP وليس استراتيجية دخول مستقلة أو أمراً.','PRE-PUMP detection/stage output, not an independent entry order.',S,'evaluatePumpCandidate',1652),
      fld('invalidation','إبطال الإشارة','Invalidation','alreadyExtended وحالة الاتجاه الأعلى الضعيفة تظهر كتحذيرات أو أسباب خفض.','alreadyExtended and weak higher-timeframe context are warnings/score reductions.',S,'evaluatePumpCandidate',1752),
    ],
  },
  {
    id: 'investmentOutlook', strategyIds: [],
    nameAr: 'توقع الآفاق الاستثمارية', nameEn: 'Investment Outlook',
    kind: 'helper_tool', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'شموع يومية مع آفاق 1m و2m و1y.',
    timeframesEn: 'Daily candles with 1m, 2m and 1y horizons.',
    evidence: [ev(S,'evaluateInvestmentOutlook',2083),ev('server/scannerRunner.ts','evaluateInvestmentOutlook',1497)],
    fields: [
      fld('logic','المنطق','Logic','يحسب تقييم آفاق زمنية وسيولة عامة؛ ليس مولد دخول سكالبينغ مستقلاً.','Calculates multi-horizon outlook and liquidity context; not an independent scalping entry strategy.',S,'evaluateInvestmentOutlook',2083),
      fld('risk','المخاطر','Risk','يعرض مستوى السيولة والأفق؛ لا توجد إدارة صفقة أو تنفيذ داخل الدالة.','Provides liquidity/horizon context; no position management or execution inside the function.',S,'evaluateInvestmentOutlook',2083),
    ],
  },
  {
    id: 'breakoutLifecycle', strategyIds: [],
    nameAr: 'مراحل دورة الاختراق', nameEn: 'Breakout Lifecycle Classifier',
    kind: 'detection_stage', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'يستخدم إطار الشموع الممرر للمحرك المركب.',
    timeframesEn: 'Uses the candle timeframe supplied by the composite engine.',
    evidence: [ev('src/engine/lifecycle.ts','evaluateBreakoutLifecycle',91),ev(P,'evaluatePreExplosionEngine',599)],
    fields: [
      fld('logic','المنطق','Logic','يصنف بنية السعر والتدفق والانضغاط والكنس والدايفرجنس إلى مراحل دورة اختراق.','Classifies price structure, flow, squeeze, sweeps and divergence into breakout lifecycle stages.','src/engine/lifecycle.ts','evaluateBreakoutLifecycle',91),
      fld('entry','الدخول','Entry','تصنيف مرحلة وليس مولد دخول مستقل.','Stage classification, not an independent entry generator.','src/engine/lifecycle.ts','evaluateBreakoutLifecycle',91),
    ],
  },
  {
    id: 'accumulationAnalysis', strategyIds: [],
    nameAr: 'تحليل التجميع والتصريف', nameEn: 'Accumulation / Distribution Analysis',
    kind: 'helper_tool', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'يستخدم الشموع والمؤشرات الممررة إلى Pre-Explosion.',
    timeframesEn: 'Uses candles and indicators passed into Pre-Explosion.',
    evidence: [ev(P,'analyzeAccumulation',141),ev(P,'evaluatePreExplosionEngine',599)],
    fields: [
      fld('logic','المنطق','Logic','يقارن نسب الحجم وTaker Buy وتغيرها، ثبات السعر، القيعان الأعلى، وانكماش النطاق لتمييز التجميع عن التصريف.','Compares volume ratios, taker-buy share/trend, price stability, higher lows and range contraction to distinguish accumulation from distribution.',P,'analyzeAccumulation',141),
      fld('entry','الدخول','Entry','أداة تحليل داخل المحرك المركب؛ لا تصدر دخولاً مستقلاً.','Analysis component within the composite engine; no independent entry.',P,'analyzeAccumulation',141),
    ],
  },
  {
    id: 'volatilitySqueeze', strategyIds: [],
    nameAr: 'تحليل انضغاط التقلب', nameEn: 'Volatility Squeeze Analysis',
    kind: 'helper_tool', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'يستخدم الإطار الممرر إلى Pre-Explosion.',
    timeframesEn: 'Uses the timeframe supplied to Pre-Explosion.',
    evidence: [ev(P,'analyzeVolatilitySqueeze',343),ev(P,'evaluatePreExplosionEngine',599)],
    fields: [
      fld('logic','المنطق','Logic','يقارن Bollinger وKeltner ويحسب percentile للانضغاط ويكشف السوق الميت أو ضعيف السيولة.','Compares Bollinger and Keltner widths, computes squeeze percentile and flags dead/illiquid conditions.',P,'analyzeVolatilitySqueeze',343),
      fld('entry','الدخول','Entry','أداة قياس انضغاط؛ لا تحدد اتجاه الدخول وحدها.','Compression measurement only; does not determine entry direction by itself.',P,'analyzeVolatilitySqueeze',343),
    ],
  },
  {
    id: 'liquiditySweep', strategyIds: [],
    nameAr: 'كشف كنس السيولة', nameEn: 'Liquidity Sweep Detection',
    kind: 'helper_tool', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'يعتمد على الشموع والمؤشرات الممررة.',
    timeframesEn: 'Uses supplied candles and indicators.',
    evidence: [ev(P,'detectLiquiditySweep',463),ev(P,'evaluatePreExplosionEngine',599)],
    fields: [
      fld('logic','المنطق','Logic','يرصد تجاوز قمة/قاع سابق ثم العودة داخل النطاق، ويحدد مصيدة الاختراق ومناطق تجمع السيولة.','Detects sweeps beyond prior highs/lows followed by reclaim, false-break traps and liquidity pools.',P,'detectLiquiditySweep',463),
      fld('entry','الدخول','Entry','أداة مساعدة؛ لا تنشئ إشارة دخول مستقلة.','Supporting detector; no independent entry signal.',P,'detectLiquiditySweep',463),
    ],
  },
  {
    id: 'btcRegimeGuard', strategyIds: [],
    nameAr: 'حارس نظام البيتكوين', nameEn: 'BTC Regime Guard',
    kind: 'helper_tool', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'شموع BTC على 1h مع بيانات ticker.',
    timeframesEn: 'BTC 1h candles with ticker data.',
    evidence: [ev('src/engine/btcGuard.ts','evaluateBtcRegimeGuard',14),ev('server/scannerRunner.ts','evaluateBtcRegimeGuard',1666)],
    fields: [
      fld('logic','المنطق','Logic','يستنتج نظام BTC ويحدد ما إذا كانت حالة السوق تمنع تنبيهات العملات البديلة؛ لا يولد دخولاً.','Infers BTC market regime and whether altcoin alerts should be blocked; does not generate entries.','src/engine/btcGuard.ts','evaluateBtcRegimeGuard',14),
      fld('defaults','الإعداد الافتراضي','Default','btcGuardEnabled مفعّل افتراضياً.','btcGuardEnabled defaults to true.','src/engine/defaultSettings.ts','createDefaultSettings',90),
    ],
  },
  {
    id: 'orderFlowIntelligence', strategyIds: [],
    nameAr: 'ذكاء تدفق الأوامر ودفتر السيولة', nameEn: 'Order Flow / CVD / Order Book',
    kind: 'helper_tool', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'بيانات الشموع وBookTicker وL2 عند توفرها.',
    timeframesEn: 'Candles, BookTicker and on-demand L2 depth when available.',
    evidence: [ev('src/engine/whales.ts','computeCvdMetrics',64),ev('src/engine/whales.ts','analyzeOrderBookDepth',379),ev('src/engine/whales.ts','computeOrderFlowIntelligence',465)],
    fields: [
      fld('logic','المنطق','Logic','يحسب CVD وTaker Buy وميزان bid/ask والجدران والسيولة؛ هذه مكونات مساعدة وليست استراتيجية دخول مستقلة.','Computes CVD, taker-buy ratio, bid/ask imbalance, walls and liquidity; supporting analytics, not an independent entry strategy.','src/engine/whales.ts','computeOrderFlowIntelligence',465),
      fld('entry','الدخول','Entry','لا يولد دخولاً مستقلاً.','No independent entry output.','src/engine/whales.ts','computeOrderFlowIntelligence',465),
    ],
  },
  {
    id: 'paperScalpingSetupSelector', strategyIds: [],
    nameAr: 'منتقي إعداد السكالبينغ الورقي', nameEn: 'Paper Scalping Setup Selector',
    kind: 'composite_engine', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: '3m و5m و15m.',
    timeframesEn: '3m, 5m and 15m.',
    evidence: [ev(A,'selectBestPaperScalpingSetup',46),ev(A,'evaluateMtf5m15m1hAlignment',154)],
    fields: [
      fld('logic','المنطق','Logic','يجمع درجات Scalping وScalping Explosion مع توافق MTF والسيولة والسبريد والتوقيت ومراحل الاشتعال.','Combines Scalping and Scalping Explosion scores with MTF, liquidity, spread, timing and ignition-stage gates.',A,'selectBestPaperScalpingSetup',46),
      fld('entry','الدخول','Entry','منتقي مركب لإعداد ورقي؛ ليس معرف StrategyId مستقلاً.','Composite selector for paper setups; not an independent StrategyId.',A,'selectBestPaperScalpingSetup',46),
    ],
  },
  {
    id: 'opportunityExtractor', strategyIds: [],
    nameAr: 'مستخرج فرص الاستراتيجيات', nameEn: 'Strategy Opportunity Extractor',
    kind: 'composite_engine', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'يتبع الأطر الزمنية للنتائج المدخلة.',
    timeframesEn: 'Inherits timeframes from supplied scan results.',
    evidence: [ev(A,'extractTopStrategyOpportunities',618),ev(A,'pickBestStrategyForResult',418)],
    fields: [
      fld('logic','المنطق','Logic','يختار أفضل مرشح وفق PaperAutoStrategyMode ثم يحسب درجة مركبة وفلاتر الأهلية والرسوم والمخاطر.','Selects a candidate under PaperAutoStrategyMode and calculates composite score, eligibility, fee and risk filters.',A,'extractTopStrategyOpportunities',618),
      fld('entry','الدخول','Entry','محرك تجميع واختيار لفرص الورقي؛ ليس استراتيجية دخول أصلية منفردة.','Composite paper-opportunity selector, not a standalone source strategy.',A,'extractTopStrategyOpportunities',618),
    ],
  },
  {
    id: 'pinnedCoinScalp', strategyIds: [],
    nameAr: 'إعداد سكالبينغ العملة المثبتة', nameEn: 'Pinned Coin Scalping Setup',
    kind: 'entry_strategy', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_in_standard_backtest', timeframesAr: 'أفضل إطار من بيانات السكالبينغ المتاحة؛ المسار يقبل 3m و5m و15m.',
    timeframesEn: 'Best available scalping timeframe; path accepts 3m, 5m and 15m.',
    evidence: [ev(A,'evaluatePinnedCoinScalpSetup',1108),ev(A,'evaluateOrderFlowTrapGuard',351)],
    fields: [
      fld('logic','المنطق','Logic','يقيّم العملة المثبتة بعد حواجز BTC والسبريد ومصائد تدفق الأوامر والتشبع والزخم.','Evaluates a pinned symbol after BTC, spread, order-flow trap, overbought and momentum gates.',A,'evaluatePinnedCoinScalpSetup',1108),
      fld('entry','شروط الإشارة','Signal conditions','يعيد ok=true فقط بعد اجتياز الحواجز ووجود زخم شراء؛ يلزم توثيق جميع الفروع لاحقاً.','Returns ok=true only after guards and buyer-momentum conditions; all branches need further documentation.',A,'evaluatePinnedCoinScalpSetup',1108),
    ],
  },
  {
    id: 'smartScalpSniper', strategyIds: [],
    nameAr: 'حارس توقيت دخول القنص', nameEn: 'Smart Scalp Sniper Entry Gate',
    kind: 'helper_tool', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'يرث إطار الفرصة؛ يرتبط ببيانات 3m/5m/15m.',
    timeframesEn: 'Inherits opportunity timeframe; connected to 3m/5m/15m data.',
    evidence: [ev(A,'evaluateSmartScalpSniperEntry',2269),ev(A,'evaluateScalpEntryPriceTrigger',1440)],
    fields: [
      fld('logic','المنطق','Logic','يتحقق من BTC والسبريد ومصائد السيولة والانضغاط الضعيف وإمكانية الهدف وتوقيت التراجع وسعر الدخول وتأكيد Taker Buy.','Checks BTC, spread, liquidity traps, dead volatility, target feasibility, pullback timing, entry price and taker-buy confirmation.',A,'evaluateSmartScalpSniperEntry',2269),
      fld('entry','الدخول','Entry','بوابة جاهزية وتوقيت ضمن منظومة اختيار مركبة؛ لا تُعد استراتيجية أصلية مستقلة.','Readiness/timing gate within a composite selector; not an independent source strategy.',A,'evaluateSmartScalpSniperEntry',2505),
    ],
  },
  {
    id: 'conditionBasedAutoScanner', strategyIds: [],
    nameAr: 'ماسح الشروط الآلي', nameEn: 'Condition-Based Auto Scanner',
    kind: 'composite_engine', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'يستخدم أطر النتائج المتاحة ومصدر السعر الحي.',
    timeframesEn: 'Uses available scan-result timeframes and live-price source.',
    evidence: [ev(A,'evaluateConditionBasedAutoScanner',2576),ev(A,'evaluateAutoBotInspectionList',2781)],
    fields: [
      fld('logic','المنطق','Logic','يمر بمراحل فحص الرصيد والعتبة والحماية ثم يختبر المرشحين عبر Smart Scalp Sniper ويعيد حالة جاهزية/انتظار.','Runs balance, threshold and guard stages, then evaluates candidates through Smart Scalp Sniper and returns readiness/waiting states.',A,'evaluateConditionBasedAutoScanner',2576),
      fld('entry','الدخول','Entry','محرك تجميع أهلية للتداول الورقي؛ لا يمثل استراتيجية مستقلة في StrategyId.','Composite eligibility engine for paper workflow; not a StrategyId strategy.',A,'evaluateConditionBasedAutoScanner',2576),
    ],
  },
  {
    id: 'analysisAdvice', strategyIds: [],
    nameAr: 'توصية حالة التحليل', nameEn: 'Analysis Advice Labeler',
    kind: 'helper_tool', documentationStatus: 'verified_from_code', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'لا يحدد إطاراً مستقلاً.',
    timeframesEn: 'No independent timeframe.',
    evidence: [ev(A,'evaluateAnalysisAdvice',3026),ev('server/scannerRunner.ts','evaluateAnalysisAdvice',163)],
    fields: [
      fld('logic','المنطق','Logic','يحوّل الدرجة والجاهزية ومرحلة ignition إلى نص حالة مثل enter_now أو انتظار؛ لا يحسب إشارة فنية مستقلة.','Maps score/readiness/ignition stage to a status label such as enter_now or wait; no independent technical signal.',A,'evaluateAnalysisAdvice',3026),
      fld('entry','الدخول','Entry','عرض توصية نصية فقط؛ ليس مولد دخول.','Display label only; not an entry generator.',A,'evaluateAnalysisAdvice',3026),
    ],
  },
  {
    id: 'autoRiskGuards', strategyIds: [],
    nameAr: 'حواجز الحماية والتوقيت والسيولة', nameEn: 'Auto Risk / Timing / Liquidity Guards',
    kind: 'helper_tool', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'حسب بيانات النتيجة والصفقة.',
    timeframesEn: 'Depends on scan result and position data.',
    evidence: [ev(A,'evaluateAntiChopGuard',214),ev(A,'evaluateEntryTimingPullback',289),ev(A,'evaluateOrderFlowTrapGuard',351),ev(A,'evaluatePreExecutionLiquidity',3080),ev(A,'evaluateLiveProtectionGuards',3837)],
    fields: [
      fld('logic','المنطق','Logic','تمنع السوق المتذبذب أو المطاردة أو تصريف السيولة أو السبريد/الأثر المرتفع، وتراقب حدود الحماية.','Blocks choppy/chasing/distribution or excessive spread/impact conditions and monitors protection limits.',A,'evaluateAntiChopGuard',214),
      fld('entry','الدخول','Entry','أدوات فلترة وحماية؛ لا تنشئ استراتيجية دخول مستقلة.','Filtering/protection tools; no independent entry strategy.',A,'evaluateOrderFlowTrapGuard',351),
    ],
  },
  {
    id: 'dcaAndExitHelpers', strategyIds: [],
    nameAr: 'أدوات التعزيز والخروج', nameEn: 'DCA / Exit Decision Helpers',
    kind: 'helper_tool', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'تعتمد على حالة المركز والسعر الحي.',
    timeframesEn: 'Depends on position state and live price.',
    evidence: [ev(A,'evaluateSmartConditionalDca',3230),ev(A,'evaluateStagnantPositionExit',3975)],
    fields: [
      fld('logic','المنطق','Logic','تقرر أهلية تعزيز DCA المشروط أو الخروج من مركز راكد؛ ليست استراتيجيات دخول.','Evaluates conditional DCA eligibility or stagnant-position exit; not entry strategies.',A,'evaluateSmartConditionalDca',3230),
      fld('entry','الدخول','Entry','لا تولد دخولاً مستقلاً.','No independent entry.',A,'evaluateStagnantPositionExit',3975),
    ],
  },
  {
    id: 'profitLadder', strategyIds: [],
    nameAr: 'سلم الأهداف وحماية الربح', nameEn: 'Profit Ladder',
    kind: 'helper_tool', documentationStatus: 'verified_from_code', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'لا يعتمد على إطار زمني.',
    timeframesEn: 'Not timeframe-dependent.',
    evidence: [ev('src/engine/profitLadder.ts','buildProfitLadderPlan',17),ev('src/engine/profitLadder.ts','computeProfitLadderStopUpdate',55)],
    fields: [
      fld('logic','المنطق','Logic','يبني TP1/TP2/TP3 بعد احتساب الرسوم، ويحدث وقف التعادل عند بلوغ 50% من مسافة TP1 ثم يرفع الوقف بعد TP1.','Builds fee-aware TP1/TP2/TP3 and ratchets stop to breakeven at 50% of TP1 distance and higher after TP1.', 'src/engine/profitLadder.ts','buildProfitLadderPlan',17),
      fld('entry','الدخول','Entry','أداة إدارة أهداف ووقف؛ لا تنشئ دخولاً.','Target/stop management helper; no entry generation.','src/engine/profitLadder.ts','buildProfitLadderPlan',17),
    ],
  },
  {
    id: 'quantArchetypes', strategyIds: [],
    nameAr: 'قوالب الاستراتيجيات الكمية الأربعة', nameEn: 'Four Quant Strategy Archetypes',
    kind: 'detection_stage', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'مذكور 5m أو 15m لكل قالب في بيانات التعريف.',
    timeframesEn: 'Archetype metadata specifies 5m or 15m ideals.',
    evidence: [ev(Q,'classifyQuantStrategyArchetype',916),ev(Q,'buildQuantStrategyPlaybooks',1055),ev('src/engine/types.ts','QuantStrategyArchetypeId',1679)],
    fields: [
      fld('logic','المنطق','Logic','يصنف نتائج المسح إلى instant_ignition أو pre_explosion_squeeze أو smart_pullback أو momentum_breakout وفق شروط على نتائج المحركات.','Classifies scan results as instant_ignition, pre_explosion_squeeze, smart_pullback or momentum_breakout using existing engine outputs.',Q,'classifyQuantStrategyArchetype',916),
      fld('entry','الدخول','Entry','هذه فئات تصنيف/قوالب مبسطة وليست أربعة evaluators مستقلين؛ قواعدها الوصفية في ARCHETYPE_METADATA.','These are classification archetypes/playbooks, not four independent evaluators; their descriptive rules are in ARCHETYPE_METADATA.',Q,'ARCHETYPE_METADATA',833),
    ],
  },
  {
    id: 'paperAutoModes', strategyIds: [],
    nameAr: 'أوضاع اختيار الاستراتيجية الورقية', nameEn: 'Paper Auto Strategy Modes',
    kind: 'helper_tool', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'تتبع الاستراتيجيات الداخلة في كل وضع.',
    timeframesEn: 'Inherit timeframes from the strategies selected by each mode.',
    evidence: [ev('src/engine/types.ts','PaperAutoStrategyMode',1337),ev(A,'pickBestStrategyForResult',418),ev(A,'extractTopStrategyOpportunities',618)],
    fields: [
      fld('logic','المنطق','Logic','الأوضاع smart_confluence وscalping_strict وpre_explosion وbreakout_momentum تختار وتجمع إشارات قائمة؛ ليست StrategyId جديدة.','smart_confluence, scalping_strict, pre_explosion and breakout_momentum select/combine existing signals; they are not new StrategyIds.',A,'pickBestStrategyForResult',418),
      fld('entry','الدخول','Entry','إعدادات اختيار وليست استراتيجيات دخول مستقلة.','Selection modes, not independent entry strategies.','src/engine/types.ts','PaperAutoStrategyMode',1337),
    ],
  },
  {
    id: 'preExplosionMtfRoleMatrix', strategyIds: [],
    nameAr: 'مصفوفة أدوار الأطر في رادار ما قبل الانفجار', nameEn: 'Pre-Explosion MTF Role Matrix',
    kind: 'helper_tool', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'يشتق إطار التوقيت والزخم والماكرو من الإطار الأساسي.',
    timeframesEn: 'Derives timing, momentum and macro timeframes from the primary timeframe.',
    evidence: [ev(P,'evaluateMtfRoleMatrix',65),ev(P,'evaluatePreExplosionEngine',599)],
    fields: [
      fld('logic','المنطق','Logic','يحدد أدوار الأطر الزمنية الثلاثة ويقيس انحيازها الصاعد/الهابط والتعارض بينها.','Assigns timing/momentum/macro timeframe roles and measures directional bias and conflicts.',P,'evaluateMtfRoleMatrix',65),
      fld('entry','الدخول','Entry','فلتر توافق ضمن المحرك المركب؛ لا يولد دخولاً مستقلاً.','Alignment filter inside the composite engine; no independent entry.',P,'evaluateMtfRoleMatrix',65),
    ],
  },
  {
    id: 'unifiedScoring', strategyIds: [],
    nameAr: 'التقييم الموحد متعدد المحركات', nameEn: 'Unified Multi-Engine Scoring',
    kind: 'composite_engine', documentationStatus: 'partial', defaultEnabled: null,
    backtestStatus: 'not_applicable', timeframesAr: 'يعتمد على أطر المحركات الداخلة في النتيجة.',
    timeframesEn: 'Inherits the timeframes of the contributing engines.',
    evidence: [ev('src/engine/scoring.ts','computeUnifiedScore',55),ev('src/engine/scoring.ts','computeSignalReliability',391),ev('server/scannerRunner.ts','computeUnifiedScore',1452)],
    fields: [
      fld('logic','المنطق','Logic','يجمع درجات المحركات مع سياق المؤشرات والعقوبات لإنتاج درجة موحدة ودرجة موثوقية؛ ليس استراتيجية دخول مستقلة.','Aggregates engine scores, indicator context and penalties into unified/reliability scores; not an independent entry strategy.','src/engine/scoring.ts','computeUnifiedScore',55),
      fld('entry','الدخول','Entry','طبقة ترتيب وتقييم متعددة المحركات؛ لا تنشئ دخولاً مستقلاً.','Multi-engine scoring/ranking layer; no independent entry.', 'src/engine/scoring.ts','computeUnifiedScore',55),
    ],
  },
];

export const researchCandidates: readonly StrategyRegistryRecord[] = [];

export const strategyIdValues: readonly StrategyId[] = [
  'scalpingExplosion',
  'earlyDetection',
  'explosion',
  'preBreakout',
  'momentum',
  'scalping',
  'breakout',
  'mtf',
  'trendPullbackScalper',
];

export function getStrategyRegistryRecord(id: string): StrategyRegistryRecord | undefined {
  return strategyRegistry.find((item) => item.id === id);
}
