import type {
  CandidateTier,
  CenterLifecycleStage,
  InternalAlertCategory,
} from '../../engine/strategyIntelligenceTypes.ts';

export type CenterTheme = 'dark' | 'light';

export interface ThemeClasses {
  root: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  input: string;
  tableHeader: string;
  tableRowHover: string;
  chipNeutral: string;
}

export function getCenterThemeClasses(theme: CenterTheme): ThemeClasses {
  if (theme === 'dark') {
    return {
      root: 'bg-[#050811] text-[#E2E8F0]',
      surface: 'bg-[#090F1E] border-[#18253D]',
      surfaceElevated: 'bg-[#0E172C] border-[#1F304E]',
      border: 'border-[#18253D]',
      textPrimary: 'text-[#F1F5F9]',
      textSecondary: 'text-[#CBD5E1]',
      textMuted: 'text-[#7D8FA9]',
      input: 'bg-[#060B16] border-[#1F304E] text-[#F1F5F9] placeholder:text-[#52637A]',
      tableHeader: 'bg-[#070D18] text-[#7D8FA9] border-[#18253D]',
      tableRowHover: 'hover:bg-[#0E172C]/80',
      chipNeutral: 'bg-[#0D1629] text-[#CBD5E1] border-[#1F304E]',
    };
  }
  return {
    root: 'bg-[#F8FAFC] text-[#0F172A]',
    surface: 'bg-[#FFFFFF] border-[#E2E8F0]',
    surfaceElevated: 'bg-[#F1F5F9] border-[#CBD5E1]',
    border: 'border-[#E2E8F0]',
    textPrimary: 'text-[#0F172A]',
    textSecondary: 'text-[#334155]',
    textMuted: 'text-[#64748B]',
    input: 'bg-[#FFFFFF] border-[#CBD5E1] text-[#0F172A] placeholder:text-[#94A3B8]',
    tableHeader: 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]',
    tableRowHover: 'hover:bg-[#F8FAFC]',
    chipNeutral: 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]',
  };
}

export const LIFECYCLE_META: Record<
  CenterLifecycleStage,
  {
    order: number;
    labelAr: string;
    labelEn: string;
    descAr: string;
    descEn: string;
    toneDark: string;
    toneLight: string;
  }
> = {
  early_watch: {
    order: 1,
    labelAr: 'مراقبة مبكرة',
    labelEn: 'Early Watch',
    descAr: 'بداية رصد فني مبكر قبل تشكّل ضغط أو زخم واضح.',
    descEn: 'Initial early scan detection prior to tight squeeze or breakout trigger.',
    toneDark: 'text-sky-300 border-sky-500/35 bg-sky-500/10',
    toneLight: 'text-sky-700 border-sky-300 bg-sky-50',
  },
  accumulation_compression: {
    order: 2,
    labelAr: 'تجميع أو انضغاط',
    labelEn: 'Accumulation or Compression',
    descAr: 'نطاق سعري متقلص وتجميع صامت دون اندفاع بعد.',
    descEn: 'Volatility squeeze coil and quiet absorption prior to expansion.',
    toneDark: 'text-indigo-300 border-indigo-500/35 bg-indigo-500/10',
    toneLight: 'text-indigo-700 border-indigo-300 bg-indigo-50',
  },
  momentum_building: {
    order: 3,
    labelAr: 'بناء الزخم',
    labelEn: 'Momentum Building',
    descAr: 'تحسن تسارع المتوسطات وارتفاع التفاعل مقارنة بالمتوسط.',
    descEn: 'Rising directional momentum and improving relative volume.',
    toneDark: 'text-cyan-300 border-cyan-500/35 bg-cyan-500/10',
    toneLight: 'text-cyan-700 border-cyan-300 bg-cyan-50',
  },
  near_breakout: {
    order: 4,
    labelAr: 'قرب الاختراق',
    labelEn: 'Near Breakout',
    descAr: 'اختبار مباشر تحت المقاومة — لم يتأكد الإغلاق أعلى السقف بعد.',
    descEn: 'Pressing right under resistance — awaiting closed-candle confirmation.',
    toneDark: 'text-amber-300 border-amber-500/35 bg-amber-500/10',
    toneLight: 'text-amber-800 border-amber-300 bg-amber-50',
  },
  confirmed_breakout: {
    order: 5,
    labelAr: 'اختراق مؤكد (أصلي)',
    labelEn: 'Confirmed Breakout',
    descAr: 'أغلق السعر مؤكداً أعلى المقاومة وفق معايير المحرك الأصلي.',
    descEn: 'Explicitly confirmed by source engine on closed candle above resistance.',
    toneDark: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10',
    toneLight: 'text-emerald-800 border-emerald-300 bg-emerald-50',
  },
  failed_breakout: {
    order: 6,
    labelAr: 'كسر فاشل',
    labelEn: 'Failed Breakout',
    descAr: 'فشل في الثبات أعلى الاختراق أو ارتد بعنف للخلف.',
    descEn: 'Failed to hold breakout zone or suffered sharp rejection.',
    toneDark: 'text-rose-300 border-rose-500/40 bg-rose-500/10',
    toneLight: 'text-rose-800 border-rose-300 bg-rose-50',
  },
  expired_signal: {
    order: 7,
    labelAr: 'إشارة منتهية',
    labelEn: 'Expired Signal',
    descAr: 'مرت النافذة الزمنية المتوقعة للإشارة دون تأكيد حديث.',
    descEn: 'Signal window elapsed without fresh confirmation.',
    toneDark: 'text-slate-300 border-slate-600 bg-slate-800/60',
    toneLight: 'text-slate-700 border-slate-300 bg-slate-100',
  },
  high_volatility_risk: {
    order: 8,
    labelAr: 'خطر تقلب مرتفع',
    labelEn: 'High Volatility Risk',
    descAr: 'اتساع حاد في التقلب أو خطر كسر كاذب وانزلاق سعري.',
    descEn: 'Elevated ATR volatility or false-breakout exhaustion risk.',
    toneDark: 'text-orange-300 border-orange-500/40 bg-orange-500/10',
    toneLight: 'text-orange-800 border-orange-300 bg-orange-50',
  },
};

export const TIER_META: Record<
  CandidateTier,
  {
    labelAr: string;
    labelEn: string;
    toneDark: string;
    toneLight: string;
  }
> = {
  A: {
    labelAr: 'فئة A · جودة عالية',
    labelEn: 'Tier A · High Quality',
    toneDark: 'text-emerald-300 border-emerald-500/50 bg-emerald-500/15',
    toneLight: 'text-emerald-800 border-emerald-400 bg-emerald-50',
  },
  B: {
    labelAr: 'فئة B · قائمة مراقبة',
    labelEn: 'Tier B · Watchlist',
    toneDark: 'text-amber-300 border-amber-500/50 bg-amber-500/15',
    toneLight: 'text-amber-800 border-amber-400 bg-amber-50',
  },
  C: {
    labelAr: 'فئة C · ضعيف / غير مؤكد',
    labelEn: 'Tier C · Weak / Unconfirmed',
    toneDark: 'text-slate-300 border-slate-600 bg-slate-800/70',
    toneLight: 'text-slate-700 border-slate-300 bg-slate-100',
  },
  REJECT: {
    labelAr: 'REJECT · مستبعد',
    labelEn: 'REJECT · Excluded',
    toneDark: 'text-rose-300 border-rose-500/50 bg-rose-500/15',
    toneLight: 'text-rose-800 border-rose-400 bg-rose-50',
  },
};

export const ALERT_CATEGORY_LABELS: Record<
  InternalAlertCategory,
  { ar: string; en: string }
> = {
  new_early_candidate: { ar: 'مرشح مبكر جديد', en: 'New Early Candidate' },
  lifecycle_transition: { ar: 'انتقال مرحلة', en: 'Lifecycle Transition' },
  confirmed_breakout: { ar: 'اختراق مؤكد', en: 'Confirmed Breakout' },
  stale_signal: { ar: 'بيانات قديمة', en: 'Stale Signal' },
  expired_signal: { ar: 'إشارة منتهية', en: 'Expired Signal' },
  failed_breakout: { ar: 'كسر فاشل', en: 'Failed Breakout' },
  high_volatility: { ar: 'تقلب مرتفع', en: 'High Volatility Warning' },
  strategy_disagreement: { ar: 'تضارب استراتيجيات', en: 'Strategy Disagreement' },
  unusual_volume_detected: { ar: 'حجم غير اعتيادي', en: 'Unusual Volume Detected' },
  liquidity_deterioration: { ar: 'تدهور سيولة / سبوف', en: 'Liquidity Deterioration' },
  unavailable_data_source: { ar: 'نقص مصدر بيانات', en: 'Unavailable Data Source' },
  inconsistent_levels: { ar: 'تناقض مستويات', en: 'Inconsistent Levels' },
  historical_performance_update: { ar: 'تحديث الأداء التاريخي', en: 'Historical Performance Update' },
};

export const BEGINNER_GLOSSARY: Array<{
  term: string;
  ar: string;
  en: string;
}> = [
  {
    term: 'CVD',
    ar: 'الفرق التراكمي لحجم التداول: يقيس هل المشترون الفوريون أكثر عدوانية أم البائعون عبر الزمن.',
    en: 'Cumulative Volume Delta: tracks net aggressive market buying vs selling volume over recent bars.',
  },
  {
    term: 'Taker Buy %',
    ar: 'نسبة الصفقات المنفذة بأمر شراء فوري (Market Buy) إلى إجمالي الحجم؛ القيم فوق 55% تعكس طلباً مباشراً.',
    en: 'Share of volume initiated by aggressive market buyers; sustained >55% indicates active demand.',
  },
  {
    term: 'BB Width Percentile',
    ar: 'ترتيب اتساع نطاق بولينجر مقارنة بآخر الشموع؛ القيم المنخفضة (<20%) تعني انضغاطاً يسبق حركة قوية.',
    en: 'Current Bollinger Band width rank vs history; low percentiles (<20%) mean tight compression.',
  },
  {
    term: 'ATR %',
    ar: 'متوسط المدى الحقيقي كنسبة من السعر: يقيس حجم التذبذب المعتاد لكل شمعة لتحديد خطورة الانزلاق.',
    en: 'Average True Range divided by price: shows typical per-candle volatility.',
  },
  {
    term: 'R:R',
    ar: 'العائد المتوقع إلى المخاطرة: إذا كان الهدف يبعد +4% والإلغاء يبعد -2% فالنسبة هي 2:1.',
    en: 'Reward-to-Risk ratio: distance to target divided by distance to stop/invalidation.',
  },
];
