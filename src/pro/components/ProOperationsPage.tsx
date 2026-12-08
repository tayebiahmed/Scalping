import React, { useCallback, useState } from 'react';
import { Activity, ArrowLeft, Bell, Bot, ChartNoAxesCombined, LogOut, RefreshCw, ShieldCheck, Wallet } from 'lucide-react';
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

type Probe = { state: 'idle' | 'checking' | 'connected' | 'missing' | 'failed'; detail?: string; checkedAt?: number };
type ProbeSet = { telegram: Probe; live: Probe; testnet: Probe; gemini: Probe };
const initialProbes: ProbeSet = {
  telegram: { state: 'idle' }, live: { state: 'idle' }, testnet: { state: 'idle' }, gemini: { state: 'idle' },
};
const usd = (value: number) => Number.isFinite(value) ? value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }) : '—';
const pct = (value: number) => Number.isFinite(value) ? value.toFixed(1) + '%' : '—';

export const ProOperationsPage: React.FC<Props> = (props) => {
  const ar = props.lang === 'ar';
  const [probes, setProbes] = useState<ProbeSet>(initialProbes);
  const [checking, setChecking] = useState(false);
  const copy = (arText: string, enText: string) => ar ? arText : enText;
  const metric = (label: string, value: string | number, icon: React.ReactNode) => (
    <div className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
      <div className="flex items-center gap-2 text-[10px] text-slate-400">{icon}{label}</div>
      <div className="mt-2 text-xl font-black text-white">{value}</div>
    </div>
  );
  const probeLabel = (probe: Probe) => {
    if (probe.state === 'checking') return copy('جارٍ الفحص…', 'Checking…');
    if (probe.state === 'connected') return copy('متصل وتم التحقق', 'Connected · verified');
    if (probe.state === 'missing') return copy('الإعداد غير موجود', 'Configuration missing');
    if (probe.state === 'failed') return probe.detail || copy('فشل الاتصال', 'Connection failed');
    return copy('لم يُفحص بعد', 'Not checked yet');
  };
  const runDiagnostics = useCallback(async () => {
    setChecking(true);
    setProbes({ telegram: { state: 'checking' }, live: { state: 'checking' }, testnet: { state: 'checking' }, gemini: { state: 'checking' } });
    const checkedAt = Date.now();
    const probe = async (url: string, init?: RequestInit): Promise<{ ok: boolean; data: any }> => {
      try {
        const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init });
        const data = await response.json().catch(() => ({}));
        return { ok: response.ok && data?.ok !== false, data };
      } catch (error) {
        return { ok: false, data: { error: error instanceof Error ? error.message : 'Network error' } };
      }
    };
    const [telegram, live, testnet, gemini] = await Promise.all([
      probe('/api/telegram/bot-info'),
      probe('https://api.binance.com/api/v3/ping'),
      probe('https://testnet.binance.vision/api/v3/ping'),
      probe('/api/admin/gemini/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) }),
    ]);
    const result = (r: { ok: boolean; data: any }, configuredCheck = false): Probe => ({
      state: r.ok ? (configuredCheck && !r.data?.configured ? 'missing' : 'connected') : (r.data?.tokenConfigured === false || r.data?.configured === false ? 'missing' : 'failed'),
      detail: typeof r.data?.error === 'string' ? r.data.error : undefined,
      checkedAt,
    });
    setProbes({
      telegram: result(telegram),
      live: result(live),
      testnet: result(testnet),
      gemini: result(gemini),
    });
    setChecking(false);
  }, []);
  const statusTone = (probe: Probe) => probe.state === 'connected' ? 'text-emerald-300' : probe.state === 'failed' ? 'text-rose-300' : probe.state === 'missing' ? 'text-amber-300' : 'text-slate-400';
  const statusDot = (probe: Probe) => probe.state === 'connected' ? 'bg-emerald-400' : probe.state === 'failed' ? 'bg-rose-400' : probe.state === 'missing' ? 'bg-amber-400' : 'bg-slate-500';
  const connectionCard = (title: string, subtitle: string, probe: Probe, tag: string) => (
    <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
      <div className="flex items-start justify-between gap-3">
        <div><h4 className="text-sm font-bold text-white">{title}</h4><p className="mt-1 text-[10px] leading-5 text-slate-400">{subtitle}</p></div>
        <span className="rounded-md border border-slate-700 px-2 py-1 text-[9px] text-slate-400">{tag}</span>
      </div>
      <div className={'mt-4 flex items-center gap-2 text-xs font-bold ' + statusTone(probe)}>
        <span className={'h-2 w-2 rounded-full ' + statusDot(probe)}/>{probeLabel(probe)}
      </div>
      {probe.checkedAt ? <p className="mt-2 text-[9px] text-slate-600">{copy('آخر فحص: ', 'Last check: ')}{new Date(probe.checkedAt).toLocaleTimeString()}</p> : null}
    </article>
  );

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3"><Activity className="h-6 w-6 text-cyan-300"/><div><h1 className="font-black">ScalpingDZ <span className="text-cyan-300">Pro</span></h1><p className="text-[10px] text-slate-500">{copy('مركز العمليات والأداء', 'Operations & performance')}</p></div></div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => props.onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs"><ArrowLeft className="inline h-3 w-3"/> {copy('لوحة القيادة', 'Command Center')}</button>
          <button onClick={() => props.onNavigate('/pro/research')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{copy('مختبر الإشارات', 'Signal Research')}</button>
          <button onClick={() => props.onNavigate('/pro/intelligence')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{copy('التحليل الفني', 'Trade Intelligence')}</button>
          <button onClick={props.onLogout} aria-label="Sign out" className="rounded-lg border border-slate-700 p-2"><LogOut className="h-4 w-4"/></button>
        </div>
      </header>
      <main className="mx-auto max-w-[1500px] space-y-5 p-4 sm:p-6">
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-cyan-400/20 bg-gradient-to-br from-[#10223A] to-[#0B1220] p-5">
          <div><h2 className="text-xl font-black">{copy('مركز حالة Scalping DZ PRO', 'Scalping DZ PRO health center')}</h2><p className="mt-2 text-xs leading-6 text-slate-400">{copy('فحوص اتصال فعلية للخدمات المتاحة، مع إبقاء المفاتيح السرية داخل بيئة الخادم.', 'Live connectivity checks for available services. Secrets remain server-side.')}</p></div>
          <button disabled={checking} onClick={runDiagnostics} className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-xs font-bold text-emerald-200 disabled:opacity-50"><RefreshCw className={'h-4 w-4 ' + (checking ? 'animate-spin' : '')}/>{copy('فحص الاتصالات الآن', 'Run connection checks')}</button>
        </section>
        <section className="space-y-3">
          <div><h3 className="text-sm font-bold">{copy('حالة الاتصالات', 'Connection health')}</h3><p className="mt-1 text-[10px] text-slate-500">{copy('المتصل تعني نجاح طلب فحص حقيقي؛ وجود إعداد وحده لا يعني نجاح الاتصال.', 'Connected means a live probe succeeded; a configured secret alone is not proof of connectivity.')}</p></div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {connectionCard('Telegram Bot', copy('فحص Bot API من الخادم دون كشف التوكن.', 'Server-side Bot API discovery without exposing the token.'), probes.telegram, 'SERVER')}
            {connectionCard('Binance Spot', copy('فحص نقطة السوق العامة فقط؛ لا يقرأ الحساب ولا يرسل أوامر.', 'Public market endpoint only; no account access or orders.'), probes.live, 'PUBLIC API')}
            {connectionCard('Binance Testnet', copy('فحص نقطة Testnet العامة فقط.', 'Public Testnet endpoint only.'), probes.testnet, 'TESTNET')}
            {connectionCard('Gemini AI', copy('اختبار فعلي لطلب قصير إلى Gemini من الخادم.', 'Live short request to Gemini from the server.'), probes.gemini, 'LIVE TEST')}
          </div>
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-bold">{copy('الفحص والسوق', 'Scanner & market')}</h3>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {metric(copy('الرموز في اللقطة', 'Symbols in snapshot'), props.scanner.symbols, <Activity className="h-4 w-4 text-cyan-300"/>)}
            {metric(copy('نظام BTC', 'BTC regime'), props.scanner.btcLabel, <ShieldCheck className="h-4 w-4 text-cyan-300"/> )}
            {metric(copy('آخر تحديث', 'Last snapshot'), props.scanner.lastUpdatedAt ? new Date(props.scanner.lastUpdatedAt).toLocaleString() : '—', <ChartNoAxesCombined className="h-4 w-4 text-cyan-300"/> )}
            {metric(copy('سجل الإشارات', 'Signal history'), props.signalHistoryCount, <Bell className="h-4 w-4 text-cyan-300"/> )}
          </div>
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-bold">{copy('نتائج الإشارات المتتبعة', 'Tracked signal outcomes')}</h3>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {metric(copy('كل الإشارات', 'Tracked signals'), props.signals.total, <Bell className="h-4 w-4 text-cyan-300"/> )}
            {metric(copy('نشطة', 'Active'), props.signals.active, <Activity className="h-4 w-4 text-cyan-300"/> )}
            {metric(copy('محسومة', 'Resolved'), props.signals.resolved, <ShieldCheck className="h-4 w-4 text-cyan-300"/> )}
            {metric(copy('نسبة النجاح المسجلة', 'Recorded win rate'), pct(props.signals.winRatePct), <ChartNoAxesCombined className="h-4 w-4 text-cyan-300"/> )}
          </div>
        </section>
        <section className="space-y-3">
          <div><h3 className="text-sm font-bold">{copy('سجل الإشارات', 'Signal history')}</h3><p className="mt-1 text-[10px] text-slate-500">{copy('السجل التاريخي الحالي يحتفظ بمصدر الإشارة؛ لا نخلط نتائج Classic مع تقييم PRO.', 'Historical records retain their source; Classic outcomes are not relabelled as PRO assessments.')}</p></div>
          <div className="overflow-x-auto rounded-xl border border-[#1B2942] bg-[#0B1220]">
            <table className="w-full min-w-[700px] text-start text-xs">
              <thead className="bg-[#07101D] text-[10px] text-slate-500"><tr><th className="p-3">{copy('الرمز','Symbol')}</th><th className="p-3">{copy('الاستراتيجية','Strategy')}</th><th className="p-3">{copy('الإطار','Timeframe')}</th><th className="p-3">{copy('المصدر','Source')}</th><th className="p-3">{copy('الحالة','Status')}</th><th className="p-3">{copy('التغير المرصود','Observed change')}</th></tr></thead>
              <tbody>{[...props.trackedSignals].sort((a,b) => b.updatedAt-a.updatedAt).slice(0,20).map(signal => <tr key={signal.id} className="border-t border-slate-800"><td className="p-3 font-mono font-bold text-white">{signal.symbol}</td><td className="p-3 text-slate-300">{signal.strategy}</td><td className="p-3 text-slate-400">{signal.timeframe}</td><td className="p-3 text-slate-400">{signal.source === 'telegram' ? 'Telegram' : 'Scanner'}</td><td className="p-3 text-slate-300">{signal.status}</td><td className={'p-3 font-mono ' + (signal.currentPnlPct >= 0 ? 'text-emerald-300' : 'text-rose-300')}>{signal.currentPnlPct.toFixed(2)}%</td></tr>)}</tbody>
            </table>
            {props.trackedSignals.length === 0 ? <div className="p-8 text-center text-xs text-slate-500">{copy('لا توجد إشارات متتبعة في اللقطة الحالية.','No tracked signals in the current snapshot.')}</div> : null}
          </div>
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-bold">{copy('المحفظة الورقية', 'Paper portfolio')}</h3>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            {metric(copy('مراكز مفتوحة','Open positions'), props.paper.openPositions, <Wallet className="h-4 w-4 text-cyan-300"/> )}
            {metric(copy('صفقات مغلقة','Closed trades'), props.paper.closedTrades, <Wallet className="h-4 w-4 text-cyan-300"/> )}
            {metric(copy('الربح/الخسارة الورقي','Paper P/L'), usd(props.paper.totalPnlUsd), <ChartNoAxesCombined className="h-4 w-4 text-cyan-300"/> )}
            {metric(copy('نسبة الفوز الورقية','Paper win rate'), pct(props.paper.winRatePct), <ShieldCheck className="h-4 w-4 text-cyan-300"/> )}
            {metric(copy('عامل الربح الورقي','Paper profit factor'), Number.isFinite(props.paper.profitFactor) ? props.paper.profitFactor.toFixed(2) : '—', <ChartNoAxesCombined className="h-4 w-4 text-cyan-300"/> )}
          </div>
          <p className="text-[10px] text-slate-500">{copy('المحاكاة منفصلة عن Testnet وأي حساب حقيقي.', 'Simulation remains isolated from Testnet and any real account.')}</p>
        </section>
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4"><div className="flex items-center gap-2 text-sm font-bold"><Bot className="h-4 w-4 text-emerald-300"/>{copy('المحاكاة الورقية','Paper simulation')}</div><p className="mt-3 text-xs text-slate-300">{props.automation.enabled ? copy('مفعّلة','Enabled') : copy('متوقفة','Paused')}</p><p className="mt-2 text-[10px] text-slate-500">{props.automation.hasError ? copy('يوجد خطأ مسجل؛ راجع التشخيص.','An error is recorded; review diagnostics.') : copy('محفظة افتراضية مستقلة.','Independent virtual portfolio.')}</p></article>
          <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4"><div className="flex items-center gap-2 text-sm font-bold"><Bell className="h-4 w-4 text-cyan-300"/>{copy('مصدر تقييم PRO','PRO assessment source')}</div><p className="mt-3 text-xs text-slate-300">{copy('تقييم PRO المستقل يجب أن يظهر منفصلاً عن مصدر Classic، مع الأدلة والتعارضات وسجل النتائج الخاص به.', 'Independent PRO assessments remain distinct from Classic, with evidence, conflicts and their own outcome history.')}</p><button onClick={() => props.onNavigate('/pro/research')} className="mt-4 w-full rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs font-bold text-cyan-100">{copy('فتح مختبر الإشارات','Open signal research')}</button></article>
        </section>
      </main>
    </div>
  );
};
