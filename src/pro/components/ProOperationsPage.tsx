import React from 'react';
import { Activity, ArrowLeft, Bell, Bot, ChartNoAxesCombined, LogOut, ShieldCheck, Wallet } from 'lucide-react';
import type { Language, TrackedSignalRecord } from '../../engine/types.ts';

interface Props {
  lang: Language;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  scanner: { symbols: number; lastUpdatedAt: number | null; btcLabel: string };
  signals: { total: number; active: number; resolved: number; winRatePct: number };
  paper: { openPositions: number; closedTrades: number; totalPnlUsd: number; winRatePct: number; profitFactor: number };
  automation: { enabled: boolean; hasError: boolean };
  integration: { configured: boolean; testnet: boolean; hasError: boolean };
  alertsCount: number;
  signalHistoryCount: number;
  trackedSignals: TrackedSignalRecord[];
}

const usd = (value: number) => Number.isFinite(value) ? value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }) : '—';
const pct = (value: number) => Number.isFinite(value) ? value.toFixed(1) + '%' : '—';

export const ProOperationsPage: React.FC<Props> = (props) => {
  const ar = props.lang === 'ar';
  const metric = (label: string, value: string | number, icon: React.ReactNode) => (
    <div className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
      <div className="flex items-center gap-2 text-[10px] text-slate-400">{icon}{label}</div>
      <div className="mt-2 text-xl font-black text-white">{value}</div>
    </div>
  );
  const status = (ok: boolean) => ok ? (ar ? 'مفعّل / متصل' : 'Enabled / connected') : (ar ? 'غير مفعّل / غير متصل' : 'Disabled / unavailable');
  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3">
        <div className="flex items-center gap-3"><Activity className="h-6 w-6 text-cyan-300"/><div><h1 className="font-black">ScalpingDZ <span className="text-cyan-300">Pro</span></h1><p className="text-[10px] text-slate-500">{ar ? 'مركز العمليات والأداء — عرض للقراءة فقط' : 'Operations & performance — read-only view'}</p></div></div>
        <div className="flex gap-2"><button onClick={() => props.onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs"><ArrowLeft className="inline h-3 w-3"/> {ar ? 'لوحة القيادة' : 'Command Center'}</button><button onClick={() => props.onNavigate('/pro/research')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'مختبر الإشارات' : 'Signal Research'}</button><button onClick={() => props.onNavigate('/pro/intelligence')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'التحليل الفني' : 'Trade Intelligence'}</button><button onClick={() => props.onNavigate('/pro/performance')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'الأداء والتدريب' : 'Performance & Training'}</button><button onClick={() => props.onNavigate('/pro/system')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'التنبيهات والنظام' : 'Alerts & System'}</button><button onClick={() => props.onNavigate('/pro/opportunities')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'ذكاء الفرص' : 'Opportunity Intel'}</button><button onClick={() => props.onNavigate('/pro/engines')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'محركات السوق' : 'Market Engines'}</button><button onClick={props.onLogout} aria-label="Sign out" className="rounded-lg border border-slate-700 p-2"><LogOut className="h-4 w-4"/></button></div>
      </header>
      <main className="mx-auto max-w-[1500px] space-y-5 p-4 sm:p-6">
        <section className="rounded-2xl border border-[#1B2942] bg-gradient-to-br from-[#10223A] to-[#0B1220] p-5">
          <h2 className="text-xl font-black">{ar ? 'صورة موحدة لحالة المنصة' : 'Unified platform overview'}</h2>
          <p className="mt-2 text-xs leading-6 text-slate-400">{ar ? 'هذه الصفحة تعرض قراءات من حالة App الحالية. لا تنشئ فحصاً إضافياً ولا تغيّر الإعدادات أو تفتح أوامر تنفيذ.' : 'This page projects existing App state. It does not start another scan, change settings, or submit execution orders.'}</p>
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-bold">{ar ? 'الفحص والسوق' : 'Scanner & market'}</h3>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {metric(ar ? 'الرموز في اللقطة' : 'Symbols in snapshot', props.scanner.symbols, <Activity className="h-4 w-4 text-cyan-300"/>)}
            {metric(ar ? 'نظام BTC' : 'BTC regime', props.scanner.btcLabel, <ShieldCheck className="h-4 w-4 text-cyan-300"/>)}
            {metric(ar ? 'آخر تحديث' : 'Last snapshot', props.scanner.lastUpdatedAt ? new Date(props.scanner.lastUpdatedAt).toLocaleString() : '—', <ChartNoAxesCombined className="h-4 w-4 text-cyan-300"/>)}
            {metric(ar ? 'سجل الإشارات' : 'Signal history', props.signalHistoryCount, <Bell className="h-4 w-4 text-cyan-300"/>)}
          </div>
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-bold">{ar ? 'نتائج الإشارات المتتبعة' : 'Tracked signal outcomes'}</h3>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {metric(ar ? 'كل الإشارات' : 'Tracked signals', props.signals.total, <Bell className="h-4 w-4 text-cyan-300"/>)}
            {metric(ar ? 'نشطة' : 'Active', props.signals.active, <Activity className="h-4 w-4 text-cyan-300"/>)}
            {metric(ar ? 'محسومة' : 'Resolved', props.signals.resolved, <ShieldCheck className="h-4 w-4 text-cyan-300"/>)}
            {metric(ar ? 'نسبة النجاح المسجلة' : 'Recorded win rate', pct(props.signals.winRatePct), <ChartNoAxesCombined className="h-4 w-4 text-cyan-300"/>)}
          </div>
          <p className="text-[10px] text-slate-500">{ar ? 'هذه إحصاءات سجل الإشارات فقط، وليست نتائج الباكتيست أو المحفظة الورقية.' : 'These metrics belong only to tracked signals, not backtests or the paper portfolio.'}</p>
        </section>
        <section className="space-y-3">
          <div><h3 className="text-sm font-bold">{ar ? 'الإشارات المتتبعة من النظام الأصلي' : 'Tracked signals from the classic engine'}</h3><p className="mt-1 text-[10px] text-slate-500">{ar ? 'عرض السجل الموجود كما هو، مع المصدر والاستراتيجية والحالة. لا يتم إنشاء إشارات جديدة أو إرسال تنبيهات من هذه الصفحة.' : 'Displays existing records with source, strategy and status. This page does not create new signals or send alerts.'}</p></div>
          <div className="overflow-x-auto rounded-xl border border-[#1B2942] bg-[#0B1220]">
            <table className="w-full min-w-[700px] text-start text-xs">
              <thead className="bg-[#07101D] text-[10px] text-slate-500"><tr><th className="p-3">{ar ? 'الرمز' : 'Symbol'}</th><th className="p-3">{ar ? 'الاستراتيجية' : 'Strategy'}</th><th className="p-3">{ar ? 'الإطار' : 'Timeframe'}</th><th className="p-3">{ar ? 'المصدر' : 'Source'}</th><th className="p-3">{ar ? 'الحالة' : 'Status'}</th><th className="p-3">{ar ? 'الأداء الحالي' : 'Current P/L'}</th></tr></thead>
              <tbody>{[...props.trackedSignals].sort((a,b) => b.updatedAt-a.updatedAt).slice(0,20).map(signal => <tr key={signal.id} className="border-t border-slate-800"><td className="p-3 font-mono font-bold text-white">{signal.symbol}</td><td className="p-3 text-slate-300">{signal.strategy}</td><td className="p-3 text-slate-400">{signal.timeframe}</td><td className="p-3 text-slate-400">{signal.source === 'telegram' ? 'Telegram' : 'Scanner'}{signal.telegramMessageId ? <span className="ms-2 text-cyan-300">• {ar ? 'رسالة مرتبطة' : 'Message linked'}</span> : null}</td><td className="p-3 text-slate-300">{signal.status}</td><td className={'p-3 font-mono ' + (signal.currentPnlPct >= 0 ? 'text-emerald-300' : 'text-rose-300')}>{signal.currentPnlPct.toFixed(2)}%</td></tr>)}</tbody>
            </table>
            {props.trackedSignals.length === 0 ? <div className="p-8 text-center text-xs text-slate-500">{ar ? 'لا توجد إشارات متتبعة في اللقطة الحالية.' : 'No tracked signals in the current snapshot.'}</div> : null}
          </div>
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-bold">{ar ? 'المحفظة الورقية' : 'Paper portfolio'}</h3>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            {metric(ar ? 'مراكز مفتوحة' : 'Open positions', props.paper.openPositions, <Wallet className="h-4 w-4 text-cyan-300"/>)}
            {metric(ar ? 'صفقات مغلقة' : 'Closed trades', props.paper.closedTrades, <Wallet className="h-4 w-4 text-cyan-300"/>)}
            {metric(ar ? 'الربح/الخسارة الورقي' : 'Paper P/L', usd(props.paper.totalPnlUsd), <ChartNoAxesCombined className="h-4 w-4 text-cyan-300"/>)}
            {metric(ar ? 'نسبة الفوز الورقية' : 'Paper win rate', pct(props.paper.winRatePct), <ShieldCheck className="h-4 w-4 text-cyan-300"/>)}
            {metric(ar ? 'عامل الربح الورقي' : 'Paper profit factor', Number.isFinite(props.paper.profitFactor) ? props.paper.profitFactor.toFixed(2) : '—', <ChartNoAxesCombined className="h-4 w-4 text-cyan-300"/>)}
          </div>
          <p className="text-[10px] text-slate-500">{ar ? 'بيانات محاكاة فقط، منفصلة عن سجل الإشارات والاختبارات التاريخية.' : 'Simulation data only, separate from tracked signals and historical backtests.'}</p>
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-bold">{ar ? 'حالة الأتمتة والتكاملات' : 'Automation & integrations status'}</h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4"><div className="flex items-center gap-2 text-sm font-bold"><Bot className="h-4 w-4 text-cyan-300"/>{ar ? 'المحاكاة الآلية' : 'Paper automation'}</div><p className="mt-3 text-xs text-slate-300">{status(props.automation.enabled)}</p><p className="mt-2 text-[10px] text-slate-500">{props.automation.hasError ? (ar ? 'توجد ملاحظة خطأ؛ راجع لوحة الإدارة.' : 'An error is reported; review the admin console.') : (ar ? 'لا يوجد خطأ مبلغ عنه حالياً.' : 'No reported error at the moment.')}</p></article>
            <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4"><div className="flex items-center gap-2 text-sm font-bold"><ShieldCheck className="h-4 w-4 text-cyan-300"/>{ar ? 'تكامل بيانات Binance Spot' : 'Binance Spot data integration'}</div><p className="mt-3 text-xs text-slate-300">{status(props.integration.configured)}</p><p className="mt-2 text-[10px] text-slate-500">{props.integration.configured ? (props.integration.testnet ? (ar ? 'بيئة اختبار' : 'Test environment') : (ar ? 'مصدر بيانات مضبوط' : 'Configured data source')) : (ar ? 'لم يتم تأكيد الإعداد.' : 'Configuration not confirmed.')}</p><p className="mt-2 text-[10px] text-amber-300">{props.integration.hasError ? (ar ? 'يوجد خطأ في حالة التكامل.' : 'Integration reports an error.') : (ar ? 'لا يتم عرض مفاتيح أو بيانات اعتماد.' : 'Credentials are never displayed here.')}</p></article>
          </div>
        </section>
        <section className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-xs leading-6 text-amber-100">{ar ? 'مهم: مركز Pro هنا للعرض والتحليل فقط. إعدادات التنفيذ المالي وأي إجراءات حساسة لم تُنقل إلى هذه الصفحة، ولا يوجد فيها مسار لإرسال أوامر شراء أو بيع حقيقية.' : 'Important: this Pro workspace is read-only. Financial execution settings and sensitive actions are not exposed here; there is no path to submit real buy or sell orders.'}</section>
      </main>
    </div>
  );
};
