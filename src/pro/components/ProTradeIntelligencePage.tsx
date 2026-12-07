import React, { useState } from 'react';
import {
  Activity, ArrowLeft, CandlestickChart, LogOut, Radar, Waves,
} from 'lucide-react';
import { AnalystModeView } from '../../components/AnalystModeView.tsx';
import { CandlestickWorkspace } from '../../components/CandlestickWorkspace.tsx';
import { WhaleWallsView } from '../../components/WhaleWallsView.tsx';
import type { Language, ScannerSettings, Timeframe, UnifiedScanResult } from '../../engine/types.ts';

type IntelligenceTab = 'chart' | 'whales' | 'analyst';

interface Props {
  lang: Language;
  settings: ScannerSettings;
  results: UnifiedScanResult[];
  initialSymbol: string;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

export const ProTradeIntelligencePage: React.FC<Props> = ({
  lang, settings, results, initialSymbol, onNavigate, onLogout,
}) => {
  const ar = lang === 'ar';
  const [activeTab, setActiveTab] = useState<IntelligenceTab>('chart');
  const [symbol, setSymbol] = useState(initialSymbol || 'BTCUSDT');
  const [timeframe, setTimeframe] = useState<Timeframe>('1h');
  const availableSymbols = Array.from(new Set(results.map(item => item.symbol)));
  const selectedResult = results.find(item => item.symbol === symbol);

  const openChart = (nextSymbol: string, nextTimeframe?: Timeframe) => {
    setSymbol(nextSymbol);
    if (nextTimeframe) setTimeframe(nextTimeframe);
    setActiveTab('chart');
  };
  const openAnalyst = (nextSymbol: string, nextTimeframe?: Timeframe) => {
    setSymbol(nextSymbol);
    if (nextTimeframe) setTimeframe(nextTimeframe);
    setActiveTab('analyst');
  };

  const tabs: Array<{ id: IntelligenceTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'chart', label: ar ? 'الرسم البياني' : 'Chart workspace', icon: CandlestickChart },
    { id: 'whales', label: ar ? 'السيولة والجدران' : 'Liquidity & walls', icon: Waves },
    { id: 'analyst', label: ar ? 'المحلل الفني' : 'Technical analyst', icon: Activity },
  ];

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-2 text-cyan-200"><Radar className="h-5 w-5"/></div>
          <div><h1 className="font-black">ScalpingDZ <span className="text-cyan-300">Pro</span></h1><p className="text-[10px] text-slate-500">{ar ? 'مركز التحليل الفني والسوق' : 'Market & technical intelligence'}</p></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs"><ArrowLeft className="inline h-3 w-3"/> {ar ? 'لوحة القيادة' : 'Command Center'}</button>
          <button onClick={() => onNavigate('/pro/research')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{ar ? 'مختبر الإشارات' : 'Signal Research'}</button><button onClick={() => onNavigate('/pro/performance')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{ar ? 'الأداء والتدريب' : 'Performance & Training'}</button><button onClick={() => onNavigate('/pro/opportunities')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{ar ? 'ذكاء الفرص' : 'Opportunity Intel'}</button><button onClick={() => onNavigate('/pro/engines')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{ar ? 'محركات السوق' : 'Market Engines'}</button><button onClick={() => onNavigate('/pro/system')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{ar ? 'التنبيهات والنظام' : 'Alerts & System'}</button>
          <button onClick={onLogout} aria-label={ar ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 p-2"><LogOut className="h-4 w-4"/></button>
        </div>
      </header>
      <main className="mx-auto max-w-[1700px] space-y-4 p-3 sm:p-5 lg:p-7">
        <section className="rounded-3xl border border-cyan-400/15 bg-gradient-to-br from-[#10243B] via-[#0B1628] to-[#0B1220] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><div className="text-[10px] font-bold tracking-wide text-cyan-200">{ar ? 'الباب الثاني · ذكاء السوق' : 'SECTION 02 · MARKET INTELLIGENCE'}</div><h2 className="mt-2 text-xl font-black">{ar ? 'مساحة التحليل الفني' : 'Technical intelligence workspace'}</h2><p className="mt-1 text-xs leading-6 text-slate-400">{ar ? 'ثلاث أدوات مترابطة ضمن واجهة واحدة: الشموع والمؤشرات، تدفق السيولة، والتحليل الفني. المحلل مضبوط على القراءة فقط.' : 'Three connected tools in one workspace: candles and indicators, liquidity flow, and technical analysis. The analyst is restricted to read-only mode.'}</p></div>
            <div className="rounded-xl border border-slate-700 bg-[#07101D] px-4 py-3"><div className="text-[10px] text-slate-500">{ar ? 'الرمز المحدد' : 'Selected symbol'}</div><div className="mt-1 font-mono text-lg font-black text-white">{symbol}</div></div>
          </div>
        </section>
        <nav className="flex flex-wrap gap-2 rounded-2xl border border-[#1B2942] bg-[#0B1220] p-2" aria-label={ar ? 'أدوات التحليل' : 'Analysis tools'}>
          {tabs.map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)} className={'inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition-colors ' + (active ? 'border border-cyan-300/30 bg-cyan-300/10 text-cyan-100 shadow-lg shadow-cyan-950/20' : 'border border-transparent text-slate-400 hover:bg-slate-800/70 hover:text-white')}><Icon className="h-4 w-4"/>{tab.label}</button>;
          })}
        </nav>
        <section className="min-w-0">
          {activeTab === 'chart' ? <CandlestickWorkspace
            symbol={symbol}
            initialTimeframe={timeframe}
            coinResult={selectedResult}
            availableSymbols={availableSymbols}
            onSelectSymbol={setSymbol}
            onInspectSignal={openAnalyst}
            lang={lang}
          /> : null}
          {activeTab === 'whales' ? <WhaleWallsView
            key={'whales-' + symbol}
            initialSymbol={symbol}
            availableSymbols={availableSymbols}
            lang={lang}
            onOpenChart={openChart}
            onOpenAnalyst={openAnalyst}
          /> : null}
          {activeTab === 'analyst' ? <AnalystModeView
            key={'analyst-' + symbol}
            initialSymbol={symbol}
            availableSymbols={availableSymbols}
            settings={settings}
            lang={lang}
            onOpenChart={openChart}
            readOnly
          /> : null}
        </section>
        <p className="text-[10px] leading-5 text-slate-600">{ar ? 'هذه مساحة قراءة وتحليل. لا تتضمن إرسال أوامر أو تقارير تيليغرام أو تنفيذ تداول.' : 'This workspace is for observation and analysis. It does not submit orders, dispatch Telegram reports, or execute trades.'}</p>
      </main>
    </div>
  );
};
