import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Flame,
  LineChart,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Star,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  compareByEntryProximity,
  getEntryProximityInfo,
  getSetupGlowTier,
} from '../engine/scoring.ts';
import type {
  Language,
  ScalpingExplosionPhase,
  ScannerSettings,
  Timeframe,
  UnifiedScanResult,
} from '../engine/types.ts';
import {
  formatCompactUsd,
  formatPct,
  formatPrice,
  formatTime,
  getCandleRemainingInfo,
  getSignalElapsedInfo,
} from '../utils/format.ts';
import { buildCopyableSignalText, pctDiffLabel } from '../utils/signalCopy.ts';
import { ImportanceLegend, SetupImportanceIcon } from './SetupImportanceIcon.tsx';
import { SignalLadderBar } from './SignalLadderBar.tsx';

interface ExplodingScalpsViewProps {
  results: UnifiedScanResult[];
  settings: ScannerSettings;
  watchlist: string[];
  lang: Language;
  scanning: boolean;
  onUpdateScalpTimeframe: (tf: Timeframe) => Promise<void>;
  onToggleWatchlist: (symbol: string) => void;
  onOpenChart: (symbol: string, tf: Timeframe) => void;
  onInspectSignal: (symbol: string) => void;
  onOpenAnalyst?: (symbol: string, tf?: Timeframe) => void;
  readOnly?: boolean;
}

const SCALP_TFS: Timeframe[] = ['1m', '3m', '5m', '15m'];

type RadarFilterId =
  | 'all_scanned'
  | 'ignition_ready'
  | 'pre_ignition'
  | 'active_all'
  | ScalpingExplosionPhase;

const PHASES: Array<{
  id: RadarFilterId;
  ar: string;
  en: string;
}> = [
  { id: 'all_scanned', ar: 'كل النتائج (الكل)', en: 'All Scanned Pairs' },
  {
    id: 'ignition_ready',
    ar: 'بداية الانفجار — توافق الاستراتيجيات',
    en: 'Ignition Entry (All Strategies)',
  },
  {
    id: 'pre_ignition',
    ar: 'ما قبل الانفجار (تجميع مسبق)',
    en: 'Pre-Ignition (Coiled)',
  },
  { id: 'active_all', ar: 'الإشارات النشطة فقط', en: 'Active Signals Only' },
  { id: 'exploding_now', ar: 'قيد الانفجار الآن', en: 'Exploding Now' },
  { id: 'ignition_starting', ar: 'بداية انفجار زخم', en: 'Ignition Starting' },
  {
    id: 'overextended_exhaustion',
    ar: 'انفجار متشبع (تجنب المطاردة)',
    en: 'Overextended (Avoid Chasing)',
  },
];

export const ExplodingScalpsView: React.FC<ExplodingScalpsViewProps> = ({
  results,
  settings,
  watchlist,
  lang,
  scanning,
  onUpdateScalpTimeframe,
  onToggleWatchlist,
  onOpenChart,
  onInspectSignal,
  onOpenAnalyst,
  readOnly = false,
}) => {
  const isAr = lang === 'ar';
  const currentTf = settings?.timeframes?.scalping || '5m';
  const [phaseFilter, setPhaseFilter] = useState<RadarFilterId>('all_scanned');
  const [minVolSurge, setMinVolSurge] = useState<number>(0);
  const [minScore, setMinScore] = useState<number>(0);
  const [dependableOnly, setDependableOnly] = useState<boolean>(false);
  const [sortMode, setSortMode] = useState<'proximity' | 'score'>('proximity');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1400);
    } catch {
      // Ignore clipboard failures
    }
  };

  const counts = useMemo(() => {
    let ignitionEntry = 0;
    let preIgnition = 0;
    let exploding = 0;
    let overextended = 0;
    for (const r of results) {
      if (r.ignition?.stage === 'ignition_entry') ignitionEntry++;
      if (r.ignition?.stage === 'pre_ignition') preIgnition++;
      const se = r.scalpingExplosion;
      if (!se) continue;
      if (se.phase === 'exploding_now') exploding++;
      else if (se.phase === 'overextended_exhaustion') overextended++;
    }
    return {
      ignitionEntry,
      preIgnition,
      exploding,
      overextended,
    };
  }, [results]);

  const filtered = useMemo(() => {
    return results
      .filter((r) => {
        const se = r.scalpingExplosion;
        const ig = r.ignition;
        if (!se) return false;

        if (phaseFilter === 'ignition_ready') {
          return (
            ig?.stage === 'ignition_entry' ||
            (ig &&
              ig.score >= Math.max(55, minScore) &&
              ig.alignedStrategiesCount >= 4 &&
              ig.stage !== 'late_chasing')
          );
        }
        if (phaseFilter === 'pre_ignition') {
          return (
            ig?.stage === 'pre_ignition' ||
            (r.preBreakout.score >= 55 && ig?.stage !== 'late_chasing')
          );
        }
        if (se.volumeSurgeRatio < minVolSurge) return false;
        if (Math.max(se.score, ig?.score ?? 0) < minScore) return false;
        if (dependableOnly) {
          if (
            (r.reliabilityScore ?? 0) < 65 ||
            r.riskLevel === 'high' ||
            ig?.stage === 'late_chasing'
          ) {
            return false;
          }
        }
        if (phaseFilter === 'all_scanned') {
          return true;
        }
        if (phaseFilter === 'active_all') {
          return (
            se.phase !== 'consolidating' ||
            ig?.stage === 'ignition_entry' ||
            ig?.stage === 'pre_ignition' ||
            se.score >= 55
          );
        }
        return se.phase === phaseFilter;
      })
      .sort((a, b) => {
        if (sortMode === 'proximity') {
          return compareByEntryProximity(a, b);
        }
        // Sort strictly descending: Elite/Verified glow tier first, then reliability, then strongest setup
        const glowRank = (t: ReturnType<typeof getSetupGlowTier>) =>
          t === 'elite' ? 2 : t === 'verified' ? 1 : 0;
        const glowDiff = glowRank(getSetupGlowTier(b)) - glowRank(getSetupGlowTier(a));
        if (glowDiff !== 0) return glowDiff;
        const relDiff = (b.reliabilityScore ?? b.totalScore) - (a.reliabilityScore ?? a.totalScore);
        if (relDiff !== 0) return relDiff;
        const combinedA = Math.max(a.scalpingExplosion?.score ?? 0, a.ignition?.score ?? 0);
        const combinedB = Math.max(b.scalpingExplosion?.score ?? 0, b.ignition?.score ?? 0);
        if (combinedB !== combinedA) return combinedB - combinedA;
        if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
        return (b.ignition?.takerBuyPct ?? 50) - (a.ignition?.takerBuyPct ?? 50);
      });
  }, [results, phaseFilter, minVolSurge, minScore, dependableOnly, sortMode]);

  return (
    <div className="space-y-4">
      {/* Header + Controls */}
      <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Flame className="w-5 h-5 text-[#F0B90B]" />
              <h2 className="text-lg font-bold text-white">
                {isAr
                  ? 'رادار إشارات السكالبينغ وبداية الانفجار'
                  : 'Ignition & Exploding Scalping Radar'}
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-1 max-w-3xl leading-relaxed">
              {isAr
                ? 'يرصد الأزواج عند بداية الانفجار بتوافق الاستراتيجيات وتدفق الشراء الفعلي Taker Buy مع تتبع حي للدخول والستوب والأهداف TP1/TP2/TP3.'
                : 'Spotlights early ignition and active scalping expansions with real Binance taker buy flow and live Entry, Stop Loss, and TP1/TP2/TP3 ladder tracking.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-slate-400">
              {isAr ? 'إطار السكالبينغ:' : 'Scalp TF:'}
            </span>
            {readOnly ? (
              <span className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold bg-[#162238] text-[#F0B90B] border border-[#283B5E]">
                {currentTf}
              </span>
            ) : (
              <div className="flex items-center gap-1">
                {SCALP_TFS.map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    disabled={scanning}
                    onClick={() => onUpdateScalpTimeframe(tf)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors border ${
                      currentTf === tf
                        ? 'bg-[#F0B90B] text-[#060A13] border-[#F0B90B] font-bold'
                        : 'bg-[#060A13] text-slate-300 border-[#1E2D47] hover:border-[#2F466E]'
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>
            )}
            {scanning && <RefreshCw className="w-4 h-4 text-[#F0B90B] animate-spin" />}
          </div>
        </div>

        {/* Summary Counters */}
        <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-[#172236] border border-[#172236] rounded-lg bg-[#060A13] overflow-hidden">
          <button
            type="button"
            onClick={() => setPhaseFilter('ignition_ready')}
            className="text-start p-3 hover:bg-[#0C1628] transition-colors"
          >
            <div className="text-[11px] text-[#10B981] font-medium">
              {isAr ? 'دخول بداية الانفجار (الاستراتيجيات)' : 'Ignition Entry Ready'}
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#10B981] mt-0.5">
              {counts.ignitionEntry}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setPhaseFilter('pre_ignition')}
            className="text-start p-3 hover:bg-[#0C1628] transition-colors"
          >
            <div className="text-[11px] text-[#3B82F6] font-medium">
              {isAr ? 'تجهيز ما قبل الانفجار' : 'Pre-Ignition Coiling'}
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#3B82F6] mt-0.5">
              {counts.preIgnition}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setPhaseFilter('exploding_now')}
            className="text-start p-3 hover:bg-[#0C1628] transition-colors"
          >
            <div className="text-[11px] text-[#F0B90B] font-medium">
              {isAr ? 'قيد الانفجار الآن' : 'Exploding Now'}
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#F0B90B] mt-0.5">
              {counts.exploding}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setPhaseFilter('overextended_exhaustion')}
            className="text-start p-3 hover:bg-[#0C1628] transition-colors"
          >
            <div className="text-[11px] text-slate-400">
              {isAr ? 'متشبع / تجنب المطاردة' : 'Overextended Caution'}
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#EF4444] mt-0.5">
              {counts.overextended}
            </div>
          </button>
        </div>

        {/* Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap gap-1.5">
            {PHASES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPhaseFilter(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                  phaseFilter === p.id
                    ? 'bg-[#162238] border-[#F0B90B] text-white'
                    : 'bg-[#060A13] border-[#1E2D47] text-slate-400 hover:text-white'
                }`}
              >
                {isAr ? p.ar : p.en}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#060A13] border border-[#1E2D47]">
              <button
                type="button"
                onClick={() => setSortMode('proximity')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                  sortMode === 'proximity'
                    ? 'bg-[#121D33] text-[#F0B90B]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {isAr ? 'الأقرب للدخول' : 'Closest Entry'}
              </button>
              <button
                type="button"
                onClick={() => setSortMode('score')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                  sortMode === 'score'
                    ? 'bg-[#121D33] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {isAr ? 'الأقوى تقييماً' : 'Top Score'}
              </button>
            </div>

            <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#060A13] border border-[#10B981]/40 text-[#10B981] font-semibold cursor-pointer select-none">
              <input
                type="checkbox"
                checked={dependableOnly}
                onChange={(e) => setDependableOnly(e.target.checked)}
                className="accent-[#10B981]"
              />
              <span>{isAr ? 'الموثوقة فقط (65%+)' : 'Dependable Only (65%+)'}</span>
            </label>

            <label className="flex items-center gap-2 text-slate-400">
              <span>{isAr ? 'حد طفرة الحجم:' : 'Min Vol Surge:'}</span>
              <select
                value={minVolSurge}
                onChange={(e) => setMinVolSurge(Number(e.target.value))}
                className="bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-white font-mono"
              >
                <option value={0}>{isAr ? 'الكل (0x+)' : 'All (0x+)'}</option>
                <option value={1.0}>1.0x+</option>
                <option value={1.2}>1.2x+</option>
                <option value={1.35}>1.35x+</option>
                <option value={1.8}>1.8x+</option>
                <option value={2.5}>2.5x+</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-slate-400">
              <span>{isAr ? 'أقل درجة:' : 'Min Score:'}</span>
              <select
                value={minScore}
                onChange={(e) => setMinScore(Number(e.target.value))}
                className="bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-white font-mono"
              >
                <option value={0}>{isAr ? 'الكل (0+)' : 'All (0+)'}</option>
                <option value={40}>40+</option>
                <option value={55}>55+</option>
                <option value={70}>70+</option>
              </select>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-2 border-t border-[#152036]">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              {isAr
                ? `عرض ${filtered.length} من أصل ${results.length} عملة`
                : `Showing ${filtered.length} of ${results.length} pairs`}
            </span>
            {filtered.length < results.length && (
              <button
                type="button"
                onClick={() => {
                  setPhaseFilter('all_scanned');
                  setMinVolSurge(0);
                  setMinScore(0);
                  setDependableOnly(false);
                }}
                className="px-3 py-1 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-[#F0B90B] font-semibold border border-[#F0B90B]/40 transition-colors"
              >
                {isAr ? `إظهار كل النتائج (${results.length})` : `Show All Results (${results.length})`}
              </button>
            )}
          </div>
          <ImportanceLegend lang={lang} />
        </div>
      </div>

      {/* Cards Grid */}
      {filtered.length === 0 ? (
        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-10 text-center text-sm text-slate-400">
          {isAr
            ? 'لا توجد عملات في حالة سكالبينغ قيد الانفجار بهذه المعايير حالياً. جرّب خفض حد طفرة الحجم أو تغيير الإطار الزمني.'
            : 'No pairs currently match these exploding scalping criteria. Try lowering the volume surge threshold or switching the scalping timeframe.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((coin) => {
            const se = coin.scalpingExplosion;
            const ig = coin.ignition;
            const refs = coin.referenceLevels;
            const ind = coin.primaryIndicators;
            const isWatch = watchlist.includes(coin.symbol);
            const igColor =
              ig?.stage === 'ignition_entry'
                ? 'text-[#10B981]'
                : ig?.stage === 'pre_ignition'
                  ? 'text-[#3B82F6]'
                  : ig?.stage === 'late_chasing'
                    ? 'text-[#EF4444]'
                    : 'text-[#F0B90B]';

            const glowTier = getSetupGlowTier(coin);
            const prox = getEntryProximityInfo(coin);
            const candleRem = getCandleRemainingInfo(se.timeframe, nowMs, lang);
            const elapsed = getSignalElapsedInfo(coin.updatedAt, nowMs, lang);

            return (
              <article
                key={coin.symbol}
                className={`bg-[#0B1220] border rounded-xl flex flex-col divide-y divide-[#162238] transition-all duration-200 ${
                  glowTier === 'elite'
                    ? 'setup-glow-elite'
                    : glowTier === 'verified'
                      ? 'setup-glow-verified'
                      : 'border-[#1B2942] hover:border-[#324B75]'
                }`}
              >
                {/* Header */}
                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] mb-1">
                        <span className={`font-semibold ${igColor}`}>
                          {ig
                            ? isAr
                              ? ig.stageAr
                              : ig.stageEn
                            : isAr
                              ? se.phaseAr
                              : se.phaseEn}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="font-mono text-slate-400 uppercase">
                          {se.timeframe}
                        </span>
                        {coin.reliabilityScore !== undefined && (
                          <>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="font-mono font-bold text-[#10B981]">
                              {coin.reliabilityScore}% {isAr ? 'اعتمادية' : 'Rel.'}
                            </span>
                          </>
                        )}
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <SetupImportanceIcon item={coin} lang={lang} size="xs" showLabel />
                      </div>
                      <div className="flex items-center gap-2">
                        <SetupImportanceIcon item={coin} lang={lang} size="md" />
                        <a
                          href={coin.binanceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-lg font-bold text-white hover:text-[#F0B90B] truncate"
                        >
                          <span className="truncate">{coin.symbol}</span>
                          <ExternalLink className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        </a>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums mt-1">
                        <span className="inline-flex items-center gap-1 text-[#F0B90B] font-semibold">
                          <Clock className="w-3 h-3" />
                          {candleRem.text} ({se.timeframe})
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className={prox.isInEntryZone ? 'text-[#10B981] font-semibold' : 'text-sky-300'}>
                          {isAr ? 'قرب الدخول' : 'Entry'} {prox.signedPct >= 0 ? '+' : ''}{prox.signedPct}%
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="text-slate-400">
                          {formatTime(coin.updatedAt, lang)} ({elapsed.text})
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="text-end me-1">
                        <div className={`text-xl font-bold font-mono tabular-nums leading-none ${igColor}`}>
                          {ig?.score ?? se.score}
                          <span className="text-xs text-slate-500 font-normal">/100</span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-1">
                          {isAr ? 'توافق' : 'Confluence'}:{' '}
                          <span className="text-white font-semibold">
                            {ig ? `${ig.alignedStrategiesCount}/${ig.totalStrategies}` : '—'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            `full-${coin.symbol}`,
                            buildCopyableSignalText(coin, lang)
                          )
                        }
                        title={isAr ? 'نسخ الإشارة كاملة' : 'Copy full setup'}
                        className="p-2 rounded-lg border border-[#1B2942] text-slate-400 hover:text-[#F0B90B] transition-colors"
                      >
                        {copiedId === `full-${coin.symbol}` ? (
                          <Check className="w-3.5 h-3.5 text-[#10B981]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleWatchlist(coin.symbol)}
                        className={`p-2 rounded-lg border transition-colors ${
                          isWatch
                            ? 'border-[#F0B90B]/50 text-[#F0B90B] bg-[#F0B90B]/10'
                            : 'border-[#1B2942] text-slate-400 hover:text-white'
                        }`}
                      >
                        <Star className="w-3.5 h-3.5" fill={isWatch ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                  </div>

                  {/* Price + Close + Impulse */}
                  <div className="flex items-end justify-between">
                    <div>
                      <div className="text-2xl font-bold font-mono tabular-nums text-white leading-none">
                        ${formatPrice(coin.price)}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-1.5">
                        <span
                          className={
                            coin.priceChangePercent >= 0
                              ? 'text-[#10B981] font-semibold'
                              : 'text-[#EF4444] font-semibold'
                          }
                        >
                          {formatPct(coin.priceChangePercent)}
                        </span>{' '}
                        · {formatCompactUsd(coin.quoteVolume)} ·{' '}
                        {isAr ? 'إغلاق:' : 'Close:'} ${formatPrice(refs.closedCandlePrice)}
                      </div>
                    </div>
                    <div className="text-end">
                      <div className="text-[10px] text-slate-400">
                        {isAr ? 'توسع الشمعة' : 'Bar Impulse'}
                      </div>
                      <div
                        className={`text-xs font-bold font-mono tabular-nums ${
                          se.priceExpansionPct >= 0
                            ? 'text-[#10B981]'
                            : 'text-[#EF4444]'
                        }`}
                      >
                        {formatPct(se.priceExpansionPct)} ({se.impulseAtrMultiple.toFixed(2)}x ATR)
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live Ladder + Click-to-Copy Levels Matrix */}
                <div className="px-4 py-3 space-y-3 bg-[#080E1A]">
                  <SignalLadderBar
                    progressPct={ig?.ladderProgressPct ?? 25}
                    phase={ig?.ladderPhase}
                    labelAr={ig?.ladderLabelAr}
                    labelEn={ig?.ladderLabelEn}
                    lang={lang}
                    compact
                  />

                  <div className="grid grid-cols-2 divide-x divide-[#162238] border border-[#162238] rounded-lg overflow-hidden text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(`${coin.symbol}-entry`, formatPrice(refs.entryPrice))
                      }
                      className="text-start px-2.5 py-2 hover:bg-[#0D172B] transition-colors"
                    >
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span>{isAr ? 'سعر الدخول' : 'Entry Price'}</span>
                        <span className="font-mono text-[#F0B90B]">
                          R:R {refs.riskRewardRatio}:1
                        </span>
                      </div>
                      <div className="font-mono tabular-nums font-bold text-white mt-0.5 flex items-center justify-between">
                        <span>${formatPrice(refs.entryPrice)}</span>
                        {copiedId === `${coin.symbol}-entry` && (
                          <Check className="w-3 h-3 text-[#10B981]" />
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(`${coin.symbol}-sl`, formatPrice(refs.stopLoss))
                      }
                      className="text-start px-2.5 py-2 hover:bg-[#190D15] transition-colors"
                    >
                      <div className="flex items-center justify-between text-[10px] text-[#FDA4AF]">
                        <span>{isAr ? 'الستوب لوز' : 'Stop Loss'}</span>
                        <span className="font-mono tabular-nums">
                          {pctDiffLabel(refs.stopLoss, refs.entryPrice)}
                        </span>
                      </div>
                      <div className="font-mono tabular-nums font-bold text-[#EF4444] mt-0.5 flex items-center justify-between">
                        <span>${formatPrice(refs.stopLoss)}</span>
                        {copiedId === `${coin.symbol}-sl` && (
                          <Check className="w-3 h-3 text-[#10B981]" />
                        )}
                      </div>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 divide-x divide-[#162238] border border-[#162238] rounded-lg overflow-hidden text-[11px] font-mono tabular-nums">
                    {(
                      [
                        ['tp1', 'TP1', refs.tp1, 'text-[#10B981]'],
                        ['tp2', 'TP2', refs.tp2, 'text-[#10B981]'],
                        ['tp3', 'TP3', refs.tp3, 'text-[#06B6D4]'],
                      ] as const
                    ).map(([k, lbl, val, color]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() =>
                          handleCopy(`${coin.symbol}-${k}`, formatPrice(val))
                        }
                        className="text-start px-2.5 py-1.5 hover:bg-[#0A1D1B]/60 transition-colors"
                      >
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span>{lbl}</span>
                          <span>{pctDiffLabel(val, refs.entryPrice)}</span>
                        </div>
                        <div className={`font-bold ${color} mt-0.5 truncate flex items-center justify-between`}>
                          <span className="truncate">${formatPrice(val)}</span>
                          {copiedId === `${coin.symbol}-${k}` && (
                            <Check className="w-2.5 h-2.5 text-[#10B981] shrink-0" />
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Real Binance Order-Flow + Scalping Metrics */}
                <div className="px-4 py-2.5 grid grid-cols-4 gap-2 text-[11px] font-mono tabular-nums">
                  <div>
                    <div className="text-slate-500 font-sans">Taker Buy</div>
                    <div
                      className={`font-bold ${
                        (ig?.takerBuyPct ?? 50) >= 54
                          ? 'text-[#10B981]'
                          : (ig?.takerBuyPct ?? 50) < 48
                            ? 'text-[#EF4444]'
                            : 'text-slate-200'
                      }`}
                    >
                      {(ig?.takerBuyPct ?? 50).toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 font-sans">
                      {isAr ? 'تسارع الصفقات' : 'Trades'}
                    </div>
                    <div className="font-bold text-[#3B82F6]">
                      {(ig?.tradesSurgeRatio ?? se.volumeSurgeRatio).toFixed(2)}x
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 font-sans">Spread</div>
                    <div className="text-slate-200">
                      {ig?.spreadPct !== null && ig?.spreadPct !== undefined
                        ? `${ig.spreadPct.toFixed(3)}%`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 font-sans">RSI / BB</div>
                    <div className="text-[#F0B90B]">
                      {se.rsi.toFixed(0)} · P{Math.round(ind.bollinger.widthPercentile)}
                    </div>
                  </div>
                </div>

                {/* All 8 Strategies Pre-Confluence Strip */}
                {ig?.strategyVotes && (
                  <div className="px-4 py-2.5 grid grid-cols-4 gap-x-2 gap-y-1 text-[10px]">
                    {ig.strategyVotes.map((v) => (
                      <div key={v.id} className="flex items-center justify-between">
                        <span className="text-slate-400 truncate">
                          {isAr ? v.labelAr : v.labelEn}
                        </span>
                        <span
                          className={`font-mono tabular-nums font-bold ms-1 ${
                            v.aligned ? 'text-[#10B981]' : 'text-slate-500'
                          }`}
                        >
                          {v.score}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Reasons & Warnings */}
                <div className="px-4 py-3 space-y-1 text-[11px]">
                  <ul className="space-y-0.5 text-slate-300">
                    {(ig
                      ? isAr
                        ? ig.reasonsAr
                        : ig.reasonsEn
                      : se.metConditions.map((c) => (isAr ? c.labelAr : c.labelEn))
                    )
                      .slice(0, 2)
                      .map((txt, i) => (
                        <li key={i} className="truncate">
                          ✓ {txt}
                        </li>
                      ))}
                  </ul>
                  {((ig && (isAr ? ig.warningsAr : ig.warningsEn)[0]) ||
                    (isAr ? se.negativeFactorsAr : se.negativeFactorsEn)[0]) && (
                    <div className="text-[#EF4444] truncate">
                      ⚠{' '}
                      {(ig && (isAr ? ig.warningsAr : ig.warningsEn)[0]) ||
                        (isAr ? se.negativeFactorsAr : se.negativeFactorsEn)[0]}
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 mt-auto">
                  <span className="text-[10px] text-slate-500 font-mono tabular-nums truncate">
                    {formatTime(coin.updatedAt, lang)}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {onOpenAnalyst && (
                      <button
                        type="button"
                        onClick={() => onOpenAnalyst(coin.symbol, se.timeframe)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F0B90B]/15 hover:bg-[#F0B90B]/25 text-[#F0B90B] text-xs font-bold border border-[#F0B90B]/40 whitespace-nowrap"
                        title={isAr ? 'فتح في وضع المحلل المؤسسي' : 'Open in Analyst Mode'}
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#F0B90B]" />
                        <span>{isAr ? 'المحلل' : 'Analyst'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onInspectSignal(coin.symbol)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0D1628] hover:bg-[#16233D] text-slate-200 text-xs font-medium border border-[#243757] whitespace-nowrap"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-[#3B82F6]" />
                      <span>{isAr ? 'التفاصيل' : 'Inspect'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenChart(coin.symbol, se.timeframe)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-xs text-white border border-[#283B5E] whitespace-nowrap"
                    >
                      <LineChart className="w-3.5 h-3.5 text-[#F0B90B]" />
                      <span>{isAr ? `الشارت (${se.timeframe})` : `Chart (${se.timeframe})`}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
