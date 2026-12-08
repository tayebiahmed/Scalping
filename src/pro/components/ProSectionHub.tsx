import React from 'react';
import {
  Activity, BookOpen, BrainCircuit, ChartNoAxesCombined,
  Compass, FlaskConical, Newspaper, Radar, Settings2, ShieldCheck, Users, Wallet, Waves,
} from 'lucide-react';
import type { Language } from '../../engine/types.ts';

export const PRO_SECTION_GROUPS = [
  {
    id: 'market',
    ar: 'الرصد والفرص',
    en: 'Market radar',
    items: [
      { path: '/pro', ar: 'مركز القيادة', en: 'Command center', descAr: 'ملخص الحالة ونتائج المحركات الحالية', descEn: 'System overview and current engine snapshot', icon: Radar },
      { path: '/pro/opportunities', ar: 'ذكاء الفرص', en: 'Opportunity intelligence', descAr: 'تصنيف الفرص A/B/C وتوافق المحركات', descEn: 'A/B/C opportunity classification and engine confluence', icon: Compass },
      { path: '/pro/engines', ar: 'محركات السوق', en: 'Market engines', descAr: 'الكشف المبكر والرادارات والترتيب', descEn: 'Early detection, radars and ranking', icon: Activity },
    ],
  },
  {
    id: 'analysis',
    ar: 'التحليل والذكاء',
    en: 'Analysis & intelligence',
    items: [
      { path: '/pro/intelligence', ar: 'التحليل الفني', en: 'Technical intelligence', descAr: 'الشارت والسيولة والمحلل الفني وتفسير AI', descEn: 'Charts, liquidity flow, analyst & AI explanation', icon: Waves },
      { path: '/pro/research', ar: 'مختبر الإشارات', en: 'Signal research', descAr: 'التوافق والتعارض وسجل الإشارات', descEn: 'Confluence, conflicts and event history', icon: FlaskConical },
      { path: '/pro/strategy-intelligence', ar: 'ذكاء الاستراتيجيات', en: 'Strategy intelligence', descAr: 'مراقبة كمية وتقييم مصادر البيانات', descEn: 'Quant monitoring and data-quality review', icon: BrainCircuit },
      { path: '/pro/quant', ar: 'البحث الكمي', en: 'Quant research', descAr: 'سجل الأداء والفرضيات والاختبارات الكمية', descEn: 'Performance ledger, hypotheses and quantitative tests', icon: ChartNoAxesCombined },
    ],
  },
  {
    id: 'performance',
    ar: 'الاستراتيجيات والأداء',
    en: 'Strategies & performance',
    items: [
      { path: '/pro/strategies', ar: 'سجل الاستراتيجيات الموحد', en: 'Unified strategy registry', descAr: 'الحالات ACTIVE/PAUSED/TESTING وسجل الإصدارات', descEn: 'Lifecycle status, indicators, rules and version history', icon: BookOpen },
      { path: '/pro/paper', ar: 'التداول الورقي التلقائي', en: 'Paper auto trading', descAr: 'محفظة المحاكاة وإدارة المراكز والمخاطر', descEn: 'Virtual wallet, positions, fees and risk guardrails', icon: Wallet },
      { path: '/pro/performance', ar: 'الأداء والتدريب', en: 'Performance & training', descAr: 'النتائج والتفصيل حسب الاستراتيجية والفئة', descEn: 'Outcomes, backtests, training and grade breakdowns', icon: ChartNoAxesCombined },
      { path: '/pro/operations', ar: 'مركز العمليات', en: 'Operations center', descAr: 'حالة الماسح والسجل والمؤشرات التشغيلية', descEn: 'Scanner status, history and operations metrics', icon: Settings2 },
    ],
  },
  {
    id: 'system',
    ar: 'النظام والإدارة',
    en: 'System & administration',
    items: [
      { path: '/pro/system', ar: 'التنبيهات والنظام', en: 'Alerts & system', descAr: 'حالة تيليغرام والتنبيهات وروابط الإدارة', descEn: 'Telegram status, alerts and admin modules', icon: ShieldCheck },
      { path: '/pro/admin', ar: 'إدارة الأعضاء والبوابة', en: 'Members & portal admin', descAr: 'الحسابات والمجموعات ومحرر صفحة الأعضاء', descEn: 'Accounts, groups and member-page editor', icon: Users },
      { path: '/pro/content', ar: 'الأسواق والإشارات', en: 'Markets & signals', descAr: 'مراجعة سجل الإشارات والأسواق وظهورها', descEn: 'Review signal history, markets and member visibility', icon: Newspaper },
    ],
  },
] as const;

interface Props {
  lang: Language;
  onNavigate: (path: string) => void;
}

export const ProSectionHub: React.FC<Props> = ({ lang, onNavigate }) => {
  const ar = lang === 'ar';
  return (
    <section className="space-y-5" aria-label={ar ? 'الأقسام الرئيسية' : 'Main Pro sections'}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><div className="text-[10px] font-bold tracking-[0.18em] text-cyan-300">{ar ? 'مساحة العمل الموحدة' : 'UNIFIED WORKSPACE'}</div><h2 className="mt-1 text-lg font-black text-white">{ar ? 'الأبواب الرئيسية' : 'Main sections'}</h2></div>
        <p className="text-[10px] text-slate-500">{ar ? 'كل وظيفة في بابها — دون تكرار المحركات' : 'Every function in its section — without duplicated engines'}</p>
      </div>
      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
        {PRO_SECTION_GROUPS.map((group, index) => (
          <div key={group.id} className="rounded-2xl border border-[#1B2942] bg-gradient-to-br from-[#0C1728] to-[#090F1B] p-4">
            <div className="mb-3 flex items-center gap-2"><span className="font-mono text-[10px] text-cyan-300/70">{String(index + 1).padStart(2, '0')}</span><h3 className="text-xs font-black text-slate-200">{ar ? group.ar : group.en}</h3><span className="h-px flex-1 bg-slate-800"/></div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {group.items.map(item => {
                const Icon = item.icon;
                return <button key={item.path} type="button" onClick={() => onNavigate(item.path)} className="group flex min-w-0 items-start gap-3 rounded-xl border border-slate-800/90 bg-[#070E19]/80 p-3 text-start transition-all duration-200 hover:-translate-y-0.5 hover:border-cyan-400/30 hover:bg-[#0D1A2C] focus:outline-none focus:ring-2 focus:ring-cyan-400/40">
                  <span className="mt-0.5 rounded-xl border border-cyan-400/15 bg-cyan-400/10 p-2 text-cyan-200 transition group-hover:border-cyan-300/30 group-hover:bg-cyan-300/15"><Icon className="h-4 w-4"/></span>
                  <span className="min-w-0 flex-1"><span className="block text-xs font-bold text-slate-100 group-hover:text-cyan-100">{ar ? item.ar : item.en}</span><span className="mt-1 block text-[10px] leading-5 text-slate-500">{ar ? item.descAr : item.descEn}</span></span>
                  <span className="mt-1 text-slate-700 transition group-hover:text-cyan-200">{ar ? '‹' : '›'}</span>
                </button>;
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
