# تقرير التدقيق — Strategy Research & Intelligence Center / المرحلة 1

تاريخ التدقيق: 2026-12-07  
المستودع: `tayebiahmed/Scalping`  
الفرع الأساس: `main`  
SHA الأساس عند إنشاء الفرع: `ebef237fb9d1091141481fa0c76d0530b0a8691e`  
فرع العمل: `feature/strategy-research-center`

## 1. حالة Git قبل البدء

- الفرع الافتراضي للمستودع هو `main`.
- رأس `main` وقت إنشاء فرع العمل كان `ebef237fb9d1091141481fa0c76d0530b0a8691e`.
- تم إنشاء فرع العمل مباشرة من `main`، دون البناء على فرع الجرد السابق.
- واجهة GitHub المتاحة هنا لا تعرض حالة working tree المحلية ولا تسمح بتشغيل `git status` على جهاز المستخدم؛ لذلك حالة التغييرات المحلية قبل البدء **غير قابلة للتحقق عن بُعد**، ولا أزعم أنها clean.
- فرع الجرد السابق وPR #48 منفصلان عن هذا الفرع، ولم تُدمج تغييراتهما في فرع هذه المهمة.

## 2. الملفات التي تم تدقيقها

تمت مراجعة محتوى الملفات والدوال، وليس أسماء الملفات فقط، مع تركيز خاص على:

| الملف | ما تم التحقق منه |
|---|---|
| `src/engine/types.ts` | StrategyId، BacktestStrategyId، PaperAutoStrategyMode، QuantStrategyArchetypeId |
| `src/engine/defaultSettings.ts` | قيم التفعيل الافتراضية والأطر الزمنية |
| `src/engine/strategies.ts` | evaluators الأساسية، MTF، ignition confluence، pump candidate، investment outlook |
| `src/engine/strategies/trendPullbackScalper.ts` | evaluator الخاص بالتراجع مع الاتجاه والاختبارات المخصصة |
| `src/engine/preExplosion.ts` | Pre-Explosion والمكونات التحليلية التابعة له |
| `src/engine/quantIntelligence.ts` | قوالب Quant الأربعة وتصنيف المرشحين |
| `src/engine/scalpingAuto.ts` | أوضاع اختيار الاستراتيجية، بوابات السكالبينغ، حواجز الحماية، DCA والخروج |
| `src/engine/btcGuard.ts` | حارس نظام BTC |
| `src/engine/whales.ts` | CVD وتدفق الأوامر وعمق دفتر الأوامر |
| `src/engine/lifecycle.ts` | تصنيف مراحل دورة الاختراق |
| `src/engine/profitLadder.ts` | سلم الأهداف وتحديث وقف الربح |
| `src/engine/scoring.ts` | التقييم الموحد ودرجة الموثوقية |
| `server/scannerRunner.ts` | الاستدعاءات الفعلية في دورة الفحص |
| `server/strategyIntelRoutes.ts` | صلاحيات ومسارات API وحدود القراءة فقط |
| `server/strategyIntelAdapter.ts` | سجل العرض الحالي ومجموعاته ومصادره |
| `src/engine/strategyIntelligenceTypes.ts` | أنواع ومجموعات Strategy Intelligence الحالي |
| `src/components/strategy-intelligence/*` | الصفحة المستقلة الحالية ومكوناتها |
| `src/engine/backtest.ts` | المعرفات التي يدعمها الباكتست القياسي |
| `src/App.tsx` | المسارات والتنقل الحاليان |
| `package.json`, `.github/workflows/validate.yml`, `tsconfig.json` | أوامر الفحص والاختبار والبناء |

## 3. نتيجة فحص StrategyId

المعرفات التسعة في `StrategyId` مؤكدة في `src/engine/types.ts:19-29`. الدوال أدناه هي الدوال التي تنتج المخرجات الأصلية، ومواضع الاستدعاء في الماسح:

| StrategyId | دالة التقييم وملفها | استدعاء scannerRunner | الافتراضي | الباكتست |
|---|---|---:|---|---|
| `scalpingExplosion` | `evaluateScalpingExplosion` — `src/engine/strategies.ts:1023` | 1412 | مفعّلة | قياسي |
| `earlyDetection` | `evaluateEarlyDetection` — `src/engine/strategies.ts:800` | 1377 | مفعّلة | قياسي |
| `explosion` | `evaluateExplosion` — `src/engine/strategies.ts:48` | 1392 | مفعّلة | قياسي |
| `preBreakout` | `evaluatePreBreakout` — `src/engine/strategies.ts:164` | 1395 | مفعّلة | قياسي |
| `momentum` | `evaluateMomentum` — `src/engine/strategies.ts:345` | 1402 | مفعّلة | قياسي |
| `scalping` | `evaluateScalping` — `src/engine/strategies.ts:471` | 1411 | مفعّلة | قياسي |
| `breakout` | `evaluateBreakout` — `src/engine/strategies.ts:579` | 1433 | مفعّلة | قياسي |
| `mtf` | `evaluateMultiTimeframe` — `src/engine/strategies.ts:734` | 1444 | مفعّلة | غير مدرج |
| `trendPullbackScalper` | `evaluateTrendPullback` — `src/engine/strategies/trendPullbackScalper.ts:263` | 1556 | معطّلة | باكتست مخصص |

مصدر التفعيل: `src/engine/defaultSettings.ts:52-62`. القيم الافتراضية هي true للمعرفات الثمانية الأولى باستثناء `trendPullbackScalper=false`; تحديداً MTF مفعّل كفلتر، وليس استراتيجية دخول.

مصدر الباكتست:
- `BacktestStrategyId` في `src/engine/types.ts:1006` يستبعد `mtf` و`trendPullbackScalper` ويضيف `preExplosion`.
- `runBacktest` في `src/engine/backtest.ts:196-244` يحتوي فروعاً صريحة لـ `preExplosion` والاستراتيجيات القياسية السبع.
- `trendPullbackScalper` له `runTrendPullbackBacktest` و`runTrendPullbackPortfolioBacktest` في `src/engine/strategies/trendPullbackScalper.ts:724` و`:1036`.
- لا يوجد باكتست مستقل لـ MTF؛ لأنه طبقة تأكيد.

## 4. تصنيف العناصر من الكود

كل عنصر في السجل له نوع واحد فقط. الأعداد الحالية في سجل المرحلة الأولى:

| النوع | العدد | تفسيره |
|---|---:|---|
| entry_strategy | 7 | evaluators ذات شروط إشارة دخول مستقلة، بما فيها إعداد العملة المثبتة |
| composite_engine | 6 | محركات تجمع أصواتاً/نتائج عدة محركات أو تختار فرصاً مركبة |
| helper_tool | 14 | فلاتر وحراس وأدوات تحليل/إدارة لا تنشئ دخولاً مستقلاً |
| detection_stage | 5 | مراحل اكتشاف وتصنيف تسبق أو تشرح قرار الدخول |
| research_candidate | 0 | فارغة عمداً في هذه المرحلة |
| **الإجمالي** | **32** | عدّ منفصل حسب النوع؛ ليس عدد استراتيجيات الدخول |

### 4.1 قائمة السجل حسب النوع

| Registry ID | النوع | دليل التصنيف |
|---|---|---|
| `scalpingExplosion` | entry_strategy | `strategies.ts:evaluateScalpingExplosion:1023` |
| `explosion` | entry_strategy | `strategies.ts:evaluateExplosion:48` |
| `momentum` | entry_strategy | `strategies.ts:evaluateMomentum:345` |
| `scalping` | entry_strategy | `strategies.ts:evaluateScalping:471` |
| `breakout` | entry_strategy | `strategies.ts:evaluateBreakout:579` |
| `trendPullbackScalper` | entry_strategy | `trendPullbackScalper.ts:evaluateTrendPullback:263` |
| `pinnedCoinScalp` | entry_strategy | `scalpingAuto.ts:evaluatePinnedCoinScalpSetup:1108` |
| `preExplosion` | composite_engine | `preExplosion.ts:evaluatePreExplosionEngine:599` |
| `ignitionConfluence` | composite_engine | `strategies.ts:evaluateIgnitionConfluence:1333` |
| `paperScalpingSetupSelector` | composite_engine | `scalpingAuto.ts:selectBestPaperScalpingSetup:46` |
| `opportunityExtractor` | composite_engine | `scalpingAuto.ts:extractTopStrategyOpportunities:618` |
| `conditionBasedAutoScanner` | composite_engine | `scalpingAuto.ts:evaluateConditionBasedAutoScanner:2576` |
| `unifiedScoring` | composite_engine | `scoring.ts:computeUnifiedScore:55` |
| `earlyDetection` | detection_stage | `strategies.ts:evaluateEarlyDetection:800` |
| `preBreakout` | detection_stage | `strategies.ts:evaluatePreBreakout:164` |
| `pumpCandidate` | detection_stage | `strategies.ts:evaluatePumpCandidate:1652` |
| `breakoutLifecycle` | detection_stage | `lifecycle.ts:evaluateBreakoutLifecycle:91` |
| `quantArchetypes` | detection_stage | `quantIntelligence.ts:classifyQuantStrategyArchetype:916` |
| `mtf` | helper_tool | `strategies.ts:evaluateMultiTimeframe:734` |
| `investmentOutlook` | helper_tool | `strategies.ts:evaluateInvestmentOutlook:2083` |
| `accumulationAnalysis` | helper_tool | `preExplosion.ts:analyzeAccumulation:141` |
| `volatilitySqueeze` | helper_tool | `preExplosion.ts:analyzeVolatilitySqueeze:343` |
| `liquiditySweep` | helper_tool | `preExplosion.ts:detectLiquiditySweep:463` |
| `preExplosionMtfRoleMatrix` | helper_tool | `preExplosion.ts:evaluateMtfRoleMatrix:65` |
| `btcRegimeGuard` | helper_tool | `btcGuard.ts:evaluateBtcRegimeGuard:14` |
| `orderFlowIntelligence` | helper_tool | `whales.ts:computeCvdMetrics:64`, `analyzeOrderBookDepth:379`, `computeOrderFlowIntelligence:465` |
| `smartScalpSniper` | helper_tool | `scalpingAuto.ts:evaluateSmartScalpSniperEntry:2269` |
| `analysisAdvice` | helper_tool | `scalpingAuto.ts:evaluateAnalysisAdvice:3026` |
| `autoRiskGuards` | helper_tool | `scalpingAuto.ts:evaluateAntiChopGuard:214`, `evaluateEntryTimingPullback:289`, `evaluateOrderFlowTrapGuard:351`, `evaluatePreExecutionLiquidity:3080`, `evaluateLiveProtectionGuards:3837` |
| `dcaAndExitHelpers` | helper_tool | `scalpingAuto.ts:evaluateSmartConditionalDca:3230`, `evaluateStagnantPositionExit:3975` |
| `profitLadder` | helper_tool | `profitLadder.ts:buildProfitLadderPlan:17`, `computeProfitLadderStopUpdate:55` |
| `paperAutoModes` | helper_tool | `types.ts:PaperAutoStrategyMode:1337`, `scalpingAuto.ts:pickBestStrategyForResult:418` |

ملاحظة: سجل الواجهة يحتوي 32 سجلاً، لكن تسعة منها مرتبطة مباشرة بمعرفات StrategyId. لا يجوز جمع محركات المساعدة ومراحل الاكتشاف في عدد استراتيجيات الدخول.

## 5. المعرفات والأسماء التي تبدو متشابهة

تم اعتماد Registry IDs ثابتة في الصفحة الجديدة، مع إبقاء معرفات الكود كما هي. لا يتم تعديل أو إعادة تسمية أي معرف في المحركات.

| القيمة في الكود | موضعها | معناها في السجل |
|---|---|---|
| `preExplosion` | UnifiedScanResult / BacktestStrategyId | محرك Pre-Explosion المركب |
| `pre_explosion` | PaperAutoStrategyMode | وضع اختيار ضمن الورقي؛ ليس معرف محرك |
| `pre_explosion_squeeze` | QuantStrategyArchetypeId | تصنيف/قالب مرشح كمي؛ ليس اسم المحرك |
| `preBreakout` | StrategyId | محرك كشف ما قبل الاختراق؛ مستقل عن Pre-Explosion |
| `trendPullbackScalper` | StrategyId | المعرف الرسمي؛ لا يستبدل بصيغ stage النصية |
| `earlyWatchStage` | strategyIntelAdapter | مرحلة مخرجة من earlyDetection وليست استراتيجية مستقلة |
| `breakoutConfirmed` | strategyIntelAdapter | تسمية مرحلة/مخرج من evaluateBreakout وليست StrategyId |
| `aggregatedOpportunity` | strategyIntelAdapter | تجميع درجات ومحركات وليس استراتيجية دخول مستقلة |

الأوضاع الأربعة في `PaperAutoStrategyMode` هي `smart_confluence`, `scalping_strict`, `pre_explosion`, `breakout_momentum`. والقوالب الكمية الأربعة هي `instant_ignition`, `pre_explosion_squeeze`, `smart_pullback`, `momentum_breakout`. تم عرض كل مجموعة كعنصر تصنيفي مستقل من نوع helper_tool أو detection_stage، لا كمعرفات StrategyId إضافية.

## 6. العلاقة مع Strategy Intelligence الموجود

الموجود مسبقاً:
- `src/components/strategy-intelligence/StrategyIntelligenceStandalonePage.tsx` صفحة مستقلة قائمة.
- تعرض `GeminiConnectionPanel` و`StrategyIntelligenceCenterView`.
- `StrategyIntelligenceCenterView.tsx` يستخدم تبويبات التشغيل والملخص.
- `StrategyCatalogTab.tsx` يعرض سجلاً تشغيلياً ديناميكياً مقسماً إلى سبع مجموعات عرض.
- `server/strategyIntelAdapter.ts:477` يبني كتالوجاً من نتائج الماسح والإعدادات والأداء؛ ومن أمثلته pumpCandidate وearlyDetection وearlyWatchStage وpreExplosion وcompressionDetection وpreBreakout وaccumulationDetection وmomentum وbreakoutConfirmed وscalpingExplosion وscalping وexplosion وwhaleOrderFlow وaggregatedOpportunity.
- `server/strategyIntelRoutes.ts:19-40` يفرض صلاحيات المدير ويمنع طرق HTTP غير GET/HEAD.

القرار:
- لا نعيد استخدام واجهة أو API أو adapter الحالي؛ لأنها واجهة ذكاء تشغيلي وبيانات مرشحين، وليست مرجعاً ثابتاً لتعريف منطق الكود.
- لا نعدل أي ملف داخل `src/components/strategy-intelligence/*` أو `server/strategyIntel*`.
- الصفحة الجديدة مستقلة في `src/strategy-center/`، وسجلها `strategyRegistry.ts` مشتق من ملفات المصدر.
- الاستيراد المشترك الوحيد من المحرك هو `import type { StrategyId }` للتحقق النوعي؛ لا تستورد الصفحة خدمات الماسح أو التداول أو مخازن الحالة.

## 7. حدود المرحلة الأولى

تم إنشاء:
- سجل ثابت، مع evidence لكل سجل ولكل حقل.
- أنواع تصنيف منفصلة وعدّادات مستقلة.
- مرشح بحثي فارغ عمداً.
- واجهة Overview ومكتبة قابلة للبحث والتصفية والترتيب.
- تفاصيل لكل عنصر مع روابط الملف والسطر.
- تبويبات معطلة للمراحل اللاحقة وتظهر "قريباً".
- اختبار حارس بين StrategyId والسجل والتحقق من وجود ملفات المصدر والرموز.

لم يتم تنفيذ:
- قراءة نتائج الصفحة الرئيسية.
- أي API جديدة أو server/strategyCenter.
- قاعدة بيانات أو migrations.
- Gemini.
- Backtesting أو مصفوفة التكامل أو تحليل ظروف السوق أو خطط التجميع.
- أي استدعاء أو تنفيذ أوامر تداول.

## 8. ملفات التغيير المسموحة

التغيير الوحيد في ملف قائم هو `src/App.tsx`:
- السطر 72: إضافة import للصفحة الجديدة.
- الأسطر 1920-1929: تسجيل المسار `/admin/strategy-research-center` للمدير قبل مسار Admin Console العام.
- السطر 2068 وما يليه: إضافة رابط التنقل.

التغيير في `src/App.tsx` إضافات فقط؛ لم يتم حذف أو تعديل منطق الصفحة الرئيسية أو مكوناتها أو scannerRunner أو evaluators أو الإعدادات أو API القائمة.

## 9. أوامر التحقق

الأوامر الموجودة في `package.json`:
- `npm run lint` — TypeScript check (`tsc --noEmit`).
- `npm run test -- --passWithNoTests` — Vitest.
- `npm run build` — Vite production build.

Workflow `.github/workflows/validate.yml` يشغل هذه الأوامر عند Pull Request إلى main باستخدام Node 22. لم تُنفذ هذه الأوامر محلياً؛ تم تشغيلها فعلياً عبر GitHub Actions في PR #49. Validate run #135 على commit `c458c1ab5bc90e21b706def1554e5bad5b851380` انتهى بالنتيجة success: `npm run lint` (tsc --noEmit) ناجح، و`npm run test -- --passWithNoTests` نجح مع 14 ملف اختبار و148 اختباراً ناجحاً، و`npm run build` نجح. ظهرت تحذيرات بيئية/حجم bundle غير مانعة: @capacitor/cli 9.1.0 يطلب Node >=24 بينما workflow يستخدم Node 22.23.5؛ تحذير Vite عن `__dirname`؛ وتحذير حجم chunk أكبر من 500 kB. اختبارات المرحلة أضيفت في `tests/strategyCenterRegistry.test.ts` و`tests/strategyCenterIsolation.test.ts`. اختبار العزل يزيل الإضافات الثلاث المسموحة من App.tsx ثم يتحقق من تطابق Git blob SHA-1 مع النسخة الأصلية في main؛ كما يفحص fallback للحقول الناقصة، وRTL/responsive، وعدم وجود SQL mutations أو POST أو استيراد خدمات تداول.

## 10. الحالة الحالية

هذا التقرير يثبت نتائج تدقيق الكود وقرارات التصنيف قبل الانتقال للمرحلة التالية. يجب مراجعة نتائج CI وdiff النهائي قبل قبول المرحلة. لا يتم بدء المرحلة 2 (قراءة نتائج الصفحة الرئيسية) قبل موافقة صاحب المشروع.
