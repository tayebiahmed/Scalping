import React, { useMemo, useState } from 'react';
import { BookOpen, Search } from 'lucide-react';
import type { Language } from '../../i18n.ts';
import { getCenterThemeClasses, type CenterTheme } from './themeTokens.ts';

interface AcademyLesson {
  id: string;
  titleAr: string;
  titleEn: string;
  diagramType:
    | 'coil_breakout'
    | 'accumulation_flow'
    | 'orderbook_walls'
    | 'rsi_macd'
    | 'risk_reward'
    | 'mtf_conflict'
    | 'false_breakout';
  definitionAr: string;
  definitionEn: string;
  exampleAr: string;
  exampleEn: string;
  lookForAr: string;
  lookForEn: string;
  misconceptionAr: string;
  misconceptionEn: string;
  limitationAr: string;
  limitationEn: string;
}

const ACADEMY_LESSONS: AcademyLesson[] = [
  {
    id: 'pre_pump',
    titleAr: '1. ما هو PRE-PUMP (ما قبل البامب)؟',
    titleEn: '1. PRE-PUMP Stage',
    diagramType: 'coil_breakout',
    definitionAr: 'مرحلة التحضير الهادئ قبل الحركة السريعة، حيث يضيق التذبذب ويبدأ الحجم بالتراكم أسفل مقاومة واضحة.',
    definitionEn: 'Quiet pre-expansion preparation phase marked by narrowing price range and rising accumulation volume below resistance.',
    exampleAr: 'مثال محاكاة توضيحي: عملة تتحرك بين $1.00 و$1.04 لمدة 18 شمعة مع ارتفاع حجم الشراء الفوري قبل اختبار $1.05.',
    exampleEn: 'Simulated Example: A pair ranges between $1.00–$1.04 for 18 candles while taker buy volume climbs ahead of $1.05 resistance.',
    lookForAr: 'ضغط بولينجر المنخفض، قيعان صاعدة، ومسافة قريبة ومدروسة من المقاومة دون تمدد مسبق.',
    lookForEn: 'Tight Bollinger compression, higher lows, and moderate distance to resistance without prior overextension.',
    misconceptionAr: 'الاعتقاد أن كل إشارة PRE-PUMP ستنفجر حتماً بنسبة +30%.',
    misconceptionEn: 'Assuming every PRE-PUMP detection guarantees an imminent +30% rally.',
    limitationAr: 'إذا هبط البيتكوين فجأة أو فشل الاختراق بحجم ضعيف، قد ينكسر النطاق للأسفل بدلاً من الصعود.',
    limitationEn: 'Broad BTC sell-offs or weak breakout follow-through can break compression downward.',
  },
  {
    id: 'accumulation',
    titleAr: '2. التجميع (Accumulation)',
    titleEn: '2. Accumulation',
    diagramType: 'accumulation_flow',
    definitionAr: 'امتصاص مستمر للعرض داخل نطاق أفقي أو صاعد ببطء دون السماح للسعر بتشكيل قيعان أدنى جديدة.',
    definitionEn: 'Steady absorption of sell supply inside a stable floor with higher lows and controlled volatility.',
    exampleAr: 'مثال محاكاة توضيحي: تكرار ملامسة $0.42 بثلاثة قيعان أعلى متتالية ($0.420 -> $0.424 -> $0.429).',
    exampleEn: 'Simulated Example: Price tests support near $0.42 then forms three higher lows ($0.420 -> $0.424 -> $0.429).',
    lookForAr: 'استقرار القيعان مع تحسن نسبة المشترين الفوريين (Taker Buy%) وتراجع ضغط البيع.',
    lookForEn: 'Rising lows, steady price stability score, and improving taker buy absorption.',
    misconceptionAr: 'خلط الحركة العرضية الميتة عديمة السيولة مع التجميع الصحي.',
    misconceptionEn: 'Confusing illiquid dead sideways drift with genuine accumulation.',
    limitationAr: 'قد يمتد التجميع لفترة طويلة مما يسبب ملل المبتدئ أو خروجه المبكر قبل الحركة.',
    limitationEn: 'Accumulation can stay range-bound longer than expected, testing patience.',
  },
  {
    id: 'volume_accumulation',
    titleAr: '3. تراكم الأحجام (Volume Accumulation)',
    titleEn: '3. Volume Accumulation',
    diagramType: 'accumulation_flow',
    definitionAr: 'ازدياد تدريجي في حجم التداول الصافي في الشموع الصاعدة مقارنة بمتوسط آخر 20 و50 شمعة.',
    definitionEn: 'Gradual climb in traded volume on up/flat candles compared to 20-bar and 50-bar averages.',
    exampleAr: 'مثال محاكاة توضيحي: ارتفاع نسبة الحجم من 0.8x إلى 1.4x ثم 1.9x بينما السعر لم يتحرك بعد سوى +1.2%.',
    exampleEn: 'Simulated Example: Volume ratio expands from 0.8x to 1.4x and 1.9x while price moves just +1.2%.',
    lookForAr: 'انحسار الحجم في الهبوط وزيادته عند الصعود مع عدم وجود ذيول علوية طويلة طاردة.',
    lookForEn: 'Rising volume on green candles, lighter volume on pullbacks, and clean candle closes.',
    misconceptionAr: 'النظر إلى حجم 24 ساعة وحده دون التمييز بين حجم شراء وحجم تصريف.',
    misconceptionEn: 'Looking at raw 24h volume without separating buying volume from selling pressure.',
    limitationAr: 'ارتفاع الحجم عند قمة ممتدة غالباً يشير إلى جني أرباح أو تصريف وليس تجميعاً.',
    limitationEn: 'Volume spikes after an extended rally often reflect distribution rather than accumulation.',
  },
  {
    id: 'unusual_volume',
    titleAr: '4. الحجم غير الاعتيادي (Unusual Volume)',
    titleEn: '4. Unusual Volume',
    diagramType: 'accumulation_flow',
    definitionAr: 'قفزة مفاجئة في حجم التداول تفوق المتوسط التاريخي بعدة أضعاف خلال فترة زمنية قصيرة.',
    definitionEn: 'Sudden surge in volume multiples above normal 20/50-bar baseline activity.',
    exampleAr: 'مثال محاكاة توضيحي: قفزة حجم 3.6x المتوسط؛ إذا كان Taker Buy 61% وCVD صاعداً فالتدفق داعم، أما إذا كان CVD سالباً فقد يكون تصريفاً.',
    exampleEn: 'Simulated Example: A 3.6x volume spike with 61% taker buy & rising CVD supports demand; negative CVD flags selling.',
    lookForAr: 'التقاطع الإجباري مع صافي التدفق (CVD)، نسبة Taker Buy%، والسيولة الإجمالية.',
    lookForEn: 'Mandatory cross-check against CVD, Taker Buy%, and 24h order-book liquidity.',
    misconceptionAr: 'افتراض أن أي شمعة ذات حجم ضخم تعني دخول حيتان للشراء تلقائياً.',
    misconceptionEn: 'Assuming every large volume bar is bullish institutional buying.',
    limitationAr: 'في العملات منخفضة السيولة، صفقة واحدة متوسطة أو تدوير أوامر (Wash) قد يصنع قفزة مضللة.',
    limitationEn: 'In thin books, single medium blocks can trigger misleading relative volume spikes.',
  },
  {
    id: 'cvd',
    titleAr: '5. الفرق التراكمي للحجم (CVD Analysis)',
    titleEn: '5. CVD (Cumulative Volume Delta)',
    diagramType: 'accumulation_flow',
    definitionAr: 'مجموع الفارق التراكمي بين حجم الشراء بأمر السوق وحجم البيع بأمر السوق بالدولار عبر الشموع.',
    definitionEn: 'Cumulative sum of aggressive market-buy USD volume minus aggressive market-sell USD volume.',
    exampleAr: 'مثال محاكاة توضيحي: السعر مستقر عند $2.10 بينما CVD-20 يرتفع من +$120K إلى +$480K (امتصاص شرائي).',
    exampleEn: 'Simulated Example: Price holds flat at $2.10 while CVD-20 climbs from +$120K to +$480K (absorption).',
    lookForAr: 'اتساق اتجاه CVD20 وCVD50 مع السعر، أو دايفرجنس امتصاص صعودي قرب دعم.',
    lookForEn: 'Aligned positive CVD20/CVD50 slopes or bullish absorption divergence at support.',
    misconceptionAr: 'الظن أن CVD يغني عن قراءة السعر والمستويات الفنية.',
    misconceptionEn: 'Believing CVD alone replaces support/resistance structure and stop placement.',
    limitationAr: 'أوامر الشراء المعلقة (Limit Bids) التي يتم تنفيذها سلبياً لا ترفع Taker Buy إلا إذا اصطدمت ببائعين.',
    limitationEn: 'Passive limit buyers absorbing sellers look different from aggressive breakout sweeps.',
  },
  {
    id: 'taker_buy_sell',
    titleAr: '6. نسبة الشراء والبيع الفوري (Taker Buy/Sell)',
    titleEn: '6. Taker Buy / Sell Ratio',
    diagramType: 'accumulation_flow',
    definitionAr: 'تقيس من يبادر بضرب دفتر الأوامر: المشتري السريع أم البائع المستعجل.',
    definitionEn: 'Measures whether aggressive market orders are predominantly hitting asks (buyers) or bids (sellers).',
    exampleAr: 'مثال محاكاة توضيحي: تحول Taker Buy% من 46% إلى 58% بالتزامن مع زيادة عدد الصفقات 1.7x.',
    exampleEn: 'Simulated Example: Taker Buy% shifts from 46% to 58% as trade frequency increases 1.7x.',
    lookForAr: 'استمرار النسبة فوق 53%-55% عبر عدة شموع وليس قفزة لحظية عابرة.',
    lookForEn: 'Sustained >53-55% readings across consecutive closed candles rather than single-bar blips.',
    misconceptionAr: 'الاعتقاد أن نسبة 70% في شمعة واحدة تعني صعوداً دائماً.',
    misconceptionEn: 'Thinking a single 70% taker-buy spike ensures continuous upside.',
    limitationAr: 'غالباً تبلغ نسبة الشراء ذروتها بالضبط عند نهاية الموجة (Climax) فتسبب انعكاساً سريعاً.',
    limitationEn: 'Extreme taker buying often peaks at short-term exhaustion tops.',
  },
  {
    id: 'orderbook_imbalance',
    titleAr: '7. اختلال دفتر الأوامر (Order Book Imbalance)',
    titleEn: '7. Order Book Imbalance',
    diagramType: 'orderbook_walls',
    definitionAr: 'المقارنة بين إجمالي سيولة عروض الشراء (Bids) وطلبات البيع (Asks) ضمن نطاق قريب من السعر.',
    definitionEn: 'Ratio comparing cumulative bid liquidity vs ask liquidity within defined price bands (±0.5% to ±5%).',
    exampleAr: 'مثال محاكاة توضيحي: $450K عروض شراء مقابل $220K عروض بيع ضمن ±2% يعطي ميلاً شرائياً.',
    exampleEn: 'Simulated Example: $450K bids vs $220K asks inside ±2% yields a bid-dominant imbalance.',
    lookForAr: 'توازن السيولة عبر النطاقات المتعددة وعدم وجود قراءات متطرفة 0% أو 100%.',
    lookForEn: 'Consistent depth across ±1%/±2% bands rather than thin 0%/100% top-of-book skew.',
    misconceptionAr: 'الاعتماد على اختلال أفضل عرض/طلب (Top-of-Book) وكأنه جدار مؤسسي ثابت.',
    misconceptionEn: 'Treating top-of-book imbalance (0% or 100%) as reliable deep liquidity.',
    limitationAr: 'أوامر الدفتر قابلة للإلغاء خلال أجزاء من الثانية قبل وصول السعر إليها.',
    limitationEn: 'Resting limit orders can be canceled instantaneously before execution.',
  },
  {
    id: 'liquidity_walls',
    titleAr: '8. جدران السيولة (Liquidity Walls)',
    titleEn: '8. Liquidity Walls',
    diagramType: 'orderbook_walls',
    definitionAr: 'تركز كبير لأوامر شراء أو بيع معلقة عند سعر محدد قد يعمل كحاجز أو كمغناطيس للسعر.',
    definitionEn: 'Large clustered bid or ask orders resting at specific price levels acting as temporary support/resistance.',
    exampleAr: 'مثال محاكاة توضيحي: جدار شراء بقيمة $180K يثبت عبر 5 لقطات متتالية على بعد 0.8% أسفل السعر.',
    exampleEn: 'Simulated Example: A $180K bid wall persists across 5 consecutive depth snapshots 0.8% below spot.',
    lookForAr: 'نسبة الثبات عبر عدة لقطات (Wall Persistence) وعدم وجود تحذير Spoof أو لقطة وحيدة.',
    lookForEn: 'Multi-snapshot persistence tracking and absence of spoofing risk warnings.',
    misconceptionAr: 'افتراض أن جدار الشراء الكبير يعني أن السعر لا يمكن أن يهبط.',
    misconceptionEn: 'Believing a large resting bid wall cannot be pulled (spoofed) or absorbed.',
    limitationAr: 'لقطة دفتر واحدة فقط لا تكشف الجدران الوهمية (Spoofing)؛ لذا تُعرض بتحذير صريح.',
    limitationEn: 'Single-snapshot order books cannot verify wall persistence against spoofing.',
  },
  {
    id: 'bb_compression',
    titleAr: '9. انضغاط بولينجر (Bollinger Compression)',
    titleEn: '9. Bollinger Compression',
    diagramType: 'coil_breakout',
    definitionAr: 'تضيق الحدين العلوي والسفلي لمؤشر بولينجر (أو دخولهما داخل قناة كيلتنر) دلالة على هدوء مؤقت يسبق التوسع.',
    definitionEn: 'Contracting upper/lower Bollinger Bands signaling low-volatility compression ahead of expansion.',
    exampleAr: 'مثال محاكاة توضيحي: اتساع BB يهبط إلى المئين 12% لمدة 14 شمعة متتالية.',
    exampleEn: 'Simulated Example: BB Width drops into the 12th percentile for 14 consecutive bars.',
    lookForAr: 'تزامن الضغط مع سيولة حقيقية (> $250K يومياً) وتراكم، لا سوق ميت عديم التداول.',
    lookForEn: 'Squeeze accompanied by healthy turnover and accumulation rather than dead flat volume.',
    misconceptionAr: 'الاعتقاد أن الانضغاط يعطي اتجاهاً صاعداً دائماً.',
    misconceptionEn: 'Assuming a squeeze always resolves upward.',
    limitationAr: 'التوسع بعد الضغط قد ينطلق هبوطاً إذا غلب البيع أو ضعف السوق العام.',
    limitationEn: 'Squeeze release is direction-agnostic and can break downward.',
  },
  {
    id: 'rsi_macd',
    titleAr: '10. مؤشرا RSI و MACD',
    titleEn: '10. RSI & MACD',
    diagramType: 'rsi_macd',
    definitionAr: 'RSI يقيس سرعة الزخم النسبي (0-100)، بينما MACD يقيس تقارب وتباعد المتوسطات الأسية وتغير الهيستوجرام.',
    definitionEn: 'RSI tracks momentum strength (0-100); MACD tracks EMA convergence and histogram acceleration.',
    exampleAr: 'مثال محاكاة توضيحي: RSI عند 54 (مساحة صعود قبل التشبع 75+) مع تحول هيستوجرام MACD للموجب.',
    exampleEn: 'Simulated Example: RSI near 54 (room before >75 overbought) as MACD histogram flips positive.',
    lookForAr: 'منطقة RSI الصحية (48–66 للاختراق، أو ارتداد من <35 للدعوم) وتحسن الهيستوجرام.',
    lookForEn: 'Constructive RSI zone (48–66 for breakouts, <35 recovery for rebounds) and rising histogram.',
    misconceptionAr: 'الشراء الأعمى لمجرد أن RSI تحت 30 أو البيع لمجرد أنه فوق 70.',
    misconceptionEn: 'Blindly buying RSI < 30 or selling RSI > 70 during strong trends.',
    limitationAr: 'مؤشرات متأخرة (Lagging) إذا استُخدمت وحدها بدون هيكل السعر والحجم.',
    limitationEn: 'Both lag sharp reversals if isolated from price structure and volume.',
  },
  {
    id: 'momentum',
    titleAr: '11. الزخم (Momentum)',
    titleEn: '11. Momentum',
    diagramType: 'rsi_macd',
    definitionAr: 'قدرة السعر على الاستمرار في اتجاه محدد بدعم من تدرج المتوسطات (EMA9 > EMA21 > EMA50) وتوسع الحجم.',
    definitionEn: 'Directional persistence supported by aligned moving averages and expanding participation.',
    exampleAr: 'مثال محاكاة توضيحي: السعر يحافظ على التداول فوق VWAP وEMA21 في 6 شموع متتالية.',
    exampleEn: 'Simulated Example: Price holds cleanly above VWAP and EMA21 for 6 closed candles.',
    lookForAr: 'زخم منضبط قرب المتوسطات بدلاً من مطاردة شمعة متمددة بـ 4 أضعاف ATR.',
    lookForEn: 'Controlled trend alignment near EMAs instead of chasing 4x-ATR vertical spikes.',
    misconceptionAr: 'دخول عملة ارتفعت +25% في الساعة الأخيرة باعتبارها "زخم قوي".',
    misconceptionEn: 'Chasing an already +25% vertical bar under the label of strong momentum.',
    limitationAr: 'الزخم ينعكس فجأة عند الوصول إلى مقاومة يومية كبيرة أو تشدد BTC.',
    limitationEn: 'Momentum stalls sharply at major higher-timeframe resistance or BTC risk-off shifts.',
  },
  {
    id: 'support_resistance',
    titleAr: '12. الدعم والمقاومة (Support & Resistance)',
    titleEn: '12. Support & Resistance',
    diagramType: 'coil_breakout',
    definitionAr: 'مستويات سعرية تاريخية ارتد منها السعر هبوطاً (مقاومة) أو صعوداً (دعم) عدة مرات وتتركز حولها الأوامر.',
    definitionEn: 'Horizontal structural price zones where supply (resistance) or demand (support) repeatedly reacted.',
    exampleAr: 'مثال محاكاة توضيحي: مستوى $3.40 رد السعر 3 مرات خلال الأسبوع؛ اختراقه بإغلاق يغير الهيكل.',
    exampleEn: 'Simulated Example: $3.40 rejected price 3 times; a closed candle above flips structure.',
    lookForAr: 'احسب دائماً المسافة إلى أقرب مقاومة قبل الدخول حتى لا تشتري مباشرة في وجه البائعين.',
    lookForEn: 'Check distance to nearest overhead resistance so you do not buy directly into supply.',
    misconceptionAr: 'اعتبار الدعم خطاً دقيقاً بالسنت الواحد لا يقبل التذبذب حوله.',
    misconceptionEn: 'Treating support/resistance as a single exact tick instead of a price zone.',
    limitationAr: 'الكسر الوهمي السريع (Sweep) حول المقاومة والدعم شائع جداً لجمع السيولة.',
    limitationEn: 'Liquidity sweeps just beyond levels frequently trap impatient entries.',
  },
  {
    id: 'confirmed_vs_failed_breakout',
    titleAr: '13. الاختراق المؤكد مقابل الفاشل',
    titleEn: '13. Confirmed vs Failed Breakout',
    diagramType: 'false_breakout',
    definitionAr: 'المؤكد يُغلق بشمعة كاملة أعلى المقاومة مع حجم داعم؛ الفاشل يتراجع فوراً داخل النطاق بعد ملامسة عابرة.',
    definitionEn: 'Confirmed breakouts close cleanly above resistance with volume; failed ones snap back inside range.',
    exampleAr: 'مثال محاكاة توضيحي: ذيل علوي فوق $5.00 ثم إغلاق عند $4.85 (كسر فاشل)، مقابل إغلاق عند $5.12 بحجم 2.3x.',
    exampleEn: 'Simulated Example: Wick above $5.00 closing back at $4.85 (failed) vs solid $5.12 close on 2.3x volume.',
    lookForAr: 'إغلاق الشمعة الفعلية وعدم ترقية إشارات "قرب الاختراق" إلى "مؤكد" ذهنياً.',
    lookForEn: 'Closed-candle validation; never treat "Near Breakout" as an already confirmed breakout.',
    misconceptionAr: 'الشراء بمجرد تجاوز المقاومة بثلاث ثوانٍ قبل إغلاق الشمعة.',
    misconceptionEn: 'Buying intrabar ticks above resistance before the candle closes.',
    limitationAr: 'حتى الاختراقات المؤكدة تفشل أحياناً إذا انخفض حجم الشراء في إعادة الاختبار.',
    limitationEn: 'Even confirmed breakouts can fail if retest demand vanishes.',
  },
  {
    id: 'false_breakout',
    titleAr: '14. الكسر الكاذب (False Breakout / Bull Trap)',
    titleEn: '14. False Breakout',
    diagramType: 'false_breakout',
    definitionAr: 'ارتفاع سريع فوق قمة سابقة يستدرج المشترين المتسرعين ثم ينعكس هبوطاً بقوة لجمع السيولة.',
    definitionEn: 'Brief move above resistance that triggers late buyers and stops before reversing sharply.',
    exampleAr: 'مثال محاكاة توضيحي: اختراق قمة بنسبة +1.5% مع ذيل علوي يمثل 60% من الشمعة وCVD هابط.',
    exampleEn: 'Simulated Example: +1.5% breakout wick leaving a 60% upper shadow alongside negative CVD.',
    lookForAr: 'راقب نسبة الذيل العلوي، ضعف CVD، وتباين الإطار الأكبر (MTF Conflict).',
    lookForEn: 'Watch upper wick ratio, negative CVD divergence, and higher-timeframe conflicts.',
    misconceptionAr: 'البقاء في صفقة كسر فاشل على أمل أن تعود دون خطة إلغاء.',
    misconceptionEn: 'Holding onto a clear failed breakout hoping for recovery without an invalidation point.',
    limitationAr: 'أحياناً يتبعه ارتداد ثانوي إذا تم استيعاب البيع، لذا يلزم مستوى إلغاء محدد.',
    limitationEn: 'Occasional secondary reclaims happen, making predefined invalidation critical.',
  },
  {
    id: 'atr_volatility',
    titleAr: '15. التقلب ومؤشر ATR',
    titleEn: '15. ATR & Volatility',
    diagramType: 'risk_reward',
    definitionAr: 'يقيس ATR متوسط الحركة السعرية المتوقعة للشمعة الواحدة؛ كلما ارتفع ATR% زادت احتمالية التذبذب العنيف.',
    definitionEn: 'ATR gauges average candle range; high ATR% indicates wide swings and tighter stop vulnerability.',
    exampleAr: 'مثال محاكاة توضيحي: عملة بـ ATR% = 0.9% هادئة نسبياً، بينما ATR% = 7.5% شديدة التقلب.',
    exampleEn: 'Simulated Example: ATR% of 0.9% is calm vs 7.5% signaling turbulent high-risk swings.',
    lookForAr: 'مواءمة مسافة الإلغاء مع ATR حتى لا يخرجك التذبذب الطبيعي مبكراً.',
    lookForEn: 'Ensuring stop/invalidation buffers respect natural ATR noise.',
    misconceptionAr: 'وضع وقف خسارة ضيق جداً بنسبة -0.5% في عملة يتذبذب متوسط شمعتها بـ 3%.',
    misconceptionEn: 'Placing a -0.5% stop on a pair whose single-bar ATR% is 3%.',
    limitationAr: 'الأخبار المفاجئة تقفز بالسعر متجاوزة تقديرات ATR التاريخية.',
    limitationEn: 'Sudden news shocks routinely exceed historical ATR bounds.',
  },
  {
    id: 'risk_reward',
    titleAr: '16. نسبة العائد إلى المخاطرة (Risk / Reward)',
    titleEn: '16. Risk / Reward Ratio',
    diagramType: 'risk_reward',
    definitionAr: 'مقارنة الربح المستهدف في حال نجاح السيناريو بالخسارة المحسوبة عند مستوى الإلغاء.',
    definitionEn: 'Compares distance from planned entry to target against distance from planned entry to invalidation.',
    exampleAr: 'مثال محاكاة توضيحي: دخول $10.00، إلغاء $9.60 (مخاطرة 4%)، هدف أول $10.80 (عائد 8%) => نسبة 2.0:1.',
    exampleEn: 'Simulated Example: Entry $10.00, Invalidation $9.60 (4% risk), TP1 $10.80 (8% reward) => 2.0:1.',
    lookForAr: 'التحقق أن الترتيب سليم رياضياً (SL < Entry < TP1 < TP2 < TP3) والنسبة أعلى من 1.2:1.',
    lookForEn: 'Sound ordering (SL < Entry < TP1 < TP2 < TP3) and healthy >= 1.2:1 payoff ratio.',
    misconceptionAr: 'الاعتقاد أن نسبة 4:1 تعني ارتفاع احتمال الفوز (غالباً الهدف الأبعد أقل احتمالاً).',
    misconceptionEn: 'Assuming a higher 4:1 R:R automatically improves win probability (distant targets hit less often).',
    limitationAr: 'العائد النظري لا يشمل رسوم التداول والانزلاق السعري في الأسواق الضعيفة.',
    limitationEn: 'Theoretical R:R omits fees and slippage in illiquid books.',
  },
  {
    id: 'entry_vs_current_price',
    titleAr: '17. سعر الدخول المخطط مقابل السعر الحالي',
    titleEn: '17. Planned Entry vs Current Price',
    diagramType: 'coil_breakout',
    definitionAr: 'السعر الحالي هو تداول السوق الآن، أما الدخول المخطط فقد يكون سعراً مشروطاً أعلى للاختراق أو أدنى لإعادة الاختبار.',
    definitionEn: 'Current price is live spot quote; planned entry can be conditional above (breakout trigger) or below (pullback limit).',
    exampleAr: 'مثال محاكاة توضيحي: السعر الآن $1.95 والدخول المخطط $2.02 (انتظار اختراق $2.00 وتأكيده).',
    exampleEn: 'Simulated Example: Spot sits at $1.95 while planned entry is $2.02 (waiting for $2.00 breakout trigger).',
    lookForAr: 'التمييز الدائم بين "المسافة للمقاومة" و"المسافة للدخول المخطط" لتفادي الدخول المتأخر.',
    lookForEn: 'Checking both distance to resistance and distance to planned entry before acting.',
    misconceptionAr: 'افتراض أن وجود دخول مخطط أعلى السعر الحالي يعني خطأ حسابياً.',
    misconceptionEn: 'Mistaking a conditional higher breakout trigger price for a calculation error.',
    limitationAr: 'إذا ابتعد السعر كثيراً أعلى الدخول المخطط تصبح المطاردة ذات مخاطرة مرتفعة.',
    limitationEn: 'If spot rallies well past planned entry, risk/reward deteriorates rapidly.',
  },
  {
    id: 'invalidation',
    titleAr: '18. مستوى الإلغاء (Invalidation Level)',
    titleEn: '18. Invalidation Level',
    diagramType: 'risk_reward',
    definitionAr: 'السعر الذي إذا أُغلق دونه تسقط فرضية الفكرة الفنية بالكامل وتصبح الإشارة ملغاة.',
    definitionEn: 'Structural price floor below which the original technical thesis is no longer valid.',
    exampleAr: 'مثال محاكاة توضيحي: فرضية التجميع تفترض الحفاظ على قاع $0.88؛ كسر $0.87 يلغي السيناريو.',
    exampleEn: 'Simulated Example: Accumulation thesis relies on $0.88 floor; closing below $0.87 invalidates the setup.',
    lookForAr: 'وضوح مستوى الإلغاء قبل الدخول لاختبار انضباط الفكرة وليس بعد التحرك ضدك.',
    lookForEn: 'Checking invalidation clarity prior to conviction rather than improvising later.',
    misconceptionAr: 'نقل مستوى الإلغاء للأسفل كلما اقترب السعر منه.',
    misconceptionEn: 'Moving the invalidation floor lower as price drops against the idea.',
    limitationAr: 'الذيول اللحظية قد تلامس مستوى الإلغاء ثم ترتد دون إغلاق تحته.',
    limitationEn: 'Intraday wicks can briefly pierce invalidation zones before closing back above.',
  },
  {
    id: 'mtf_confirmation',
    titleAr: '19. تأكيد الأطر المتعددة (Multi-Timeframe Confirmation)',
    titleEn: '19. Multi-Timeframe Confirmation',
    diagramType: 'mtf_conflict',
    definitionAr: 'فحص توافق الإشارة السريعة (مثل 15m) مع الاتجاه الهيكلي على الإطار الأكبر (مثل 1h أو 4h).',
    definitionEn: 'Cross-checking a fast trigger timeframe (e.g., 15m) against higher-timeframe structure (1h/4h).',
    exampleAr: 'مثال محاكاة توضيحي: إشارة صعود على 15m لكن 4h ما زال في اتجاه هابط تحت EMA50 => تعارض (Conflict).',
    exampleEn: 'Simulated Example: Bullish 15m setup while 4h remains below EMA50 => MTF Conflict flagged.',
    lookForAr: 'توافق الإطار الأساسي مع إطار التأكيد يرفع الموثوقية ويقلل الكسور الكاذبة.',
    lookForEn: 'Alignment between timing, momentum, and macro timeframes reduces false breakouts.',
    misconceptionAr: 'تجاهل تضارب الإطار الكبير لمجرد أن شمعة 5 دقائق تبدو جميلة.',
    misconceptionEn: 'Ignoring 4h bearish trend because a 5m candle looks green.',
    limitationAr: 'انتظار توافق كل الأطر أحياناً يعني دخولاً متأخراً قليلاً مقارنة بالدخول المبكر المحفوف بالمخاطر.',
    limitationEn: 'Full MTF alignment sometimes arrives slightly later than raw early-watch setups.',
  },
  {
    id: 'why_strategies_disagree',
    titleAr: '20. لماذا تتعارض الاستراتيجيات أحياناً؟',
    titleEn: '20. Why Strategies Disagree',
    diagramType: 'mtf_conflict',
    definitionAr: 'كل استراتيجية تقيس زاوية مختلفة: الاسكالبينج يقيس الاندفاع اللحظي بينما التجميع يبحث عن الهدوء والانضغاط.',
    definitionEn: 'Different engines optimize different mechanics: scalping hunts impulse spikes while accumulation hunts quiet compression.',
    exampleAr: 'مثال محاكاة توضيحي: عملة تخرج من انضغاط فتسجل 78 في الكشف المبكر، لكن ارتداد الدعم يعطي 20 لأنها ليست متشبعة بيعياً.',
    exampleEn: 'Simulated Example: A coiling pair scores 78 on Early Detection while Support Rebound scores 20 because it is not oversold.',
    lookForAr: 'انظر أي استراتيجية تقود الفكرة ولا تتوقع من كل المحركات أن تعطي نفس الرقم في نفس اللحظة.',
    lookForEn: 'Identify which strategy aligns with the current phase instead of expecting identical scores across unrelated engines.',
    misconceptionAr: 'الظن أن وجود محركين بنتيجة منخفضة يعني خللاً برمجياً.',
    misconceptionEn: 'Assuming low scores on non-applicable strategies indicate software bugs.',
    limitationAr: 'عند وجود انقسام حاد في نفس الفئة (مثل زخم عالٍ مع كسر فاشل)، يجب الحذر الشديد.',
    limitationEn: 'Direct contradiction within momentum/breakout engines demands extra caution.',
  },
  {
    id: 'why_early_signals_fail',
    titleAr: '21. لماذا قد تفشل الإشارة المبكرة حتى مع درجة عالية؟',
    titleEn: '21. Why Early Signals Can Fail',
    diagramType: 'false_breakout',
    definitionAr: 'الدرجة الفنية العالية تعكس توافق الشروط التاريخية لحظة القياس، وليست تنبؤاً يقينياً بالمستقبل.',
    definitionEn: 'High technical scores describe structural alignment at evaluation time—not deterministic future certainty.',
    exampleAr: 'مثال محاكاة توضيحي: إعداد بدرجة 84/100 يفشل خلال ساعتين بسبب هبوط مفاجئ للبيتكوين بنسبة -3%.',
    exampleEn: 'Simulated Example: An 84/100 technical setup invalidates two hours later after BTC drops -3%.',
    lookForAr: 'التزم بمستوى الإلغاء، حجم العينة التاريخية، وسياق البيتكوين (BTC Regime Guard).',
    lookForEn: 'Always check invalidation level, sample size caveats, and BTC macro regime context.',
    misconceptionAr: 'معاملة درجة 85+ كضمان ربح وزيادة المخاطرة بناءً على الثقة الزائدة.',
    misconceptionEn: 'Treating an 85+ score as a risk-free guarantee and oversizing.',
    limitationAr: 'أسواق العملات الرقمية شديدة الارتباط بـ BTC وأخبار السيولة الكلية المفاجئة.',
    limitationEn: 'Altcoin setups remain heavily coupled to BTC volatility and sudden liquidity shifts.',
  },
];

const DiagramSvg: React.FC<{ type: AcademyLesson['diagramType']; theme: CenterTheme }> = ({
  type,
  theme,
}) => {
  const strokeMain = theme === 'dark' ? '#38BDF8' : '#0284C7';
  const strokeAccent = theme === 'dark' ? '#10B981' : '#059669';
  const strokeWarn = theme === 'dark' ? '#F43F5E' : '#E11D48';
  const gridColor = theme === 'dark' ? '#1E293B' : '#E2E8F0';
  const textFill = theme === 'dark' ? '#94A3B8' : '#475569';

  return (
    <svg
      viewBox="0 0 280 96"
      className="w-full h-24 rounded-lg border"
      style={{
        borderColor: gridColor,
        backgroundColor: theme === 'dark' ? '#070B14' : '#F8FAFC',
      }}
      aria-hidden="true"
    >
      <line x1="12" y1="24" x2="268" y2="24" stroke={gridColor} strokeDasharray="3 3" />
      <line x1="12" y1="48" x2="268" y2="48" stroke={gridColor} strokeDasharray="3 3" />
      <line x1="12" y1="72" x2="268" y2="72" stroke={gridColor} strokeDasharray="3 3" />

      {type === 'coil_breakout' && (
        <>
          <line x1="20" y1="34" x2="260" y2="34" stroke={strokeWarn} strokeWidth="1.2" strokeDasharray="4 3" />
          <polyline
            fill="none"
            stroke={strokeMain}
            strokeWidth="2"
            points="20,66 48,42 74,60 102,44 128,53 156,42 182,46 206,30 232,18 258,14"
          />
          <circle cx="195" cy="34" r="4" fill={strokeAccent} />
          <text x="20" y="16" fill={textFill} fontSize="9">RESISTANCE &amp; SQUEEZE COIL</text>
        </>
      )}

      {type === 'accumulation_flow' && (
        <>
          <rect x="28" y="64" width="12" height="22" fill={strokeMain} opacity="0.35" />
          <rect x="58" y="60" width="12" height="26" fill={strokeMain} opacity="0.45" />
          <rect x="88" y="54" width="12" height="32" fill={strokeMain} opacity="0.6" />
          <rect x="118" y="46" width="12" height="40" fill={strokeAccent} opacity="0.7" />
          <rect x="148" y="38" width="12" height="48" fill={strokeAccent} opacity="0.85" />
          <rect x="178" y="28" width="12" height="58" fill={strokeAccent} />
          <polyline
            fill="none"
            stroke={strokeMain}
            strokeWidth="2"
            points="24,58 70,56 120,52 170,44 220,24 260,16"
          />
          <text x="20" y="16" fill={textFill} fontSize="9">CVD &amp; VOLUME ABSORPTION</text>
        </>
      )}

      {type === 'orderbook_walls' && (
        <>
          <rect x="22" y="28" width="84" height="14" fill={strokeAccent} opacity="0.55" />
          <rect x="22" y="48" width="110" height="14" fill={strokeAccent} opacity="0.85" />
          <rect x="22" y="68" width="60" height="14" fill={strokeAccent} opacity="0.45" />
          <rect x="164" y="28" width="62" height="14" fill={strokeWarn} opacity="0.55" />
          <rect x="164" y="48" width="38" height="14" fill={strokeWarn} opacity="0.7" />
          <rect x="164" y="68" width="76" height="14" fill={strokeWarn} opacity="0.4" />
          <line x1="148" y1="14" x2="148" y2="86" stroke={textFill} strokeDasharray="3 3" />
          <text x="22" y="18" fill={textFill} fontSize="9">BIDS (SUPPORT) | ASKS (RESISTANCE)</text>
        </>
      )}

      {type === 'rsi_macd' && (
        <>
          <polyline
            fill="none"
            stroke={strokeMain}
            strokeWidth="2"
            points="18,70 55,62 92,65 130,50 170,40 212,26 258,20"
          />
          <polyline
            fill="none"
            stroke={strokeAccent}
            strokeWidth="1.6"
            strokeDasharray="4 2"
            points="18,74 60,70 100,66 140,56 185,46 258,30"
          />
          <text x="20" y="16" fill={textFill} fontSize="9">MOMENTUM CURVE &amp; SIGNAL CROSS</text>
        </>
      )}

      {type === 'risk_reward' && (
        <>
          <line x1="20" y1="22" x2="260" y2="22" stroke={strokeAccent} strokeWidth="1.5" />
          <line x1="20" y1="54" x2="260" y2="54" stroke={strokeMain} strokeWidth="1.5" />
          <line x1="20" y1="74" x2="260" y2="74" stroke={strokeWarn} strokeWidth="1.5" />
          <text x="24" y="18" fill={strokeAccent} fontSize="9">TP TARGET (+REWARD)</text>
          <text x="24" y="50" fill={strokeMain} fontSize="9">PLANNED ENTRY</text>
          <text x="24" y="86" fill={strokeWarn} fontSize="9">INVALIDATION / STOP (-RISK)</text>
        </>
      )}

      {type === 'mtf_conflict' && (
        <>
          <polyline fill="none" stroke={strokeAccent} strokeWidth="2" points="20,70 70,56 115,44 135,34" />
          <polyline fill="none" stroke={strokeWarn} strokeWidth="2" points="150,24 195,40 235,56 262,68" />
          <text x="20" y="16" fill={textFill} fontSize="9">15m BULLISH vs 4h BEARISH CONFLICT</text>
        </>
      )}

      {type === 'false_breakout' && (
        <>
          <line x1="20" y1="36" x2="260" y2="36" stroke={strokeMain} strokeWidth="1.2" strokeDasharray="4 3" />
          <polyline
            fill="none"
            stroke={strokeWarn}
            strokeWidth="2"
            points="20,66 64,48 108,42 142,16 172,48 214,62 258,76"
          />
          <circle cx="142" cy="16" r="4" fill={strokeWarn} />
          <text x="20" y="16" fill={textFill} fontSize="9">SWEEP ABOVE RESISTANCE &amp; TRAP</text>
        </>
      )}
    </svg>
  );
};

export const BeginnerAcademyTab: React.FC<{
  lang: Language;
  theme: CenterTheme;
}> = ({ lang, theme }) => {
  const isAr = lang === 'ar';
  const tc = getCenterThemeClasses(theme);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(ACADEMY_LESSONS[0].id);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ACADEMY_LESSONS;
    return ACADEMY_LESSONS.filter(
      (l) =>
        l.titleAr.toLowerCase().includes(q) ||
        l.titleEn.toLowerCase().includes(q) ||
        l.definitionAr.toLowerCase().includes(q) ||
        l.definitionEn.toLowerCase().includes(q)
    );
  }, [query]);

  const activeLesson =
    filtered.find((l) => l.id === selectedId) || filtered[0] || ACADEMY_LESSONS[0];

  return (
    <div className="space-y-5">
      <div className={`border rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 ${tc.surface}`}>
        <div>
          <h3 className={`text-base font-bold flex items-center gap-2 ${tc.textPrimary}`}>
            <BookOpen className="w-4 h-4 text-sky-400" />
            <span>
              {isAr
                ? 'أكاديمية المبتدئ: 21 مفهوماً أساسياً لقراءة الإشارات بوعي'
                : 'Beginner Academy: 21 Core Signal & Market Concepts'}
            </span>
          </h3>
          <p className={`text-xs mt-1 ${tc.textMuted}`}>
            {isAr
              ? 'جميع الأمثلة العددية أدناه هي أمثلة محاكاة/تاريخية تعليمية توضيحية وليست إشارات حية أو وعوداً بالربح.'
              : 'All numerical examples below are explicitly simulated/illustrative educational cases, never live recommendations or guarantees.'}
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className={`w-3.5 h-3.5 absolute top-2.5 ${isAr ? 'right-3' : 'left-3'} ${tc.textMuted}`} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isAr ? 'ابحث في 21 درساً...' : 'Search 21 concepts...'}
            className={`w-full border rounded-lg py-1.5 text-xs ${isAr ? 'pr-8 pl-3' : 'pl-8 pr-3'} ${tc.input}`}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className={`lg:col-span-4 border rounded-xl p-3 max-h-[640px] overflow-y-auto space-y-1 ${tc.surface}`}>
          {filtered.map((lesson) => {
            const active = lesson.id === activeLesson.id;
            return (
              <button
                key={lesson.id}
                type="button"
                onClick={() => setSelectedId(lesson.id)}
                className={`w-full text-start px-3 py-2 rounded-lg text-xs transition-colors border ${
                  active
                    ? theme === 'dark'
                      ? 'bg-sky-500/15 border-sky-500/40 text-sky-300 font-semibold'
                      : 'bg-sky-50 border-sky-300 text-sky-900 font-semibold'
                    : `border-transparent ${tc.textSecondary} ${tc.tableRowHover}`
                }`}
              >
                {isAr ? lesson.titleAr : lesson.titleEn}
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className={`p-4 text-xs text-center ${tc.textMuted}`}>
              {isAr ? 'لا توجد مفاهيم مطابقة لبحثك.' : 'No matching concepts found.'}
            </div>
          )}
        </div>

        <div className={`lg:col-span-8 border rounded-xl p-5 space-y-5 ${tc.surface}`}>
          <div className="space-y-3">
            <h4 className={`text-lg font-bold ${tc.textPrimary}`}>
              {isAr ? activeLesson.titleAr : activeLesson.titleEn}
            </h4>
            <DiagramSvg type={activeLesson.diagramType} theme={theme} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className={`border rounded-lg p-3.5 space-y-1.5 ${tc.surfaceElevated}`}>
              <div className={`text-[11px] font-bold uppercase tracking-wider text-sky-400`}>
                {isAr ? '1. التعريف البسيط' : '1. Simple Definition'}
              </div>
              <p className={`text-xs leading-relaxed ${tc.textSecondary}`}>
                {isAr ? activeLesson.definitionAr : activeLesson.definitionEn}
              </p>
            </div>

            <div className={`border rounded-lg p-3.5 space-y-1.5 ${tc.surfaceElevated}`}>
              <div className={`text-[11px] font-bold uppercase tracking-wider text-indigo-400`}>
                {isAr ? '2. مثال تعليمي (محاكاة/تاريخي)' : '2. Illustrative Simulated Example'}
              </div>
              <p className={`text-xs leading-relaxed ${tc.textSecondary}`}>
                {isAr ? activeLesson.exampleAr : activeLesson.exampleEn}
              </p>
            </div>

            <div className={`border rounded-lg p-3.5 space-y-1.5 ${tc.surfaceElevated}`}>
              <div className={`text-[11px] font-bold uppercase tracking-wider text-emerald-400`}>
                {isAr ? '3. علام تبحث؟ (What to look for)' : '3. What to Look For'}
              </div>
              <p className={`text-xs leading-relaxed ${tc.textSecondary}`}>
                {isAr ? activeLesson.lookForAr : activeLesson.lookForEn}
              </p>
            </div>

            <div className={`border rounded-lg p-3.5 space-y-1.5 ${tc.surfaceElevated}`}>
              <div className={`text-[11px] font-bold uppercase tracking-wider text-amber-400`}>
                {isAr ? '4. الاعتقاد الخاطئ الشائع' : '4. Common Misconception'}
              </div>
              <p className={`text-xs leading-relaxed ${tc.textSecondary}`}>
                {isAr ? activeLesson.misconceptionAr : activeLesson.misconceptionEn}
              </p>
            </div>
          </div>

          <div className={`border rounded-lg p-3.5 space-y-1.5 ${
            theme === 'dark' ? 'bg-rose-500/5 border-rose-500/30' : 'bg-rose-50 border-rose-200'
          }`}>
            <div className={`text-[11px] font-bold uppercase tracking-wider ${
              theme === 'dark' ? 'text-rose-300' : 'text-rose-700'
            }`}>
              {isAr ? '5. القيود والمخاطر (Limitations & Risks)' : '5. Limitations & Risks'}
            </div>
            <p className={`text-xs leading-relaxed ${tc.textSecondary}`}>
              {isAr ? activeLesson.limitationAr : activeLesson.limitationEn}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
