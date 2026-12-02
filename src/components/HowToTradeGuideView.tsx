import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Compass,
  Flame,
  Layers,
  Radar,
  Rocket,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import React from 'react';
import type { Language } from '../engine/types.ts';

export type GuideTargetPage =
  | 'preExplosionRadar'
  | 'dashboard'
  | 'cards'
  | 'explodingScalps'
  | 'pumpInvest'
  | 'whales'
  | 'analyst'
  | 'outcomes'
  | 'backtest';

interface HowToTradeGuideViewProps {
  lang: Language;
  onNavigate: (page: GuideTargetPage) => void;
}

export const HowToTradeGuideView: React.FC<HowToTradeGuideViewProps> = ({
  lang,
  onNavigate,
}) => {
  const isAr = lang === 'ar';

  const steps = isAr
    ? [
        {
          num: '01',
          title: 'ابدأ من «رادار ما قبل الانفجار» — العملات الأولى هي الأقرب للانطلاق',
          desc: 'الرادار يرتب العملات تلقائياً بحيث تظهر العملات الجاهزة للانفجار في القمة (مرحلة اقتراب الاختراق Pre-Breakout، وبداية تحوّل الزخم، وضغط التذبذب Compression)، بينما تُدفع العملات التي ارتفعت بالفعل أو المجهدة إلى الأسفل.',
        },
        {
          num: '02',
          title: 'راقب الدرجة والموثوقية معاً (Quality Gate)',
          desc: 'لا تعتمد على رقم واحد. أفضل الفرص تجمع بين نقاط ما قبل الانفجار (65 فما فوق) وموثوقية Signal Reliability (65% فأعلى، والأفضل 78%+ النخبة) مع مستوى مخاطر منخفض أو متوسط.',
        },
        {
          num: '03',
          title: 'تأكد من الشراء الحقيقي وليس مجرد حجم مرتفع',
          desc: 'الحجم الكبير وحده قد يكون تصريفاً! اختر العملات التي يظهر عندها «تجميع شرائي» مع نسبة Taker Buy أكبر من 54% وتدفق CVD صاعد، وتجنّب أي عملة تحمل علامة «تصريف» أو «Spoof».',
        },
        {
          num: '04',
          title: 'اختر السعر القريب من المقاومة وليس بعد الابتعاد عنها',
          desc: 'أفضل نقطة مراقبة تكون عندما يقف السعر أسفل المقاومة مباشرة (مسافة +0.3% إلى +2.5% تقريباً) مع وجود انضغاط سعري وقيعان صاعدة، وبنسبة عائد إلى مخاطر (R:R) لا تقل عن 1.5:1 أو 2:1.',
        },
        {
          num: '05',
          title: 'افتح الشارت وتوافق الأطر الزمنية قبل أي قرار',
          desc: 'بضغطة واحدة افتح «الشارت» أو «وضع المحلل» لتتأكد أن الإطار الأكبر (4H) لا يعاكس الاتجاه بشكل حاد، والتزم دائماً بمستوى إبطال الفرضية (Stop Loss) لحماية رأس المال.',
        },
      ]
    : [
        {
          num: '01',
          title: 'Start with Pre-Explosion Radar — Most Imminent Coins Appear First',
          desc: 'The radar automatically puts coins right before expansion at the very top (Pre-Breakout, Building Momentum, Compression), while pushing already-pumped or failed breakouts down.',
        },
        {
          num: '02',
          title: 'Combine Pre-Explosion Score + Signal Reliability',
          desc: 'Never rely on a single indicator. Strong setups usually pair a Pre-Explosion Score >= 65 with Signal Reliability >= 65% (Elite >= 78%) and Low/Medium risk.',
        },
        {
          num: '03',
          title: 'Verify Real Buying Pressure (Avoid Distribution Traps)',
          desc: 'High volume alone can mean dumping. Look for active Accumulation, Taker Buy >= 54%, and rising CVD — avoid coins flagged with Distribution or order-book Spoof risk.',
        },
        {
          num: '04',
          title: 'Enter Near Resistance, Not After a Big Spike',
          desc: 'Cleanest setups coil tightly right under resistance (~0.3% to +2.5% away) with Higher Lows, BB/Keltner Squeeze, and a Risk/Reward ratio >= 1.5:1.',
        },
        {
          num: '05',
          title: 'Confirm on the Chart & Higher Timeframe Before Acting',
          desc: 'Inspect the Interactive Chart or Analyst Mode to ensure the 4H macro trend is supportive, and always respect the technical invalidation level.',
        },
      ];

  const redFlags = isAr
    ? [
        'مرحلة «اختراق فاشل (كسر كاذب)» أو «التشبع والإجهاد (RSI فوق 75)» — لا تطارد الصعود المتأخر.',
        'ظهور علامة «تصريف» (حجم مرتفع لكن Taker Buy أقل من 47%).',
        'سيولة يومية ضعيفة جداً (< 500K USDT) أو فارق سعري Spread واسع يزيد الانزلاق.',
        'تحذير تلاعب بدفتر الطلبات (Spoof) حيث تختفي جدران الشراء بسرعة.',
        'تعارض واضح مع الإطار الأعلى (4H هابط بقوة أثناء محاولة صعود ضعيفة على 15m).',
      ]
    : [
        'Failed Breakout trap or Exhaustion stage (RSI > 75 / extended > 7% above EMA21).',
        'High-volume Distribution flow (elevated turnover while Taker Buy < 47%).',
        'Illiquid dead market (< $500K 24h volume) or wide bid-ask spread.',
        'Order-book Spoof warning where large bid walls vanish across snapshots.',
        'Severe MTF conflict against a bearish higher timeframe trend.',
      ];

  const sectionsMap: Array<{
    page: GuideTargetPage;
    icon: React.FC<{ className?: string }>;
    accent: string;
    title: string;
    summary: string;
    whenToUse: string;
  }> = isAr
    ? [
        {
          page: 'preExplosionRadar',
          icon: Radar,
          accent: 'text-[#F0B90B]',
          title: 'رادار ما قبل الانفجار (الأهم)',
          summary:
            'يعرض أفضل العملات التي تستعد للانفجار السعري قبل حدوث الاختراق مع ترتيب تلقائي للأقرب للانطلاق.',
          whenToUse: 'استخدمه يومياً كشاشة أساسية للعثور على الفرص المبكرة النظيفة.',
        },
        {
          page: 'cards',
          icon: Compass,
          accent: 'text-[#10B981]',
          title: 'بطاقات المسح والترتيب',
          summary:
            'تتيح تصفية العملات حسب كل استراتيجية (سكالبينغ، زخم، توافق أطر) مع مستويات الدخول والأهداف المقترحة.',
          whenToUse: 'للفرز السريع حسب الموثوقية (Verified 65%+ / Elite 78%+).',
        },
        {
          page: 'explodingScalps',
          icon: Flame,
          accent: 'text-[#F97316]',
          title: 'السكالبينغ والانفجار السريع',
          summary:
            'يركّز على أطر 3m و5m لرصد لحظة اشتعال الحركة السريعة وتدفق الصفقات اللحظي.',
          whenToUse: 'للمضاربة اللحظية السريعة فقط عند تفرغك لمتابعة الشارت.',
        },
        {
          page: 'pumpInvest',
          icon: Rocket,
          accent: 'text-[#38BDF8]',
          title: 'البامب والاستثمار (1M · 2M · 1Y)',
          summary:
            'يفصل بين مرشحي البامب غير المتضخمين وبين العملات المناسبة للاستثمار لمدى شهر وشهرين وسنة.',
          whenToUse: 'لبناء قائمة مراقبة متوسطة أو طويلة الأجل من الشموع اليومية.',
        },
        {
          page: 'whales',
          icon: Layers,
          accent: 'text-[#A78BFA]',
          title: 'حيتان السوق و CVD',
          summary:
            'يحلل دفتر الطلبات الحقيقي، الجدران عند ±0.5% إلى ±5%، ويكشف الجدران المستمرة مقابل الوهمية.',
          whenToUse: 'للتأكد من وجود دعم شرائي حقيقي قبل الدخول في أي صفقة.',
        },
        {
          page: 'analyst',
          icon: Sparkles,
          accent: 'text-[#F0B90B]',
          title: 'وضع المحلل التلقائي',
          summary:
            'يقدم خطط دخول متعددة ومستويات فيبوناتشي وبروفايل الحجم وتقرير اتجاه شامل لأي عملة.',
          whenToUse: 'للتدقيق النهائي في عملة واحدة قبل وضع خطة التداول.',
        },
        {
          page: 'outcomes',
          icon: Target,
          accent: 'text-[#10B981]',
          title: 'أداء الأهداف ومعايرة النجاح',
          summary:
            'يتابع الإشارات الصادرة ويحسب نسبة الوصول إلى TP1/TP2/TP3 أو ضرب الستوب مع مجال ثقة إحصائي.',
          whenToUse: 'لتقييم دقة الإشارات الفعلية عبر الزمن.',
        },
        {
          page: 'backtest',
          icon: BarChart3,
          accent: 'text-[#38BDF8]',
          title: 'الاختبار التاريخي (Backtesting)',
          summary:
            'يختبر أي استراتيجية على شموع تاريخية حقيقية بعد خصم العمولات والانزلاق دون نظرة مستقبلية.',
          whenToUse: 'لاختبار أداء الاستراتيجية على عملة معينة قبل الاعتماد عليها.',
        },
      ]
    : [
        {
          page: 'preExplosionRadar',
          icon: Radar,
          accent: 'text-[#F0B90B]',
          title: 'Pre-Explosion Radar (Primary)',
          summary:
            'Highlights coins coiling right before breakout expansion, ordered automatically from most imminent downward.',
          whenToUse: 'Your #1 starting screen to find clean early setups.',
        },
        {
          page: 'cards',
          icon: Compass,
          accent: 'text-[#10B981]',
          title: 'Scanner Cards & Ranking',
          summary:
            'Filter across all strategies with full entry, stop-loss, and target ladders.',
          whenToUse: 'Best for filtering Verified (65%+) or Elite (78%+) setups.',
        },
        {
          page: 'explodingScalps',
          icon: Flame,
          accent: 'text-[#F97316]',
          title: 'Exploding Scalps Radar',
          summary:
            'Tracks 3m/5m volatility bursts, trades-count surges, and active breakout ignition.',
          whenToUse: 'For fast intraday scalping when actively watching the market.',
        },
        {
          page: 'pumpInvest',
          icon: Rocket,
          accent: 'text-[#38BDF8]',
          title: 'Pump & Multi-Horizon Invest',
          summary:
            'Separates coiled pre-pump coins from 1M, 2M, and 1Y daily-chart accumulation candidates.',
          whenToUse: 'For swing and longer-term portfolio watchlists.',
        },
        {
          page: 'whales',
          icon: Layers,
          accent: 'text-[#A78BFA]',
          title: 'Whale Walls & CVD',
          summary:
            'Analyzes live L2 order-book depth bands (±0.5% to ±5%) and detects spoofed walls across snapshots.',
          whenToUse: 'To verify genuine bid liquidity before committing.',
        },
        {
          page: 'analyst',
          icon: Sparkles,
          accent: 'text-[#F0B90B]',
          title: 'Analyst Mode',
          summary:
            'Generates 3 structured entry plans, Fibonacci zones, Volume Profile POC, and multi-TF bias.',
          whenToUse: 'Deep-dive planning on a specific coin.',
        },
        {
          page: 'outcomes',
          icon: Target,
          accent: 'text-[#10B981]',
          title: 'Outcomes & Calibration',
          summary:
            'Logs TP1/TP2/TP3 vs Stop-Loss hit rates with empirical Wilson 95% confidence calibration.',
          whenToUse: 'Auditing real-world signal accuracy over time.',
        },
        {
          page: 'backtest',
          icon: BarChart3,
          accent: 'text-[#38BDF8]',
          title: 'Institutional Backtesting',
          summary:
            'Zero-lookahead historical simulation with fee/slippage sensitivity and In-Sample / Out-of-Sample checks.',
          whenToUse: 'Validating any strategy parameter set on historical bars.',
        },
      ];

  return (
    <div className="space-y-5">
      {/* Intro Hero Banner */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-6 h-6 text-[#F0B90B] shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-white">
                {isAr
                  ? 'دليل استخدام المنصة وكيفية اختيار الفرص الناجحة'
                  : 'Platform Guide & How to Pick Winning Opportunities'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isAr
                  ? 'شرح مبسط وعملي لأقسام المنصة، وقواعد الفرز الاحترافية لاقتناص العملات قبل الانفجار وتفادي المصائد.'
                  : 'A clear, practical guide to every section of the scanner and how to select high-probability pre-breakout setups.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('preExplosionRadar')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] text-[#060A13] font-bold text-xs transition-colors"
          >
            <Radar className="w-4 h-4" />
            <span>
              {isAr ? 'الانتقال لرادار ما قبل الانفجار' : 'Open Pre-Explosion Radar'}
            </span>
          </button>
        </div>
      </section>

      {/* Part 1: 5 Practical Steps to Pick Winning Opportunities */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-[#10B981]" />
          <h3 className="text-sm font-bold text-white">
            {isAr
              ? 'الخطوات الـ 5 لاختيار فرصة ناجحة (قائمة التحقق السريعة)'
              : '5 Steps to Pick a High-Probability Setup'}
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          {steps.map((step) => (
            <div
              key={step.num}
              className="bg-[#060A13] border border-[#1B2942] rounded-xl p-4 flex flex-col justify-between space-y-2.5"
            >
              <div className="space-y-1.5">
                <span className="inline-block font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#F0B90B]/15 text-[#F0B90B] border border-[#F0B90B]/30">
                  {step.num}
                </span>
                <h4 className="text-xs font-bold text-white leading-relaxed">
                  {step.title}
                </h4>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {step.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Part 2: Quick Cheat Sheet - Green Lights vs Red Flags */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0B1220] border border-[#10B981]/30 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#10B981]" />
            <h3 className="text-sm font-bold text-white">
              {isAr
                ? 'مواصفات الفرصة الممتازة (إشارات خضراء)'
                : 'Anatomy of a Winning Setup (Green Lights)'}
            </h3>
          </div>
          <ul className="space-y-2 text-xs text-slate-300">
            <li className="flex items-start gap-2">
              <TrendingUp className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
              <span>
                {isAr
                  ? 'المرحلة: «اقتراب الاختراق» أو «بداية تحوّل الزخم» أو «ضغط التذبذب».'
                  : 'Lifecycle Stage: Pre-Breakout, Building Momentum, or Compression.'}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <TrendingUp className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
              <span>
                {isAr
                  ? 'التقييم والموثوقية: Pre-Explosion ≥ 65 مع Reliability ≥ 65% (النخبة 78%+).'
                  : 'Strength: Pre-Explosion Score >= 65 and Signal Reliability >= 65% (Elite 78%+).'}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <TrendingUp className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
              <span>
                {isAr
                  ? 'التدفق: التجميع نشط + Taker Buy ≥ 54% + ارتفاع قيعان السعر وتقلص التذبذب.'
                  : 'Order Flow: Active Accumulation + Taker Buy >= 54% + Higher Lows & contracting range.'}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <TrendingUp className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
              <span>
                {isAr
                  ? 'الأطر الزمنية: عدم وجود تعارض مع الإطار الأعلى، وهدف المقاومة واضح (R:R ≥ 1.5).'
                  : 'Alignment: Supportive higher-timeframe trend with clear invalidation & R:R >= 1.5.'}
              </span>
            </li>
          </ul>
        </div>

        <div className="bg-[#0B1220] border border-[#EF4444]/30 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-[#EF4444]" />
            <h3 className="text-sm font-bold text-white">
              {isAr
                ? 'علامات التحذير الحمراء (متى تتجنب العملة فوراً؟)'
                : 'Red Flags — When to Skip a Coin Immediately'}
            </h3>
          </div>
          <ul className="space-y-2 text-xs text-slate-300">
            {redFlags.map((flag, i) => (
              <li key={i} className="flex items-start gap-2">
                <Activity className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                <span>{flag}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Part 3: Full Site Sections Tour */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-bold text-white">
          {isAr ? 'دليل أقسام الموقع ووظيفة كل شاشة' : 'Complete Platform Sections Guide'}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {sectionsMap.map((sec) => {
            const Icon = sec.icon;
            return (
              <div
                key={sec.page}
                className="bg-[#060A13] border border-[#1B2942] hover:border-[#2E446B] rounded-xl p-4 flex flex-col justify-between space-y-3 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Icon className={`w-4 h-4 shrink-0 ${sec.accent}`} />
                    <h4 className="text-xs font-bold text-white">{sec.title}</h4>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {sec.summary}
                  </p>
                  <div className="text-[11px] text-[#F0B90B]/90 bg-[#F0B90B]/5 border border-[#F0B90B]/20 rounded-lg px-2.5 py-1.5">
                    {sec.whenToUse}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(sec.page)}
                  className="w-full py-1.5 rounded-lg bg-[#121D33] hover:bg-[#192846] border border-[#243759] text-xs font-semibold text-white transition-colors"
                >
                  {isAr ? 'فتح القسم' : 'Open Section'}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
