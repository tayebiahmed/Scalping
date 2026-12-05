import {
  Activity,
  ArrowRightLeft,
  Check,
  Copy,
  ExternalLink,
  Flame,
  LineChart,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import {
  fetchAllUsdtSymbolsClient,
  runClientAnalystReport,
  safeFetchJson,
} from '../engine/binanceClient.ts';
import type {
  AnalystFullReport,
  Candle,
  Language,
  ScannerSettings,
  Timeframe,
} from '../engine/types.ts';
import { formatCompactUsd, formatPct, formatPrice } from '../utils/format.ts';
import { CandlestickWorkspace } from './CandlestickWorkspace.tsx';

interface AnalystModeViewProps {
  initialSymbol?: string;
  availableSymbols: string[];
  settings: ScannerSettings;
  lang: Language;
  onOpenChart: (symbol: string, tf?: Timeframe) => void;
  readOnly?: boolean;
}

export const AnalystModeView: React.FC<AnalystModeViewProps> = ({
  initialSymbol = 'BTCUSDT',
  availableSymbols = [],
  settings,
  lang,
  onOpenChart,
  readOnly = false,
}) => {
  const isAr = lang === 'ar';
  const [symbolInput, setSymbolInput] = useState(initialSymbol);
  const [activeSymbol, setActiveSymbol] = useState(initialSymbol);
  const [timeframe, setTimeframe] = useState<Timeframe>('1h');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<AnalystFullReport | null>(null);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [isClientFallback, setIsClientFallback] = useState(false);
  const [selectedPlaybookId, setSelectedPlaybookId] = useState<
    'pullback_golden' | 'ignition_breakout' | 'scalp_vwap'
  >('pullback_golden');

  // USDT <-> Asset Converter state
  const [convertMode, setConvertMode] = useState<'usdt_to_asset' | 'asset_to_usdt'>('usdt_to_asset');
  const [convertInput, setConvertInput] = useState<string>('1000');
  const [riskPct, setRiskPct] = useState<number>(1);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [sendingTg, setSendingTg] = useState(false);
  const [tgResult, setTgResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [customChatId, setCustomChatId] = useState(readOnly ? '' : settings.telegram.chatId || '');

  const runAnalysis = useCallback(async (sym: string, tf: Timeframe) => {
    const cleanSym = sym.trim().toUpperCase();
    if (!cleanSym) return;
    setLoading(true);
    setError(null);
    try {
      // 1. Try Express backend API first
      const res = await safeFetchJson<{
        ok: boolean;
        report: AnalystFullReport;
        candles: Candle[];
        error?: string;
      }>(
        '/api/analyst/inspect',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ symbol: cleanSym, timeframe: tf }),
        },
        7000
      );

      if (res.ok && res.data && res.data.ok && res.data.report) {
        setReport(res.data.report);
        setCandles(res.data.candles || []);
        setActiveSymbol(cleanSym);
        setIsClientFallback(false);
        return;
      }

      // 2. If backend is absent (GitHub Pages / static preview / 404 HTML),
      // seamlessly execute client-side direct Binance analysis!
      const clientRes = await runClientAnalystReport(
        cleanSym,
        tf,
        settings.explosionConfig
      );
      setReport(clientRes.report);
      setCandles(clientRes.candles);
      setActiveSymbol(cleanSym);
      setIsClientFallback(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inspection request failed');
    } finally {
      setLoading(false);
    }
  }, [settings.explosionConfig]);

  useEffect(() => {
    runAnalysis(initialSymbol, timeframe);
  }, [initialSymbol, timeframe, runAnalysis]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleSendToTelegram = async () => {
    if (!report) return;
    setSendingTg(true);
    setTgResult(null);
    try {
      const res = await safeFetchJson<{ ok: boolean; error?: string }>(
        '/api/telegram/send-symbol',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: report.symbol,
            timeframe: report.focusTimeframe,
            chatId: customChatId.trim() || undefined,
          }),
        },
        8000
      );

      if (res.ok && res.data) {
        setTgResult({
          ok: Boolean(res.data.ok),
          message: res.data.ok
            ? isAr
              ? `تم إرسال تقرير ${report.symbol} بنجاح إلى Telegram.`
              : `Successfully delivered ${report.symbol} report to Telegram.`
            : res.data.error || 'Telegram dispatch failed',
        });
      } else {
        // Static host / GitHub Pages info
        setTgResult({
          ok: false,
          message: isAr
            ? 'إرسال تيليجرام التلقائي يتطلب تشغيل خادم Node.js مع BOT_TOKEN. على المواقع الثابتة (GitHub Pages)، يمكنك استخدام زر "نسخ التقرير" ولصقه مباشرة في قناتك.'
            : 'Automated Telegram dispatch requires a running Node.js backend. On static hosts (GitHub Pages), use the "Copy Report" button to paste directly.',
        });
      }
    } catch (err) {
      setTgResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Network error',
      });
    } finally {
      setSendingTg(false);
    }
  };

  const currentPlan = report?.entryPlans.find((p) => p.id === selectedPlaybookId) || report?.entryPlans[0];

  // Converter calculations
  const parsedInputNum = Number(convertInput) || 0;
  const currentPrice = report?.price || 1;
  const activeStopLoss = currentPlan?.stopLoss || currentPrice * 0.98;
  const stopDistance = Math.max(1e-9, currentPrice - activeStopLoss);
  const maxRiskUsd = Math.max(1, (parsedInputNum * riskPct) / 100);
  const calculatedQty =
    convertMode === 'usdt_to_asset'
      ? parsedInputNum / Math.max(1e-9, currentPrice)
      : parsedInputNum;
  const calculatedPosUsdt = calculatedQty * currentPrice;
  const estimatedRiskUsd = calculatedQty * stopDistance;

  return (
    <div className="space-y-6">
      {/* Top Search & Controls Bar */}
      <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#F0B90B] font-semibold uppercase tracking-wider">
              <Sparkles className="w-4 h-4" />
              <span>{isAr ? 'وضع المحلل المؤسسي المتقدم' : 'Advanced Institutional Analyst Mode'}</span>
            </div>
            <h1 className="text-lg font-bold text-white mt-0.5">
              {isAr ? 'دراسة وتحليل أي زوج فوراً بدقة عالية' : 'Deep Inspection & Entry/Exit Playbooks'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(['5m', '15m', '1h', '4h', '1d'] as Timeframe[]).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`px-3 py-1.5 rounded-lg font-mono font-bold transition-colors ${
                  timeframe === tf
                    ? 'bg-[#F0B90B] text-[#060A13]'
                    : 'bg-[#060A13] text-slate-300 border border-[#1E2D47] hover:border-[#324B75]'
                }`}
              >
                {tf.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-0 w-full sm:w-auto sm:min-w-[240px]">
            <Search className="w-4 h-4 text-slate-500 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={symbolInput}
              onChange={(e) => setSymbolInput(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') runAnalysis(symbolInput, timeframe);
              }}
              placeholder={isAr ? 'أدخل رمز العملة (مثال: BTCUSDT, SOLUSDT, XRPUSDT)...' : 'Enter symbol (e.g. BTCUSDT, SOLUSDT)...'}
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg ps-9 pe-3 py-2 text-sm font-mono uppercase text-white outline-hidden focus:border-[#F0B90B]"
            />
          </div>

          <button
            type="button"
            onClick={() => runAnalysis(symbolInput, timeframe)}
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] text-[#060A13] font-bold text-xs transition-colors shrink-0"
          >
            {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
            <span>{isAr ? 'تحليل شامل الآن / Run Inspection' : 'Run Deep Analysis'}</span>
          </button>
        </div>

        {/* Quick symbol selector chips */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-400 me-1">{isAr ? 'أزواج شائعة:' : 'Quick Pairs:'}</span>
          {['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'SUIUSDT', 'PEPEUSDT', 'RENDERUSDT', 'NEARUSDT'].map((sym) => (
            <button
              key={sym}
              type="button"
              onClick={() => {
                setSymbolInput(sym);
                runAnalysis(sym, timeframe);
              }}
              className={`px-2.5 py-1 rounded-md font-mono text-[11px] border transition-colors ${
                activeSymbol === sym
                  ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/50 font-bold'
                  : 'bg-[#060A13] text-slate-300 border-[#1B2942] hover:border-[#2F466E]'
              }`}
            >
              {sym}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-xl p-4 text-xs text-[#EF4444] flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => runAnalysis(activeSymbol, timeframe)} className="underline font-bold">
            {isAr ? 'إعادة المحاولة' : 'Retry'}
          </button>
        </div>
      )}

      {loading && !report && (
        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-16 text-center space-y-3">
          <RefreshCw className="w-8 h-8 text-[#F0B90B] animate-spin mx-auto" />
          <div className="text-sm font-bold text-white">
            {isAr ? `جاري استخراج التحليل الفني المؤسسي لـ ${activeSymbol}...` : `Running institutional technical analysis for ${activeSymbol}...`}
          </div>
          <div className="text-xs text-slate-400">
            {isAr ? 'فحص هياكل السوق، مستويات فيبوناتشي، بروفايل الحجم، والدايفرجنس...' : 'Computing market structure, Fibonacci, volume profile, & divergence...'}
          </div>
        </div>
      )}

      {report && (
        <div className="space-y-5">
          {/* KPI / Verdict Header Strip */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="font-mono uppercase font-bold text-[#F0B90B]">{report.symbol}</span>
                    <span>·</span>
                    <span className="font-mono">{report.focusTimeframe.toUpperCase()}</span>
                    <span>·</span>
                    <span>{isAr ? report.riskLevelAr : report.riskLevelEn}</span>
                    {isClientFallback && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30">
                        {isAr ? 'اتصال مباشر بـ Binance (CORS)' : 'Direct Binance REST (CORS)'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-3 mt-1">
                    <span className="text-2xl font-bold font-mono tabular-nums text-white">
                      ${formatPrice(report.price)}
                    </span>
                    <span
                      className={`text-sm font-mono tabular-nums font-bold ${
                        report.priceChangePercent >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                      }`}
                    >
                      {formatPct(report.priceChangePercent)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      'report',
                      `=== ${report.symbol} INSTITUTIONAL REPORT (${report.focusTimeframe.toUpperCase()}) ===\nPrice: $${formatPrice(report.price)} (${formatPct(report.priceChangePercent)})\nBias: ${report.biasLabelEn}\nReliability: ${report.reliabilityScore}%\nStructure: ${report.structure.regimeEn}\nPOC: $${formatPrice(report.volumeProfile.pocPrice)}\nEntry: $${formatPrice(currentPlan?.optimalEntry || report.referenceLevels.entryPrice)}\nSL: $${formatPrice(currentPlan?.stopLoss || report.referenceLevels.stopLoss)}\nTP1: $${formatPrice(currentPlan?.tp1 || report.referenceLevels.tp1)} | TP2: $${formatPrice(currentPlan?.tp2 || report.referenceLevels.tp2)} | TP3: $${formatPrice(currentPlan?.tp3 || report.referenceLevels.tp3)}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-xs font-semibold text-white border border-[#283B5E]"
                >
                  {copiedKey === 'report' ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5 text-[#F0B90B]" />}
                  <span>{isAr ? 'نسخ التقرير الكامل' : 'Copy Full Report'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenChart(report.symbol, report.focusTimeframe)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-xs font-semibold text-white border border-[#283B5E]"
                >
                  <LineChart className="w-3.5 h-3.5 text-[#3B82F6]" />
                  <span>{isAr ? 'فتح الشارت' : 'Interactive Chart'}</span>
                </button>

                <a
                  href={report.binanceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] text-[#060A13] text-xs font-bold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Binance Spot</span>
                </a>
              </div>
            </div>

            {/* Verdict summary banner */}
            <div className="bg-[#060A13] border border-[#1E2D47] rounded-xl p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#10B981]">
                  {isAr ? report.verdictTitleAr : report.verdictTitleEn}
                </span>
                <span className="font-mono text-slate-400">
                  {isAr ? 'التحيز العام:' : 'Market Bias:'}{' '}
                  <strong className={report.bias === 'bullish' ? 'text-[#10B981]' : report.bias === 'bearish' ? 'text-[#EF4444]' : 'text-[#F0B90B]'}>
                    {isAr ? report.biasLabelAr : report.biasLabelEn}
                  </strong>
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {isAr ? report.verdictSummaryAr : report.verdictSummaryEn}
              </p>
            </div>

            {/* Quick KPI grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
              <div className="bg-[#060A13] border border-[#1B2942] rounded-lg p-3">
                <div className="text-slate-400 text-[11px]">{isAr ? 'هيكل السوق' : 'Market Structure'}</div>
                <div className="text-white font-bold mt-1 truncate">{isAr ? report.structure.regimeAr : report.structure.regimeEn}</div>
              </div>
              <div className="bg-[#060A13] border border-[#1B2942] rounded-lg p-3">
                <div className="text-slate-400 text-[11px]">ADX Trend Strength</div>
                <div className="text-[#3B82F6] font-bold mt-1">{report.structure.adx} ({report.structure.trendStrengthEn})</div>
              </div>
              <div className="bg-[#060A13] border border-[#1B2942] rounded-lg p-3">
                <div className="text-slate-400 text-[11px]">Volume POC</div>
                <div className="text-[#F0B90B] font-bold mt-1">${formatPrice(report.volumeProfile.pocPrice)}</div>
              </div>
              <div className="bg-[#060A13] border border-[#1B2942] rounded-lg p-3">
                <div className="text-slate-400 text-[11px]">RSI Divergence</div>
                <div className="text-[#10B981] font-bold mt-1 truncate">{isAr ? report.divergence.labelAr : report.divergence.labelEn}</div>
              </div>
            </div>
          </div>

          {/* Main 2-Col Grid: Candlestick Workspace + 3 Entry/Exit Playbooks & Converter */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left 7 Cols: Interactive Chart with Overlays */}
            <div className="lg:col-span-7 bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">
                  {isAr ? 'شارت الشموع والتنفيذ والخطوط المرجعية' : 'Candlestick Chart & Technical Overlays'}
                </h3>
                <span className="text-xs text-slate-400 font-mono">
                  {candles.length} {isAr ? 'شمعة مغلقة' : 'closed bars'}
                </span>
              </div>
              <div className="h-[420px] rounded-lg overflow-hidden border border-[#1B2942]">
                <CandlestickWorkspace
                  symbol={report.symbol}
                  initialTimeframe={report.focusTimeframe}
                  coinResult={undefined}
                  availableSymbols={availableSymbols}
                  onSelectSymbol={(sym) => {
                    setSymbolInput(sym);
                    runAnalysis(sym, timeframe);
                  }}
                  onInspectSignal={(sym) => {
                    setSymbolInput(sym);
                    runAnalysis(sym, timeframe);
                  }}
                  lang={lang}
                />
              </div>
            </div>

            {/* Right 5 Cols: 3 Playbooks + Position Risk Calculator & Telegram Dispatch */}
            <div className="lg:col-span-5 space-y-5">
              {/* Playbooks Selector */}
              <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-bold text-white">
                  {isAr ? 'خطط الدخول والخروج الثلاث المعتمدة' : '3 Verified Entry / Exit Playbooks'}
                </h3>
                <div className="grid grid-cols-3 gap-1.5">
                  {report.entryPlans.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPlaybookId(p.id)}
                      className={`px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        selectedPlaybookId === p.id
                          ? 'bg-[#F0B90B] text-[#060A13] border-[#F0B90B]'
                          : 'bg-[#060A13] text-slate-300 border-[#1E2D47] hover:border-[#324B75]'
                      }`}
                    >
                      {p.id === 'pullback_golden' ? (isAr ? 'الارتداد' : 'Pullback') : p.id === 'ignition_breakout' ? (isAr ? 'الاختراق' : 'Breakout') : (isAr ? 'سكالبينغ 5د' : '5m Scalp')}
                    </button>
                  ))}
                </div>

                {currentPlan && (
                  <div className="bg-[#060A13] border border-[#1E2D47] rounded-xl p-4 space-y-3 text-xs">
                    <div className="font-bold text-white">
                      {isAr ? currentPlan.titleAr : currentPlan.titleEn}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {isAr ? currentPlan.conditionAr : currentPlan.conditionEn}
                    </div>

                    <div className="space-y-1.5 pt-1 font-mono tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">{isAr ? 'نطاق الدخول:' : 'Entry Zone:'}</span>
                        <button
                          type="button"
                          onClick={() => copyText('entry', `$${formatPrice(currentPlan.optimalEntry)}`)}
                          className="text-[#F0B90B] font-bold hover:underline"
                        >
                          ${formatPrice(currentPlan.entryLow)} – ${formatPrice(currentPlan.entryHigh)}
                        </button>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">{isAr ? 'وقف الخسارة:' : 'Stop Loss:'}</span>
                        <button
                          type="button"
                          onClick={() => copyText('sl', `$${formatPrice(currentPlan.stopLoss)}`)}
                          className="text-[#EF4444] font-bold hover:underline"
                        >
                          ${formatPrice(currentPlan.stopLoss)}
                        </button>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Target TP1:</span>
                        <button
                          type="button"
                          onClick={() => copyText('tp1', `$${formatPrice(currentPlan.tp1)}`)}
                          className="text-[#10B981] font-bold hover:underline"
                        >
                          ${formatPrice(currentPlan.tp1)}
                        </button>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Target TP2:</span>
                        <button
                          type="button"
                          onClick={() => copyText('tp2', `$${formatPrice(currentPlan.tp2)}`)}
                          className="text-[#10B981] font-bold hover:underline"
                        >
                          ${formatPrice(currentPlan.tp2)}
                        </button>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Target TP3:</span>
                        <button
                          type="button"
                          onClick={() => copyText('tp3', `$${formatPrice(currentPlan.tp3)}`)}
                          className="text-[#06B6D4] font-bold hover:underline"
                        >
                          ${formatPrice(currentPlan.tp3)}
                        </button>
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-[#172236]">
                        <span className="text-slate-400">Risk : Reward (R:R)</span>
                        <span className="text-[#F0B90B] font-bold">{currentPlan.riskRewardRatio} : 1</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* USDT <-> Asset Converter & Position Risk Allocator */}
              <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-white">
                    {isAr ? 'محول العملات وحاسبة مخاطر المركز' : 'Live USDT ⇄ Asset Converter & Risk'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setConvertMode((m) => (m === 'usdt_to_asset' ? 'asset_to_usdt' : 'usdt_to_asset'))}
                    className="p-1.5 rounded-lg bg-[#162238] text-slate-300 hover:text-white"
                    title="Switch mode"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-slate-400 block text-[11px]">
                      {convertMode === 'usdt_to_asset' ? (isAr ? 'مبلغ الاستثمار (USDT)' : 'Capital (USDT)') : (isAr ? `كمية ${report.baseAsset}` : `Quantity (${report.baseAsset})`)}
                    </span>
                    <input
                      type="number"
                      value={convertInput}
                      onChange={(e) => setConvertInput(e.target.value)}
                      className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-1.5 font-mono text-white"
                    />
                  </label>

                  <label className="space-y-1">
                    <span className="text-slate-400 block text-[11px]">{isAr ? 'المخاطرة حتى الستوب (%)' : 'Risk per trade (%)'}</span>
                    <select
                      value={riskPct}
                      onChange={(e) => setRiskPct(Number(e.target.value))}
                      className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 font-mono text-white"
                    >
                      <option value={0.5}>0.5%</option>
                      <option value={1}>1.0%</option>
                      <option value={2}>2.0%</option>
                      <option value={3}>3.0%</option>
                    </select>
                  </label>
                </div>

                <div className="space-y-1.5 pt-1 font-mono tabular-nums bg-[#060A13] border border-[#172236] rounded-lg p-3 text-[11px]">
                  <div className="flex items-center justify-between text-slate-300">
                    <span>{isAr ? 'الكمية المقابلة:' : 'Equivalent Qty:'}</span>
                    <strong className="text-white">
                      {calculatedQty >= 100 ? calculatedQty.toFixed(2) : calculatedQty.toFixed(4)} {report.baseAsset}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span>{isAr ? 'إجمالي قيمة المركز:' : 'Position Value:'}</span>
                    <strong className="text-white">${calculatedPosUsdt.toFixed(2)} USDT</strong>
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span>{isAr ? 'الخسارة المحتملة عند الستوب:' : 'Est. Risk Amount:'}</span>
                    <strong className="text-[#EF4444]">-${estimatedRiskUsd.toFixed(2)} USDT</strong>
                  </div>
                </div>
              </div>

              {!readOnly && (
                <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3 text-xs">
                  <div className="flex items-center gap-2 font-bold text-white">
                    <Send className="w-4 h-4 text-[#F0B90B]" />
                    <span>{isAr ? 'إرسال هذا التقرير مباشرة إلى Telegram' : 'Dispatch Report to Telegram'}</span>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customChatId}
                      onChange={(e) => setCustomChatId(e.target.value)}
                      placeholder={isAr ? 'معرف Chat ID (اختياري)...' : 'Chat ID (optional)...'}
                      className="flex-1 bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-1.5 text-white font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleSendToTelegram}
                      disabled={sendingTg}
                      className="px-4 py-1.5 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] text-[#060A13] font-bold shrink-0"
                    >
                      {sendingTg ? (isAr ? 'جارٍ الإرسال...' : 'Sending...') : (isAr ? 'إرسال الآن' : 'Send')}
                    </button>
                  </div>
                  {tgResult && (
                    <div
                      className={`p-2.5 rounded-lg border text-[11px] ${
                        tgResult.ok ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]' : 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#EF4444]'
                      }`}
                    >
                      {tgResult.message}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Lower Technical Matrices: Fibonacci, Volume Profile, Order-Flow, Strategies & Outlook */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* 1. Fibonacci & Volume Profile */}
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3 text-xs">
              <h3 className="font-bold text-white">
                {isAr ? 'مستويات فيبوناتشي وبروفايل الحجم' : 'Fibonacci & Volume Profile'}
              </h3>
              <div className="space-y-1.5 font-mono tabular-nums text-slate-300">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Swing High:</span>
                  <strong className="text-white">${formatPrice(report.fibonacci.swingHigh)}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Swing Low:</span>
                  <strong className="text-white">${formatPrice(report.fibonacci.swingLow)}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Golden Retrace (0.618):</span>
                  <strong className="text-[#F0B90B]">
                    ${formatPrice(report.fibonacci.retracements.find((r) => r.ratio === 0.618)?.price || 0)}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Volume POC:</span>
                  <strong className="text-[#10B981]">${formatPrice(report.volumeProfile.pocPrice)}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Value Area High:</span>
                  <strong className="text-white">${formatPrice(report.volumeProfile.valueAreaHigh)}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Value Area Low:</span>
                  <strong className="text-white">${formatPrice(report.volumeProfile.valueAreaLow)}</strong>
                </div>
              </div>
            </div>

            {/* 2. Order Flow & Indicators */}
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3 text-xs">
              <h3 className="font-bold text-white">
                {isAr ? 'تدفق الأوامر والمؤشرات الفنية' : 'Order Flow & Technical Indicators'}
              </h3>
              <div className="space-y-1.5 font-mono tabular-nums text-slate-300">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">RSI (14):</span>
                  <strong className="text-white">{report.focusIndicators.rsi.toFixed(1)}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Taker Buy %:</span>
                  <strong className="text-[#10B981]">{report.ignition.takerBuyPct.toFixed(1)}%</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Trades Surge:</span>
                  <strong className="text-[#3B82F6]">{report.ignition.tradesSurgeRatio.toFixed(2)}x</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Orderbook Spread:</span>
                  <strong className="text-white">
                    {report.ignition.spreadPct !== null && report.ignition.spreadPct !== undefined ? `${report.ignition.spreadPct.toFixed(3)}%` : '—'}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">24h Quote Vol:</span>
                  <strong className="text-white">{formatCompactUsd(report.quoteVolume)}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Strategy Confluence:</span>
                  <strong className="text-[#F0B90B]">{report.ignition.alignedStrategiesCount} / {report.ignition.totalStrategies}</strong>
                </div>
              </div>
            </div>

            {/* 3. Strengths & Risk Warnings */}
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3 text-xs">
              <h3 className="font-bold text-white">
                {isAr ? 'نقاط القوة والمخاطر المرصودة' : 'Strengths & Risk Factors'}
              </h3>
              <div className="space-y-2">
                <div className="space-y-1">
                  <span className="text-[#10B981] font-semibold block">{isAr ? 'الأدلة الإيجابية:' : 'Bullish Evidences:'}</span>
                  <ul className="space-y-1 text-slate-300">
                    {(isAr ? report.strengthsAr : report.strengthsEn).slice(0, 3).map((s, idx) => (
                      <li key={idx}>✓ {s}</li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-1 pt-1 border-t border-[#172236]">
                  <span className="text-[#EF4444] font-semibold block">{isAr ? 'المخاطر والتحذيرات:' : 'Risk Warnings:'}</span>
                  <ul className="space-y-1 text-slate-300">
                    {(isAr ? report.risksAr : report.risksEn).slice(0, 2).map((r, idx) => (
                      <li key={idx}>• {r}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
