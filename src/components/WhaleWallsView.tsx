import {
  ArrowDownRight,
  ArrowUpRight,
  Layers,
  LineChart,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { safeFetchJson } from '../engine/binanceClient.ts';
import type {
  Language,
  Timeframe,
  WhaleInspectionReport,
  WhaleOverviewItem,
} from '../engine/types.ts';
import { formatCompactUsd, formatPct, formatPrice } from '../utils/format.ts';

interface WhaleWallsViewProps {
  initialSymbol: string;
  availableSymbols: string[];
  lang: Language;
  onOpenChart: (symbol: string, tf?: Timeframe) => void;
  onOpenAnalyst: (symbol: string, tf?: Timeframe) => void;
}

const INSPECT_TFS: Timeframe[] = ['1m', '5m', '15m', '30m', '1h', '4h'];

export const WhaleWallsView: React.FC<WhaleWallsViewProps> = ({
  initialSymbol,
  availableSymbols,
  lang,
  onOpenChart,
  onOpenAnalyst,
}) => {
  const isAr = lang === 'ar';
  const [symbol, setSymbol] = useState<string>(initialSymbol || 'BTCUSDT');
  const [symbolInput, setSymbolInput] = useState<string>(initialSymbol || 'BTCUSDT');
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [report, setReport] = useState<WhaleInspectionReport | null>(null);
  const [overview, setOverview] = useState<WhaleOverviewItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadInspection = useCallback(
    async (targetSym: string, targetTf: Timeframe) => {
      const sym = targetSym.trim().toUpperCase();
      if (!sym) return;
      setLoading(true);
      setError(null);
      try {
        const [inspectRes, overviewRes] = await Promise.all([
          safeFetchJson<{ ok: boolean; report?: WhaleInspectionReport; error?: string }>(
            `/api/whales/inspect?symbol=${encodeURIComponent(sym)}&timeframe=${encodeURIComponent(targetTf)}`,
            undefined,
            10000
          ),
          safeFetchJson<{ ok: boolean; items?: WhaleOverviewItem[] }>(
            '/api/whales/overview',
            undefined,
            6000
          ),
        ]);

        if (inspectRes.ok && inspectRes.data?.report) {
          setReport(inspectRes.data.report);
        } else {
          setError(
            inspectRes.data?.error ||
              inspectRes.error ||
              (isAr ? 'تعذر جلب عمق السوق وبيانات CVD' : 'Failed to load depth & CVD')
          );
        }

        if (overviewRes.ok && Array.isArray(overviewRes.data?.items)) {
          setOverview(overviewRes.data.items);
        }
      } finally {
        setLoading(false);
      }
    },
    [isAr]
  );

  useEffect(() => {
    loadInspection(symbol, timeframe);
  }, [symbol, timeframe, loadInspection]);

  const formatSignedCompactUsd = (val: number) => {
    const abs = formatCompactUsd(Math.abs(val));
    return val > 0 ? `+${abs}` : val < 0 ? `-${abs}` : abs;
  };

  const handleSubmitSymbol = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = symbolInput.trim().toUpperCase();
    if (!clean) return;
    const normalized = clean.endsWith('USDT') ? clean : `${clean}USDT`;
    setSymbolInput(normalized);
    setSymbol(normalized);
  };

  const maxAbsBar = Math.max(
    1,
    ...(report?.cvd.bars.map((b) => Math.abs(b.deltaUsd)) || [1])
  );

  return (
    <div className="space-y-5">
      {/* Header Controls */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-white font-bold text-base">
            <Layers className="w-5 h-5 text-[#F0B90B] shrink-0" />
            <span>
              {isAr
                ? 'قيم الحيتان المستقلة: جدران السيولة وتدفق CVD المباشر'
                : 'Standalone Whale Values: L2 Order-Book Walls & Live CVD'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            {isAr
              ? 'قيم رقمية مستقلة مخصصة لقياس صافي السيولة التراكمية (CVD)، نسبة الشراء الفعلي، عدم توازن دفتر الأوامر (±2%)، وأكبر جدران البيع والشراء في Binance Spot.'
              : 'Dedicated standalone numerical telemetry for Cumulative Volume Delta (CVD), Taker Buy dominance, ±2% Order-Book imbalance, and top Spot liquidity walls.'}
          </p>
        </div>

        <form onSubmit={handleSubmitSymbol} className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
            <input
              type="text"
              list="whale-symbol-list"
              value={symbolInput}
              onChange={(e) => setSymbolInput(e.target.value.toUpperCase())}
              placeholder="BTCUSDT"
              className="w-36 sm:w-44 bg-[#060A13] border border-[#1B2942] rounded-lg ps-8 pe-3 py-1.5 text-xs font-mono text-white uppercase"
            />
            <datalist id="whale-symbol-list">
              {availableSymbols.slice(0, 100).map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>

          <div className="inline-flex rounded-lg bg-[#060A13] border border-[#1B2942] p-0.5 text-xs">
            {INSPECT_TFS.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`px-2 py-1 rounded font-mono transition-colors ${
                  timeframe === tf
                    ? 'bg-[#F0B90B] text-[#060A13] font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] border border-[#283B5E] text-xs font-semibold text-white whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#3B82F6] ${loading ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'فحص السيولة' : 'Inspect'}</span>
          </button>
        </form>
      </section>

      {error && (
        <div className="bg-[#1A1016] border border-[#EF4444]/40 rounded-xl p-4 text-xs text-[#EF4444]">
          {error}
        </div>
      )}

      {report && (
        <>
          {/* Spot Header Summary */}
          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span className="text-base font-bold text-white font-mono">
                {report.symbol}
              </span>
              <span className="font-mono tabular-nums text-sm font-bold text-slate-100">
                ${formatPrice(report.spotPrice)}
              </span>
              <span
                className={`font-mono tabular-nums font-bold ${
                  report.priceChangePercent >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {formatPct(report.priceChangePercent)}
              </span>
              <span className="text-slate-400 font-mono tabular-nums">
                {isAr ? 'حجم 24س:' : '24h Vol:'} {formatCompactUsd(report.quoteVolume)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold ${
                  report.cvd.bias === 'accumulation'
                    ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40'
                    : report.cvd.bias === 'distribution'
                      ? 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40'
                      : 'bg-[#162238] text-slate-300 border-[#283B5E]'
                }`}
              >
                {isAr ? report.cvd.biasLabelAr : report.cvd.biasLabelEn}
              </span>
              <button
                type="button"
                onClick={() => onOpenChart(report.symbol, report.timeframe)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#060A13] border border-[#1B2942] text-slate-200 hover:border-[#3B82F6]"
              >
                <LineChart className="w-3.5 h-3.5 text-[#3B82F6]" />
                <span>{isAr ? 'الشارت' : 'Chart'}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAnalyst(report.symbol, report.timeframe)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#060A13] border border-[#1B2942] text-slate-200 hover:border-[#F0B90B]/60"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#F0B90B]" />
                <span>{isAr ? 'المحلل' : 'Analyst'}</span>
              </button>
            </div>
          </section>

          {/* 6 Standalone Numerical Value Cards */}
          <section className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
              <div className="text-[11px] text-slate-400">
                {isAr ? `CVD (آخر 20 شمعة ${report.timeframe})` : `CVD (20 × ${report.timeframe})`}
              </div>
              <div
                className={`text-xl font-bold font-mono tabular-nums ${
                  report.cvd.cvd20Usd >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {formatSignedCompactUsd(report.cvd.cvd20Usd)}
              </div>
              <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                {isAr ? 'آخر 3 شموع:' : '3-Bar:'}{' '}
                {formatSignedCompactUsd(report.cvd.recentDeltaUsd)}
              </div>
            </div>

            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
              <div className="text-[11px] text-slate-400">
                {isAr ? `CVD (آخر 50 شمعة ${report.timeframe})` : `CVD (50 × ${report.timeframe})`}
              </div>
              <div
                className={`text-xl font-bold font-mono tabular-nums ${
                  report.cvd.cvd50Usd >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {formatSignedCompactUsd(report.cvd.cvd50Usd)}
              </div>
              <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                {isAr ? 'نقاط الزخم:' : 'Flow Score:'} {report.cvd.pressureScore}/100
              </div>
            </div>

            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
              <div className="text-[11px] text-slate-400">
                {isAr ? 'نسبة الشراء المباشر (Taker Buy)' : 'Taker Buy Dominance'}
              </div>
              <div
                className={`text-xl font-bold font-mono tabular-nums ${
                  report.cvd.takerBuyPct >= 54
                    ? 'text-[#10B981]'
                    : report.cvd.takerBuyPct <= 46
                      ? 'text-[#EF4444]'
                      : 'text-[#F0B90B]'
                }`}
              >
                {report.cvd.takerBuyPct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                {isAr ? 'البيع:' : 'Sell:'} {(100 - report.cvd.takerBuyPct).toFixed(1)}%
              </div>
            </div>

            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
              <div className="text-[11px] text-slate-400">
                {isAr ? 'توازن دفتر الأوامر (±2%)' : 'Book Imbalance (±2%)'}
              </div>
              <div
                className={`text-xl font-bold font-mono tabular-nums ${
                  report.orderBook.imbalancePct >= 10
                    ? 'text-[#10B981]'
                    : report.orderBook.imbalancePct <= -10
                      ? 'text-[#EF4444]'
                      : 'text-white'
                }`}
              >
                {report.orderBook.imbalancePct > 0 ? '+' : ''}
                {report.orderBook.imbalancePct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                {formatCompactUsd(report.orderBook.totalBidDepth2PctUsd)} /{' '}
                {formatCompactUsd(report.orderBook.totalAskDepth2PctUsd)}
              </div>
            </div>

            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
              <div className="text-[11px] text-[#10B981] font-medium flex items-center gap-1">
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'أقوى جدار شراء (Bid)' : 'Top Bid Wall'}</span>
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-white">
                {report.orderBook.strongestBidWall
                  ? `$${formatPrice(report.orderBook.strongestBidWall.price)}`
                  : '—'}
              </div>
              <div className="text-[10px] text-[#10B981] font-mono tabular-nums">
                {report.orderBook.strongestBidWall
                  ? `${formatCompactUsd(report.orderBook.strongestBidWall.usdValue)} (${report.orderBook.strongestBidWall.distancePct.toFixed(2)}%)`
                  : '—'}
              </div>
            </div>

            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
              <div className="text-[11px] text-[#EF4444] font-medium flex items-center gap-1">
                <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
                <span>{isAr ? 'أقوى جدار بيع (Ask)' : 'Top Ask Wall'}</span>
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-white">
                {report.orderBook.strongestAskWall
                  ? `$${formatPrice(report.orderBook.strongestAskWall.price)}`
                  : '—'}
              </div>
              <div className="text-[10px] text-[#EF4444] font-mono tabular-nums">
                {report.orderBook.strongestAskWall
                  ? `${formatCompactUsd(report.orderBook.strongestAskWall.usdValue)} (+${report.orderBook.strongestAskWall.distancePct.toFixed(2)}%)`
                  : '—'}
              </div>
            </div>
          </section>

          {/* 12-Bar CVD Trajectory */}
          {report.cvd.bars.length > 0 && (
            <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <h3 className="font-bold text-white">
                  {isAr
                    ? `تدفق صافي الدلتا لكل شمعة (آخر 12 شمعة · ${report.timeframe})`
                    : `Per-Candle Net Volume Delta (Last 12 × ${report.timeframe})`}
                </h3>
                <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                  {isAr ? report.orderBook.wallBiasLabelAr : report.orderBook.wallBiasLabelEn}
                </span>
              </div>
              <div className="grid grid-cols-12 gap-1.5 items-end h-28 pt-2">
                {report.cvd.bars.map((b) => {
                  const pctHeight = Math.max(12, Math.round((Math.abs(b.deltaUsd) / maxAbsBar) * 100));
                  const positive = b.deltaUsd >= 0;
                  return (
                    <div
                      key={b.openTime}
                      className="flex flex-col items-center justify-end h-full gap-1"
                      title={`${formatSignedCompactUsd(b.deltaUsd)} · Buy ${b.takerBuyPct}%`}
                    >
                      <span className="text-[9px] font-mono tabular-nums text-slate-400 truncate max-w-full">
                        {formatSignedCompactUsd(b.deltaUsd)}
                      </span>
                      <div
                        className={`w-full rounded-t ${
                          positive ? 'bg-[#10B981]' : 'bg-[#EF4444]'
                        }`}
                        style={{ height: `${pctHeight * 0.72}%` }}
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Top 5 Bid Walls vs Top 5 Ask Walls */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[#1B2942] flex items-center justify-between text-xs">
                <span className="font-bold text-[#10B981]">
                  {isAr ? 'أقوى 5 جدران شراء (دعوم الحيتان)' : 'Top 5 Bid Liquidity Walls (Support)'}
                </span>
                <span className="font-mono tabular-nums text-slate-400">
                  {isAr ? 'عمق ±2%:' : '±2% Depth:'} {formatCompactUsd(report.orderBook.totalBidDepth2PctUsd)}
                </span>
              </div>
              <div className="divide-y divide-[#152036]">
                {report.orderBook.topBidWalls.map((w, idx) => (
                  <div
                    key={`bid-${w.price}-${idx}`}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-mono tabular-nums"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-slate-500">#{idx + 1}</span>
                      <span className="font-bold text-white">${formatPrice(w.price)}</span>
                      <span className="text-[#10B981] text-[11px]">
                        {w.distancePct.toFixed(2)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="w-20 h-1.5 bg-[#060A13] rounded-full overflow-hidden hidden sm:block">
                        <div
                          className="h-full bg-[#10B981]"
                          style={{ width: `${Math.min(100, Math.max(8, w.sharePct))}%` }}
                        />
                      </div>
                      <span className="font-bold text-[#10B981]">
                        {formatCompactUsd(w.usdValue)}
                      </span>
                      <span className="text-[11px] text-slate-400 w-10 text-end">
                        {w.sharePct.toFixed(0)}%
                      </span>
                    </div>
                  </div>
                ))}
                {report.orderBook.topBidWalls.length === 0 && (
                  <div className="p-6 text-center text-xs text-slate-500">
                    {isAr ? 'لا توجد جدران مرصودة' : 'No bid walls found'}
                  </div>
                )}
              </div>
            </div>

            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[#1B2942] flex items-center justify-between text-xs">
                <span className="font-bold text-[#EF4444]">
                  {isAr ? 'أقوى 5 جدران بيع (مقاومات الحيتان)' : 'Top 5 Ask Liquidity Walls (Resistance)'}
                </span>
                <span className="font-mono tabular-nums text-slate-400">
                  {isAr ? 'عمق ±2%:' : '±2% Depth:'} {formatCompactUsd(report.orderBook.totalAskDepth2PctUsd)}
                </span>
              </div>
              <div className="divide-y divide-[#152036]">
                {report.orderBook.topAskWalls.map((w, idx) => (
                  <div
                    key={`ask-${w.price}-${idx}`}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-mono tabular-nums"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-slate-500">#{idx + 1}</span>
                      <span className="font-bold text-white">${formatPrice(w.price)}</span>
                      <span className="text-[#EF4444] text-[11px]">
                        +{w.distancePct.toFixed(2)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="w-20 h-1.5 bg-[#060A13] rounded-full overflow-hidden hidden sm:block">
                        <div
                          className="h-full bg-[#EF4444]"
                          style={{ width: `${Math.min(100, Math.max(8, w.sharePct))}%` }}
                        />
                      </div>
                      <span className="font-bold text-[#EF4444]">
                        {formatCompactUsd(w.usdValue)}
                      </span>
                      <span className="text-[11px] text-slate-400 w-10 text-end">
                        {w.sharePct.toFixed(0)}%
                      </span>
                    </div>
                  </div>
                ))}
                {report.orderBook.topAskWalls.length === 0 && (
                  <div className="p-6 text-center text-xs text-slate-500">
                    {isAr ? 'لا توجد جدران مرصودة' : 'No ask walls found'}
                  </div>
                )}
              </div>
            </div>
          </section>
        </>
      )}

      {/* Market-Wide Standalone CVD Overview Table */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1B2942] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-white">
            {isAr
              ? 'ترتيب سيولة الحيتان و CVD عبر أزواج السوق المفحوصة (اضغط على أي عملة لفحص جدرانها)'
              : 'Market-Wide Standalone CVD & Order-Flow Ranking (Click any row to inspect L2 Walls)'}
          </span>
          <span className="font-mono tabular-nums text-slate-400">
            {overview.length} {isAr ? 'زوج' : 'pairs'}
          </span>
        </div>

        {overview.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            {isAr
              ? 'شغّل مسح السوق لعرض قيم CVD المستقلة لجميع العملات المفحوصة.'
              : 'Run a market scan to populate standalone CVD values across all scanned pairs.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#080D18] text-slate-400 border-b border-[#1B2942]">
                  <th className="py-2.5 px-4 text-start">{isAr ? 'الزوج' : 'Pair'}</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'السعر' : 'Price'}</th>
                  <th className="py-2.5 px-3 text-end">CVD 20</th>
                  <th className="py-2.5 px-3 text-end">CVD 50</th>
                  <th className="py-2.5 px-3 text-end">Taker Buy %</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'شراء الدفتر' : 'Book Buy %'}</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'السبريد' : 'Spread'}</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'زخم التدفق' : 'Flow Score'}</th>
                  <th className="py-2.5 px-4 text-start">{isAr ? 'اتجاه الحيتان' : 'Whale Bias'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#152036]">
                {overview.slice(0, 40).map((item) => (
                  <tr
                    key={item.symbol}
                    onClick={() => {
                      setSymbolInput(item.symbol);
                      setSymbol(item.symbol);
                    }}
                    className={`cursor-pointer transition-colors hover:bg-[#131E34] ${
                      item.symbol === symbol ? 'bg-[#121D33]' : ''
                    }`}
                  >
                    <td className="py-2.5 px-4 font-bold text-white">{item.symbol}</td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-200">
                      ${formatPrice(item.price)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-end font-mono tabular-nums font-bold ${
                        item.cvd20Usd >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                      }`}
                    >
                      {formatSignedCompactUsd(item.cvd20Usd)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-end font-mono tabular-nums ${
                        item.cvd50Usd >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                      }`}
                    >
                      {formatSignedCompactUsd(item.cvd50Usd)}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums text-white">
                      {item.takerBuyPct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-300">
                      {item.orderbookBuyPct !== null
                        ? `${item.orderbookBuyPct.toFixed(1)}%`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-400">
                      {item.spreadPct !== null ? `${item.spreadPct.toFixed(3)}%` : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums font-bold text-[#F0B90B]">
                      {item.pressureScore}/100
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`text-[11px] font-semibold ${
                          item.bias === 'accumulation'
                            ? 'text-[#10B981]'
                            : item.bias === 'distribution'
                              ? 'text-[#EF4444]'
                              : 'text-slate-400'
                        }`}
                      >
                        {isAr ? item.biasLabelAr : item.biasLabelEn}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
