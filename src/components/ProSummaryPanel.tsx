import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Compass,
  Layers3,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import type { PlatformStrategy } from '../engine/platformTypes.ts';
import type { ProOpportunityGrade } from '../engine/proInsights.ts';
import { buildProInsightsSnapshot } from '../engine/proInsights.ts';
import type {
  BtcRegimeSnapshot,
  Language,
  ScannerSettings,
  UnifiedScanResult,
} from '../engine/types.ts';

interface ProSummaryPanelProps {
  results: UnifiedScanResult[];
  btcRegime: BtcRegimeSnapshot | null;
  lang: Language;
  platformStrategies?: PlatformStrategy[];
  settings?: ScannerSettings | null;
  isMemberMode?: boolean;
  openPaperSymbols?: Set<string>;
  onInspectSymbol: (symbol: string) => void;
  onOpenPro: () => void;
  onOpenPaperTrade?: (coin: UnifiedScanResult) => void;
}

const GRADE_STYLE: Record<ProOpportunityGrade, string> = {
  A: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  B: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
  C: 'bg-[#F0B90B]/15 text-[#F0B90B] border-[#F0B90B]/40',
  REJECT: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
};

const fmtPrice = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) return '—';
  return value >= 1 ? `$${value.toFixed(4)}` : `$${value.toFixed(6)}`;
};

export const ProSummaryPanel: React.FC<ProSummaryPanelProps> = ({
  results,
  btcRegime,
  lang,
  platformStrategies,
  settings,
  isMemberMode = false,
  openPaperSymbols,
  onInspectSymbol,
  onOpenPro,
  onOpenPaperTrade,
}) => {
  const isAr = lang === 'ar';
  const snapshot = useMemo(
    () => buildProInsightsSnapshot(results, btcRegime, { platformStrategies, settings }),
    [results, btcRegime, platformStrategies, settings]
  );

  const bySymbol = useMemo(() => {
    const map = new Map<string, UnifiedScanResult>();
    for (const r of results) {
      map.set(r.symbol, r);
    }
    return map;
  }, [results]);

  return (
    <section
      dir={isAr ? 'rtl' : 'ltr'}
      className="bg-gradient-to-b from-[#0C172B] to-[#080F1D] border border-cyan-500/30 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xl shadow-black/25"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center text-cyan-300 shrink-0">
            <Layers3 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-white tracking-tight">
                {isAr ? 'ملخص مركز ذكاء ScalpingDZ PRO الموحّد' : 'ScalpingDZ PRO Unified Intelligence Summary'}
              </h2>
              <span className="px-2 py-0.5 rounded-md border border-emerald-500/35 bg-emerald-500/10 text-emerald-300 text-[10px] font-bold">
                LIVE MARKET DATA
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {isAr
                ? 'نفس محرك التصنيف الموحّد في PRO (A/B/C/REJECT) مع سياق BTC 5m/15m/1h وفحص السيولة والسبريد.'
                : 'Shared PRO classification snapshot (A/B/C/REJECT) with BTC 5m/15m/1h & liquidity/spread gates.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Grade Counters */}
          <div className="flex items-center gap-1.5 text-[11px] font-mono">
            {(['A', 'B', 'C', 'REJECT'] as const).map((g) => (
              <span
                key={g}
                className={`px-2 py-0.5 rounded-lg border font-bold ${GRADE_STYLE[g]}`}
              >
                {g}: {snapshot.gradeCounts[g]}
              </span>
            ))}
          </div>

          {!isMemberMode && (
            <button
              type="button"
              onClick={onOpenPro}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#060A13] font-bold text-xs transition-colors"
            >
              <Compass className="w-3.5 h-3.5" />
              {isAr ? 'فتح ScalpingDZ PRO' : 'Open ScalpingDZ PRO'}
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* BTC 5m / 15m / 1h Strip & Warnings */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#070D19] border border-[#192842] text-[11px]">
        <div className="flex flex-wrap items-center gap-2 text-slate-300">
          <ShieldCheck className="w-4 h-4 text-cyan-300 shrink-0" />
          <span className="font-semibold text-white">
            {isAr ? snapshot.btcContext.labelAr : snapshot.btcContext.labelEn}
          </span>
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#0E182B] border border-[#223454]">
            5m: {snapshot.btcContext.change5mPct >= 0 ? '+' : ''}
            {snapshot.btcContext.change5mPct.toFixed(2)}%
          </span>
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#0E182B] border border-[#223454]">
            15m: {snapshot.btcContext.change15mPct >= 0 ? '+' : ''}
            {snapshot.btcContext.change15mPct.toFixed(2)}%
          </span>
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#0E182B] border border-[#223454]">
            1h: {snapshot.btcContext.change1hPct >= 0 ? '+' : ''}
            {snapshot.btcContext.change1hPct.toFixed(2)}%
          </span>
        </div>
        <div className="text-[11px] text-slate-400">
          {isAr
            ? `سيولة ≥ $1M: ${snapshot.liquidityQualifiedCount}/${snapshot.totalAnalyzed} · انفجار حجم: ${snapshot.unusualVolumeCount}`
            : `Liquidity >= $1M: ${snapshot.liquidityQualifiedCount}/${snapshot.totalAnalyzed} · Vol Surge: ${snapshot.unusualVolumeCount}`}
        </div>
      </div>

      {(isAr ? snapshot.marketWarningsAr : snapshot.marketWarningsEn).length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-300" />
          <span>{(isAr ? snapshot.marketWarningsAr : snapshot.marketWarningsEn).join(' · ')}</span>
        </div>
      )}

      {/* Top 3 Unified PRO Cards */}
      {snapshot.top3.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#1E2E4A] bg-[#070D19] p-4 text-xs text-slate-400 text-center">
          {isAr
            ? 'لا توجد فرص مصنفة (A/B/C) متاحة حالياً — بانتظار اكتمال دورة المسح الحية.'
            : 'No qualified PRO opportunities (A/B/C) yet — waiting for the next live market scan.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {snapshot.top3.map((item, idx) => {
            const coin = bySymbol.get(item.symbol);
            const inPaper = Boolean(openPaperSymbols?.has(item.symbol));
            return (
              <div
                key={item.symbol}
                onClick={() => onInspectSymbol(item.symbol)}
                className="bg-gradient-to-b from-[#0A1324] to-[#060B16] border border-[#1E2E4A] hover:border-cyan-400/60 rounded-2xl p-3.5 space-y-2.5 cursor-pointer transition-all"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-500 text-[#060A13]">
                      #{idx + 1}
                    </span>
                    <span className="font-mono font-bold text-sm text-white">
                      {item.symbol}
                    </span>
                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${GRADE_STYLE[item.grade]}`}>
                      {item.grade}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-bold text-cyan-300 tabular-nums">
                    {item.compositeScore}/100
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-slate-100 tabular-nums">
                    {fmtPrice(item.price)}
                  </span>
                  <span className="text-[11px] text-emerald-300 font-semibold">
                    {item.alignedStrategies.length} {isAr ? 'مؤيدة' : 'aligned'}
                    {item.conflictingStrategies.length > 0 && (
                      <span className="text-rose-300">
                        {' '}· {item.conflictingStrategies.length} {isAr ? 'معارضة' : 'conflict'}
                      </span>
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono tabular-nums pt-1.5 border-t border-[#152036]">
                  <div>
                    <span className="text-slate-500">TP1 </span>
                    <span className="text-emerald-300 font-bold">{fmtPrice(item.levels.tp1)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">SL </span>
                    <span className="text-rose-300 font-bold">{fmtPrice(item.levels.sl)}</span>
                  </div>
                  <div className="text-end">
                    <span className="text-slate-500">R:R </span>
                    <span className="text-[#F0B90B] font-bold">{item.levels.rr.toFixed(2)}x</span>
                  </div>
                </div>

                <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                  {isAr ? item.educationalNoteAr : item.educationalNoteEn}
                </p>

                {!isMemberMode && onOpenPaperTrade && coin && item.paperEligible && (
                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      disabled={inPaper}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenPaperTrade(coin);
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                        inPaper
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 cursor-default'
                          : 'border-cyan-500/35 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200'
                      }`}
                    >
                      <Wallet className="w-3 h-3" />
                      {inPaper
                        ? isAr
                          ? 'مفتوحة في المحاكاة'
                          : 'Open in Paper'
                        : isAr
                          ? 'محاكاة Spot'
                          : 'Paper Simulate'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
