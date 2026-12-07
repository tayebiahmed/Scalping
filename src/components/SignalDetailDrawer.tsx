import {
  BrainCircuit,
  Camera,
  Check,
  Copy,
  ExternalLink,
  LineChart,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import type { Language, UnifiedScanResult } from '../engine/types.ts';
import { getMemorySessionToken } from '../engine/platformClient.ts';
import { formatCompactUsd, formatPct, formatPrice, formatTime } from '../utils/format.ts';
import { buildCopyableSignalText, pctDiffLabel } from '../utils/signalCopy.ts';
import { SetupImportanceIcon } from './SetupImportanceIcon.tsx';
import { SignalLadderBar } from './SignalLadderBar.tsx';

interface SignalDetailDrawerProps {
  coin: UnifiedScanResult | null;
  lang: Language;
  isWatchlisted: boolean;
  onClose: () => void;
  onToggleWatchlist: (symbol: string) => void;
  onOpenChart: (symbol: string) => void;
  onOpenAnalyst?: (symbol: string) => void;
  onOpenQuantIntel?: (symbol: string) => void;
}

export const SignalDetailDrawer: React.FC<SignalDetailDrawerProps> = ({
  coin,
  lang,
  isWatchlisted,
  onClose,
  onToggleWatchlist,
  onOpenChart,
  onOpenAnalyst,
  onOpenQuantIntel,
}) => {
  const isAr = lang === 'ar';
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [simCapital, setSimCapital] = useState<number>(1000);
  const [simRiskPct, setSimRiskPct] = useState<number>(1);

  useEffect(() => {
    if (!coin) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [coin, onClose]);

  const copyValue = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadSnapshot = async () => {
    if (!coin) return;
    try {
      const url = `/api/telegram/preview-card?symbol=${encodeURIComponent(coin.symbol)}&theme=emerald_gold&lang=${lang}`;
      const token = getMemorySessionToken();
      const res = await fetch(url, {
        credentials: 'same-origin',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${coin.symbol}_Signal_Card.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch {
      // Ignore snapshot fetch/download error in restricted frame
    }
  };

  const sim = useMemo(() => {
    if (!coin) return null;
    const refs = coin.referenceLevels;
    const entry = refs.entryPrice;
    const sl = refs.stopLoss;
    const stopDistance = Math.max(1e-9, entry - sl);
    const maxRiskUsd = Math.max(1, (simCapital * simRiskPct) / 100);
    const coinQty = maxRiskUsd / stopDistance;
    const posUsdt = coinQty * entry;
    const feePct = 0.002; // 0.1% entry + 0.1% exit spot fee estimate
    const estPnl = (target: number) =>
      coinQty * (target - entry) - posUsdt * feePct;

    return {
      maxRiskUsd,
      posUsdt,
      coinQty,
      tp1Usd: estPnl(refs.tp1),
      tp2Usd: estPnl(refs.tp2),
      tp3Usd: estPnl(refs.tp3),
    };
  }, [coin, simCapital, simRiskPct]);

  if (!coin) return null;

  const refs = coin.referenceLevels;
  const ind = coin.primaryIndicators;
  const ig = coin.ignition;
  const liveDistPct = (target: number) => pctDiffLabel(target, coin.price);

  const levelRows = [
    {
      key: 'entry',
      label: isAr ? 'سعر الدخول المثالي' : 'Optimal Entry Price',
      price: refs.entryPrice,
      accent: 'text-[#F0B90B]',
      vsEntry: `${formatPrice(refs.watchZoneLow)} – ${formatPrice(refs.watchZoneHigh)}`,
    },
    {
      key: 'close',
      label: isAr ? 'آخر شمعة مغلقة' : 'Last Closed Candle',
      price: refs.closedCandlePrice,
      accent: 'text-slate-100',
      vsEntry: pctDiffLabel(refs.closedCandlePrice, refs.entryPrice),
    },
    {
      key: 'sl',
      label: isAr ? 'وقف الخسارة (إبطال)' : 'Stop Loss (Invalidation)',
      price: refs.stopLoss,
      accent: 'text-[#EF4444]',
      vsEntry: pctDiffLabel(refs.stopLoss, refs.entryPrice),
    },
    {
      key: 'tp1',
      label: isAr ? 'الهدف الأول TP1' : 'Target TP1',
      price: refs.tp1,
      accent: 'text-[#10B981]',
      vsEntry: pctDiffLabel(refs.tp1, refs.entryPrice),
    },
    {
      key: 'tp2',
      label: isAr ? 'الهدف الثاني TP2' : 'Target TP2',
      price: refs.tp2,
      accent: 'text-[#10B981]',
      vsEntry: pctDiffLabel(refs.tp2, refs.entryPrice),
    },
    {
      key: 'tp3',
      label: isAr ? 'الهدف الثالث TP3' : 'Target TP3',
      price: refs.tp3,
      accent: 'text-[#06B6D4]',
      vsEntry: pctDiffLabel(refs.tp3, refs.entryPrice),
    },
  ];

  return (
    <div
      className="signal-detail-overlay fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${coin.symbol} signal details`}
        onClick={(e) => e.stopPropagation()}
        className="signal-detail-panel w-full max-w-2xl h-full bg-[#090F1C] border-s border-[#1E2D47] overflow-y-auto flex flex-col divide-y divide-[#172236]"
      >
        {/* Top Sticky Inspector Header */}
        <div className="sticky top-0 z-10 bg-[#090F1C]/95 backdrop-blur px-5 py-4 flex items-center justify-between gap-3 border-b border-[#1E2D47]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
              <span className="font-mono tabular-nums font-bold text-[#F0B90B]">
                #{coin.rank}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono uppercase text-slate-300">
                {coin.scalpingExplosion?.timeframe || coin.earlyDetection.timeframe}
              </span>
              <span aria-hidden="true">·</span>
              <span>{isAr ? coin.riskLevelAr : coin.riskLevelEn}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#10B981] font-semibold">
                {ig ? `${ig.alignedStrategiesCount}/8` : '—'}
              </span>
              {coin.reliabilityScore !== undefined && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-semibold ${
                      coin.reliabilityScore >= 78
                        ? 'text-[#10B981]'
                        : coin.reliabilityScore >= 65
                          ? 'text-[#3B82F6]'
                          : 'text-slate-300'
                    }`}
                  >
                    <span className="font-mono tabular-nums">
                      {coin.reliabilityScore}%
                    </span>{' '}
                    {isAr ? coin.reliabilityLabelAr : coin.reliabilityLabelEn}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <SetupImportanceIcon item={coin} lang={lang} size="xs" showLabel />
            </div>
            <div className="flex items-baseline gap-2.5 mt-1 flex-wrap">
              <span className="self-center">
                <SetupImportanceIcon item={coin} lang={lang} size="md" />
              </span>
              <h2 className="text-xl font-bold text-white tracking-tight">
                {coin.symbol}
              </h2>
              <span className="text-xl font-bold font-mono tabular-nums text-white">
                ${formatPrice(coin.price)}
              </span>
              <span
                className={`text-xs font-mono tabular-nums font-semibold ${
                  coin.priceChangePercent >= 0
                    ? 'text-[#10B981]'
                    : 'text-[#EF4444]'
                }`}
              >
                {formatPct(coin.priceChangePercent)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => copyValue('full', buildCopyableSignalText(coin, lang))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#121D33] hover:bg-[#1B2B4B] border border-[#283B5E] text-xs font-medium text-white transition-colors"
            >
              {copiedField === 'full' ? (
                <Check className="w-3.5 h-3.5 text-[#10B981]" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#F0B90B]" />
              )}
              <span>
                {copiedField === 'full'
                  ? isAr
                    ? 'تم النسخ'
                    : 'Copied'
                  : isAr
                    ? 'نسخ الإشارة'
                    : 'Copy Signal'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDownloadSnapshot}
              title={isAr ? 'لقطة شاشة لاطار الصفقة HD' : 'Download HD Signal Card PNG'}
              className="p-2 rounded-lg bg-[#121D33] hover:bg-[#1B2B4B] border border-[#283B5E] text-slate-300 hover:text-[#10B981] transition-colors"
            >
              <Camera className="w-4 h-4 text-[#10B981]" />
            </button>

            <button
              type="button"
              onClick={() => onToggleWatchlist(coin.symbol)}
              className={`p-2 rounded-lg border transition-colors ${
                isWatchlisted
                  ? 'border-[#F0B90B]/50 text-[#F0B90B] bg-[#F0B90B]/10'
                  : 'border-[#1E2D47] text-slate-400 hover:text-white'
              }`}
              aria-label="Watchlist"
            >
              <Star
                className="w-4 h-4"
                fill={isWatchlisted ? 'currentColor' : 'none'}
              />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg border border-[#1E2D47] text-slate-400 hover:text-white transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Signal Ladder & Telemetry */}
        <div className="px-5 py-4 space-y-4">
          <SignalLadderBar
            progressPct={ig?.ladderProgressPct ?? 25}
            phase={ig?.ladderPhase}
            labelAr={ig?.ladderLabelAr}
            labelEn={ig?.ladderLabelEn}
            lang={lang}
          />

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 pt-1 text-[11px] font-mono tabular-nums">
            <div>
              <div className="text-slate-500">
                {isAr ? 'الاعتمادية' : 'Reliability'}
              </div>
              <div className="text-[#10B981] font-bold">
                {coin.reliabilityScore ?? coin.totalScore}% ({coin.totalScore})
              </div>
            </div>
            <div>
              <div className="text-slate-500">R:R</div>
              <div className="text-[#F0B90B] font-bold">
                {refs.riskRewardRatio}:1
              </div>
            </div>
            <div>
              <div className="text-slate-500">Taker Buy</div>
              <div className="text-[#10B981] font-bold">
                {(ig?.takerBuyPct ?? 50).toFixed(1)}%
              </div>
            </div>
            <div>
              <div className="text-slate-500">Trades</div>
              <div className="text-[#3B82F6] font-bold">
                {(ig?.tradesSurgeRatio ?? 1).toFixed(2)}x
              </div>
            </div>
            <div>
              <div className="text-slate-500">Spread</div>
              <div className="text-slate-200">
                {ig?.spreadPct !== null && ig?.spreadPct !== undefined
                  ? `${ig.spreadPct.toFixed(3)}%`
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">24h Vol</div>
              <div className="text-slate-200">
                {formatCompactUsd(coin.quoteVolume)}
              </div>
            </div>
          </div>
        </div>

        {/* Precision Levels Matrix (Click-to-Copy) */}
        <div className="px-5 py-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <h3 className="font-bold text-white">
              {isAr
                ? 'مستويات الدخول والأهداف الدقيقة (انقر لنسخ السعر)'
                : 'Precision Reference Matrix (Click Any Level to Copy)'}
            </h3>
            <span className="text-[11px] text-slate-400 font-mono tabular-nums">
              ATR: ${formatPrice(ind.atr)} ({ind.atrPct.toFixed(2)}%)
            </span>
          </div>

          <div className="border border-[#172236] rounded-lg divide-y divide-[#172236] bg-[#060A13]">
            {levelRows.map((row) => (
              <div
                key={row.key}
                className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[#0D1526] transition-colors"
              >
                <span className="text-slate-300 font-medium">{row.label}</span>
                <div className="flex items-center gap-4 font-mono tabular-nums">
                  <span className="text-[11px] text-slate-500 hidden sm:inline">
                    {isAr ? 'عن الحالي:' : 'vs Live:'} {liveDistPct(row.price)}
                  </span>
                  <span className="text-[11px] text-slate-400 w-24 text-end truncate">
                    {row.vsEntry}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyValue(row.key, formatPrice(row.price))}
                    className={`inline-flex items-center gap-1.5 font-bold ${row.accent} hover:underline min-w-[95px] justify-end`}
                    title={isAr ? 'نسخ السعر' : 'Copy price'}
                  >
                    <span>${formatPrice(row.price)}</span>
                    {copiedField === row.key ? (
                      <Check className="w-3 h-3 text-[#10B981]" />
                    ) : (
                      <Copy className="w-3 h-3 text-slate-500" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Position Sizing & Risk Simulator (Analytical Only) */}
        {sim && (
          <div className="px-5 py-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-white">
                {isAr
                  ? 'حاسبة محاكاة حجم المركز وإدارة المخاطر (تحليلية فقط)'
                  : 'Educational Position Size & Risk Simulator'}
              </h3>
              <span className="text-[11px] text-slate-500">
                {isAr ? 'شامل تقدير عمولة Spot 0.2%' : 'Includes 0.2% Spot fee estimate'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-400 block">
                  {isAr ? 'رأس المال الافتراضي (USDT)' : 'Simulated Capital (USDT)'}
                </span>
                <input
                  type="number"
                  min={10}
                  step={50}
                  value={simCapital}
                  onChange={(e) =>
                    setSimCapital(Math.max(10, Number(e.target.value) || 100))
                  }
                  className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-1.5 font-mono text-white"
                />
              </label>

              <div className="space-y-1">
                <span className="text-slate-400 block">
                  {isAr ? 'نسبة المخاطرة حتى الستوب' : 'Risk Per Trade (%)'}
                </span>
                <div className="flex items-center gap-1.5">
                  {[0.5, 1, 2, 3].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setSimRiskPct(r)}
                      className={`flex-1 py-1.5 rounded-lg font-mono text-xs border transition-colors ${
                        simRiskPct === r
                          ? 'bg-[#F0B90B] text-[#060A13] border-[#F0B90B] font-bold'
                          : 'bg-[#060A13] text-slate-300 border-[#1E2D47]'
                      }`}
                    >
                      {r}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1 font-mono tabular-nums text-xs border-t border-[#172236]">
              <div className="pt-2">
                <div className="text-[10px] text-slate-500">
                  {isAr ? 'أقصى مخاطرة' : 'Max Risk'}
                </div>
                <div className="text-[#EF4444] font-bold">
                  -${sim.maxRiskUsd.toFixed(2)}
                </div>
              </div>
              <div className="pt-2">
                <div className="text-[10px] text-slate-500">
                  {isAr ? 'قيمة المركز' : 'Position Size'}
                </div>
                <div className="text-white font-bold">
                  ${sim.posUsdt.toFixed(0)}
                </div>
              </div>
              <div className="pt-2">
                <div className="text-[10px] text-slate-500">
                  {isAr ? 'الكمية' : 'Qty'}
                </div>
                <div className="text-slate-200 truncate">
                  {sim.coinQty >= 100
                    ? sim.coinQty.toFixed(1)
                    : sim.coinQty.toFixed(4)}
                </div>
              </div>
              <div className="pt-2">
                <div className="text-[10px] text-slate-500">TP1 Est.</div>
                <div className="text-[#10B981] font-bold">
                  +${sim.tp1Usd.toFixed(2)}
                </div>
              </div>
              <div className="pt-2">
                <div className="text-[10px] text-slate-500">TP2 Est.</div>
                <div className="text-[#10B981] font-bold">
                  +${sim.tp2Usd.toFixed(2)}
                </div>
              </div>
              <div className="pt-2">
                <div className="text-[10px] text-slate-500">TP3 Est.</div>
                <div className="text-[#06B6D4] font-bold">
                  +${sim.tp3Usd.toFixed(2)}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* All 8 Strategies Confluence & Real Order-Flow Evidence */}
        <div className="px-5 py-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <h3 className="font-bold text-white">
              {isAr
                ? 'تصويت الاستراتيجيات الثماني قبل الدخول'
                : 'All 8 Strategy Engines Breakdown'}
            </h3>
            {ig?.bestBid && ig?.bestAsk && (
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                Bid ${formatPrice(ig.bestBid)} · Ask ${formatPrice(ig.bestAsk)}
              </span>
            )}
          </div>

          {ig?.strategyVotes && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {ig.strategyVotes.map((v) => (
                <div
                  key={v.id}
                  className="px-2.5 py-2 rounded-lg bg-[#060A13] border border-[#172236] flex items-center justify-between"
                >
                  <span className="text-slate-300 truncate">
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

          {(coin.pumpCandidate || coin.investmentOutlook) && (
            <div className="pt-2 border-t border-[#172236] grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {coin.pumpCandidate && (
                <div className="px-2.5 py-2 rounded-lg bg-[#060A13] border border-[#172236]">
                  <div className="text-[10px] text-slate-400">
                    {isAr ? 'بامب قريب' : 'Pre-Pump'}
                  </div>
                  <div className="font-mono tabular-nums font-bold text-[#F0B90B] mt-0.5">
                    {coin.pumpCandidate.score}/100
                  </div>
                </div>
              )}
              {coin.investmentOutlook &&
                (['1m', '2m', '1y'] as const).map((hid) => {
                  const h = coin.investmentOutlook!.horizons[hid];
                  return (
                    <div
                      key={hid}
                      className="px-2.5 py-2 rounded-lg bg-[#060A13] border border-[#172236]"
                    >
                      <div className="text-[10px] text-slate-400">
                        {hid === '1m'
                          ? isAr
                            ? 'استثمار شهر'
                            : '1M Horizon'
                          : hid === '2m'
                            ? isAr
                              ? 'استثمار شهرين'
                              : '2M Horizon'
                            : isAr
                              ? 'استثمار عام'
                              : '1Y Macro'}
                      </div>
                      <div className="font-mono tabular-nums font-bold text-[#10B981] mt-0.5">
                        {h.score}/100
                      </div>
                    </div>
                  );
                })}
            </div>
          )}

          {coin.preExplosion && (
            <div className="pt-3 border-t border-[#172236] space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-bold text-[#F0B90B]">
                  {isAr
                    ? `محرك ما قبل الانفجار (${coin.preExplosion.preExplosionScore}/100) · ${coin.preExplosion.lifecycle.stageAr}`
                    : `Pre-Explosion Engine (${coin.preExplosion.preExplosionScore}/100) · ${coin.preExplosion.lifecycle.stageEn}`}
                </h4>
                <span className="font-mono tabular-nums text-[11px] text-slate-400">
                  Res ${formatPrice(coin.preExplosion.lifecycle.nearestResistance)} (
                  {coin.preExplosion.lifecycle.distanceToBreakoutPct >= 0 ? '+' : ''}
                  {coin.preExplosion.lifecycle.distanceToBreakoutPct}%)
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums text-[11px]">
                <div className="px-2.5 py-2 rounded-lg bg-[#060A13] border border-[#172236]">
                  <div className="text-slate-400">{isAr ? 'التجميع' : 'Accum'}</div>
                  <div className="text-[#10B981] font-bold">
                    {coin.preExplosion.accumulation.accumulationScore}/100 ({coin.preExplosion.accumulation.regime})
                  </div>
                </div>
                <div className="px-2.5 py-2 rounded-lg bg-[#060A13] border border-[#172236]">
                  <div className="text-slate-400">{isAr ? 'ضغط BB/KC' : 'Squeeze'}</div>
                  <div className="text-[#38BDF8] font-bold">
                    BB {coin.preExplosion.squeeze.bbWidthPercentile.toFixed(0)}% ·{' '}
                    {coin.preExplosion.squeeze.isSqueezeOn ? 'ON' : 'OFF'}
                  </div>
                </div>
                <div className="px-2.5 py-2 rounded-lg bg-[#060A13] border border-[#172236]">
                  <div className="text-slate-400">{isAr ? 'تدفق CVD' : 'Order Flow'}</div>
                  <div className="text-white font-bold">
                    Buy {coin.preExplosion.orderFlow.takerBuyPct}% ·{' '}
                    {formatCompactUsd(coin.preExplosion.orderFlow.cvd20Usd)}
                  </div>
                </div>
                <div className="px-2.5 py-2 rounded-lg bg-[#060A13] border border-[#172236]">
                  <div className="text-slate-400">{isAr ? 'MTF مصفوفة' : 'MTF Matrix'}</div>
                  <div
                    className={`font-bold ${
                      coin.preExplosion.mtfMatrix.hasConflict
                        ? 'text-[#EF4444]'
                        : 'text-[#10B981]'
                    }`}
                  >
                    {coin.preExplosion.mtfMatrix.timingTf}/{coin.preExplosion.mtfMatrix.momentumTf}/{coin.preExplosion.mtfMatrix.macroTf}{' '}
                    ({coin.preExplosion.mtfMatrix.alignmentScore}%)
                  </div>
                </div>
              </div>

              {coin.preExplosion.divergence.labelsAr.length > 0 && (
                <div className="text-[11px] text-[#38BDF8]">
                  {(isAr
                    ? coin.preExplosion.divergence.labelsAr
                    : coin.preExplosion.divergence.labelsEn
                  ).join(' · ')}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
            <div>
              <div className="text-[#10B981] font-semibold mb-1">
                {isAr ? 'أدلة القوة المتحققة:' : 'Confirmed Signals:'}
              </div>
              <ul className="space-y-1 text-slate-300">
                {(ig
                  ? isAr
                    ? ig.reasonsAr
                    : ig.reasonsEn
                  : isAr
                    ? coin.appearanceReasonsAr
                    : coin.appearanceReasonsEn
                ).map((txt, idx) => (
                  <li key={idx}>✓ {txt}</li>
                ))}
              </ul>
            </div>

            <div>
              <div className="text-[#EF4444] font-semibold mb-1">
                {isAr ? 'تنبيهات المخاطر:' : 'Risk Warnings:'}
              </div>
              <ul className="space-y-1 text-slate-300">
                {(isAr ? coin.negativeFactorsAr : coin.negativeFactorsEn).length > 0 ? (
                  (isAr ? coin.negativeFactorsAr : coin.negativeFactorsEn).map(
                    (w, idx) => <li key={idx}>• {w}</li>
                  )
                ) : (
                  <li className="text-slate-500">
                    {isAr ? 'لا توجد تحذيرات إضافية' : 'No critical warnings'}
                  </li>
                )}
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom Sticky Actions */}
        <div className="mt-auto px-5 py-4 bg-[#060A13] flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] font-mono tabular-nums text-slate-500">
            {isAr ? 'تحديث:' : 'Updated:'} {formatTime(coin.updatedAt, lang)}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenQuantIntel && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenQuantIntel(coin.symbol);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#121D33] hover:bg-[#192844] text-emerald-300 border border-[#10B981]/40 text-xs font-semibold"
              >
                <BrainCircuit className="w-3.5 h-3.5 text-[#10B981]" />
                <span>{isAr ? 'الأسئلة الخمسة Quant' : '5Q Quant Intel'}</span>
              </button>
            )}
            {onOpenAnalyst && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAnalyst(coin.symbol);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-white border border-[#283B5E] text-xs font-semibold"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#F0B90B]" />
                <span>{isAr ? 'وضع المحلل' : 'Analyst'}</span>
              </button>
            )}
            <a
              href={coin.binanceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#1E2D47] text-xs font-medium text-slate-200 hover:text-white hover:border-[#334C75]"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#F0B90B]" />
              <span>{isAr ? 'فتح في Binance Spot' : 'Binance Spot'}</span>
            </a>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenChart(coin.symbol);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] text-[#060A13] text-xs font-bold"
            >
              <LineChart className="w-3.5 h-3.5" />
              <span>{isAr ? 'فتح الشارت الحي' : 'Open Live Chart'}</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
