import React from 'react';
import {
  Activity, ArrowUpLeft, BookOpen, BrainCircuit, ChartNoAxesCombined,
  Compass, FlaskConical, Newspaper, Radar, Settings2, ShieldCheck, Users, Waves,
} from 'lucide-react';
import type { Language } from '../../engine/types.ts';

export const PRO_SECTION_GROUPS = [
  {
    id: 'market',
    ar: 'السوق والرصد',
    en: 'Market & monitoring',
    hintAr: 'اكتشاف ما يحدث في السوق',
    hintEn: 'Understand the current market',
    items: [
      { path: '/pro', ar: 'مركز القيادة', en: 'Command center', descAr: 'ملخص المنصة ولقطة المحركات', descEn: 'Platform overview and engine snapshot', icon: Radar },
      { path: '/pro/opportunities', ar: 'ذكاء الفرص', en: 'Opportunity intelligence', descAr: 'تصنيف النتائج ومقارنة الأدلة', descEn: 'Classify results and compare evidence', icon: Compass },
      { path: '/pro/engines', ar: 'محركات السوق', en: 'Market engines', descAr: 'الرادارات والكشف والترتيب', descEn: 'Radars, detection and ranking', icon: Activity },
    ],
  },
  {
    id: 'analysis',
    ar: 'التحليل والبحث',
    en: 'Analysis & research',
    hintAr: 'فهم الإشارات وجودة البيانات',
    hintEn: 'Study signals and data quality',
    items: [
      { path: '/pro/intelligence', ar: 'التحليل الفني', en: 'Technical intelligence', descAr: 'الشارت والسيولة والتحليل', descEn: 'Charts, liquidity and analysis', icon: Waves },
      { path: '/pro/research', ar: 'مختبر الإشارات', en: 'Signal research', descAr: 'التوافق والتعارض والسجل', descEn: 'Confluence, conflicts and history', icon: FlaskConical },
      { path: '/pro/strategy-intelligence', ar: 'ذكاء الاستراتيجيات', en: 'Strategy intelligence', descAr: 'مراقبة كمية وجودة المصادر', descEn: 'Quant monitoring and source quality', icon: BrainCircuit },
      { path: '/pro/quant', ar: 'البحث الكمي', en: 'Quant research', descAr: 'الفرضيات والاختبارات والسجل', descEn: 'Hypotheses, tests and ledger', icon: ChartNoAxesCombined },
    ],
  },
  {
    id: 'performance',
    ar: 'الاستراتيجيات والأداء',
    en: 'Strategies & performance',
    hintAr: 'مراجعة النتائج والتوثيق',
    hintEn: 'Review results and documentation',
    items: [
      { path: '/pro/strategies', ar: 'مكتبة الاستراتيجيات', en: 'Strategy library', descAr: 'الكتالوج والتوثيق', descEn: 'Catalog and documentation', icon: BookOpen },
      { path: '/pro/performance', ar: 'الأداء والتدريب', en: 'Performance & training', descAr: 'النتائج والاختبارات والمحاكاة', descEn: 'Outcomes, tests and simulation', icon: ChartNoAxesCombined },
      { path: '/pro/operations', ar: 'مركز العمليات', en: 'Operations center', descAr: 'حالة المنصة والمؤشرات', descEn: 'Platform health and metrics', icon: Settings2 },
    ],
  },
  {
    id: 'system',
    ar: 'النظام والإدارة',
    en: 'System & administration',
    hintAr: 'الاتصالات وإدارة الوصول',
    hintEn: 'Connectivity and access management',
    items: [
      { path: '/pro/system', ar: 'التنبيهات والنظام', en: 'Alerts & system', descAr: 'تيليغرام والتنبيهات', descEn: 'Telegram and alerts', icon: ShieldCheck },
      { path: '/pro/admin', ar: 'إدارة الأعضاء', en: 'Member administration', descAr: 'الحسابات والمجموعات', descEn: 'Accounts and groups', icon: Users },
      { path: '/pro/content', ar: 'الأسواق والإشارات', en: 'Markets & signals', descAr: 'مراجعة السجل والظهور', descEn: 'Review history and visibility', icon: Newspaper },
    ],
  },
] as const;

interface Props {
  lang: Language;
  onNavigate: (path: string) => void;
}

export const ProSectionHub: React.FC<Props> = ({ lang, onNavigate }) => {
  const ar = lang === 'ar';
  return <section className="pro-navigation space-y-3" aria-label={ar ? 'التنقل الرئيسي في Pro' : 'Main Pro navigation'}>
    <div className="flex flex-wrap items-end justify-between gap-2 px-1">
      <div><div className="text-[9px] font-black tracking-[.2em] text-emerald-300">{ar ? 'مساحة العمل' : 'WORKSPACE NAVIGATION'}</div><h2 className="mt-1 text-base font-black text-white">{ar ? 'الأقسام الرئيسية' : 'Main workspaces'}</h2></div>
      <p className="text-[10px] text-slate-500">{ar ? 'أقسام مرتبة حسب المهمة، دون تكرار المحركات.' : 'Task-based sections with no duplicated engines.'}</p>
    </div>
    <div className="grid grid-cols-1 gap-3 2xl:grid-cols-2">
      {PRO_SECTION_GROUPS.map((group, index) => <section key={group.id} className="pro-navigation-group rounded-2xl border border-[#20314A] bg-[#0A1422]/90 p-3 sm:p-4">
        <div className="mb-3 flex items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-300/20 bg-emerald-300/[0.07] font-mono text-[10px] font-black text-emerald-200">{String(index + 1).padStart(2, '0')}</span>
          <div className="min-w-0 flex-1"><h3 className="text-xs font-black text-slate-100">{ar ? group.ar : group.en}</h3><p className="mt-0.5 text-[9px] text-slate-500">{ar ? group.hintAr : group.hintEn}</p></div>
          <span className="h-px w-8 bg-slate-700/80" />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {group.items.map((item) => {
            const Icon = item.icon;
            return <button key={item.path} type="button" onClick={() => onNavigate(item.path)} className="pro-navigation-item group flex min-w-0 items-center gap-3 rounded-xl border border-slate-800/90 bg-[#07101C] p-3 text-start transition duration-200 hover:-translate-y-0.5 hover:border-emerald-300/30 hover:bg-[#0D1B2B] focus:outline-none focus:ring-2 focus:ring-emerald-300/30">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/80 text-slate-300 transition group-hover:border-emerald-300/25 group-hover:bg-emerald-300/[0.08] group-hover:text-emerald-200"><Icon className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-bold text-slate-100 group-hover:text-emerald-100">{ar ? item.ar : item.en}</span><span className="mt-1 block truncate text-[9px] text-slate-500">{ar ? item.descAr : item.descEn}</span></span>
              <ArrowUpLeft className={'h-3.5 w-3.5 shrink-0 text-slate-600 transition group-hover:text-emerald-200 ' + (ar ? '' : 'rotate-90')} />
            </button>;
          })}
        </div>
      </section>)}
    </div>
  </section>;
};
