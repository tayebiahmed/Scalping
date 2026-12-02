import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  HistogramSeries,
  LineSeries,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts';
import {
  Check,
  Copy,
  ExternalLink,
  Maximize2,
  RefreshCw,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchClosedKlinesClient,
  safeFetchJson,
} from '../engine/binanceClient.ts';
import {
  calcIndicators,
  calculateAtrSeries,
  calculateBollingerSeries,
  calculateMacdSeries,
  calculateVwapSeries,
  emaSeries,
  rsiSeries,
} from '../engine/indicators.ts';
import { evaluateEarlyDetection } from '../engine/strategies.ts';
import {
  ALL_TIMEFRAMES,
  type Candle,
  type Language,
  type Timeframe,
  type UnifiedScanResult,
} from '../engine/types.ts';
import { t } from '../i18n.ts';
import { formatCompactUsd, formatPct, formatPrice } from '../utils/format.ts';

import { buildCopyableSignalText, pctDiffLabel } from '../utils/signalCopy.ts';

interface CandlestickWorkspaceProps {
  symbol: string;
  initialTimeframe?: Timeframe;
  coinResult?: UnifiedScanResult;
  availableSymbols: string[];
  onSelectSymbol: (sym: string) => void;
  onInspectSignal?: (symbol: string) => void;
  lang: Language;
}

function getCandleSyncIntervalMs(tf: Timeframe): number {
  if (tf === '1m' || tf === '3m') return 15_000;
  if (tf === '5m' || tf === '15m') return 30_000;
  if (tf === '30m' || tf === '1h') return 45_000;
  return 90_000;
}

export const CandlestickWorkspace: React.FC<CandlestickWorkspaceProps> = ({
  symbol,
  initialTimeframe,
  coinResult,
  availableSymbols,
  onSelectSymbol,
  onInspectSignal,
  lang,
}) => {
  const dict = t(lang);
  const isAr = lang === 'ar';

  const [timeframe, setTimeframe] = useState<Timeframe>(initialTimeframe || '1h');
  const [autoSync, setAutoSync] = useState(true);
  const [lastCandleSyncAt, setLastCandleSyncAt] = useState<number | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (initialTimeframe) {
      setTimeframe(initialTimeframe);
    }
  }, [initialTimeframe, symbol]);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [layers, setLayers] = useState({
    ema9: true,
    ema21: true,
    ema50: true,
    ema200: false,
    bollinger: true,
    vwap: true,
    supportResistance: true,
    referenceLevels: true,
    volume: true,
    markers: true,
  });

  const mainContainerRef = useRef<HTMLDivElement>(null);
  const rsiContainerRef = useRef<HTMLDivElement>(null);
  const macdContainerRef = useRef<HTMLDivElement>(null);
  const mainChartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const livePriceLineRef = useRef<IPriceLine | null>(null);
  const livePriceRef = useRef<number | undefined>(coinResult?.price);
  livePriceRef.current = coinResult?.price;

  const fetchCandles = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await safeFetchJson<{ ok: boolean; candles: Candle[]; error?: string }>(
          `/api/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(timeframe)}&limit=260`,
          undefined,
          6000
        );

        if (res.ok && res.data && Array.isArray(res.data.candles) && res.data.candles.length > 0) {
          setCandles(res.data.candles);
          setLastCandleSyncAt(Date.now());
          return;
        }

        // Direct Binance REST fallback for static hosting / GitHub Pages
        const clientCandles = await fetchClosedKlinesClient(symbol, timeframe, 260);
        if (clientCandles.length > 0) {
          setCandles(clientCandles);
          setLastCandleSyncAt(Date.now());
        } else {
          throw new Error('No candle data returned from Binance');
        }
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : 'Failed to load candles');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [symbol, timeframe]
  );

  useEffect(() => {
    fetchCandles(false);
  }, [fetchCandles]);

  useEffect(() => {
    if (!autoSync) return;
    const ms = getCandleSyncIntervalMs(timeframe);
    const id = setInterval(() => {
      fetchCandles(true);
    }, ms);
    return () => clearInterval(id);
  }, [autoSync, timeframe, fetchCandles]);

  const computed = useMemo(() => {
    if (candles.length < 30) return null;
    const closes = candles.map((c) => c.c);
    const e9 = emaSeries(closes, 9);
    const e21 = emaSeries(closes, 21);
    const e50 = emaSeries(closes, 50);
    const e200 = closes.length >= 200 ? emaSeries(closes, 200) : [];
    const bb = calculateBollingerSeries(closes, 20, 2);
    const vwap = calculateVwapSeries(candles, 24);
    const rsi = rsiSeries(closes, 14);
    const macd = calculateMacdSeries(closes);
    const atr = calculateAtrSeries(candles, 14);
    const snap = calcIndicators(candles);

    // Compute historical signal markers on closed candles without look-ahead
    const markers: SeriesMarker<Time>[] = [];
    for (let i = 60; i < candles.length; i++) {
      const slice = candles.slice(0, i + 1);
      const ind = calcIndicators(slice);
      const ed = evaluateEarlyDetection(slice, timeframe, ind, timeframe, ind);
      const time = Math.floor(candles[i].openTime / 1000) as Time;
      if (ed.classification === 'Breakout Confirmed') {
        markers.push({
          time,
          position: 'belowBar',
          color: '#10B981',
          shape: 'arrowUp',
          text: 'BRK',
        });
      } else if (ed.classification === 'Failed Breakout') {
        markers.push({
          time,
          position: 'aboveBar',
          color: '#EF4444',
          shape: 'arrowDown',
          text: 'FAIL',
        });
      } else if (ed.classification === 'Near Breakout' && ed.score >= 70) {
        markers.push({
          time,
          position: 'belowBar',
          color: '#F0B90B',
          shape: 'circle',
          text: 'PRE',
        });
      }
    }

    return {
      e9,
      e21,
      e50,
      e200,
      bb,
      vwap,
      rsi,
      macd,
      atr,
      snap,
      markers,
    };
  }, [candles, timeframe]);

  useEffect(() => {
    if (
      !candles.length ||
      !computed ||
      !mainContainerRef.current ||
      !rsiContainerRef.current ||
      !macdContainerRef.current
    ) {
      return;
    }

    const baseOpts = {
      layout: {
        background: { type: ColorType.Solid, color: '#090F1C' },
        textColor: '#94A3B8',
      },
      grid: {
        vertLines: { color: '#141F35' },
        horzLines: { color: '#141F35' },
      },
      crosshair: {
        vertLine: { color: '#3B82F6', labelBackgroundColor: '#1E2D47' },
        horzLine: { color: '#3B82F6', labelBackgroundColor: '#1E2D47' },
      },
      timeScale: {
        borderColor: '#1E2D47',
        timeVisible: true,
      },
      rightPriceScale: {
        borderColor: '#1E2D47',
      },
    };

    const mainChart = createChart(mainContainerRef.current, {
      ...baseOpts,
      width: mainContainerRef.current.clientWidth,
      height: 410,
    });
    mainChartRef.current = mainChart;

    const rsiChart = createChart(rsiContainerRef.current, {
      ...baseOpts,
      width: rsiContainerRef.current.clientWidth,
      height: 140,
    });

    const macdChart = createChart(macdContainerRef.current, {
      ...baseOpts,
      width: macdContainerRef.current.clientWidth,
      height: 150,
    });

    const candleSeries = mainChart.addSeries(CandlestickSeries, {
      upColor: '#10B981',
      downColor: '#EF4444',
      borderUpColor: '#10B981',
      borderDownColor: '#EF4444',
      wickUpColor: '#10B981',
      wickDownColor: '#EF4444',
    });
    candleSeriesRef.current = candleSeries;

    const toTime = (c: Candle) => Math.floor(c.openTime / 1000) as Time;

    candleSeries.setData(
      candles.map((c) => ({
        time: toTime(c),
        open: c.o,
        high: c.h,
        low: c.l,
        close: c.c,
      }))
    );

    if (livePriceRef.current && Number.isFinite(livePriceRef.current)) {
      livePriceLineRef.current = candleSeries.createPriceLine({
        price: livePriceRef.current,
        color: '#E2E8F0',
        lineWidth: 1,
        lineStyle: 3,
        axisLabelVisible: true,
        title: 'LIVE',
      });
    } else {
      livePriceLineRef.current = null;
    }

    if (layers.markers && computed.markers.length) {
      createSeriesMarkers(candleSeries, computed.markers);
    }

    if (layers.volume) {
      const volSeries = mainChart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: '',
      });
      volSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.8, bottom: 0 },
      });
      volSeries.setData(
        candles.map((c) => ({
          time: toTime(c),
          value: c.v,
          color:
            c.c >= c.o
              ? 'rgba(16, 185, 129, 0.35)'
              : 'rgba(239, 68, 68, 0.35)',
        }))
      );
    }

    const addLine = (
      values: number[],
      color: string,
      title: string,
      lineWidth: 1 | 2 = 1
    ) => {
      const s = mainChart.addSeries(LineSeries, {
        color,
        lineWidth,
        title,
        priceLineVisible: false,
      });
      s.setData(
        candles
          .map((c, idx) =>
            Number.isFinite(values[idx])
              ? { time: toTime(c), value: values[idx] }
              : null
          )
          .filter((x): x is { time: Time; value: number } => x !== null)
      );
    };

    if (layers.ema9) addLine(computed.e9, '#F0B90B', 'EMA9', 1);
    if (layers.ema21) addLine(computed.e21, '#3B82F6', 'EMA21', 1);
    if (layers.ema50) addLine(computed.e50, '#A855F7', 'EMA50', 2);
    if (layers.ema200 && computed.e200.length)
      addLine(computed.e200, '#E2E8F0', 'EMA200', 2);
    if (layers.vwap) addLine(computed.vwap, '#06B6D4', 'VWAP', 1);

    if (layers.bollinger) {
      addLine(
        computed.bb.map((b) => b.upper),
        'rgba(59, 130, 246, 0.65)',
        'BB Upper',
        1
      );
      addLine(
        computed.bb.map((b) => b.lower),
        'rgba(59, 130, 246, 0.65)',
        'BB Lower',
        1
      );
    }

    if (layers.supportResistance) {
      candleSeries.createPriceLine({
        price: computed.snap.resistance,
        color: '#EF4444',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: isAr ? 'مقاومة' : 'RES',
      });
      candleSeries.createPriceLine({
        price: computed.snap.support,
        color: '#10B981',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: isAr ? 'دعم' : 'SUP',
      });
    }

    if (layers.referenceLevels && coinResult?.referenceLevels) {
      const refs = coinResult.referenceLevels;
      candleSeries.createPriceLine({
        price: refs.entryPrice,
        color: '#F0B90B',
        lineWidth: 2,
        lineStyle: 0,
        axisLabelVisible: true,
        title: isAr ? 'دخول' : 'ENTRY',
      });
      candleSeries.createPriceLine({
        price: refs.stopLoss,
        color: '#EF4444',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: isAr ? 'ستوب' : 'SL',
      });
      candleSeries.createPriceLine({
        price: refs.tp1,
        color: '#10B981',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: 'TP1',
      });
      candleSeries.createPriceLine({
        price: refs.tp2,
        color: '#10B981',
        lineWidth: 1,
        lineStyle: 1,
        axisLabelVisible: true,
        title: 'TP2',
      });
      candleSeries.createPriceLine({
        price: refs.tp3,
        color: '#06B6D4',
        lineWidth: 1,
        lineStyle: 1,
        axisLabelVisible: true,
        title: 'TP3',
      });
    }

    // RSI Chart
    const rsiLine = rsiChart.addSeries(LineSeries, {
      color: '#F0B90B',
      lineWidth: 2,
      title: 'RSI(14)',
    });
    rsiLine.setData(
      candles
        .map((c, idx) =>
          Number.isFinite(computed.rsi[idx])
            ? { time: toTime(c), value: computed.rsi[idx] }
            : null
        )
        .filter((x): x is { time: Time; value: number } => x !== null)
    );
    rsiLine.createPriceLine({
      price: 70,
      color: 'rgba(239, 68, 68, 0.5)',
      lineWidth: 1,
      lineStyle: 2,
    });
    rsiLine.createPriceLine({
      price: 30,
      color: 'rgba(16, 185, 129, 0.5)',
      lineWidth: 1,
      lineStyle: 2,
    });

    // MACD Chart
    const macdHist = macdChart.addSeries(HistogramSeries, {
      title: 'MACD Hist',
    });
    macdHist.setData(
      candles.map((c, idx) => ({
        time: toTime(c),
        value: computed.macd[idx].histogram,
        color:
          computed.macd[idx].histogram >= 0
            ? 'rgba(16, 185, 129, 0.6)'
            : 'rgba(239, 68, 68, 0.6)',
      }))
    );
    const macdLineSeries = macdChart.addSeries(LineSeries, {
      color: '#3B82F6',
      lineWidth: 1,
      title: 'MACD',
    });
    macdLineSeries.setData(
      candles.map((c, idx) => ({
        time: toTime(c),
        value: computed.macd[idx].line,
      }))
    );
    const macdSigSeries = macdChart.addSeries(LineSeries, {
      color: '#F0B90B',
      lineWidth: 1,
      title: 'Signal',
    });
    macdSigSeries.setData(
      candles.map((c, idx) => ({
        time: toTime(c),
        value: computed.macd[idx].signal,
      }))
    );

    // Synchronize time scales
    let syncing = false;
    const syncRange = (source: IChartApi, targets: IChartApi[]) => {
      source.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (syncing || !range) return;
        syncing = true;
        for (const tChart of targets) {
          tChart.timeScale().setVisibleLogicalRange(range);
        }
        syncing = false;
      });
    };
    syncRange(mainChart, [rsiChart, macdChart]);
    syncRange(rsiChart, [mainChart, macdChart]);
    syncRange(macdChart, [mainChart, rsiChart]);

    mainChart.timeScale().fitContent();

    const handleResize = () => {
      if (mainContainerRef.current) {
        mainChart.applyOptions({ width: mainContainerRef.current.clientWidth });
      }
      if (rsiContainerRef.current) {
        rsiChart.applyOptions({ width: rsiContainerRef.current.clientWidth });
      }
      if (macdContainerRef.current) {
        macdChart.applyOptions({ width: macdContainerRef.current.clientWidth });
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      mainChart.remove();
      rsiChart.remove();
      macdChart.remove();
      mainChartRef.current = null;
      candleSeriesRef.current = null;
      livePriceLineRef.current = null;
    };
  }, [candles, computed, layers, isAr, coinResult?.referenceLevels]);

  // Smooth O(1) live price line sync without resetting chart zoom/pan
  useEffect(() => {
    const price = coinResult?.price;
    if (!price || !Number.isFinite(price)) return;
    if (livePriceLineRef.current) {
      livePriceLineRef.current.applyOptions({ price });
    } else if (candleSeriesRef.current) {
      livePriceLineRef.current = candleSeriesRef.current.createPriceLine({
        price,
        color: '#E2E8F0',
        lineWidth: 1,
        lineStyle: 3,
        axisLabelVisible: true,
        title: 'LIVE',
      });
    }
  }, [coinResult?.price]);

  const zoom = (factor: number) => {
    const chart = mainChartRef.current;
    if (!chart) return;
    const range = chart.timeScale().getVisibleLogicalRange();
    if (!range) return;
    const span = range.to - range.from;
    const center = (range.from + range.to) / 2;
    const newSpan = Math.max(20, Math.min(candles.length, span * factor));
    chart.timeScale().setVisibleLogicalRange({
      from: center - newSpan / 2,
      to: center + newSpan / 2,
    });
  };

  const resetZoom = () => {
    mainChartRef.current?.timeScale().fitContent();
  };

  const snap = computed?.snap;

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="bg-[#0D1424] border border-[#1E2D47] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={symbol}
            onChange={(e) => onSelectSymbol(e.target.value)}
            className="bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-2 text-sm font-bold text-white focus:outline-none focus:border-[#F0B90B]"
          >
            {(availableSymbols.length ? availableSymbols : [symbol]).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          {coinResult && (
            <div className="flex items-center gap-3 text-sm font-mono tabular-nums">
              <span className="text-white font-bold">
                ${formatPrice(coinResult.price)}
              </span>
              <span
                className={
                  coinResult.priceChangePercent >= 0
                    ? 'text-[#10B981]'
                    : 'text-[#EF4444]'
                }
              >
                {formatPct(coinResult.priceChangePercent)}
              </span>
              <span className="text-slate-400 text-xs">
                Vol: {formatCompactUsd(coinResult.quoteVolume)}
              </span>
              <a
                href={coinResult.binanceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-[#F0B90B] hover:underline inline-flex items-center gap-1"
              >
                <span>Binance</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      buildCopyableSignalText(coinResult, lang)
                    );
                    setCopiedKey('full');
                    setTimeout(() => setCopiedKey(null), 1400);
                  } catch {
                    // ignore
                  }
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#1E2D47] text-xs text-slate-300 hover:text-white"
              >
                {copiedKey === 'full' ? (
                  <Check className="w-3 h-3 text-[#10B981]" />
                ) : (
                  <Copy className="w-3 h-3 text-[#F0B90B]" />
                )}
                <span>{isAr ? 'نسخ' : 'Copy'}</span>
              </button>
              {onInspectSignal && (
                <button
                  type="button"
                  onClick={() => onInspectSignal(symbol)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#243757] bg-[#0D1628] text-xs text-slate-200 hover:text-white"
                >
                  <SlidersHorizontal className="w-3 h-3 text-[#3B82F6]" />
                  <span>{isAr ? 'حاسبة الدخول' : 'Inspector'}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Timeframe Buttons + Auto-Sync Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {ALL_TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`px-2.5 py-1 rounded text-xs font-mono transition-colors ${
                  timeframe === tf
                    ? 'bg-[#F0B90B] text-[#060A13] font-bold'
                    : 'bg-[#060A13] text-slate-400 hover:text-white border border-[#1E2D47]'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setAutoSync((v) => !v)}
            className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
              autoSync
                ? 'border-[#10B981]/50 text-[#10B981] bg-[#0A1D1B]'
                : 'border-[#1E2D47] text-slate-400 bg-[#060A13]'
            }`}
            title={
              lastCandleSyncAt
                ? new Date(lastCandleSyncAt).toLocaleTimeString()
                : undefined
            }
          >
            {isAr
              ? autoSync
                ? 'تحديث تلقائي: نشط'
                : 'تحديث تلقائي: متوقف'
              : autoSync
                ? 'Auto-Sync ON'
                : 'Auto-Sync OFF'}
          </button>

          <button
            type="button"
            onClick={() => fetchCandles(false)}
            className="p-1.5 rounded bg-[#060A13] border border-[#1E2D47] text-slate-300 hover:text-white"
            title={isAr ? 'تحديث الشموع الآن' : 'Refresh candles now'}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Indicator Layer Toggles + Zoom Controls */}
      <div className="bg-[#0D1424] border border-[#1E2D47] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              ['ema9', 'EMA 9'],
              ['ema21', 'EMA 21'],
              ['ema50', 'EMA 50'],
              ['ema200', 'EMA 200'],
              ['bollinger', 'Bollinger'],
              ['vwap', 'VWAP'],
              ['supportResistance', isAr ? 'الدعم والمقاومة' : 'S/R Lines'],
              ['referenceLevels', isAr ? 'الدخول / الستوب / الأهداف' : 'Entry / SL / TP1-3'],
              ['volume', isAr ? 'الحجم' : 'Volume'],
              ['markers', isAr ? 'علامات الإشارات' : 'Signal Markers'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() =>
                setLayers((prev) => ({ ...prev, [key]: !prev[key] }))
              }
              className={`px-2.5 py-1 rounded border text-xs transition-colors ${
                layers[key]
                  ? 'bg-[#162238] border-[#3B82F6]/60 text-white'
                  : 'bg-[#060A13] border-[#1E2D47] text-slate-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => zoom(0.7)}
            className="p-1.5 rounded bg-[#060A13] border border-[#1E2D47] text-slate-300 hover:text-white"
            title="Zoom In"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => zoom(1.4)}
            className="p-1.5 rounded bg-[#060A13] border border-[#1E2D47] text-slate-300 hover:text-white"
            title="Zoom Out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={resetZoom}
            className="p-1.5 rounded bg-[#060A13] border border-[#1E2D47] text-slate-300 hover:text-white"
            title="Fit Content"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Chart + RSI + MACD */}
      <div className="bg-[#0D1424] border border-[#1E2D47] rounded-xl p-4 space-y-3">
        {loading && (
          <div className="text-xs text-[#F0B90B]">
            {isAr ? 'جارٍ تحميل الشموع المغلقة من Binance...' : 'Loading closed Binance candles...'}
          </div>
        )}
        {error && <div className="text-xs text-[#EF4444]">{error}</div>}

        {snap && (
          <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums text-slate-300 border-b border-[#1E2D47] pb-2">
            <span>RSI: {snap.rsi.toFixed(2)}</span>
            <span>ATR: {formatPrice(snap.atr)} ({snap.atrPct.toFixed(2)}%)</span>
            <span>Vol Ratio: {snap.volumeRatio20.toFixed(2)}x</span>
            <span>BB %ile: P{Math.round(snap.bollinger.widthPercentile)}</span>
            <span>VWAP: {formatPrice(snap.vwap)}</span>
            <span>SUP: {formatPrice(snap.support)}</span>
            <span>RES: {formatPrice(snap.resistance)}</span>
            {coinResult?.ignition && (
              <>
                <span className="text-[#10B981]">
                  Taker Buy: {coinResult.ignition.takerBuyPct.toFixed(1)}%
                </span>
                <span className="text-[#3B82F6]">
                  Trades: {coinResult.ignition.tradesSurgeRatio.toFixed(2)}x
                </span>
                {coinResult.ignition.spreadPct !== null && (
                  <span>Spread: {coinResult.ignition.spreadPct.toFixed(3)}%</span>
                )}
                <span className="text-[#F0B90B] font-semibold">
                  {isAr ? coinResult.ignition.stageAr : coinResult.ignition.stageEn} ({coinResult.ignition.alignedStrategiesCount}/8)
                </span>
              </>
            )}
          </div>
        )}

        {coinResult?.referenceLevels && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 divide-y sm:divide-y-0 sm:divide-x divide-[#172236] border border-[#172236] rounded-lg bg-[#060A13] overflow-hidden text-xs font-mono tabular-nums">
            {(
              [
                ['close', isAr ? 'سعر الإغلاق' : 'Close', coinResult.referenceLevels.closedCandlePrice, 'text-slate-100', ''],
                ['entry', isAr ? 'سعر الدخول' : 'Entry', coinResult.referenceLevels.entryPrice, 'text-[#F0B90B]', coinResult.ignition?.ladderLabelAr && isAr ? coinResult.ignition.ladderLabelAr : coinResult.ignition?.ladderLabelEn || ''],
                ['sl', isAr ? 'الستوب لوز' : 'Stop Loss', coinResult.referenceLevels.stopLoss, 'text-[#EF4444]', pctDiffLabel(coinResult.referenceLevels.stopLoss, coinResult.referenceLevels.entryPrice)],
                ['tp1', 'TP1', coinResult.referenceLevels.tp1, 'text-[#10B981]', pctDiffLabel(coinResult.referenceLevels.tp1, coinResult.referenceLevels.entryPrice)],
                ['tp2', 'TP2', coinResult.referenceLevels.tp2, 'text-[#10B981]', pctDiffLabel(coinResult.referenceLevels.tp2, coinResult.referenceLevels.entryPrice)],
                ['tp3', 'TP3', coinResult.referenceLevels.tp3, 'text-[#06B6D4]', pctDiffLabel(coinResult.referenceLevels.tp3, coinResult.referenceLevels.entryPrice)],
              ] as const
            ).map(([k, lbl, val, color, sub]) => (
              <button
                key={k}
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(formatPrice(val));
                    setCopiedKey(k);
                    setTimeout(() => setCopiedKey(null), 1300);
                  } catch {
                    // ignore
                  }
                }}
                className="text-start px-3 py-2 hover:bg-[#0D1628] transition-colors"
                title={isAr ? 'انقر لنسخ السعر' : 'Click to copy price'}
              >
                <div className="flex items-center justify-between text-[10px] text-slate-400 font-sans">
                  <span>{lbl}</span>
                  {copiedKey === k ? (
                    <Check className="w-3 h-3 text-[#10B981]" />
                  ) : (
                    sub && <span className="font-mono truncate max-w-[90px]">{sub}</span>
                  )}
                </div>
                <div className={`font-bold ${color} mt-0.5 truncate`}>
                  ${formatPrice(val)}
                </div>
              </button>
            ))}

            <div className="px-3 py-2">
              <div className="text-[10px] text-slate-400 font-sans">R:R</div>
              <div className="text-[#F0B90B] font-bold mt-0.5">
                {coinResult.referenceLevels.riskRewardRatio}:1
              </div>
            </div>
          </div>
        )}

        <div ref={mainContainerRef} className="w-full" />
        <div className="text-[11px] text-slate-400 font-medium pt-1">
          RSI (14)
        </div>
        <div ref={rsiContainerRef} className="w-full" />
        <div className="text-[11px] text-slate-400 font-medium pt-1">
          MACD (12, 26, 9)
        </div>
        <div ref={macdContainerRef} className="w-full" />
      </div>

      {/* Breakdown + MTF Matrix if coinResult exists */}
      {coinResult && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-[#0D1424] border border-[#1E2D47] rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-white">
              {isAr
                ? 'تفصيل التقييم الموحد والعوامل السلبية'
                : 'Unified Score Breakdown & Risk Penalties'}
            </h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="flex justify-between py-1 border-b border-[#1E2D47]">
                <span className="text-slate-400">
                  {isAr ? 'قوة الاستراتيجيات' : 'Strategy Strength'}
                </span>
                <span className="font-mono text-white">
                  {coinResult.scoreBreakdown.baseStrategyComponent}/45
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#1E2D47]">
                <span className="text-slate-400">
                  {isAr ? 'توافق الأطر الزمنية' : 'MTF Alignment'}
                </span>
                <span className="font-mono text-white">
                  {coinResult.scoreBreakdown.mtfComponent}/25
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#1E2D47]">
                <span className="text-slate-400">
                  {isAr ? 'الحجم والسيولة' : 'Volume & Liquidity'}
                </span>
                <span className="font-mono text-white">
                  {coinResult.scoreBreakdown.volumeMomentumComponent}/15
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-[#1E2D47]">
                <span className="text-slate-400">
                  {isAr ? 'بنية التذبذب' : 'Volatility Structure'}
                </span>
                <span className="font-mono text-white">
                  {coinResult.scoreBreakdown.volatilityComponent}/15
                </span>
              </div>
              <div className="flex justify-between py-1 col-span-2">
                <span className="text-[#EF4444]">
                  {isAr ? 'الخصومات المطبقة' : 'Risk Penalties Deducted'}
                </span>
                <span className="font-mono text-[#EF4444]">
                  -{coinResult.scoreBreakdown.penaltiesTotal}
                </span>
              </div>
            </div>

            {(isAr
              ? coinResult.negativeFactorsAr
              : coinResult.negativeFactorsEn
            ).length > 0 && (
              <div className="pt-2">
                <div className="text-xs font-semibold text-[#EF4444] mb-1">
                  {dict.negativeFactors}:
                </div>
                <ul className="space-y-1 text-xs text-slate-300">
                  {(isAr
                    ? coinResult.negativeFactorsAr
                    : coinResult.negativeFactorsEn
                  ).map((f, i) => (
                    <li key={i}>• {f}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="bg-[#0D1424] border border-[#1E2D47] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {isAr ? 'جدول توافق الأطر الزمنية' : 'Multi-Timeframe Matrix'}
              </h3>
              <span
                className={`text-xs font-medium ${
                  coinResult.mtf.aligned ? 'text-[#10B981]' : 'text-[#F0B90B]'
                }`}
              >
                {isAr
                  ? coinResult.mtf.conflictSummaryAr
                  : coinResult.mtf.conflictSummaryEn}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-slate-400 border-b border-[#1E2D47]">
                    <th className="py-2 text-start">TF</th>
                    <th className="py-2 text-start">
                      {isAr ? 'الاتجاه' : 'Trend'}
                    </th>
                    <th className="py-2 text-end">RSI</th>
                    <th className="py-2 text-center">EMA</th>
                    <th className="py-2 text-center">MACD</th>
                    <th className="py-2 text-center">VWAP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#152036]">
                  {coinResult.mtf.rows.map((row) => (
                    <tr key={row.timeframe}>
                      <td className="py-2 font-mono font-semibold text-white">
                        {row.timeframe}
                      </td>
                      <td
                        className={`py-2 ${
                          row.trend === 'bullish'
                            ? 'text-[#10B981]'
                            : row.trend === 'bearish'
                              ? 'text-[#EF4444]'
                              : 'text-slate-400'
                        }`}
                      >
                        {row.trend}
                      </td>
                      <td className="py-2 text-end font-mono tabular-nums text-slate-200">
                        {row.rsi.toFixed(1)}
                      </td>
                      <td className="py-2 text-center">
                        {row.emaAligned ? '✓' : '—'}
                      </td>
                      <td className="py-2 text-center">
                        {row.macdPositive ? '✓' : '—'}
                      </td>
                      <td className="py-2 text-center">
                        {row.aboveVwap ? '✓' : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
