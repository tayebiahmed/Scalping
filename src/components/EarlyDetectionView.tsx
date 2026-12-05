import { Clock, ExternalLink, LineChart, SlidersHorizontal } from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import {
  compareByEntryProximity,
  compareSignalsDescending,
  getEntryProximityInfo,
  getSetupGlowTier,
} from '../engine/scoring.ts';
import type {
  EarlyDetectionClass,
  Language,
  UnifiedScanResult,
} from '../engine/types.ts';
import {
  formatPrice,
  formatTime,
  getCandleRemainingInfo,
  getSignalElapsedInfo,
} from '../utils/format.ts';
import { ImportanceLegend, SetupImportanceIcon } from './SetupImportanceIcon.tsx';

interface EarlyDetectionViewProps {
  results: UnifiedScanResult[];
  lang: Language;
  onOpenChart: (symbol: string) => void;
  onInspectSignal?: (symbol: string) => void;
}

const CLASSES: Array<{
  id: EarlyDetectionClass | 'all';
  labelAr: string;
  labelEn: string;
}> = [
  { id: 'all', labelAr: 'الكل', labelEn: 'All Classes' },
  { id: 'Breakout Confirmed', labelAr: 'اختراق مؤكد', labelEn: 'Breakout Confirmed' },
  { id: 'Near Breakout', labelAr: 'قريب من الاختراق', labelEn: 'Near Breakout' },
  { id: 'Building Momentum', labelAr: 'زخم يتشكل', labelEn: 'Building Momentum' },
  { id: 'Early Watch', labelAr: 'مراقبة مبكرة', labelEn: 'Early Watch' },
  { id: 'Failed Breakout', labelAr: 'اختراق فاشل', labelEn: 'Failed Breakout' },
  { id: 'High Volatility Risk', labelAr: 'تذبذب مرتفع', labelEn: 'High Volatility Risk' },
];

export const EarlyDetectionView: React.FC<EarlyDetectionViewProps> = ({
  results,
  lang,
  onOpenChart,
  onInspectSignal,
}) => {
  const isAr = lang === 'ar';
  const [selectedClass, setSelectedClass] = useState<EarlyDetectionClass | 'all'>('all');
  const [sortMode, setSortMode] = useState<'proximity' | 'score'>('proximity');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: results.length };
    for (const r of results) {
      map[r.earlyDetection.classification] =
        (map[r.earlyDetection.classification] || 0) + 1;
    }
    return map;
  }, [results]);

  const items = useMemo(() => {
    return results
      .filter((r) =>
        selectedClass === 'all'
          ? true
          : r.earlyDetection.classification === selectedClass
      )
      .sort((a, b) => {
        if (sortMode === 'proximity') {
          return compareByEntryProximity(a, b);
        }
        const tierOrder = { elite: 2, verified: 1, none: 0 };
        const td = tierOrder[getSetupGlowTier(b)] - tierOrder[getSetupGlowTier(a)];
        if (td !== 0) return td;
        return (
          b.earlyDetection.score - a.earlyDetection.score ||
          compareSignalsDescending(a, b)
        );
      });
  }, [results, selectedClass, sortMode]);

  return (
    <div className="space-y-4">
      <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5">
        <h2 className="text-lg font-bold text-white mb-1">
          {isAr
            ? 'محرك الكشف المبكر المتقدم (Advanced Early Detection Engine)'
            : 'Advanced Early Detection Engine'}
        </h2>
        <p className="text-xs text-slate-400 leading-relaxed max-w-4xl">
          {isAr
            ? 'يرصد تجمع شروط الضغط السعري (مئينات Bollinger)، تراكم الحجم (20/50)، تحول الزخم، تقارب القمم والقيعان، توافق الأطر الزمنية، وتأكيد أو فشل الاختراق بعد إغلاق الشمعة — دون الادعاء بمعرفة الانفجار السعري مسبقاً.'
            : 'Monitors volatility compression percentiles, 20/50-bar volume accumulation, momentum shifts, converging structure, multi-timeframe alignment, and closed-candle breakout confirmation or failure — without claiming predictive certainty.'}
        </p>

        {/* Segmented class filter + Sort selector */}
        <div className="flex flex-wrap items-center justify-between gap-2 mt-4">
          <div className="flex flex-wrap gap-1.5">
            {CLASSES.map((cls) => (
              <button
                key={cls.id}
                type="button"
                onClick={() => setSelectedClass(cls.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
                  selectedClass === cls.id
                    ? 'bg-[#F0B90B] text-[#060A13] border-[#F0B90B]'
                    : 'bg-[#060A13] text-slate-300 border-[#1E2D47] hover:border-[#2F466E]'
                }`}
              >
                {isAr ? cls.labelAr : cls.labelEn} ({counts[cls.id] || 0})
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#060A13] border border-[#1E2D47] text-xs">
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
              {isAr ? 'الأعلى تقييماً' : 'Top Score'}
            </button>
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-[#152036]">
          <ImportanceLegend lang={lang} />
        </div>
      </div>

      {/* Results Grid */}
      {items.length === 0 && results.length > 0 ? (
        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-8 text-center space-y-3">
          <div className="text-sm text-slate-400">
            {isAr
              ? `لا توجد عملات ضمن التصنيف المحدد حالياً من أصل ${results.length} عملة.`
              : `No pairs currently match this class out of ${results.length} scanned pairs.`}
          </div>
          <button
            type="button"
            onClick={() => setSelectedClass('all')}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#F0B90B] text-[#060A13] hover:bg-[#d8a609]"
          >
            {isAr ? `إظهار كل النتائج (${results.length})` : `Show All Results (${results.length})`}
          </button>
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {items.map((r) => {
          const ed = r.earlyDetection;
          const glowTier = getSetupGlowTier(r);
          const prox = getEntryProximityInfo(r);
          const candleRem = getCandleRemainingInfo(ed.timeframe, nowMs, lang);
          const elapsed = getSignalElapsedInfo(r.updatedAt, nowMs, lang);
          const statusColor =
            ed.classification === 'Breakout Confirmed'
              ? 'text-[#10B981]'
              : ed.classification === 'Failed Breakout' ||
                  ed.classification === 'High Volatility Risk'
                ? 'text-[#EF4444]'
                : ed.classification === 'Near Breakout'
                  ? 'text-[#F0B90B]'
                  : 'text-[#3B82F6]';

          return (
            <div
              key={r.symbol}
              className={`bg-[#0B1220] border transition-all rounded-xl p-4 flex flex-col gap-3 ${
                glowTier === 'elite'
                  ? 'setup-glow-elite'
                  : glowTier === 'verified'
                    ? 'setup-glow-verified'
                    : 'border-[#1B2942] hover:border-[#324B75]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className={`font-semibold ${statusColor}`}>
                      {isAr ? ed.classificationAr : ed.classification}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <SetupImportanceIcon item={r} lang={lang} size="xs" showLabel />
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <SetupImportanceIcon item={r} lang={lang} size="md" />
                    <a
                      href={r.binanceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-base font-bold text-white hover:text-[#F0B90B] inline-flex items-center gap-1 truncate"
                    >
                      <span className="truncate">{r.symbol}</span>
                      <ExternalLink className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    </a>
                    <span className="text-xs text-slate-500 font-mono shrink-0">
                      {ed.timeframe} / {ed.confirmTimeframe}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums mt-1 text-slate-300">
                    <span className="inline-flex items-center gap-1 text-[#F0B90B] font-semibold">
                      <Clock className="w-3 h-3" />
                      {candleRem.text} ({ed.timeframe})
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className={prox.isInEntryZone ? 'text-[#10B981] font-semibold' : 'text-sky-300'}>
                      {isAr ? 'قرب الدخول' : 'Entry'} {prox.signedPct >= 0 ? '+' : ''}{prox.signedPct}%
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-slate-400">
                      {formatTime(r.updatedAt, lang)} ({elapsed.text})
                    </span>
                  </div>
                </div>
                <div className="text-end shrink-0">
                  <div className="text-lg font-bold font-mono tabular-nums text-white">
                    {ed.score}
                    <span className="text-xs text-slate-500 font-normal">/100</span>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400">
                    ${formatPrice(r.price)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px] border-y border-[#1E2D47] py-2.5">
                <div>
                  <div className="text-slate-500">BB %ile</div>
                  <div className="font-mono tabular-nums text-slate-100">
                    P{Math.round(ed.bbWidthPercentile)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Vol 20 / 50</div>
                  <div className="font-mono tabular-nums text-[#3B82F6]">
                    {ed.volumeRatio.toFixed(2)}x / {ed.volumeRatio50.toFixed(2)}x
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">
                    {isAr ? 'المقاومة' : 'Resistance'}
                  </div>
                  <div className="font-mono tabular-nums text-slate-100">
                    {formatPrice(ed.resistanceLevel)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">RSI</div>
                  <div className="font-mono tabular-nums text-slate-100">
                    {ed.rsi.toFixed(1)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">MACD Hist</div>
                  <div
                    className={`font-mono tabular-nums ${
                      ed.macdHistogram >= 0
                        ? 'text-[#10B981]'
                        : 'text-[#EF4444]'
                    }`}
                  >
                    {ed.macdHistogram.toFixed(4)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">ATR%</div>
                  <div className="font-mono tabular-nums text-slate-100">
                    {ed.atrPct.toFixed(2)}%
                  </div>
                </div>
              </div>

              <div className="text-xs space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">
                    {isAr ? 'حالة التأكيد:' : 'Confirmation:'}
                  </span>
                  <span className={statusColor}>
                    {isAr ? ed.confirmationStatusAr : ed.confirmationStatus}
                  </span>
                </div>
                {(isAr ? ed.mtfConflictDetailAr : ed.mtfConflictDetailEn) && (
                  <div className="text-[11px] text-[#EF4444]">
                    ⚠ {isAr ? ed.mtfConflictDetailAr : ed.mtfConflictDetailEn}
                  </div>
                )}
                <div className="text-slate-300 leading-relaxed">
                  {(isAr ? ed.reasonsAr : ed.reasonsEn).slice(0, 3).join(' · ')}
                </div>
                {(isAr ? ed.negativeFactorsAr : ed.negativeFactorsEn).length > 0 && (
                  <div className="text-[11px] text-[#EF4444]">
                    {(isAr ? ed.negativeFactorsAr : ed.negativeFactorsEn).join(' · ')}
                  </div>
                )}
              </div>

              <div className="mt-auto pt-2 flex items-center justify-end gap-2">
                {onInspectSignal && (
                  <button
                    type="button"
                    onClick={() => onInspectSignal(r.symbol)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#060A13] hover:bg-[#131E34] text-xs text-slate-200 border border-[#243757]"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#3B82F6]" />
                    <span>{isAr ? 'المستويات والتفاصيل' : 'Levels & Info'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenChart(r.symbol)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-xs text-slate-100 border border-[#283B5E]"
                >
                  <LineChart className="w-3.5 h-3.5 text-[#F0B90B]" />
                  <span>{isAr ? 'تحليل الشارت' : 'Analyze Chart'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
};
