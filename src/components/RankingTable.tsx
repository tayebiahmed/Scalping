import { ArrowUpDown, Clock, ExternalLink, LineChart, Search, SlidersHorizontal, Sparkles } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { compareSignalsDescending, getSetupGlowTier } from '../engine/scoring.ts';
import type { Language, RiskLevel, UnifiedScanResult } from '../engine/types.ts';
import { t } from '../i18n.ts';
import { formatCompactUsd, formatPct, formatPrice, getCandleRemainingInfo, getSignalElapsedInfo } from '../utils/format.ts';
import { ImportanceLegend, SetupImportanceIcon } from './SetupImportanceIcon.tsx';

export type SortPreset =
  | 'reliability'
  | 'totalScore'
  | 'ignition'
  | 'scalpingExplosion'
  | 'scalping'
  | 'preBreakout'
  | 'explosion'
  | 'quoteVolume'
  | 'volumeSurge'
  | 'momentum'
  | 'mtf'
  | 'lowestRisk';

interface RankingTableProps {
  results: UnifiedScanResult[];
  lang: Language;
  onOpenChart: (symbol: string) => void;
  onInspectSignal: (symbol: string) => void;
  onOpenAnalyst?: (symbol: string) => void;
}

const RISK_ORDER: Record<RiskLevel, number> = {
  low: 1,
  medium: 2,
  high: 3,
};

export const RankingTable: React.FC<RankingTableProps> = ({
  results,
  lang,
  onOpenChart,
  onInspectSignal,
  onOpenAnalyst,
}) => {
  const dict = t(lang);
  const isAr = lang === 'ar';

  const [search, setSearch] = useState('');
  const [sortPreset, setSortPreset] = useState<SortPreset>('reliability');
  const [riskFilter, setRiskFilter] = useState<'all' | RiskLevel>('all');
  const [minScore, setMinScore] = useState<number>(0);
  const [dependableOnly, setDependableOnly] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase();
    const list = results.filter((r) => {
      if (q && !r.symbol.includes(q)) return false;
      if (riskFilter !== 'all' && r.riskLevel !== riskFilter) return false;
      if (r.totalScore < minScore) return false;
      if (dependableOnly) {
        const rel = r.reliabilityScore ?? 0;
        if (
          rel < 65 ||
          r.riskLevel === 'high' ||
          r.ignition?.stage === 'late_chasing' ||
          r.earlyDetection.classification === 'Failed Breakout'
        ) {
          return false;
        }
      }
      return true;
    });

    return list.sort((a, b) => {
      switch (sortPreset) {
        case 'reliability':
          return compareSignalsDescending(a, b);
        case 'ignition':
          return (
            (b.ignition?.score ?? 0) - (a.ignition?.score ?? 0) ||
            compareSignalsDescending(a, b)
          );
        case 'scalpingExplosion':
          return (
            (b.scalpingExplosion?.score ?? 0) - (a.scalpingExplosion?.score ?? 0) ||
            compareSignalsDescending(a, b)
          );
        case 'scalping':
          return b.scalping.score - a.scalping.score || compareSignalsDescending(a, b);
        case 'preBreakout':
          return b.preBreakout.score - a.preBreakout.score || compareSignalsDescending(a, b);
        case 'explosion':
          return b.explosion.score - a.explosion.score || compareSignalsDescending(a, b);
        case 'quoteVolume':
          return b.quoteVolume - a.quoteVolume;
        case 'volumeSurge':
          return (
            b.primaryIndicators.volumeRatio20 - a.primaryIndicators.volumeRatio20
          );
        case 'momentum':
          return b.momentum.score - a.momentum.score || compareSignalsDescending(a, b);
        case 'mtf':
          return b.mtf.score - a.mtf.score || compareSignalsDescending(a, b);
        case 'lowestRisk':
          return (
            RISK_ORDER[a.riskLevel] - RISK_ORDER[b.riskLevel] ||
            compareSignalsDescending(a, b)
          );
        case 'totalScore':
        default:
          return b.totalScore - a.totalScore || compareSignalsDescending(a, b);
      }
    });
  }, [results, search, sortPreset, riskFilter, minScore, dependableOnly]);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-0 w-full sm:w-auto sm:min-w-[220px]">
            <Search className="w-4 h-4 text-slate-500 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={dict.searchPlaceholder}
              className="w-full bg-[#060A13] border border-[#1B2942] rounded-lg ps-9 pe-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#F0B90B]"
            />
          </div>

          <div className="flex items-center gap-2 max-w-full">
            <ArrowUpDown className="w-4 h-4 text-[#F0B90B] shrink-0" />
          <select
            value={sortPreset}
            onChange={(e) => setSortPreset(e.target.value as SortPreset)}
            className="bg-[#060A13] border border-[#1B2942] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F0B90B]"
          >
            <option value="reliability">
              {isAr ? 'الأكثر نجاحاً ثم الأقوى (تنازلياً)' : 'Most Reliable Then Strongest (Desc)'}
            </option>
            <option value="totalScore">
              {isAr ? 'أعلى درجة إجمالية (تنازلياً)' : 'Highest Total Score (Desc)'}
            </option>
            <option value="ignition">
              {isAr ? 'بداية الانفجار (توافق الاستراتيجيات)' : 'Ignition Entry (All Strategies)'}
            </option>
            <option value="scalpingExplosion">
              {isAr ? 'سكالبينغ قيد الانفجار' : 'Exploding Scalps'}
            </option>
            <option value="scalping">
              {isAr ? 'أقوى سكالبينغ' : 'Strongest Scalping'}
            </option>
            <option value="preBreakout">
              {isAr ? 'أقوى مرشحي ما قبل الانفجار' : 'Strongest Pre-Breakout'}
            </option>
            <option value="explosion">
              {isAr ? 'أقوى ارتداد / تشبع RSI & BB' : 'Strongest Rebound (RSI & BB)'}
            </option>
            <option value="quoteVolume">
              {isAr ? 'أعلى حجم تداول' : 'Highest Volume'}
            </option>
            <option value="volumeSurge">
              {isAr ? 'أعلى تحسن في الحجم' : 'Highest Volume Surge'}
            </option>
            <option value="momentum">
              {isAr ? 'أقوى زخم' : 'Strongest Momentum'}
            </option>
            <option value="mtf">
              {isAr ? 'أقوى توافق زمني' : 'Strongest MTF Alignment'}
            </option>
            <option value="lowestRisk">
              {isAr ? 'أقل مخاطر نسبية' : 'Lowest Relative Risk'}
            </option>
          </select>
        </div>

        <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#060A13] border border-[#10B981]/40 text-xs font-semibold text-[#10B981] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={dependableOnly}
            onChange={(e) => setDependableOnly(e.target.checked)}
            className="accent-[#10B981]"
          />
          <span>{isAr ? 'الموثوقة فقط (65%+)' : 'Dependable Only (65%+)'}</span>
        </label>

        <select
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value as 'all' | RiskLevel)}
          className="bg-[#060A13] border border-[#1B2942] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F0B90B]"
        >
          <option value="all">{isAr ? 'كل المخاطر' : 'All Risk Levels'}</option>
          <option value="low">{isAr ? 'مخاطر منخفضة' : 'Low Risk'}</option>
          <option value="medium">{isAr ? 'مخاطر متوسطة' : 'Medium Risk'}</option>
          <option value="high">{isAr ? 'مخاطر مرتفعة' : 'High Risk'}</option>
        </select>

        <select
          value={minScore}
          onChange={(e) => setMinScore(Number(e.target.value))}
          className="bg-[#060A13] border border-[#1B2942] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#F0B90B]"
        >
          <option value={0}>{isAr ? 'كل الدرجات' : 'All Scores'}</option>
          <option value={60}>60+ ({isAr ? 'مراقبة' : 'Watch'})</option>
          <option value={70}>70+ ({isAr ? 'مراقبة قوية' : 'Strong Watch'})</option>
          <option value={80}>80+ ({isAr ? 'توافق مرتفع' : 'High Alignment'})</option>
        </select>

          <div className="ms-auto flex items-center gap-2 text-xs text-slate-400">
            <span>
              {isAr
                ? `عرض ${filtered.length} / ${results.length}`
                : `${filtered.length} / ${results.length}`}
            </span>
            {filtered.length < results.length && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setRiskFilter('all');
                  setMinScore(0);
                  setDependableOnly(false);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-[#F0B90B] font-semibold border border-[#F0B90B]/40 transition-colors"
              >
                {isAr ? `إظهار الكل (${results.length})` : `Show All (${results.length})`}
              </button>
            )}
          </div>
        </div>
        <div className="pt-2 border-t border-[#152036]">
          <ImportanceLegend lang={lang} />
        </div>
      </div>

      {/* Dense Data Table */}
      <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[1550px]">
            <thead>
              <tr className="bg-[#090F1C] border-b border-[#1E2D47] text-slate-400">
                <th className="py-3 px-2.5 text-start font-medium">{dict.rank}</th>
                <th className="py-3 px-2.5 text-start font-medium">{dict.pair}</th>
                <th className="py-3 px-2.5 text-start font-medium">
                  {isAr ? 'وقت الصفقة' : 'Trade Time'}
                </th>
                <th className="py-3 px-2.5 text-end font-medium">{dict.price}</th>
                <th className="py-3 px-2.5 text-end font-medium">
                  {isAr ? 'الإغلاق' : 'Close'}
                </th>
                <th className="py-3 px-2.5 text-end font-medium">
                  {isAr ? 'الدخول' : 'Entry'}
                </th>
                <th className="py-3 px-2.5 text-end font-medium">
                  {isAr ? 'الستوب' : 'SL'}
                </th>
                <th className="py-3 px-2.5 text-end font-medium">TP1</th>
                <th className="py-3 px-2.5 text-end font-medium">TP2</th>
                <th className="py-3 px-2.5 text-end font-medium">TP3</th>
                <th className="py-3 px-2.5 text-end font-medium">{dict.change24h}</th>
                <th className="py-3 px-2.5 text-end font-medium">{dict.volumeUsdt}</th>
                <th className="py-3 px-2.5 text-end font-medium">RSI</th>
                <th className="py-3 px-2.5 text-end font-medium">BB %ile</th>
                <th className="py-3 px-2.5 text-end font-medium">Taker Buy</th>
                <th className="py-3 px-2.5 text-end font-medium">
                  {isAr ? 'الانطلاق' : 'Ignition'}
                </th>
                <th className="py-3 px-2.5 text-end font-medium">Scalp Exp</th>
                <th className="py-3 px-2.5 text-end font-medium">Scalp</th>
                <th className="py-3 px-2.5 text-end font-medium">Pre-Brk</th>
                <th className="py-3 px-2.5 text-end font-medium">Rebound</th>
                <th className="py-3 px-2.5 text-end font-medium">Mom</th>
                <th className="py-3 px-2.5 text-end font-medium">Brk</th>
                <th className="py-3 px-2.5 text-end font-medium">MTF</th>
                <th className="py-3 px-2.5 text-end font-medium text-[#10B981]">
                  {isAr ? 'الاعتمادية' : 'Reliability'}
                </th>
                <th className="py-3 px-2.5 text-end font-medium">{dict.totalScore}</th>
                <th className="py-3 px-2.5 text-start font-medium">{dict.riskLevel}</th>
                <th className="py-3 px-2.5 text-end font-medium">
                  {isAr ? 'إجراء' : 'Chart'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#152036]">
              {filtered.map((r, idx) => {
                const ind = r.primaryIndicators;
                const refs = r.referenceLevels;
                const glowTier = getSetupGlowTier(r);
                const rowTf = r.scalpingExplosion?.timeframe || r.earlyDetection.timeframe;
                const elapsed = getSignalElapsedInfo(r.updatedAt, nowMs, lang);
                const candleRem = getCandleRemainingInfo(rowTf, nowMs, lang);
                const isBestRow = idx === 0 && sortPreset === 'reliability';
                return (
                  <tr
                    key={r.symbol}
                    className={`hover:bg-[#131E34] transition-colors h-10 ${
                      isBestRow
                        ? 'bg-[#09211B]/80'
                        : glowTier === 'elite'
                          ? 'row-glow-elite'
                          : glowTier === 'verified'
                            ? 'row-glow-verified'
                            : ''
                    }`}
                  >
                    <td className="px-2.5 py-2 font-mono tabular-nums text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="px-2.5 py-2 font-semibold text-white">
                      <div className="inline-flex items-center gap-1.5 flex-wrap">
                        <a
                          href={r.binanceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 hover:text-[#F0B90B]"
                        >
                          <SetupImportanceIcon item={r} lang={lang} size="sm" />
                          <span>{r.symbol}</span>
                          <ExternalLink className="w-3 h-3 text-slate-500" />
                        </a>
                        {isBestRow && (
                          <span className="px-1.5 py-0.5 rounded bg-[#10B981]/20 border border-[#10B981]/50 text-[#10B981] text-[10px] font-bold whitespace-nowrap">
                            {isAr ? 'أفضل فرصة حالية' : 'Best Current Opportunity'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2.5 py-2 font-mono tabular-nums whitespace-nowrap">
                      <div className="flex items-center gap-1 text-[11px] text-slate-200">
                        <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                        <span>{elapsed.text}</span>
                      </div>
                      <div className={`text-[10px] ${candleRem.closingSoon ? 'text-[#F0B90B]' : 'text-[#10B981]'}`}>
                        {rowTf} · {candleRem.text}
                      </div>
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-slate-100">
                      ${formatPrice(r.price)}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-slate-300">
                      ${formatPrice(refs.closedCandlePrice)}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-[#F0B90B] font-semibold">
                      ${formatPrice(refs.entryPrice)}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-[#EF4444]">
                      ${formatPrice(refs.stopLoss)}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-[#10B981]">
                      ${formatPrice(refs.tp1)}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-[#10B981]">
                      ${formatPrice(refs.tp2)}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-[#06B6D4]">
                      ${formatPrice(refs.tp3)}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-end font-mono tabular-nums ${
                        r.priceChangePercent >= 0
                          ? 'text-[#10B981]'
                          : 'text-[#EF4444]'
                      }`}
                    >
                      {formatPct(r.priceChangePercent)}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-slate-300">
                      {formatCompactUsd(r.quoteVolume)}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-slate-200">
                      {ind.rsi.toFixed(1)}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-[#3B82F6]">
                      P{Math.round(ind.bollinger.widthPercentile)}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-end font-mono tabular-nums ${
                        (r.ignition?.takerBuyPct ?? 50) >= 54
                          ? 'text-[#10B981]'
                          : 'text-slate-300'
                      }`}
                    >
                      {(r.ignition?.takerBuyPct ?? 50).toFixed(1)}%
                    </td>
                    <td
                      className={`px-2.5 py-2 text-end font-mono tabular-nums font-semibold ${
                        r.ignition?.stage === 'ignition_entry'
                          ? 'text-[#10B981]'
                          : r.ignition?.stage === 'pre_ignition'
                            ? 'text-[#3B82F6]'
                            : 'text-slate-200'
                      }`}
                    >
                      {r.ignition ? `${r.ignition.score} (${r.ignition.alignedStrategiesCount}/8)` : '—'}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-[#F0B90B] font-semibold">
                      {r.scalpingExplosion?.score ?? 0}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-slate-200">
                      {r.scalping.score}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-slate-200">
                      {r.preBreakout.score}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-slate-200">
                      {r.explosion.score}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-slate-200">
                      {r.momentum.score}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-slate-200">
                      {r.breakout.score}
                    </td>
                    <td className="px-2.5 py-2 text-end font-mono tabular-nums text-slate-200">
                      {r.mtf.score}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-end font-mono tabular-nums font-bold ${
                        (r.reliabilityScore ?? r.totalScore) >= 78
                          ? 'text-[#10B981]'
                          : (r.reliabilityScore ?? r.totalScore) >= 65
                            ? 'text-[#3B82F6]'
                            : 'text-[#F0B90B]'
                      }`}
                    >
                      {r.reliabilityScore ?? r.totalScore}%
                    </td>
                    <td
                      className={`px-2.5 py-2 text-end font-mono tabular-nums font-bold ${
                        r.totalScore >= 80
                          ? 'text-[#10B981]'
                          : r.totalScore >= 65
                            ? 'text-[#F0B90B]'
                            : 'text-slate-300'
                      }`}
                    >
                      {r.totalScore}
                    </td>
                    <td
                      className={`px-2.5 py-2 ${
                        r.riskLevel === 'low'
                          ? 'text-[#10B981]'
                          : r.riskLevel === 'medium'
                            ? 'text-[#F0B90B]'
                            : 'text-[#EF4444]'
                      }`}
                    >
                      {isAr ? r.riskLevelAr : r.riskLevelEn}
                    </td>
                    <td className="px-2.5 py-2 text-end">
                      <div className="inline-flex items-center gap-1">
                        {onOpenAnalyst && (
                          <button
                            type="button"
                            onClick={() => onOpenAnalyst(r.symbol)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#121E36] hover:bg-[#1B2B4B] text-[#F0B90B] border border-[#283B5E]"
                            title={isAr ? 'فتح في وضع المحلل' : 'Analyst Mode'}
                          >
                            <Sparkles className="w-3 h-3 text-[#F0B90B]" />
                            <span>{isAr ? 'محلل' : 'Analyst'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onInspectSignal(r.symbol)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0D1628] hover:bg-[#16233D] text-slate-200 border border-[#243757]"
                          title={isAr ? 'تفاصيل الإشارة' : 'Inspect signal'}
                        >
                          <SlidersHorizontal className="w-3 h-3 text-[#3B82F6]" />
                          <span>{isAr ? 'دخول' : 'Info'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenChart(r.symbol)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#162238] hover:bg-[#1E2E4A] text-slate-200 border border-[#283B5E]"
                        >
                          <LineChart className="w-3.5 h-3.5 text-[#F0B90B]" />
                          <span>{isAr ? 'رسم' : 'Chart'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={27}
                    className="py-10 text-center text-slate-400 text-sm"
                  >
                    {results.length === 0 ? dict.runFirstScan : dict.noResults}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
