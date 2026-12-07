import React, { useState } from 'react';
import {
  Activity, ArrowLeft, BarChart3, Flame, LogOut, Radar, Rocket, TrendingUp,
} from 'lucide-react';
import { EarlyDetectionView } from '../../components/EarlyDetectionView.tsx';
import { ExplodingScalpsView } from '../../components/ExplodingScalpsView.tsx';
import { PreExplosionRadarView } from '../../components/PreExplosionRadarView.tsx';
import { PumpAndInvestView } from '../../components/PumpAndInvestView.tsx';
import { RankingTable } from '../../components/RankingTable.tsx';
import type { BtcRegimeSnapshot, Language, ScannerSettings, Timeframe, UnifiedScanResult } from '../../engine/types.ts';

type EngineTab = 'early' | 'preExplosion' | 'scalping' | 'pump' | 'ranking';

interface Props {
  lang: Language;
  results: UnifiedScanResult[];
  settings: ScannerSettings;
  btcRegime: BtcRegimeSnapshot | null;
  watchlist: string[];
  scanning: boolean;
  onUpdateSettings: (patch: Partial<ScannerSettings>) => Promise<void>;
  onRunScan: () => Promise<void>;
  onUpdateScalpTimeframe: (timeframe: Timeframe) => Promise<void>;
  onToggleWatchlist: (symbol: string) => void;
  onOpenChart: (symbol: string, timeframe?: Timeframe) => void;
  onInspectSignal: (symbol: string) => void;
  onOpenAnalyst: (symbol: string, timeframe?: Timeframe) => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

export const ProMarketEnginesPage: React.FC<Props> = ({
  lang, results, settings, btcRegime, watchlist, scanning,
  onUpdateSettings, onRunScan, onUpdateScalpTimeframe, onToggleWatchlist,
  onOpenChart, onInspectSignal, onOpenAnalyst, onNavigate, onLogout,
}) => {
  const ar = lang === 'ar';
  const [tab, setTab] = useState<EngineTab>('preExplosion');
  const tabs: Array<{ id: EngineTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'preExplosion', label: ar ? 'رادار ما قبل الانفجار' : 'Pre-explosion radar', icon: Radar },
    { id: 'early', label: ar ? 'الكشف المبكر' : 'Early detection', icon: Activity },
    { id: 'scalping', label: ar ? 'السكالبينغ والانفجار' : 'Scalping & ignition', icon: Flame },
    { id: 'pump', label: ar ? 'الضخ وآفاق الاستثمار' : 'Pump & horizons', icon: Rocket },
    { id: 'ranking', label: ar ? 'التصنيف والترتيب' : 'Ranking table', icon: BarChart3 },
  ];
  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3"><div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-2 text-cyan-200"><Radar className="h-5 w-5"/></div><div><h1 className="font-black">ScalpingDZ <span className="text-cyan-300">Pro</span></h1><p className="text-[10px] text-slate-500">{ar ? 'محركات الرصد والكشف والتصنيف' : 'Radar, detection & ranking engines'}</p></div></div>
        <div className="flex flex-wrap gap-2"><button onClick={() => onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs"><ArrowLeft className="inline h-3 w-3"/> {ar ? 'لوحة القيادة' : 'Command Center'}</button><button onClick={() => onNavigate('/pro/opportunities')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{ar ? 'ذكاء الفرص' : 'Opportunity Intel'}</button><button onClick={onLogout} aria-label={ar ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 p-2"><LogOut className="h-4 w-4"/></button></div>
      </header>
      <main className="mx-auto max-w-[1700px] space-y-5 p-3 sm:p-5 lg:p-7">
        <section className="rounded-3xl border border-cyan-400/15 bg-gradient-to-br from-[#10243B] via-[#0B1628] to-[#0B1220] p-5">
          <div className="flex items-center gap-2 text-cyan-200"><TrendingUp className="h-4 w-4"/><span className="text-[10px] font-bold tracking-wide">{ar ? 'الباب الأول · محركات السوق' : 'SECTION 01 · MARKET ENGINES'}</span></div>
          <h2 className="mt-2 text-2xl font-black">{ar ? 'مركز محركات الرصد والتحليل' : 'Market engines workspace'}</h2>
          <p className="mt-2 max-w-4xl text-xs leading-6 text-slate-400">{ar ? 'يجمع محركات الكشف المبكر وما قبل الانفجار والسكالبينغ وآفاق الاستثمار والترتيب في مكان واحد، مع قراءة لقطة الماسح المشتركة.' : 'Groups early detection, pre-explosion, scalping, investment horizons and ranking in one place, all reading the same scanner snapshot.'}</p>
        </section>
        <nav className="flex flex-wrap gap-2 rounded-2xl border border-[#1B2942] bg-[#0B1220] p-2" aria-label={ar ? 'محركات السوق' : 'Market engines'}>
          {tabs.map(item => { const Icon = item.icon; const active = tab === item.id; return <button key={item.id} onClick={() => setTab(item.id)} className={'inline-flex items-center gap-2 rounded-xl px-3 py-3 text-xs font-bold transition ' + (active ? 'border border-cyan-300/30 bg-cyan-300/10 text-cyan-100' : 'text-slate-400 hover:bg-slate-800/70 hover:text-white')}><Icon className="h-4 w-4"/>{item.label}</button>; })}
        </nav>
        <section className="min-w-0">
          {tab === 'preExplosion' ? <PreExplosionRadarView
            results={results}
            settings={settings}
            btcRegime={btcRegime}
            lang={lang}
            onUpdateSettings={onUpdateSettings}
            onRunScan={onRunScan}
            onOpenChart={onOpenChart}
            onInspectSignal={onInspectSignal}
            onOpenAnalyst={onOpenAnalyst}
            onOpenGuide={() => onNavigate('/pro/research')}
            readOnly
          /> : null}
          {tab === 'early' ? <EarlyDetectionView results={results} lang={lang} onOpenChart={onOpenChart} onInspectSignal={onInspectSignal}/> : null}
          {tab === 'scalping' ? <ExplodingScalpsView
            results={results}
            settings={settings}
            watchlist={watchlist}
            lang={lang}
            scanning={scanning}
            onUpdateScalpTimeframe={onUpdateScalpTimeframe}
            onToggleWatchlist={onToggleWatchlist}
            onOpenChart={onOpenChart}
            onInspectSignal={onInspectSignal}
            onOpenAnalyst={onOpenAnalyst}
            readOnly
          /> : null}
          {tab === 'pump' ? <PumpAndInvestView
            results={results}
            watchlist={watchlist}
            lang={lang}
            onToggleWatchlist={onToggleWatchlist}
            onOpenChart={onOpenChart}
            onInspectSignal={onInspectSignal}
            onOpenAnalyst={onOpenAnalyst}
          /> : null}
          {tab === 'ranking' ? <RankingTable results={results} lang={lang} onOpenChart={onOpenChart} onInspectSignal={onInspectSignal} onOpenAnalyst={(symbol) => onOpenAnalyst(symbol)}/> : null}
        </section>
        <p className="text-[10px] leading-5 text-slate-600">{ar ? 'كل التبويبات تقرأ بيانات الماسح نفسها. لا توجد دورة فحص ثانية، وتبقى أزرار الفحص وإجراءات التداول الورقي معطلة في الرادارات المنقولة.' : 'All tabs read the same scanner data. No second scan loop is created; scan and paper-trade actions remain disabled in the migrated radar views.'}</p>
      </main>
    </div>
  );
};
