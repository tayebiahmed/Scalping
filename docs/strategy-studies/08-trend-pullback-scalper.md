# دراسة الاستراتيجية 08: Trend Pullback Scalper

> مراجعة مصدرية للدالة `evaluateTrendPullback` في `src/engine/strategies/trendPullbackScalper.ts`. هذه دراسة تقنية وليست إثباتاً للربحية.

## 1. الهوية والفرضية

استراتيجية دخول محددة القواعد، تبحث عن تراجع قصير على 5m داخل اتجاه صاعد على 15m، ثم تنتظر شمعة تأكيد صاعدة بحجم مرتفع. وهي أكثر اكتمالاً من evaluators ذات النقاط فقط، لأنها تتضمن رفضاً مبكراً، وفلاتر سوق/سيولة، وحساب وقف وهدف ونسبة عائد/مخاطرة.

## 2. شروط الأهلية الأولية

- يلزم 30 شمعة 5m على الأقل و200 شمعة 15m على الأقل.
- إذا توفر السبريد، يجب أن يكون أقل من 0.05%.
- فلتر الاتجاه 15m: EMA50 > EMA200، وميل EMA50 موجب، والإغلاق فوق VWAP.
- حارس BTC يرفض عند regime = risk_off أو blockNewAltcoinAlerts أو هبوط ساعة <= -1.5%؛ كما يفحص هبوط آخر شمعتين 1h إذا توفرتا.

## 3. إعداد التراجع 5m

يفحص الشمعتين المغلقتين السابقتين [n-2] أو [n-3]:
- لمس EMA21 ضمن ±0.15% أو إغلاق قريب منها.
- RSI بين 38 و52.
- حجم شمعة التراجع أقل من متوسط العشرين شمعة السابقة لها.

يجب أن تجتمع الشروط الثلاثة في إحدى الشمعتين المقبولتين.

## 4. شمعة التأكيد

آخر شمعة 5m يجب أن:
- تغلق أعلى قمة الشمعة السابقة وأن تكون صاعدة.
- حجمها >= 1.4× متوسط العشرين شمعة السابقة، دون إدخال شمعة التأكيد نفسها في المتوسط.
- الذيل العلوي أقل من 35% من مدى الشمعة.

## 5. حساب المخاطرة والهدف

- الهدف الافتراضي 1%، ويمكن أن يكون 2% عبر السياق.
- وقف الخسارة يستند إلى قاع التأرجح الأخير مع هامش 0.05%، مع حد أدنى 1.2×ATR.
- الحد الأقصى لمسافة الوقف: 0.7% لهدف 1% أو 1% لهدف 2%.
- إذا كان 1.2×ATR يتجاوز سقف الوقف، ترفض الاستراتيجية.
- تحسب R:R بعد رسوم الدخول والخروج، ويشترط >=1.2.
- يمكن تفعيل Profit Ladder، ويوجد time stop قدره 45 دقيقة في النتيجة.

## 6. فلاتر الرفض الإضافية

قد ترفض بسبب:
- خسارة حديثة على الزوج خلال 30 دقيقة.
- جدار بيع قريب يعيق الهدف.
- فشل فحص سيولة دفتر الأوامر.
- فشل Anti-Chop أو OrderFlowTrap أو Target Profit Feasibility إذا توفرت بيانات scanResult.
- عند غياب scanResult، يستخدم مسار OHLCV بديلاً للتحقق من سوق شديد الخمول.
- إذا توفر takerBuyVol، فإن نسبة شراء taker أقل من 45% تضيف سبب رفض.

## 7. اختيار الأزواج

دالة اختيار الأزواج تنتقي حتى 25 زوج USDT الأعلى حجماً، وتستبعد الأصول المستقرة/الورقية/السلعية والرموز ذات الرافعة، وتستبعد الأزواج المفتوحة، وتشترط السبريد أقل من 0.05% إذا كان متاحاً.

## 8. نقاط القوة

- فصل واضح بين اتجاه 15m وتوقيت التراجع/التأكيد على 5m.
- استخدام شموع مغلقة وإعادة تشكيل 15m من شموع 5m مكتملة فقط.
- متوسط الحجم يستبعد شمعة التأكيد، ما يقلل التلوث الذاتي.
- رفض الصفقة عند ارتفاع ATR بما يجعل الوقف المطلوب يتجاوز السقف.
- R:R محسوب بعد الرسوم، مع فلاتر السيولة والسبريد ومخاطر BTC.
- يوجد مسار backtest walk-forward مخصص، مع تكاليف ورسوم وانزلاق وتبريد بعد الخسارة.

## 9. نقاط الضعف والمخاطر

1. **صرامة الشروط:** كثرة بوابات الرفض قد تقلل عدد الفرص؛ يجب تقييمها مقابل جودة الإشارات لا افتراض أنها أفضل تلقائياً.
2. **حساسية EMA21:** نطاق ±0.15% ثابت، وقد يكون ضيقاً أو واسعاً حسب الأصل والتقلب.
3. **RSI 38–52:** قد لا يناسب كل أصل أو كل اتجاه؛ يحتاج تحليلاً حسب النظام السوقي.
4. **فلتر BTC:** عتبة هبوط -1.5% في ساعة ثابتة؛ قد تكون متأخرة في بعض الحالات أو شديدة في حالات أخرى.
5. **سبريد 0.05%:** لا يضمن عمقاً كافياً أو تنفيذ سعر الدخول والهدف؛ spread وحده لا يساوي سيولة.
6. **سياق دفتر الأوامر:** الجدران قابلة للإلغاء والتغيير؛ لا ينبغي اعتبارها دعماً/مقاومة مؤكدة.
7. **الرسوم والانزلاق:** قيم السياق والافتراضات التاريخية قد لا تطابق ظروف التنفيذ الفعلية دائماً.
8. **الاعتماد على خدمات مشتركة:** Anti-Chop وOrderFlowTrap وTargetFeasibility تأتي من scalpingAuto؛ تغيّرها قد يغيّر نتيجة هذه الاستراتيجية حتى دون تعديل ملفها.
9. **مخاطر ترتيب الأحداث:** في الاختبار التاريخي يجب أن يبقى التعامل مع لمس الوقف والهدف في الشمعة نفسها محافظاً، وأن يطبق الانزلاق على الخروج والدخول بشكل متسق.
10. **شرط بيانات 200 شمعة 15m:** يرفع متطلبات البيانات ويؤثر في حداثة بداية الاختبار وعدد العينات المتاحة.

## 10. الاختبار التاريخي المضمّن

يوثق المصدر backtest بتقسيم 70/30، وإعادة تشكيل 15m من شموع 5m المغلقة دون look-ahead، وعمولة افتراضية 0.1% لكل جهة وانزلاق 0.05%، ووقف إلزامي وProfit Ladder وتبريد 30 دقيقة بعد الخسارة وtime-stop بعد 45 دقيقة إذا لم يصل السعر إلى نصف الهدف. يشترط افتراضياً 100 صفقة OOS كحد أدنى في معيار التفعيل، مع مقاييس مثل profit factor وexpectancy وmax drawdown.

وجود هذه الآلية لا يعني أن الاستراتيجية اجتازت معاييرها. يجب قراءة تقرير backtest الفعلي ومراجعة كل شرط تفعيل، وتوزيع النتائج حسب الأزواج والفترات، قبل أي استنتاج.

## 11. الحكم الأولي

- **النوع:** Trend-following pullback مع trigger تأكيدي.
- **التميّز:** منطق دخول/رفض وإدارة مخاطرة أكثر اكتمالاً من بقية evaluators العامة.
- **أهم مخاطرها:** حساسية العتبات، كثرة الاعتماد على فلاتر مشتركة، واحتمال اختلاف افتراضات backtest عن السوق الحي.
- **الحالة:** التنفيذ والاختبار موجودان في المصدر؛ النجاح أو الربحية لا يثبتان بمجرد وجود backtest.
- **القرار:** تبقى استراتيجية مستقلة للدراسة. لا دمج ولا تغيير في التنفيذ الآن.

## 12. مهام التحقق التالية

1. استخراج تقارير backtest الفعلية من المشروع، وعدم الاكتفاء بتعريف الدالة.
2. التحقق من أن معايير activation تشمل profit factor وexpectancy وdrawdown الفعلية، ومراجعة عتباتها الافتراضية.
3. مراجعة منطق الخروج الكامل، خصوصاً التقاء TP/SL داخل شمعة واحدة، والرسوم المتدرجة.
4. اختبار حساسية النتائج لتغيير عتبات EMA21 وRSI والحجم وBTC.
5. مقارنة أداء الأطر/الأزواج وفترات السوق، خارج العينة.


## 13. Phase 2 backtest-integrity update — 2026-12-07

PR #91 corrected the historical validation harness without changing Trend Pullback's entry or exit rules:
- The chronological 70/30 split excludes the 600-bar warmup from the split denominator.
- A 60-bar embargo excludes pre-split evaluation bars whose maximum possible holding window could cross into OOS.
- A 15m candle is emitted only from exactly three distinct, contiguous 5m bars aligned to UTC bucket boundaries.
- Portfolio returns compound each symbol's own equal-weight sub-account (1/N of starting capital), allowing cross-symbol trades to overlap without assigning 100% of capital to every trade.
- The report identifies the allocation model and labels drawdown as realized-at-close only; it does not claim intratrade mark-to-market risk.

The old 90-day report is preserved for audit, but its portfolio aggregate return/drawdown are superseded. It must not be cited as a corrected portfolio result. A new report requires the original immutable data, hashes, point-in-time universe and complete run manifest. No new performance conclusion has been produced.


## 14. Slippage-aware R:R update — 2026-12-07

PR #93 wires the backtest's configured per-side slippage into Trend Pullback's entry/target/stop reward-risk estimate. The calculation models a worse buy entry and worse sell exit in addition to round-trip fees. Existing callers that do not supply slippage retain the zero-slippage default; the historical backtest explicitly supplies its configured value. Next-open price gaps are still handled by the separate fill simulation and can differ from the signal-close estimate.
