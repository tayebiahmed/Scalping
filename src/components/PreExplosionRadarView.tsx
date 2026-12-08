import {
  Activity,
  BookOpen,
  Check,
  ExternalLink,
  Flame,
  LineChart,
  Play,
  Radar,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import type {
  BreakoutLifecycleStage,
  BtcRegimeSnapshot,
  Language,
  ScannerSettings,
  Timeframe,
  UnifiedScanResult,
} from '../engine/types.ts';
import { formatPct, formatPrice } from '../utils/format.ts';
import { BtcRegimeBanner } from './BtcRegimeBanner.tsx';

interface PreExplosionRadarViewProps {
  results: UnifiedScanResult[];
  settings: ScannerSettings;
  btcRegime?: BtcRegimeSnapshot | null;
  openPaperSymbols?: Set<string>;
  lang: Language;
  onUpdateSettings: (patch: Partial<ScannerSettings>) => Promise<void>;
  onRunScan: () => Promise<void>;
  onOpenChart: (symbol: string, tf?: Timeframe) => void;
  onInspectSignal: (symbol: string) => void;
  onOpenAnalyst: (symbol: string, tf?: Timeframe) => void;
  onOpenGuide: () => void;
  onPaperBuy?: (coin: UnifiedScanResult) => Promise<void> | void;
  readOnly?: boolean;
}

type SimpleFocusFilter = 'ALL' | 'IMMINENT' | 'ACCUMULATION' | 'BREAKOUT';

const PRIMARY_TFS: Timeframe[] = ['5m', '15m', '30m', '1h', '4h', '1d'];

/**
 * Deterministic readiness tier so coins genuinely poised to explode FIRST
 * always sit at the top of the radar, ahead of already-pumped, exhausted, or failed moves.
 */
function getExplosionReadinessTier(coin: UnifiedScanResult): number {
  const pe = coin.preExplosion;
  if (!pe) return 99;
  const stage = pe.lifecycle.stage;
  if (pe.squeeze.illiquidDeadMarket || pe.accumulation.regime === 'distribution') {
    return 8;
  }
  switch (stage) {
    case 'Pre-Breakout':
      return 1;
    case 'Building Momentum':
      return 2;
    case 'Compression':
      return 3;
    case 'Accumulation':
      return pe.accumulation.accumulationScore >= 55 ? 4 : 6;
    case 'Breakout Confirmation':
    case 'Retest':
      return 5;
    case 'Expansion':
      return 7;
    case 'Exhaustion':
    case 'Failed Breakout':
      return 9;
  }
}

function getSimpleStageInfo(
  stage: BreakoutLifecycleStage,
  isAr: boolean
): { label: string; style: string } {
  switch (stage) {
    case 'Pre-Breakout':
      return {
        label: isAr ? '🔥 على وشك الانفجار' : '🔥 About to Explode',
        style: 'bg-[#F0B90B]/15 text-[#F0B90B] border-[#F0B90B]/50',
      };
    case 'Building Momentum':
      return {
        label: isAr ? '🚀 زخم صاعد يتشكّل' : '🚀 Building Momentum',
        style: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/50',
      };
    case 'Compression':
      return {
        label: isAr ? '🧊 ضغط قبل الحركة' : '🧊 Tight Squeeze',
        style: 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/40',
      };
    case 'Accumulation':
      return {
        label: isAr ? '🟢 تجميع هادئ' : '🟢 Accumulation',
        style: 'bg-[#818CF8]/15 text-[#A5B4FC] border-[#818CF8]/40',
      };
    case 'Breakout Confirmation':
      return {
        label: isAr ? '⚡ اختراق مؤكد الآن' : '⚡ Breakout Confirmed',
        style: 'bg-[#10B981]/20 text-[#34D399] border-[#10B981]/60',
      };
    case 'Retest':
      return {
        label: isAr ? '🎯 إعادة اختبار الدعم' : '🎯 Clean Retest',
        style: 'bg-[#06B6D4]/15 text-[#22D3EE] border-[#06B6D4]/40',
      };
    case 'Expansion':
      return {
        label: isAr ? '📈 انطلقت بالفعل' : '📈 Already Moving',
        style: 'bg-[#3B82F6]/15 text-[#60A5FA] border-[#3B82F6]/40',
      };
    case 'Exhaustion':
      return {
        label: isAr ? '⏳ متضخمة - انتظر' : '⏳ Overextended',
        style: 'bg-[#F97316]/15 text-[#FB923C] border-[#F97316]/40',
      };
    case 'Failed Breakout':
      return {
        label: isAr ? '⚠️ كسر كاذب - تجنّب' : '⚠️ Bull Trap - Skip',
        style: 'bg-[#EF4444]/15 text-[#F87171] border-[#EF4444]/40',
      };
  }
}

function getSimpleReasonText(coin: UnifiedScanResult, isAr: boolean): string {
  const pe = coin.preExplosion;
  if (!pe) return '';

  if (pe.lifecycle.stage === 'Failed Breakout' || pe.liquiditySweep.falseBreakoutTrap) {
    return isAr
      ? 'كسر المقاومة ثم عاد للداخل — مخاطرة فخ صعود'
      : 'Rejected back inside resistance — false breakout risk';
  }
  if (pe.accumulation.regime === 'distribution') {
    return isAr
      ? `ضغط بيعي / تصريف (شراء ${pe.orderFlow.takerBuyPct.toFixed(0)}%)`
      : `Sell-side distribution (${pe.orderFlow.takerBuyPct.toFixed(0)}% buy)`;
  }
  if (pe.squeeze.illiquidDeadMarket) {
    return isAr ? 'سيولة ضعيفة أو تذبذب راكد' : 'Low liquidity / flat range';
  }

  const parts: string[] = [];
  if (pe.lifecycle.distanceToBreakoutPct >= -0.2 && pe.lifecycle.distanceToBreakoutPct <= 3.0) {
    parts.push(
      isAr
        ? `تبعد +${Math.max(0, pe.lifecycle.distanceToBreakoutPct).toFixed(1)}% عن الاختراق`
        : `${Math.max(0, pe.lifecycle.distanceToBreakoutPct).toFixed(1)}% below breakout`
    );
  }
  if (pe.orderFlow.takerBuyPct >= 54) {
    parts.push(
      isAr
        ? `شراء قوي ${pe.orderFlow.takerBuyPct.toFixed(0)}%`
        : `Strong buying ${pe.orderFlow.takerBuyPct.toFixed(0)}%`
    );
  }
  if (pe.squeeze.isSqueezeOn) {
    parts.push(isAr ? 'ضغط سعري جاهز للانفجار' : 'Active volatility squeeze');
  } else if (pe.accumulation.higherLowsCount >= 2) {
    parts.push(isAr ? 'قيعان صاعدة متماسكة' : 'Higher lows forming');
  }

  if (!parts.length) {
    return isAr ? pe.lifecycle.transitionReasonAr : pe.lifecycle.transitionReasonEn;
  }
  return parts.slice(0, 2).join(isAr ? ' · ' : ' · ');
}

export const PreExplosionRadarView: React.FC<PreExplosionRadarViewProps> = ({
  results,
  settings,
  btcRegime,
  openPaperSymbols,
  lang,
  onUpdateSettings,
  onRunScan,
  onOpenChart,
  onInspectSignal,
  onOpenAnalyst,
  onOpenGuide,
  onPaperBuy,
  readOnly = false,
}) => {
  const isAr = lang === 'ar';
  const [focusFilter, setFocusFilter] = useState<SimpleFocusFilter>('ALL');
  const [search, setSearch] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [buyingSymbol, setBuyingSymbol] = useState<string | null>(null);

  const primaryTf = settings?.primaryTimeframe || settings?.timeframes?.earlyDetection || '1h';

  const counts = useMemo(() => {
    const valid = results.filter((r) => Boolean(r.preExplosion));
    return {
      imminent: valid.filter(
        (r) =>
          (r.preExplosion!.lifecycle.stage === 'Pre-Breakout' ||
            r.preExplosion!.lifecycle.stage === 'Building Momentum') &&
          r.preExplosion!.accumulation.regime !== 'distribution' &&
          !r.preExplosion!.squeeze.illiquidDeadMarket
      ).length,
      accumulation: valid.filter(
        (r) =>
          (r.preExplosion!.lifecycle.stage === 'Compression' ||
            r.preExplosion!.lifecycle.stage === 'Accumulation') &&
          r.preExplosion!.accumulation.regime !== 'distribution' &&
          !r.preExplosion!.squeeze.illiquidDeadMarket
      ).length,
      breakout: valid.filter(
        (r) =>
          r.preExplosion!.lifecycle.stage === 'Breakout Confirmation' ||
          r.preExplosion!.lifecycle.stage === 'Retest'
      ).length,
    };
  }, [results]);

  const rankedTop20 = useMemo(() => {
    const q = search.trim().toUpperCase();
    const list = results.filter((r) => {
      const pe = r.preExplosion;
      if (!pe) return false;
      if (q && !r.symbol.includes(q)) return false;

      if (focusFilter === 'IMMINENT') {
        return (
          (pe.lifecycle.stage === 'Pre-Breakout' ||
            pe.lifecycle.stage === 'Building Momentum') &&
          pe.accumulation.regime !== 'distribution' &&
          !pe.squeeze.illiquidDeadMarket
        );
      }
      if (focusFilter === 'ACCUMULATION') {
        return (
          (pe.lifecycle.stage === 'Compression' ||
            pe.lifecycle.stage === 'Accumulation') &&
          pe.accumulation.regime !== 'distribution' &&
          !pe.squeeze.illiquidDeadMarket
        );
      }
      if (focusFilter === 'BREAKOUT') {
        return (
          pe.lifecycle.stage === 'Breakout Confirmation' ||
          pe.lifecycle.stage === 'Retest'
        );
      }
      return true;
    });

    // Always place coins ready to explode FIRST (Imminent -> Squeeze/Accumulation -> Breakout Now -> Exhausted/Traps)
    list.sort((a, b) => {
      const tierDiff = getExplosionReadinessTier(a) - getExplosionReadinessTier(b);
      if (tierDiff !== 0) return tierDiff;

      const pa = a.preExplosion!;
      const pb = b.preExplosion!;
      const priDiff = pb.earlyOpportunityPriorityScore - pa.earlyOpportunityPriorityScore;
      if (priDiff !== 0) return priDiff;

      const scoreDiff = pb.preExplosionScore - pa.preExplosionScore;
      if (scoreDiff !== 0) return scoreDiff;

      const relDiff = (b.reliabilityScore ?? 0) - (a.reliabilityScore ?? 0);
      if (relDiff !== 0) return relDiff;

      return b.quoteVolume - a.quoteVolume;
    });

    return list.slice(0, 20);
  }, [results, search, focusFilter]);

  return (
    <div className="space-y-4">
      <BtcRegimeBanner
        btcRegime={btcRegime}
        enabled={settings.btcGuardEnabled !== false}
        lang={lang}
        onToggleEnabled={readOnly ? undefined : (next) => onUpdateSettings({ btcGuardEnabled: next })}
      />

      {/* Simplified Header */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Radar className="w-5 h-5 text-[#F0B90B] shrink-0" />
              <h2 className="text-lg font-bold text-white">
                {isAr ? 'رادار العملات الأقرب للانفجار' : 'Pre-Explosion Radar · Imminent First'}
              </h2>
            </div>
            <p className="text-xs text-slate-400">
              {isAr
                ? 'مرتب تلقائياً بحيث تظهر العملات الجاهزة للانفجار في الأعلى أولاً، بدون تعقيد.'
                : 'Automatically sorted with coins poised to explode next at the very top.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-xs">
              <span className="text-slate-400">{isAr ? 'الإطار:' : 'TF:'}</span>
              {readOnly ? (
                <span className="text-[#F0B90B] font-mono font-bold">
                  {primaryTf.toUpperCase()}
                </span>
              ) : (
                <select
                  value={primaryTf}
                  onChange={(e) =>
                    onUpdateSettings({ primaryTimeframe: e.target.value as Timeframe })
                  }
                  className="bg-transparent text-[#F0B90B] font-mono font-bold outline-hidden"
                >
                  {PRIMARY_TFS.map((tf) => (
                    <option key={tf} value={tf} className="bg-[#0B1220] text-white">
                      {tf.toUpperCase()}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenGuide}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/40 text-xs font-bold text-[#10B981] whitespace-nowrap transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{isAr ? 'شرح اختيار الفرص الناجحة' : 'How to Pick Winning Setups'}</span>
            </button>

            {!readOnly && (
              <button
                type="button"
                onClick={onRunScan}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] text-xs font-bold text-[#060A13] whitespace-nowrap transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{isAr ? 'تحديث' : 'Rescan'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Simple Filter Row + Search + Optional Advanced Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setFocusFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors whitespace-nowrap ${
                focusFilter === 'ALL'
                  ? 'bg-[#F0B90B] text-[#060A13] border-[#F0B90B]'
                  : 'bg-[#060A13] text-slate-300 border-[#1E2D47] hover:text-white'
              }`}
            >
              {isAr ? 'الكل (الأقرب أولاً)' : 'All (Imminent First)'}
            </button>

            <button
              type="button"
              onClick={() => setFocusFilter('IMMINENT')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold transition-colors whitespace-nowrap ${
                focusFilter === 'IMMINENT'
                  ? 'bg-[#F0B90B] text-[#060A13] border-[#F0B90B]'
                  : 'bg-[#060A13] text-slate-300 border-[#1E2D47] hover:text-white'
              }`}
            >
              <Flame className="w-3.5 h-3.5 text-[#F0B90B]" />
              <span>
                {isAr ? `ستنفجر قريباً (${counts.imminent})` : `About to Explode (${counts.imminent})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setFocusFilter('ACCUMULATION')}
              className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors whitespace-nowrap ${
                focusFilter === 'ACCUMULATION'
                  ? 'bg-[#F0B90B] text-[#060A13] border-[#F0B90B]'
                  : 'bg-[#060A13] text-slate-300 border-[#1E2D47] hover:text-white'
              }`}
            >
              {isAr ? `تجميع وضغط (${counts.accumulation})` : `Squeeze & Accum (${counts.accumulation})`}
            </button>

            <button
              type="button"
              onClick={() => setFocusFilter('BREAKOUT')}
              className={`px-3 py-1.5 rounded-lg border font-semibold transition-colors whitespace-nowrap ${
                focusFilter === 'BREAKOUT'
                  ? 'bg-[#F0B90B] text-[#060A13] border-[#F0B90B]'
                  : 'bg-[#060A13] text-slate-300 border-[#1E2D47] hover:text-white'
              }`}
            >
              {isAr ? `بدأ الاختراق (${counts.breakout})` : `Breakout Now (${counts.breakout})`}
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isAr ? 'بحث رمز (BTC)...' : 'Search pair...'}
              className="w-36 bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-white font-mono uppercase"
            />
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-colors whitespace-nowrap ${
                showAdvanced
                  ? 'bg-[#121D33] border-[#3B82F6] text-[#3B82F6]'
                  : 'bg-[#060A13] border-[#1E2D47] text-slate-400 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{isAr ? (showAdvanced ? 'إخفاء التفاصيل' : 'عرض الأرقام') : showAdvanced ? 'Simple View' : 'Show Metrics'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Simplified Radar List */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl overflow-hidden">
        {rankedTop20.length === 0 ? (
          <div className="p-10 text-center space-y-2 text-xs text-slate-400">
            <Activity className="w-8 h-8 text-slate-600 mx-auto" />
            <div>
              {results.length === 0
                ? readOnly
                  ? isAr
                    ? 'جاري مزامنة نتائج الرادار الحية من الخادم.'
                    : 'Syncing live radar setups from the server.'
                  : isAr
                    ? 'اضغط «تحديث» أو «فحص الآن» لاكتشاف العملات الأقرب للانفجار.'
                    : 'Click Rescan to find pairs closest to breakout expansion.'
                : isAr
                  ? 'لا توجد عملات في هذا القسم حالياً — جرّب اختيار «الكل».'
                  : 'No coins match this filter — try "All".'}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[#152036]">
            {rankedTop20.map((coin, index) => {
              const pe = coin.preExplosion!;
              const lc = pe.lifecycle;
              const refs = coin.referenceLevels;
              const rel = coin.reliabilityScore ?? pe.preExplosionScore;
              const stageInfo = getSimpleStageInfo(lc.stage, isAr);
              const reasonText = getSimpleReasonText(coin, isAr);
              const isTop3Ready = index < 3 && getExplosionReadinessTier(coin) <= 3;

              return (
                <div
                  key={coin.symbol}
                  onClick={() => onInspectSignal(coin.symbol)}
                  className={`p-4 hover:bg-[#101A2E] transition-colors cursor-pointer flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                    isTop3Ready ? 'bg-[#F0B90B]/[0.03]' : ''
                  }`}
                >
                  {/* 1. Coin + Rank + Stage Badge + Simple Reason */}
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`font-mono text-xs font-bold px-2 py-0.5 rounded ${
                          isTop3Ready
                            ? 'bg-[#F0B90B] text-[#060A13]'
                            : 'bg-[#162238] text-slate-300'
                        }`}
                      >
                        #{index + 1}
                      </span>
                      <span className="font-bold text-base text-white font-mono">
                        {coin.symbol}
                      </span>
                      <span className="font-mono text-sm text-slate-200 tabular-nums">
                        ${formatPrice(coin.price)}
                      </span>
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          coin.priceChangePercent >= 0
                            ? 'text-[#10B981]'
                            : 'text-[#EF4444]'
                        }`}
                      >
                        {formatPct(coin.priceChangePercent)}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded border text-[11px] font-bold whitespace-nowrap ${stageInfo.style}`}
                      >
                        {stageInfo.label}
                      </span>
                    </div>

                    <p className="text-xs text-slate-300">{reasonText}</p>

                    {showAdvanced && (
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-mono text-slate-400">
                        <span>Vol 20/50: {pe.accumulation.volumeRatio20}x / {pe.accumulation.volumeRatio50}x</span>
                        <span>Taker Buy: {pe.orderFlow.takerBuyPct}%</span>
                        <span>BB%: {pe.squeeze.bbWidthPercentile.toFixed(0)}%</span>
                        <span>RSI: {coin.primaryIndicators.rsi.toFixed(1)}</span>
                        <span>MTF: {pe.mtfMatrix.alignmentScore}%</span>
                      </div>
                    )}
                  </div>

                  {/* 2. Score + Clear Key Price Levels */}
                  <div className="grid grid-cols-3 sm:flex sm:items-center gap-3 sm:gap-5 text-xs shrink-0">
                    <div className="bg-[#060A13] border border-[#1B2942] rounded-lg px-3 py-2 text-center">
                      <div className="text-[10px] text-slate-400">
                        {isAr ? 'قوة الفرصة' : 'Score'}
                      </div>
                      <div className="font-mono font-bold text-sm text-[#F0B90B] tabular-nums">
                        {pe.preExplosionScore}/100
                      </div>
                      <div className="text-[10px] font-mono text-[#10B981]">
                        {isAr ? `ثقة ${rel}%` : `Rel ${rel}%`}
                      </div>
                    </div>

                    <div className="bg-[#060A13] border border-[#1B2942] rounded-lg px-3 py-2">
                      <div className="text-[10px] text-slate-400">
                        {isAr ? 'مقاومة الاختراق' : 'Breakout Level'}
                      </div>
                      <div className="font-mono font-bold text-white tabular-nums">
                        ${formatPrice(lc.nearestResistance)}
                      </div>
                      <div className="text-[10px] font-mono text-[#38BDF8]">
                        {isAr ? 'المسافة:' : 'Dist:'}{' '}
                        {lc.distanceToBreakoutPct >= 0 ? '+' : ''}
                        {lc.distanceToBreakoutPct}%
                      </div>
                    </div>

                    <div className="bg-[#060A13] border border-[#1B2942] rounded-lg px-3 py-2">
                      <div className="text-[10px] text-slate-400">
                        {isAr ? 'الهدف / الإبطال' : 'TP1 / Stop'}
                      </div>
                      <div className="font-mono font-bold text-[#10B981] tabular-nums">
                        TP: ${formatPrice(refs.tp1)}
                      </div>
                      <div className="text-[10px] font-mono text-[#EF4444] tabular-nums">
                        SL: ${formatPrice(lc.invalidationLevel)}
                      </div>
                    </div>
                  </div>

                  {/* 3. Simple Clear Action Buttons */}
                  <div
                    className="flex flex-wrap items-center gap-2 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!readOnly && onPaperBuy && (
                      openPaperSymbols?.has(coin.symbol) ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#10B981]/15 border border-[#10B981]/40 text-xs font-bold text-[#10B981] whitespace-nowrap">
                          <Check className="w-3.5 h-3.5" />
                          <span>{isAr ? 'في المحفظة' : 'In Paper'}</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={buyingSymbol === coin.symbol}
                          onClick={async () => {
                            setBuyingSymbol(coin.symbol);
                            try {
                              await onPaperBuy(coin);
                            } finally {
                              setBuyingSymbol(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/40 text-xs font-bold text-[#10B981] whitespace-nowrap transition-colors"
                        >
                          <Play className="w-3 h-3" />
                          <span>{isAr ? 'محاكاة شراء' : 'Paper Buy'}</span>
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenChart(coin.symbol, primaryTf)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] border border-[#283B5E] text-xs font-semibold text-white whitespace-nowrap"
                    >
                      <LineChart className="w-3.5 h-3.5 text-[#38BDF8]" />
                      <span>{isAr ? 'الشارت' : 'Chart'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenAnalyst(coin.symbol, primaryTf)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] border border-[#283B5E] text-xs font-semibold text-[#F0B90B] whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{isAr ? 'خطة الدخول' : 'Plan'}</span>
                    </button>

                    <a
                      href={coin.binanceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#243757] text-xs text-slate-300 hover:text-[#F0B90B]"
                      title="Binance Spot"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
