# مطابقة المرشحات الـ64 مع التنفيذ الفعلي في المستودع

> تاريخ المراجعة: 2026-12-07  
> خط الأساس البرمجي: `main` عند commit `4090af2e624d5bb17c38062a7ca3d4df3dec9b0d`.  
> الغرض: مطابقة سجل الأبحاث مع الرموز والملفات والاختبارات الموجودة فعلياً. هذه مراجعة ساكنة للمصدر؛ لا تعني أن جميع الاختبارات شُغّلت، ولا تتضمن تفعيل أو تغيير سلوك الماسح أو التداول.

## 1. خلاصة التنفيذ

المستودع يملك بنية فنية فعلية جيدة كأساس للبحث، لكنه لا يحتوي على 64 استراتيجية منفذة. الموجود فعلياً هو:

- 8 مقيمات دخول مستقلة موثقة في `strategyCatalog.ts`: سبعة في `src/engine/strategies.ts` وTrend Pullback في ملف مستقل.
- محرك مركب واحد أساسي: Pre-Explosion Engine.
- طبقات توافق/تجميع/تصنيف ومكونات دعم عديدة.
- مجموعة مؤشرات وحسابات فنية مشتركة.
- 64 مرشحاً بحثياً محفوظاً في الكتالوج، وليست 64 تنفيذاً.
- 5 نماذج بحث كمي إضافية منفصلة عن المرشحات الـ64: GARCH وLogistic Regression وLSTM وGRU وDQN؛ وجودها في سجل التعريف لا يعني وجود تنفيذ.

**النتيجة:** لا نضيف المرشحات الـ64 إلى الماسح الآن. نحدد لكل منها ما إذا كانت: موجودة جزئياً كميزة، موجودة كفلتر/مكوّن، أو غير موجودة، ثم نكتب مواصفات مستقلة لما يستحق الاختبار.

## 2. خريطة التنفيذ المثبتة

| المجال | ما ثبت وجوده | حدود ما يثبته |
|---|---|---|
| مؤشرات الاتجاه والزخم | SMA/EMA، RSI، Bollinger، MACD، Stoch RSI، ATR، حجم نسبي، مستويات محلية | لا يثبت وجود كل استراتيجية تستخدم هذه المؤشرات |
| القنوات والتقلب | Keltner، ATR percentile، Bollinger width/squeeze | مكونات تحليلية؛ لا يوجد SuperTrend مثبت |
| VWAP | VWAP متحرك بنافذة 24 شمعة في `calculateVwapSeries` | ليس Session VWAP أو VWAP Reclaim strategy |
| الدايفرجنس | RSI وMACD divergence ضمن `calculateMomentumDivergences` | ميزة تحليلية، وليست قواعد دخول مستقلة |
| الشموع | Bull candle وHammer وEngulfing | ليس مكتبة كاملة لأنماط الشموع أو الرسوم |
| السيولة الدقيقة | Order book depth/walls وCVD وOrder Flow Intelligence | بعض CVD يُقدّر من OHLCV عندما لا تتوفر بيانات taker؛ لا يعادل tape حقيقياً كاملاً |
| كنس السيولة | `detectLiquiditySweep` | كاشف حدث؛ لا توجد استراتيجية Sweep-Reclaim مستقلة مثبتة |
| التجميع والانضغاط | `analyzeAccumulation` و`analyzeVolatilitySqueeze` | مكونات داخل Pre-Explosion |
| الحماية | Anti-Chop وEntry Timing وOrder Flow Trap وPre-Execution Liquidity وBTC Guard | فلاتر/بوابات وليست استراتيجيات |
| الاختبار العام | `runBacktest` | يدعم محرك Pre-Explosion وسبعة مقيمات دخول؛ لا يشمل Trend Pullback في المسار العام |
| اختبار Trend Pullback | `runTrendPullbackBacktest` و`runTrendPullbackPortfolioBacktest` | مسار اختبار مستقل وله تقرير منفصل |
| التدريب والتحليل | Training Analyzer وQuant Intelligence | يحللان السجلات والنتائج؛ لا ينفذان تلقائياً المرشحات البحثية الـ64 |

### أهم الملفات والرموز المرجعية

- `src/engine/indicators.ts`: `emaSeries`, `rsiSeries`, `calculateBollingerSeries`, `calculateMacdSeries`, `calculateStochRsi`, `calculateAtrSeries`, `calculateVwapSeries`, `calcIndicators`, `calculateKeltnerSeries`, `calculateAtrPctPercentile`, `calculateMomentumDivergences`.
- `src/engine/strategies.ts`: `evaluateExplosion`, `evaluatePreBreakout`, `evaluateMomentum`, `evaluateScalping`, `evaluateBreakout`, `evaluateMultiTimeframe`, `evaluateEarlyDetection`, `evaluateScalpingExplosion`, `evaluateIgnitionConfluence`, `evaluatePumpCandidate`.
- `src/engine/preExplosion.ts`: `analyzeAccumulation`, `analyzeVolatilitySqueeze`, `detectLiquiditySweep`, `evaluatePreExplosionEngine`.
- `src/engine/whales.ts`: `computeCvdMetrics`, `analyzeOrderBookDepth`, `computeOrderFlowIntelligence`.
- `src/engine/scalpingAuto.ts` و`src/engine/btcGuard.ts`: فلاتر التوقيت والسيولة ومخاطر تدفق الأوامر وحالة BTC.
- `src/engine/strategies/trendPullbackScalper.ts`: `evaluateTrendPullback` والاختبارات التاريخية المخصصة.
- `src/engine/backtest.ts`: `runBacktest`، تقسيم زمني، احتساب التكاليف، وحساسية الرسوم والانزلاق.
- `src/engine/strategyCatalog.ts`: كتالوج وصفي لا يفعّل أي evaluator.
- `src/pro/data/strategyResearchRegistry.ts`: سجل Pro التفصيلي ومراجع المصدر.

## 3. المطابقة التفصيلية للمرشحات الـ64

حالات المطابقة:
- **جزئي:** توجد ميزة/حساب أو جزء من الفرضية، لكن لا توجد الاستراتيجية الكاملة باسمها وقواعدها.
- **مكوّن:** موجود كفلتر أو أداة مساعدة.
- **غير مثبت:** لم يظهر تنفيذ مستقل أو بيانات كافية في مراجعة ملفات TypeScript الحالية.
- **مرشح مستقل محتمل:** يحتاج مواصفات كاملة قبل أن يصبح قابلاً للاختبار.

| # | المرشح | المطابقة في الكود | الحكم |
|---:|---|---|---|
| 1 | EMA 9/21 Cross and Retest | EMA9/21 ومواضعهما مستخدمة في مؤشرات ومقيمات حالية؛ لا evaluator مستقل لإعادة الاختبار | جزئي؛ لا نكرر EMA، نختبر فقط فرضية retest |
| 2 | MultiMA TSL | عدة EMAs موجودة، لكن لم يثبت وقف متحرك MultiMA مستقل | غير مثبت؛ مرشح إدارة/خروج |
| 3 | SuperTrend Dynamic Volatility | ATR وKeltner موجودان؛ لا SuperTrend مستقل | غير مثبت |
| 4 | Bollinger + Stochastic Bounce | Bollinger وStoch RSI موجودان؛ لا قواعد bounce مستقلة | جزئي؛ قريب من Explosion |
| 5 | BinHV45 | لا تنفيذ أو مصدر قواعد داخل main | غير مثبت |
| 6 | ClucMay72018 | لا تنفيذ مستقل مثبت | غير مثبت |
| 7 | CombinedBinHAndCluc | لا تنفيذ للمركب أو فرعيه مثبت | غير مثبت؛ مركب بحثي |
| 8 | Order Book Imbalance and Tape Reading | عمق دفتر الأوامر والجدران وCVD موجودة | مكوّن جزئي؛ tape reading الكامل وتزامن trade stream يحتاجان إثباتاً |
| 9 | VWAP Intraday Confluence / Reclaim | VWAP متحرك 24 شمعة ويستخدمه Momentum/Scalping | جزئي؛ لا session VWAP ولا reclaim evaluator |
| 10 | Session Breakout / ICT Killzones | لا محرك جلسات/نوافذ ICT مستقل مثبت | غير مثبت |
| 11 | Pure Impulse Momentum Continuation | Momentum وScalping Explosion يتناولان الزخم والحجم | جزئي ومتداخل؛ يلزم إثبات فرضية اندفاع مختلفة |
| 12 | MACD + RSI + CCI | MACD وRSI موجودان؛ CCI وقرار ثلاثي مستقل غير مثبتين | جزئي؛ تجميعة مؤشرات لا استراتيجية جاهزة |
| 13 | SuperTrend Trend Following | لا SuperTrend evaluator | غير مثبت |
| 14 | Extended Turtle System | مستويات القمم السابقة والاختراق موجودة جزئياً؛ لا نظام Turtle كامل | جزئي؛ لا قواعد Turtle كاملة |
| 15 | Ichimoku Cloud | لا حساب Tenkan/Kijun/Senkou/Chikou مستقل | غير مثبت |
| 16 | RSI Divergence | RSI divergence موجود كميزة ضمن حساب الدايفرجنس | مكوّن؛ لا استراتيجية دخول/إبطال مستقلة |
| 17 | Trend-Momentum Stack | يوجد توافق/تجميع أدلة في محركات قائمة | مركب/فلتر؛ لا يُحسب استراتيجية جديدة دون إثبات إضافة مستقلة |
| 18 | Mean Reversion | Explosion يستخدم التشبع والبولينجر والدعم والشموع | جزئي؛ العائلة أوسع وتحتاج تعريفاً منفصلاً |
| 19 | Liquidity Sweep Reclaim | كاشف Liquidity Sweep موجود | مكوّن؛ reclaim كاستراتيجية غير مثبت |
| 20 | Turtle Soup Pattern | لا نمط مستقل موثق | غير مثبت |
| 21 | On-Chain / News Momentum | لم يثبت pipeline on-chain/news في ملفات المحرك الحالية | غير مثبت؛ يحتاج مزودي بيانات وتوقيتاً تاريخياً |
| 22 | Time-Series Momentum | Momentum evaluator موجود، لكن ليس نموذج time-series momentum محدد الأفق | جزئي؛ يلزم فصل الأفق والفرضية |
| 23 | Cross-Sectional Momentum | يوجد ترتيب/تصنيف فرص، لكن لا استراتيجية ترتيب نسبي تاريخية موثقة | غير مثبت كاستراتيجية |
| 24 | Adaptive Trend Following | EMA/ATR وفلتر نظام BTC موجودة؛ لا آلية adaptive مستقلة | مكوّنات جزئية |
| 25 | Donchian Channel Breakout | priorHigh/Resistance واختراق موجودان جزئياً؛ لا قناة Donchian مستقلة | جزئي؛ يقارن مع Breakout الحالي |
| 26 | ADX / DMI Trend Model | لم يظهر حساب ADX/+DI/-DI في المؤشرات الأساسية | غير مثبت |
| 27 | Aroon Trend Model | لم يظهر حساب Aroon | غير مثبت |
| 28 | Z-Score Mean Reversion | لا Z-score أو اختبار stationarity في المحرك | غير مثبت |
| 29 | Keltner Channel Reversion | Keltner موجود داخل تحليل الانضغاط | مكوّن؛ لا استراتيجية ارتداد Keltner |
| 30 | Pairs Trading | لا محرك زوج/تحوط أو سجل زوج تاريخي | غير مثبت |
| 31 | Cointegration Spread | لا اختبار cointegration أو spread model | غير مثبت |
| 32 | Statistical Arbitrage | لا إطار statistical arbitrage متعدد الأصول | غير مثبت |
| 33 | Basket Relative Value | لا محرك سلة/أوزان وإعادة توازن | غير مثبت |
| 34 | Lead-Lag Analysis | لا اختبار lead-lag زمني متعدد الأصول مثبت | غير مثبت |
| 35 | Market-Neutral Spread | لا بناء محفظة محايدة أو hedge-ratio engine | غير مثبت |
| 36 | Volatility Regime Classifier | ATR percentile وSqueeze وBTC Guard موجودة | مكونات تصنيف جزئية؛ لا مصنف عام مستقل |
| 37 | Volatility Expansion | Squeeze وATR expansion features موجودة | مكوّن/حدث؛ لا اتجاه دخول مستقل |
| 38 | Regime-Switching Model | تصنيف بسيط للسوق موجود في backtest/guards؛ لا نموذج تبدل احتمالي | جزئي |
| 39 | Change-Point Detection | لا كاشف تغير إحصائي online مستقل | غير مثبت |
| 40 | Tail-Risk Model | drawdown وMAE/MFE ومقاييس أداء موجودة؛ لا نموذج ذيل/EVT | جزئي في القياس، غير مثبت كنموذج |
| 41 | Volume Profile | لا بناء توزيع حجم حسب مستوى السعر مثبت | غير مثبت |
| 42 | Spread Dynamics | spreadPct ومرشحات السيولة موجودة في طبقات المنصة | مكوّن؛ لا نموذج spread dynamics مستقل |
| 43 | Market Impact Model | لا نموذج impact/ملء يعتمد حجم الأمر مقابل العمق | غير مثبت |
| 44 | Random Forest | لا pipeline تدريب/استدلال RF | غير مثبت |
| 45 | XGBoost | لا pipeline XGBoost | غير مثبت |
| 46 | SVM | لا pipeline SVM | غير مثبت |
| 47 | Hidden Markov Regime | لا HMM implementation | غير مثبت |
| 48 | Bayesian Decision Model | لا نموذج posterior/calibration بايزي مخصص مثبت | غير مثبت |
| 49 | Temporal CNN | لا TCN | غير مثبت |
| 50 | Transformer Time Series | لا Transformer time-series | غير مثبت |
| 51 | Ensemble Learning | توجد محركات توافق متعددة القواعد، لا ML ensemble مدرّب مثبت | مركب قواعد موجود؛ نموذج ensemble بحثي غير مثبت |
| 52 | On-Chain Network Activity | لا موفر/مخطط on-chain تاريخي مثبت | غير مثبت |
| 53 | Exchange Flow Analysis | لا بيانات تدفق منصات تاريخية موثقة | غير مثبت |
| 54 | Social Sentiment | لا ingestion وتصنيف sentiment تاريخي مثبت | غير مثبت |
| 55 | News Event Classification | لا event taxonomy وnews timestamps pipeline مثبت | غير مثبت |
| 56 | Developer Activity | لا مصدر نشاط تطوير مربوط بأصول ومؤرخ تاريخياً | غير مثبت |
| 57 | Token Supply / Unlock | لا تاريخ point-in-time للعرض وunlock مثبت | غير مثبت |
| 58 | Variable Moving Average | EMA متعددة موجودة؛ لا قاعدة variable-MA محددة | جزئي في الميزات |
| 59 | Intraday Filter Rules | فلاتر التوقيت وAnti-Chop والسيولة موجودة | مكوّنات؛ لا استراتيجية مستقلة |
| 60 | Intraday Support/Resistance | دعم ومقاومة محليان ضمن calcIndicators وBreakout | جزئي؛ لا قواعد S/R مستقلة |
| 61 | Intraday Momentum | Momentum موجود ويقبل أطر مختلفة | جزئي؛ لا دراسة منفصلة لأفق intraday |
| 62 | Intraday Reversal | Explosion وHammer/Engulfing وDivergence موجودة | جزئي؛ لا evaluator reversal مستقل |
| 63 | Intraday Chart Patterns | أنماط شموع محدودة فقط | جزئي؛ لا مكتبة chart patterns |
| 64 | Momentum Confirmation PR #70 | السجل يقول pending PR #70؛ غير موجود في main كـ evaluator مستقل | غير مثبت في main؛ يبقى مرشحاً حتى دمج ومراجعة مستقلة |

## 4. ملاحظات فنية مؤثرة على جودة الاختبارات

### 4.1 VWAP ليس Session VWAP
`calculateVwapSeries` يستخدم نافذة متحركة افتراضية 24 شمعة. لذلك لا يجوز تسمية الميزة الحالية Session VWAP، ولا افتراض أنها تعيد الضبط عند بداية جلسة. أي بحث VWAP Reclaim يجب أن يحدد مرجع الجلسة/النافذة بنفسه.

### 4.2 CVD ليس دائماً tape حقيقياً
`computeCvdMetrics` يستخدم takerBuyVol عندما تكون متاحة، لكن مسار تقدير buy/sell من OHLCV لا يعادل بيانات صفقات منفذة فعلية. يجب وسم مصدر كل عينة: exchange taker data أو proxy تقديري. لا تُخلط العينات في اختبار واحد دون فصل.

### 4.3 الدايفرجنس يحتاج تدقيق السببية
حساب swing pivots يستخدم نافذة يسار/يمين. يجب التحقق من أن تأكيد pivot لا يُنسب إلى وقت سابق على اكتمال شموع اليمين. في الاختبار يجب تسجيل وقت توفر الإشارة الفعلي، لا وقت pivot المرئي بأثر رجعي.

### 4.4 التحذير لا يساوي خصماً
`splitConditions` يجمع نقاط الشروط المتحققة فقط، بينما `negativeFactors` تُعاد في حقول منفصلة. إذن التحذير لا يخصم تلقائياً من score. أي تعديل مستقبلي يجب أن يميز صراحة بين:
- points contribution
- numeric penalty
- explanatory warning
- hard rejection gate

### 4.5 مرحلة الإشارة ليست بالضرورة شرط تنفيذ
`runBacktest` يختار بعض الاستراتيجيات عبر score و`minScore`. يجب تدقيق ما إذا كانت مرحلة evaluator مثل compression/near-breakout/confirmed-breakout شرطاً منفصلاً في سياسة الاختبار. لا ينبغي تفسير اسم المرحلة وحده على أنه تأكيد تداول.

### 4.6 افتراض الشموع المغلقة
التعليق داخل `runBacktest` يصف شريحة البيانات بأنها closed candle، لكن المسار يمرر `candles.slice(0, i + 1)` إلى المؤشرات. يجب أن تكون بيانات الإدخال نفسها مغلقة ومتحققة قبل الاستدعاء، أو تضاف بوابة صريحة تمنع آخر شمعة غير مكتملة. وجود helper `filterClosedCandles` لا يثبت وحده أنه مستخدم في كل مسار.

### 4.7 فصل الاختبارات
- `runBacktest` لا يتضمن Trend Pullback ضمن فروع الاستراتيجيات العامة.
- Trend Pullback له backtest منفصل، ولذلك لا تقارن نتائجه مباشرة مع الاستراتيجيات الأخرى دون توحيد العينة والأفق والتكاليف.
- اختبارات `proStrategyCatalog` و`proStrategyResearchRegistry` تتحقق من IDs ومراجع المصدر، ولا تختبر ربحية المرشحات البحثية.
- لا توجد في main اختبارات مستقلة لكل مرشح من المرشحات الـ64.

## 5. نتيجة اختبار Trend Pullback الموجودة في المستودع

يوجد تقرير محفوظ في `reports/trend-pullback-backtest-report.md` بتاريخ 2026-12-06، بنافذة 90 يوماً و25 زوجاً، ودخول على افتتاح الشمعة المغلقة التالية، مع رسوم وانزلاق وSL-first عند تعارض TP/SL.

| المقياس | هدف صافي 1% — خارج العينة |
|---|---:|
| الصفقات | 75 |
| Win rate | 20% |
| Profit Factor | 0.21 |
| Expectancy بعد التكاليف | -0.345% |
| Max Drawdown | 22.91% |
| بوابة التفعيل | BLOCKED |

الهدف 2% أظهر أيضاً PF خارج العينة 0.31 وExpectancy -0.337% وتراجعاً 45.25%. **الاستنتاج الصحيح:** التنفيذ موجود والاختبار مخصص، لكن هذه العينة لا تدعم تفعيله أو وصفه بالمربح؛ والبوابة المحفوظة تمنع التفعيل. هذه نتيجة تقرير محدد وليست حكماً أبدياً على كل إعداد ممكن.

## 6. ترتيب الأولويات للمرحلة القادمة

### أولوية 1 — اختبارات مقارنة لمكونات موجودة
1. EMA Cross/Retest مقابل EMA alignment الحالي.
2. Bollinger + Stoch Bounce مقابل Explosion.
3. RSI Divergence: مراجعة pivot causality أولاً ثم اختبار مستقل.
4. VWAP Reclaim: تعريف session/window مستقل ومقارنته بميزة VWAP الحالية.
5. Sweep-Reclaim: البناء فوق detector الموجود دون تكراره.
6. Donchian/Turtle: مقارنة قناة محددة مع Breakout وpriorHigh.
7. Intraday Momentum/Reversal: فصل الأفق الزمني وقياس القيمة الإضافية فوق Momentum وExplosion.

### أولوية 2 — تحسين جودة البيانات والاختبار
1. توثيق provenance لـCVD: taker feed مقابل OHLCV proxy.
2. بوابة closed-candle موحدة قبل كل evaluator/backtest.
3. حفظ timestamp لتوفر pivot/divergence.
4. توحيد بيانات universe التاريخي وتكاليف السبريد والانزلاق.
5. إضافة اختبارات مستقلة لسياسة phase gates وconfirmed breakout.

### أولوية 3 — مرشحات تحتاج بنية بيانات جديدة
- Order-flow tape history / L2 snapshots.
- Volume Profile من بيانات معاملات دقيقة.
- News/social/on-chain/token unlock point-in-time.
- Pairs, cointegration, basket, market-neutral, lead-lag.
- RF/XGBoost/SVM/HMM/TCN/Transformer بعد تجهيز dataset وlabels وwalk-forward pipeline.

## 7. ما لا نفعله في هذه المرحلة

- لا ننشئ 64 evaluator.
- لا نضيف كل مؤشر كصوت مستقل إلى composite score.
- لا ندمج الاستراتيجيات قبل قياس correlation/ablation.
- لا نعتبر `defaultEnabled` أو `standard_backtest` شهادة ربحية.
- لا نغيّر scanner أو paper ledger أو مسارات تنفيذ الأوامر ضمن هذه المراجعة.
- لا نفعّل تداولاً حقيقياً؛ أي بحث تطبيقي يبقى في التحليل والاختبار التاريخي والمحاكاة فقط.

## 8. قرار المراجعة

**المكتبة الآن مصنفة على مستويين:**
1. ما هو منفذ بالفعل في main مع ملف ورمز مصدر.
2. ما هو بحثي، وما يوجد منه أجزاء فقط.

لا يوجد سبب لإعادة كتابة المؤشرات الأساسية أو تكرار مكونات Order Flow/Sweep/VWAP الموجودة. المرحلة التالية المنطقية هي تدقيق سببية البيانات والاختبارات الحالية، ثم إعداد مصفوفات ablation للمجموعات ذات التداخل العالي، قبل إنشاء أي استراتيجية مركبة جديدة.
