import { Camera, Check, Clock, Copy, ExternalLink, LineChart, SlidersHorizontal, Sparkles, Star, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { getMemorySessionToken } from '../engine/platformClient.ts';
import { getEntryProximityInfo, getSetupGlowTier } from '../engine/scoring.ts';
import type { Language, StrategyId, UnifiedScanResult } from '../engine/types.ts';
import { t } from '../i18n.ts';
import { formatCompactUsd, formatPct, formatPrice, formatTime, getCandleRemainingInfo, getSignalElapsedInfo } from '../utils/format.ts';
import { buildCopyableSignalText, pctDiffLabel } from '../utils/signalCopy.ts';
import { SetupImportanceIcon } from './SetupImportanceIcon.tsx';
import { SignalLadderBar } from './SignalLadderBar.tsx';

interface CoinCardProps {
  coin: UnifiedScanResult;
  lang: Language;
  activeStrategy: StrategyId | 'all' | 'watchlist';
  isWatchlisted: boolean;
  onToggleWatchlist: (symbol: string) => void;
  onOpenChart: (symbol: string) => void;
  onInspectSignal: (symbol: string) => void;
  onOpenAnalyst?: (symbol: string) => void;
}

export const CoinCard: React.FC<CoinCardProps> = ({
  coin,
  lang,
  activeStrategy,
  isWatchlisted,
  onToggleWatchlist,
  onOpenChart,
  onInspectSignal,
  onOpenAnalyst,
}) => {
  const dict = t(lang);
  const ind = coin.primaryIndicators;
  const refs = coin.referenceLevels;
  const isAr = lang === 'ar';

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [tickFlash, setTickFlash] = useState<'up' | 'down' | null>(null);
  const prevPriceRef = useRef<number>(coin.price);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const prev = prevPriceRef.current;
    if (coin.price !== prev && prev > 0) {
      setTickFlash(coin.price > prev ? 'up' : 'down');
      prevPriceRef.current = coin.price;
      const timer = setTimeout(() => setTickFlash(null), 650);
      return () => clearTimeout(timer);
    }
    prevPriceRef.current = coin.price;
  }, [coin.price]);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1400);
    } catch {
      // Ignore clipboard failure
    }
  };

  const [snapshotOpen, setSnapshotOpen] = useState(false);
  const [snapshotBlobUrl, setSnapshotBlobUrl] = useState<string | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [snapshotError, setSnapshotError] = useState(false);

  useEffect(() => {
    if (!snapshotOpen) {
      setSnapshotBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setSnapshotError(false);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setSnapshotLoading(true);
    setSnapshotError(false);

    const token = getMemorySessionToken();
    const url = `/api/telegram/preview-card?symbol=${encodeURIComponent(coin.symbol)}&theme=emerald_gold&lang=${lang}`;

    fetch(url, {
      credentials: 'same-origin',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then((res) => {
        if (!res.ok) throw new Error('Snapshot unavailable');
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setSnapshotBlobUrl(createdUrl);
        setSnapshotLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setSnapshotError(true);
        setSnapshotLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [snapshotOpen, coin.symbol, lang]);

  const handleDownloadSnapshot = () => {
    setSnapshotOpen(true);
  };

  const activeEval =
    activeStrategy === 'explosion'
      ? coin.explosion
      : activeStrategy === 'preBreakout'
        ? coin.preBreakout
        : activeStrategy === 'momentum'
          ? coin.momentum
          : activeStrategy === 'scalping'
            ? coin.scalping
            : activeStrategy === 'breakout'
              ? coin.breakout
              : null;

  const activeTf =
    activeStrategy === 'scalpingExplosion'
      ? coin.scalpingExplosion?.timeframe || coin.scalping.timeframe
      : activeStrategy === 'earlyDetection'
        ? coin.earlyDetection.timeframe
        : activeEval
          ? activeEval.timeframe
          : coin.earlyDetection.timeframe;

  const metList =
    activeStrategy === 'scalpingExplosion'
      ? coin.scalpingExplosion?.metConditions || []
      : activeStrategy === 'earlyDetection'
        ? coin.earlyDetection.metConditions
        : activeEval
          ? activeEval.metConditions
          : coin.earlyDetection.metConditions;

  const unmetList =
    activeStrategy === 'scalpingExplosion'
      ? coin.scalpingExplosion?.unmetConditions || []
      : activeStrategy === 'earlyDetection'
        ? coin.earlyDetection.unmetConditions
        : activeEval
          ? activeEval.unmetConditions
          : coin.earlyDetection.unmetConditions;

  // Sparkline geometry
  const vals = coin.sparkline.length ? coin.sparkline : [coin.price];
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const range = maxVal - minVal || 1;
  const pts = vals
    .map(
      (v, i) =>
        `${((i / Math.max(1, vals.length - 1)) * 100).toFixed(1)},${(
          34 -
          ((v - minVal) / range) * 28
        ).toFixed(1)}`
    )
    .join(' ');
  const sparkColor =
    vals[vals.length - 1] >= vals[0] ? '#10B981' : '#EF4444';

  const scoreColor =
    coin.totalScore >= 80
      ? 'text-[#10B981]'
      : coin.totalScore >= 65
        ? 'text-[#F0B90B]'
        : 'text-slate-300';

  const riskColor =
    coin.riskLevel === 'low'
      ? 'text-[#10B981]'
      : coin.riskLevel === 'medium'
        ? 'text-[#F0B90B]'
        : 'text-[#EF4444]';

  const emaTrend =
    ind.ema9 > ind.ema21 && ind.ema21 > ind.ema50
      ? isAr
        ? 'صاعد'
        : 'Bullish'
      : ind.ema9 < ind.ema21 && ind.ema21 < ind.ema50
        ? isAr
          ? 'هابط'
          : 'Bearish'
        : isAr
          ? 'متداخل'
          : 'Mixed';

  const bbSpan = Math.max(1e-12, ind.bollinger.upper - ind.bollinger.lower);
  const bbPosPct = Number.isFinite(ind.bollinger.lower)
    ? Math.max(0, Math.min(100, ((ind.lastClose - ind.bollinger.lower) / bbSpan) * 100))
    : 50;

  const rsiColor =
    ind.rsi <= 30
      ? 'text-[#10B981]'
      : ind.rsi >= 72
        ? 'text-[#EF4444]'
        : 'text-[#F0B90B]';

  const ig = coin.ignition;
  const igStageColor =
    ig?.stage === 'ignition_entry'
      ? 'text-[#10B981]'
      : ig?.stage === 'pre_ignition'
        ? 'text-[#3B82F6]'
        : ig?.stage === 'late_chasing'
          ? 'text-[#EF4444]'
          : 'text-[#F0B90B]';

  const strategiesList = [
    { label: isAr ? 'سكالب انفجار' : 'ScalpExp', score: coin.scalpingExplosion?.score ?? 0 },
    { label: isAr ? 'سكالبينج' : 'Scalping', score: coin.scalping.score },
    { label: isAr ? 'قبل الاختراق' : 'Pre-Brk', score: coin.preBreakout.score },
    { label: isAr ? 'كشف مبكر' : 'Early', score: coin.earlyDetection.score },
    { label: isAr ? 'ارتداد' : 'Rebound', score: coin.explosion.score },
    { label: isAr ? 'الزخم' : 'Momentum', score: coin.momentum.score },
    { label: isAr ? 'الاختراق' : 'Breakout', score: coin.breakout.score },
    { label: 'MTF', score: coin.mtf.score },
  ];

  const priceFlashClass =
    tickFlash === 'up'
      ? 'text-[#10B981]'
      : tickFlash === 'down'
        ? 'text-[#EF4444]'
        : 'text-white';

  const relScore = coin.reliabilityScore ?? coin.totalScore;
  const glowTier = getSetupGlowTier(coin);
  const relColor =
    relScore >= 78
      ? 'text-[#10B981]'
      : relScore >= 65
        ? 'text-[#3B82F6]'
        : relScore >= 48
          ? 'text-[#F0B90B]'
          : 'text-[#EF4444]';

  return (
    <article
      className={`bg-gradient-to-b from-[#0D1628] to-[#080E1A] border rounded-2xl flex flex-col divide-y divide-[#182640]/80 shadow-lg shadow-black/25 transition-all duration-200 hover:-translate-y-0.5 ${
        glowTier === 'elite' && relScore >= 80
          ? 'pulse-winning-glow border-[#10B981]/50'
          : glowTier === 'elite'
            ? 'setup-glow-elite border-[#10B981]/40'
            : glowTier === 'verified'
              ? 'setup-glow-verified border-[#3B82F6]/35'
              : 'border-[#1B2942] hover:border-[#324B75]'
      }`}
    >
      {/* 1. Identity & Live Price Header */}
      <div className="p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
              <span className="font-mono tabular-nums text-[#F0B90B] font-bold">
                #{coin.rank}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono uppercase text-slate-300">{activeTf}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-semibold font-mono tabular-nums ${relColor}`}>
                {relScore}% {isAr ? 'اعتمادية' : 'Rel.'}
              </span>
              <span aria-hidden="true">·</span>
              <SetupImportanceIcon item={coin} lang={lang} size="xs" showLabel />
              <span aria-hidden="true">·</span>
              <span className={riskColor}>
                {isAr ? coin.riskLevelAr : coin.riskLevelEn}
              </span>
              {ig && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={`font-semibold ${igStageColor}`}>
                    {ig.alignedStrategiesCount}/8
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <SetupImportanceIcon item={coin} lang={lang} size="md" />
              <a
                href={coin.binanceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-lg font-extrabold tracking-wide text-white hover:text-[#F0B90B] transition-colors"
                title={dict.openBinance}
              >
                <span className="font-mono bg-[#131D31] px-2.5 py-1 rounded border border-[#233554] text-white shadow-xs inline-block">
                  {coin.symbol.replace(/USDT$/, '')}
                  <span className="text-[#F0B90B] text-xs font-semibold ms-1">/USDT</span>
                </span>
                <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
              </a>
            </div>
            {(() => {
              const candleRem = getCandleRemainingInfo(activeTf, nowMs, lang);
              const prox = getEntryProximityInfo(coin);
              const elapsed = getSignalElapsedInfo(coin.updatedAt, nowMs, lang);
              return (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums mt-1.5">
                  <span className="inline-flex items-center gap-1 text-[#F0B90B] font-semibold">
                    <Clock className="w-3 h-3" />
                    {candleRem.text} ({activeTf})
                  </span>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span className={prox.isInEntryZone ? 'text-[#10B981] font-semibold' : 'text-sky-300'}>
                    {isAr ? 'دخول' : 'Entry'} {prox.signedPct >= 0 ? '+' : ''}{prox.signedPct}%
                  </span>
                  <span className="text-slate-600" aria-hidden="true">·</span>
                  <span className="text-slate-400">{elapsed.text}</span>
                </div>
              );
            })()}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="text-end me-1">
              <div className={`text-xl font-bold font-mono tabular-nums leading-none ${scoreColor}`}>
                {coin.totalScore}
                <span className="text-xs text-slate-500 font-normal">/100</span>
              </div>
              <div className={`text-[10px] font-medium mt-1 ${relColor}`}>
                {isAr
                  ? coin.reliabilityLabelAr || coin.gradeAr
                  : coin.reliabilityLabelEn || coin.gradeEn}
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleCopy('full', buildCopyableSignalText(coin, lang))}
              title={isAr ? 'نسخ الإشارة كاملة' : 'Copy full signal setup'}
              className="p-2 rounded-lg border border-[#1B2942] text-slate-400 hover:text-[#F0B90B] hover:border-[#324B75] transition-colors"
            >
              {copiedKey === 'full' ? (
                <Check className="w-3.5 h-3.5 text-[#10B981]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadSnapshot}
              title={isAr ? 'لقطة شاشة لاطار الصفقة HD' : 'Download HD Signal Card PNG'}
              className="p-2 rounded-lg border border-[#1B2942] text-slate-400 hover:text-[#10B981] hover:border-[#324B75] transition-colors"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onToggleWatchlist(coin.symbol)}
              aria-label="Toggle watchlist"
              className={`p-2 rounded-lg border transition-colors ${
                isWatchlisted
                  ? 'border-[#F0B90B]/50 text-[#F0B90B] bg-[#F0B90B]/10'
                  : 'border-[#1B2942] text-slate-400 hover:text-white'
              }`}
            >
              <Star className="w-3.5 h-3.5" fill={isWatchlisted ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>

        {/* Live Price + Sparkline */}
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className={`text-2xl font-bold font-mono tabular-nums leading-none transition-colors duration-300 ${priceFlashClass}`}>
              ${formatPrice(coin.price)}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums mt-1.5">
              <span
                className={
                  coin.priceChangePercent >= 0
                    ? 'text-[#10B981] font-semibold'
                    : 'text-[#EF4444] font-semibold'
                }
              >
                {formatPct(coin.priceChangePercent)}
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-slate-400">{formatCompactUsd(coin.quoteVolume)}</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-slate-400">
                {isAr ? 'إغلاق:' : 'Close:'} ${formatPrice(refs.closedCandlePrice)}
              </span>
            </div>
          </div>

          <svg
            className="w-24 h-9 shrink-0"
            viewBox="0 0 100 38"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <polyline
              points={pts}
              fill="none"
              stroke={sparkColor}
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>
      </div>

      {/* 2. Live Entry / Stop Loss / TP1-TP3 Precision Matrix & Ladder Track */}
      <div className="px-4 sm:px-5 py-3.5 space-y-3 bg-[#070D19]/90">
        <SignalLadderBar
          progressPct={ig?.ladderProgressPct ?? 25}
          phase={ig?.ladderPhase}
          labelAr={ig?.ladderLabelAr}
          labelEn={ig?.ladderLabelEn}
          lang={lang}
          compact
        />

        <div className="grid grid-cols-2 divide-x divide-[#182640] border border-[#182640] rounded-xl overflow-hidden bg-[#0A1120] text-xs">
          <button
            type="button"
            onClick={() => handleCopy('entry', formatPrice(refs.entryPrice))}
            className="text-start px-2.5 py-2 hover:bg-[#0D172B] transition-colors"
            title={isAr ? 'نسخ سعر الدخول' : 'Copy Entry'}
          >
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span>{isAr ? 'سعر الدخول' : 'Entry Price'}</span>
              <span className="font-mono text-[#F0B90B]">R:R {refs.riskRewardRatio}:1</span>
            </div>
            <div className="font-mono tabular-nums font-bold text-white mt-0.5 flex items-center justify-between">
              <span>${formatPrice(refs.entryPrice)}</span>
              {copiedKey === 'entry' && <Check className="w-3 h-3 text-[#10B981]" />}
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleCopy('sl', formatPrice(refs.stopLoss))}
            className="text-start px-2.5 py-2 hover:bg-[#190D15] transition-colors"
            title={isAr ? 'نسخ الستوب لوز' : 'Copy Stop Loss'}
          >
            <div className="flex items-center justify-between text-[10px] text-[#FDA4AF]">
              <span>{isAr ? 'الستوب لوز' : 'Stop Loss'}</span>
              <span className="font-mono tabular-nums">
                {pctDiffLabel(refs.stopLoss, refs.entryPrice)}
              </span>
            </div>
            <div className="font-mono tabular-nums font-bold text-[#EF4444] mt-0.5 flex items-center justify-between">
              <span>${formatPrice(refs.stopLoss)}</span>
              {copiedKey === 'sl' && <Check className="w-3 h-3 text-[#10B981]" />}
            </div>
          </button>
        </div>

        <div className="grid grid-cols-3 divide-x divide-[#182640] border border-[#182640] rounded-xl overflow-hidden bg-[#0A1120] text-[11px] font-mono tabular-nums">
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
              onClick={() => handleCopy(k, formatPrice(val))}
              className="text-start px-2.5 py-1.5 hover:bg-[#0A1D1B]/60 transition-colors"
              title={`${lbl}: ${formatPrice(val)}`}
            >
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>{lbl}</span>
                <span>{pctDiffLabel(val, refs.entryPrice)}</span>
              </div>
              <div className={`font-bold ${color} mt-0.5 truncate flex items-center justify-between`}>
                <span className="truncate">${formatPrice(val)}</span>
                {copiedKey === k && <Check className="w-2.5 h-2.5 text-[#10B981] shrink-0" />}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* 3. Indicators, Bollinger & Order-Flow */}
      <div className="px-4 py-3 space-y-2.5 text-[11px]">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-slate-400">RSI (14)</span>
              <span className={`font-mono tabular-nums font-bold ${rsiColor}`}>
                {ind.rsi.toFixed(1)}
              </span>
            </div>
            <div className="h-1 bg-[#060A13] overflow-hidden">
              <div
                className={`h-full ${
                  ind.rsi <= 30
                    ? 'bg-[#10B981]'
                    : ind.rsi >= 72
                      ? 'bg-[#EF4444]'
                      : 'bg-[#F0B90B]'
                }`}
                style={{ width: `${Math.min(100, Math.max(4, ind.rsi))}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-slate-400">
                BB (P{Math.round(ind.bollinger.widthPercentile)})
              </span>
              <span className="font-mono tabular-nums text-[#3B82F6] font-semibold">
                {bbPosPct.toFixed(0)}%
              </span>
            </div>
            <div className="h-1 bg-[#060A13] overflow-hidden">
              <div
                className="h-full bg-[#3B82F6]"
                style={{ width: `${Math.max(4, bbPosPct)}%` }}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-5 gap-2 pt-0.5 font-mono tabular-nums">
          <div>
            <div className="text-slate-500 font-sans">Taker Buy</div>
            <div
              className={`font-semibold ${
                (ig?.takerBuyPct ?? 50) >= 54 ? 'text-[#10B981]' : 'text-slate-200'
              }`}
            >
              {(ig?.takerBuyPct ?? 50).toFixed(1)}%
            </div>
          </div>
          <div>
            <div className="text-slate-500 font-sans">Spread</div>
            <div className="text-slate-200">
              {ig?.spreadPct !== null && ig?.spreadPct !== undefined
                ? `${ig.spreadPct.toFixed(2)}%`
                : '—'}
            </div>
          </div>
          <div>
            <div className="text-slate-500 font-sans">MACD</div>
            <div
              className={
                ind.macd.histogram >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
              }
            >
              {ind.macd.histogram >= 0 ? '+' : ''}
              {ind.macd.histogram.toFixed(4)}
            </div>
          </div>
          <div>
            <div className="text-slate-500 font-sans">EMA</div>
            <div className="text-slate-200 font-sans truncate">{emaTrend}</div>
          </div>
          <div>
            <div className="text-slate-500 font-sans">Vol</div>
            <div className="text-[#3B82F6] font-bold">
              {ind.volumeRatio20.toFixed(2)}x
            </div>
          </div>
        </div>
      </div>

      {/* 4. All 8 Strategies Score Strip */}
      <div className="px-4 py-2.5 grid grid-cols-4 gap-x-2.5 gap-y-1.5 text-[10px]">
        {strategiesList.map((st) => (
          <div key={st.label} className="flex items-center justify-between">
            <span className="text-slate-400 truncate">{st.label}</span>
            <span
              className={`font-mono tabular-nums font-bold ms-1 ${
                st.score >= 60
                  ? 'text-[#10B981]'
                  : st.score >= 45
                    ? 'text-[#F0B90B]'
                    : 'text-slate-500'
              }`}
            >
              {st.score}
            </span>
          </div>
        ))}
      </div>

      {/* 5. Reasons & Quick Summary */}
      <div className="px-4 py-3 space-y-2 text-[11px]">
        <div className="text-slate-300 leading-relaxed line-clamp-2">
          <span className="text-slate-400 font-medium me-1">{dict.whyAppeared}:</span>
          {(isAr ? coin.appearanceReasonsAr : coin.appearanceReasonsEn)
            .slice(0, 3)
            .join(' · ') ||
            (isAr
              ? coin.earlyDetection.classificationAr
              : coin.earlyDetection.classification)}
        </div>
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="text-[#10B981] truncate">
            ✓ {metList[0] ? (isAr ? metList[0].labelAr : metList[0].labelEn) : '—'}
          </div>
          <div className="text-slate-500 truncate">
            · {unmetList[0] ? (isAr ? unmetList[0].labelAr : unmetList[0].labelEn) : '—'}
          </div>
        </div>
      </div>

      {/* 6. Footer Actions */}
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 mt-auto">
        {(() => {
          const elapsed = getSignalElapsedInfo(coin.updatedAt, nowMs, lang);
          const candleRem = getCandleRemainingInfo(activeTf, nowMs, lang);
          return (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono tabular-nums">
              <Clock className="w-3 h-3 text-slate-400 shrink-0" />
              <span className="text-slate-300">
                {formatTime(coin.updatedAt, lang)} ({elapsed.text})
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className={candleRem.closingSoon ? 'text-[#F0B90B] font-semibold' : 'text-[#10B981] font-semibold'}>
                {candleRem.text}
              </span>
            </div>
          );
        })()}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {onOpenAnalyst && (
            <button
              type="button"
              onClick={() => onOpenAnalyst(coin.symbol)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-white text-xs font-medium border border-[#283B5E] transition-colors whitespace-nowrap"
              title={isAr ? 'فتح في وضع المحلل' : 'Open in Analyst Mode'}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#F0B90B]" />
              <span>{isAr ? 'المحلل' : 'Analyst'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onInspectSignal(coin.symbol)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0D1628] hover:bg-[#16233D] text-slate-200 text-xs font-medium border border-[#243757] transition-colors whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#3B82F6]" />
            <span>{isAr ? 'التفاصيل' : 'Inspect'}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenChart(coin.symbol)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-white text-xs font-medium border border-[#283B5E] transition-colors whitespace-nowrap"
          >
            <LineChart className="w-3.5 h-3.5 text-[#F0B90B]" />
            <span>{isAr ? 'الشارت' : 'Chart'}</span>
          </button>
        </div>
      </div>

      {snapshotOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setSnapshotOpen(false)}
        >
          <div
            className="bg-[#0B1220] border border-[#1E2D47] rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl space-y-4 p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#1E2D47] pb-3">
              <div className="flex items-center gap-2 font-bold text-white text-sm">
                <Camera className="w-4 h-4 text-[#F0B90B]" />
                <span>{isAr ? `لقطة شاشة إشارة ${coin.symbol}` : `${coin.symbol} HD Signal Card Snapshot`}</span>
              </div>
              <button
                type="button"
                onClick={() => setSnapshotOpen(false)}
                className="p-1 rounded-lg border border-[#1E2D47] text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl overflow-hidden border border-[#1E2D47] bg-[#060A13] min-h-[180px] flex items-center justify-center">
              {snapshotLoading ? (
                <div className="p-8 text-xs text-slate-400">
                  {isAr ? 'جاري تجهيز بطاقة الإشارة...' : 'Rendering HD Signal Card...'}
                </div>
              ) : snapshotError || !snapshotBlobUrl ? (
                <div className="p-8 text-xs text-slate-400">
                  {isAr ? 'تعذر تحميل معاينة البطاقة حالياً.' : 'Signal card preview unavailable right now.'}
                </div>
              ) : (
                <img
                  src={snapshotBlobUrl}
                  alt={`${coin.symbol} Signal Card`}
                  className="w-full h-auto block"
                />
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#1E2D47]">
              <button
                type="button"
                disabled={!snapshotBlobUrl}
                onClick={() => {
                  if (!snapshotBlobUrl) return;
                  const a = document.createElement('a');
                  a.href = snapshotBlobUrl;
                  a.download = `${coin.symbol}_Signal_Card.png`;
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                }}
                className="px-4 py-2 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] disabled:opacity-50 text-[#060A13] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{isAr ? 'تحميل الصورة كـ PNG' : 'Download PNG'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
};
