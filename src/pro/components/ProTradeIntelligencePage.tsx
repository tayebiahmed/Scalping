import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  CandlestickChart,
  LogOut,
  Radar,
  Sparkles,
  Waves,
} from 'lucide-react';
import { AnalystModeView } from '../../components/AnalystModeView.tsx';
import { CandlestickWorkspace } from '../../components/CandlestickWorkspace.tsx';
import { WhaleWallsView } from '../../components/WhaleWallsView.tsx';
import type { PlatformStrategy } from '../../engine/platformTypes.ts';
import { evaluateCoinProInsights, mergeUnifiedStrategyRegistry } from '../../engine/proInsights.ts';
import type {
  BtcRegimeSnapshot,
  Language,
  ScannerSettings,
  Timeframe,
  UnifiedScanResult,
} from '../../engine/types.ts';
import { ProUnifiedSignalCard } from './ProUnifiedSignalCard.tsx';

type IntelligenceTab = 'chart' | 'whales' | 'analyst';

export interface GeminiExplainResult {
  symbol: string;
  loading: boolean;
  text: string | null;
  error: string | null;
  model?: string | null;
  generatedAt?: number | null;
}

interface Props {
  lang: Language;
  settings: ScannerSettings;
  results: UnifiedScanResult[];
  btcRegime?: BtcRegimeSnapshot | null;
  platformStrategies?: PlatformStrategy[];
  initialSymbol: string;
  geminiExplain?: GeminiExplainResult | null;
  onExplainSymbol?: (symbol: string) => Promise<void> | void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

export const ProTradeIntelligencePage: React.FC<Props> = ({
  lang,
  settings,
  results,
  btcRegime = null,
  platformStrategies,
  initialSymbol,
  geminiExplain,
  onExplainSymbol,
  onNavigate,
  onLogout,
}) => {
  const ar = lang === 'ar';
  const [activeTab, setActiveTab] = useState<IntelligenceTab>('chart');
  const [symbol, setSymbol] = useState(initialSymbol || results[0]?.symbol || 'BTCUSDT');
  const [timeframe, setTimeframe] = useState<Timeframe>('1h');

  const availableSymbols = useMemo(
    () => Array.from(new Set(results.map((item) => item.symbol))),
    [results]
  );
  const selectedResult = useMemo(
    () => results.find((item) => item.symbol === symbol),
    [results, symbol]
  );
  const registry = useMemo(
    () => mergeUnifiedStrategyRegistry(platformStrategies, settings),
    [platformStrategies, settings]
  );
  const selectedInsight = useMemo(
    () => (selectedResult ? evaluateCoinProInsights(selectedResult, btcRegime, registry) : null),
    [selectedResult, btcRegime, registry]
  );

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

  const explainMatchesSymbol = geminiExplain && geminiExplain.symbol === symbol;

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-2 text-cyan-200">
            <Radar className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-black">
              ScalpingDZ <span className="text-cyan-300">Pro</span>
            </h1>
            <p className="text-[10px] text-slate-500">
              {ar ? 'مركز ذكاء الصفقة والتحليل الفني' : 'Trade & Technical Intelligence'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            <ArrowLeft className="inline h-3 w-3" /> {ar ? 'لوحة القيادة' : 'Command Center'}
          </button>
          <button onClick={() => onNavigate('/pro/opportunities')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            {ar ? 'مركز الفرص' : 'Opportunities'}
          </button>
          <button onClick={() => onNavigate('/pro/paper')} className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            {ar ? 'التداول الورقي' : 'Paper Auto'}
          </button>
          <button onClick={() => onNavigate('/pro/strategies')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            {ar ? 'الاستراتيجيات' : 'Strategies'}
          </button>
          <button onClick={onLogout} aria-label={ar ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 p-2">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1700px] space-y-4 p-3 sm:p-5 lg:p-7">
        {/* Selected Symbol Switcher + Unified Insight Card */}
        <section className="rounded-3xl border border-cyan-400/15 bg-gradient-to-br from-[#10243B] via-[#0B1628] to-[#0B1220] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold tracking-wide text-cyan-200">
                {ar ? 'الباب الثاني · ذكاء الصفقة المتكامل' : 'SECTION 02 · TRADE INTELLIGENCE'}
              </div>
              <h2 className="mt-1.5 text-xl font-black text-white">
                {ar ? 'فحص العملة ومؤشرات الاستراتيجيات وتفسير Gemini' : 'Coin Deep Inspection, Strategy Votes & Gemini Explanation'}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {availableSymbols.length > 0 && (
                <select
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-[#07101D] px-3 py-2 font-mono text-sm font-black text-white"
                >
                  {availableSymbols.slice(0, 150).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              )}
              {onExplainSymbol && (
                <button
                  type="button"
                  disabled={Boolean(explainMatchesSymbol && geminiExplain?.loading)}
                  onClick={() => void onExplainSymbol(symbol)}
                  className="inline-flex items-center gap-2 rounded-xl border border-purple-400/40 bg-purple-500/15 px-4 py-2 text-xs font-bold text-purple-200 hover:bg-purple-500/25 disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" />
                  {explainMatchesSymbol && geminiExplain?.loading
                    ? ar ? 'جاري التحليل...' : 'Explaining...'
                    : ar ? 'تحليل Gemini (قراءة فقط)' : 'Explain via Gemini (Read-Only)'}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Read-Only Gemini Explanation Drawer */}
        {explainMatchesSymbol && (geminiExplain?.text || geminiExplain?.error) && (
          <section
            className={`rounded-2xl border p-4 ${
              geminiExplain.error
                ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                : 'border-purple-400/30 bg-[#120D24] text-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
              <span className="flex items-center gap-1.5 text-purple-200">
                <Sparkles className="h-4 w-4" />
                {ar ? `تفسير Gemini للعملة ${geminiExplain.symbol} (قراءة فقط)` : `Read-Only Gemini Explanation for ${geminiExplain.symbol}`}
              </span>
              {geminiExplain.model && (
                <span className="font-mono text-[10px] text-purple-300/75">{geminiExplain.model}</span>
              )}
            </div>
            {geminiExplain.error ? (
              <p className="mt-2 text-xs leading-6">{geminiExplain.error}</p>
            ) : (
              <div className="mt-2 whitespace-pre-wrap text-xs leading-6 text-slate-200">{geminiExplain.text}</div>
            )}
          </section>
        )}

        {/* Unified Signal Card for Selected Symbol */}
        {selectedInsight && (
          <ProUnifiedSignalCard
            insight={selectedInsight}
            lang={lang}
            onExplainAi={onExplainSymbol ? (ins) => void onExplainSymbol(ins.symbol) : undefined}
          />
        )}

        {/* Workspace Tabs */}
        <nav className="flex flex-wrap gap-2 rounded-2xl border border-[#1B2942] bg-[#0B1220] p-2" aria-label={ar ? 'أدوات التحليل' : 'Analysis tools'}>
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={
                  'inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition-colors ' +
                  (active
                    ? 'border border-cyan-300/30 bg-cyan-300/10 text-cyan-100 shadow-lg shadow-cyan-950/20'
                    : 'border border-transparent text-slate-400 hover:bg-slate-800/70 hover:text-white')
                }
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </nav>

        <section className="min-w-0">
          {activeTab === 'chart' ? (
            <CandlestickWorkspace
              symbol={symbol}
              initialTimeframe={timeframe}
              coinResult={selectedResult}
              availableSymbols={availableSymbols}
              onSelectSymbol={setSymbol}
              onInspectSignal={openAnalyst}
              lang={lang}
            />
          ) : null}
          {activeTab === 'whales' ? (
            <WhaleWallsView
              key={'whales-' + symbol}
              initialSymbol={symbol}
              availableSymbols={availableSymbols}
              lang={lang}
              onOpenChart={openChart}
              onOpenAnalyst={openAnalyst}
            />
          ) : null}
          {activeTab === 'analyst' ? (
            <AnalystModeView
              key={'analyst-' + symbol}
              initialSymbol={symbol}
              availableSymbols={availableSymbols}
              settings={settings}
              lang={lang}
              onOpenChart={openChart}
              readOnly
            />
          ) : null}
        </section>

        <p className="text-[10px] leading-5 text-slate-600">
          {ar
            ? 'هذه مساحة قراءة وتحليل. لا تتضمن إرسال أوامر تداول حقيقية أو تعديل الاستراتيجيات تلقائياً.'
            : 'This workspace is for observation and analysis. It does not submit live orders or auto-mutate strategies.'}
        </p>
      </main>
    </div>
  );
};
