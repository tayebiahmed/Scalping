import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Clock,
  ExternalLink,
  Globe,
  LogOut,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { platformApi } from '../../engine/platformClient.ts';
import type {
  MemberMarketDTO,
  MemberPageCardFieldId,
  MemberPageConfig,
  MemberPageSectionId,
  MemberSignalDTO,
  PlatformUser,
  SignalLifecycleStatus,
} from '../../engine/platformTypes.ts';
import type { Language } from '../../i18n.ts';
import { formatCompactUsd, formatDateTime, formatPct, formatPrice } from '../../utils/format.ts';

interface MemberPortalViewProps {
  lang: Language;
  onToggleLang: () => void;
  user: PlatformUser;
  onLogout: () => void;
  onNavigate?: (path: string) => void;
  selectedSignalId?: string | null;
  previewConfig?: MemberPageConfig | null;
  previewViewport?: 'desktop' | 'mobile';
}

function formatStatusLabel(status: SignalLifecycleStatus, isAr: boolean): { label: string; tone: string } {
  const map: Record<SignalLifecycleStatus, { ar: string; en: string; tone: string }> = {
    detected: { ar: 'مكتشفة', en: 'Detected', tone: 'text-slate-300' },
    review: { ar: 'قيد المراجعة', en: 'In Review', tone: 'text-amber-300' },
    published: { ar: 'منشورة', en: 'Published', tone: 'text-emerald-400' },
    active: { ar: 'نشطة الآن', en: 'Active', tone: 'text-emerald-400' },
    weakened: { ar: 'ضعف الزخم', en: 'Weakened', tone: 'text-amber-400' },
    expired: { ar: 'منتهية', en: 'Expired', tone: 'text-slate-400' },
    invalidated: { ar: 'ملغاة فنياً', en: 'Invalidated', tone: 'text-rose-400' },
    archived: { ar: 'مؤرشفة', en: 'Archived', tone: 'text-slate-500' },
  };
  const found = map[status] || map.published;
  return { label: isAr ? found.ar : found.en, tone: found.tone };
}

function MiniSparklineSvg({ data, accent }: { data: number[]; accent: string }) {
  if (!data || data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const w = 120;
  const h = 34;
  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((v - min) / span) * (h - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const up = data[data.length - 1] >= data[0];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-9 overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={up ? accent : '#f87171'}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

const PREVIEW_SAMPLE_SIGNALS: MemberSignalDTO[] = [
  {
    id: 'preview-sol',
    symbol: 'SOLUSDT',
    baseAsset: 'SOL',
    strategyId: 'preBreakout',
    strategyLabelAr: 'ما قبل الاختراق والضغط',
    strategyLabelEn: 'Pre-Breakout Compression',
    timeframe: '1h',
    detectedAt: Date.now() - 1800_000,
    publishedAt: Date.now() - 1500_000,
    updatedAt: Date.now(),
    status: 'active',
    score: 86,
    entryPrice: 184.5,
    currentPrice: 186.2,
    priceChangePercent: 3.85,
    isDemo: false,
    showFullDetails: true,
    binanceUrl: 'https://www.binance.com/en/trade/SOL_USDT?type=spot',
    snapshot: {
      schemaVersion: 1,
      rsi: 58.4,
      macdHistogram: 0.42,
      volumeRatio20: 2.15,
      entryPrice: 184.5,
      stopLoss: 179.8,
      tp1: 189.2,
      tp2: 194.5,
      tp3: 201.0,
      riskRewardRatio: 2.4,
      reasonsAr: ['تضييق تذبذب بولينجر', 'تدفق شراء صافي أعلى من المتوسط'],
      reasonsEn: ['Bollinger squeeze compression', 'Net taker buy above average'],
      sparkline: [179, 180.2, 181, 180.5, 182.1, 183.4, 184.5, 185.1, 186.2],
    },
  },
  {
    id: 'preview-sui',
    symbol: 'SUIUSDT',
    baseAsset: 'SUI',
    strategyId: 'breakout',
    strategyLabelAr: 'اختراق مع حجم تداول',
    strategyLabelEn: 'Confirmed Breakout',
    timeframe: '15m',
    detectedAt: Date.now() - 3600_000,
    publishedAt: Date.now() - 3200_000,
    updatedAt: Date.now(),
    status: 'published',
    score: 81,
    entryPrice: 3.12,
    currentPrice: 3.18,
    priceChangePercent: 5.12,
    isDemo: false,
    showFullDetails: true,
    binanceUrl: 'https://www.binance.com/en/trade/SUI_USDT?type=spot',
    snapshot: {
      schemaVersion: 1,
      rsi: 62.1,
      macdHistogram: 0.015,
      volumeRatio20: 2.45,
      entryPrice: 3.12,
      stopLoss: 3.01,
      tp1: 3.24,
      tp2: 3.35,
      tp3: 3.48,
      riskRewardRatio: 2.1,
      reasonsAr: ['اختراق مقاومة أفقية مع سيولة مرتفعة'],
      reasonsEn: ['Horizontal resistance breakout with strong volume'],
      sparkline: [2.98, 3.0, 3.04, 3.08, 3.11, 3.12, 3.15, 3.18],
    },
  },
];

export const MemberPortalView: React.FC<MemberPortalViewProps> = ({
  lang,
  onToggleLang,
  user,
  onLogout,
  onNavigate,
  selectedSignalId,
  previewConfig = null,
  previewViewport = 'desktop',
}) => {
  const isAr = lang === 'ar';
  const isPreview = Boolean(previewConfig);

  const [config, setConfig] = useState<MemberPageConfig | null>(previewConfig);
  const [strategies, setStrategies] = useState<
    Array<{ strategyKey: string; nameAr: string; nameEn: string; isEnabled: boolean }>
  >([]);
  const [markets, setMarkets] = useState<MemberMarketDTO[]>([]);
  const [signals, setSignals] = useState<MemberSignalDTO[]>([]);
  const [isDemo, setIsDemo] = useState(user.role === 'demo');
  const [demoBanner, setDemoBanner] = useState<{
    bannerTextAr: string;
    bannerTextEn: string;
  } | null>(null);
  const [streamConnected, setStreamConnected] = useState(false);
  const [loading, setLoading] = useState(!isPreview);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [strategyFilter, setStrategyFilter] = useState('');
  const [tfFilter, setTfFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState<'score_desc' | 'newest' | 'symbol_asc'>('score_desc');
  const [localDetailSignal, setLocalDetailSignal] = useState<MemberSignalDTO | null>(null);

  // Live ticks state map (updates prices cleanly without resetting scroll/layout)
  const [liveTicks, setLiveTicks] = useState<
    Record<string, { currentPrice: number; priceChangePercent?: number | null; updatedAt: number }>
  >({});

  useEffect(() => {
    if (previewConfig) {
      setConfig(previewConfig);
      setSortBy(previewConfig.filters.defaultSort || previewConfig.cards.defaultSort || 'score_desc');
    }
  }, [previewConfig]);

  const loadMemberData = useCallback(async () => {
    if (isPreview) return;
    setLoading(true);
    setError(null);
    try {
      const [cfgRes, mktRes, sigRes] = await Promise.all([
        platformApi.getMemberConfig(),
        platformApi.getMemberMarkets(),
        platformApi.getMemberSignals({ includePast: true, limit: 150 }),
      ]);
      if (!cfgRes.ok || !cfgRes.data?.config) {
        setError(cfgRes.error || (isAr ? 'تعذر تحميل إعدادات الصفحة' : 'Failed to load portal config'));
        return;
      }
      setConfig(cfgRes.data.config);
      setStrategies(cfgRes.data.strategies || []);
      setIsDemo(Boolean(cfgRes.data.isDemo));
      setDemoBanner(cfgRes.data.demoBanner || null);
      setSortBy(
        cfgRes.data.config.filters.defaultSort ||
          cfgRes.data.config.cards.defaultSort ||
          'score_desc'
      );

      if (mktRes.ok && mktRes.data) {
        setMarkets(mktRes.data.markets || []);
      }
      if (sigRes.ok && sigRes.data) {
        setSignals(sigRes.data.signals || []);
      }
    } finally {
      setLoading(false);
    }
  }, [isAr, isPreview]);

  useEffect(() => {
    loadMemberData();
  }, [loadMemberData]);

  // Poll the member feed while SSE is disconnected so the page still refreshes
  // on hosts or networks that do not keep EventSource connections open.
  const refreshMemberFeed = useCallback(async () => {
    if (isPreview) return;
    const [mktRes, sigRes] = await Promise.all([
      platformApi.getMemberMarkets(),
      platformApi.getMemberSignals({ includePast: true, limit: 150 }),
    ]);
    if (mktRes.ok && mktRes.data) {
      setMarkets(mktRes.data.markets || []);
    }
    if (sigRes.ok && sigRes.data) {
      setSignals(sigRes.data.signals || []);
    }
  }, [isPreview]);

  useEffect(() => {
    if (isPreview || streamConnected) return;
    const timer = window.setInterval(() => {
      refreshMemberFeed().catch(() => {
        // Keep the last known feed visible if a periodic request temporarily fails.
      });
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [isPreview, refreshMemberFeed, streamConnected]);

  // Connect safe Member SSE stream
  const esRef = useRef<EventSource | null>(null);
  useEffect(() => {
    if (isPreview) return;
    const es = new EventSource('/api/member/stream', { withCredentials: true });
    esRef.current = es;
    es.onopen = () => setStreamConnected(true);
    es.onerror = () => setStreamConnected(false);
    es.addEventListener('member_ticks', (evt: MessageEvent) => {
      try {
        const parsed = JSON.parse(evt.data) as {
          ticks: Array<{
            id: string;
            symbol: string;
            currentPrice: number | null;
            priceChangePercent?: number | null;
            updatedAt: number;
          }>;
        };
        if (Array.isArray(parsed.ticks)) {
          const nextMap: Record<
            string,
            { currentPrice: number; priceChangePercent?: number | null; updatedAt: number }
          > = {};
          for (const t of parsed.ticks) {
            if (typeof t.currentPrice === 'number' && t.currentPrice > 0) {
              nextMap[t.symbol] = {
                currentPrice: t.currentPrice,
                priceChangePercent: t.priceChangePercent,
                updatedAt: t.updatedAt,
              };
            }
          }
          setLiveTicks((prev) => ({ ...prev, ...nextMap }));
        }
      } catch {
        // ignore parse error
      }
    });
    return () => {
      es.close();
      setStreamConnected(false);
    };
  }, [isPreview]);

  // Resolve detail view from URL param or click
  useEffect(() => {
    if (!selectedSignalId || isPreview) {
      if (!selectedSignalId) setLocalDetailSignal(null);
      return;
    }
    const existing = signals.find((s) => s.id === selectedSignalId);
    if (existing) {
      setLocalDetailSignal(existing);
      return;
    }
    platformApi.getMemberSignalById(selectedSignalId).then((res) => {
      if (res.ok && res.data?.signal) {
        setLocalDetailSignal(res.data.signal);
      }
    });
  }, [selectedSignalId, signals, isPreview]);

  const effectiveSignals: MemberSignalDTO[] = useMemo(() => {
    const base = isPreview && signals.length === 0 ? PREVIEW_SAMPLE_SIGNALS : signals;
    return base.map((s) => {
      const live = liveTicks[s.symbol];
      if (!live || s.isDemo) return s;
      return {
        ...s,
        currentPrice: live.currentPrice,
        priceChangePercent: live.priceChangePercent ?? s.priceChangePercent,
        updatedAt: live.updatedAt,
      };
    });
  }, [isPreview, liveTicks, signals]);

  const activeSignals = useMemo(
    () =>
      effectiveSignals.filter(
        (s) => s.status === 'published' || s.status === 'active' || s.status === 'weakened'
      ),
    [effectiveSignals]
  );

  const pastSignals = useMemo(
    () =>
      effectiveSignals.filter(
        (s) => s.status === 'expired' || s.status === 'invalidated' || s.status === 'archived'
      ),
    [effectiveSignals]
  );

  const filteredSignals = useMemo(() => {
    let list = [...activeSignals];
    if (strategyFilter) list = list.filter((s) => s.strategyId === strategyFilter);
    if (tfFilter) list = list.filter((s) => s.timeframe === tfFilter);
    if (statusFilter) list = list.filter((s) => s.status === statusFilter);
    if (search.trim()) {
      const q = search.trim().toUpperCase();
      list = list.filter((s) => s.symbol.includes(q) || s.baseAsset.includes(q));
    }

    if (sortBy === 'newest') {
      list.sort((a, b) => (b.publishedAt || b.detectedAt) - (a.publishedAt || a.detectedAt));
    } else if (sortBy === 'symbol_asc') {
      list.sort((a, b) => a.symbol.localeCompare(b.symbol));
    } else {
      list.sort((a, b) => b.score - a.score || b.detectedAt - a.detectedAt);
    }

    const cap = config?.filters.maxResults || config?.cards.perPage || 40;
    return list.slice(0, cap);
  }, [activeSignals, config, search, sortBy, statusFilter, strategyFilter, tfFilter]);

  const availableStrategies = useMemo(() => {
    if (!config?.filters.hideEmptyOptions) {
      return strategies.length
        ? strategies
        : [
            { strategyKey: 'earlyDetection', nameAr: 'الاكتشاف المبكر', nameEn: 'Early Detection', isEnabled: true },
            { strategyKey: 'preBreakout', nameAr: 'ما قبل الاختراق', nameEn: 'Pre-Breakout', isEnabled: true },
            { strategyKey: 'breakout', nameAr: 'الاختراق المؤكد', nameEn: 'Breakout', isEnabled: true },
            { strategyKey: 'scalpingExplosion', nameAr: 'انفجار السكالبينج', nameEn: 'Scalping Ignition', isEnabled: true },
          ];
    }
    const used = new Set(activeSignals.map((s) => s.strategyId));
    return strategies.filter((st) => used.has(st.strategyKey));
  }, [activeSignals, config?.filters.hideEmptyOptions, strategies]);

  const availableTimeframes = useMemo(() => {
    const all = ['1m', '3m', '5m', '15m', '30m', '1h', '4h', '1d'];
    if (!config?.filters.hideEmptyOptions) return all;
    const used = new Set(activeSignals.map((s) => s.timeframe));
    return all.filter((tf) => used.has(tf as MemberSignalDTO['timeframe']));
  }, [activeSignals, config?.filters.hideEmptyOptions]);

  if (loading && !config) {
    return (
      <div className="min-h-screen bg-[#060A13] text-slate-200 flex items-center justify-center p-8">
        <div className="text-sm text-slate-400">
          {isAr ? 'جاري تحميل بوابة الإشارات الحية...' : 'Loading live signals portal...'}
        </div>
      </div>
    );
  }

  if (error || !config) {
    return (
      <div className="min-h-screen bg-[#060A13] text-slate-200 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#0B1220] border border-[#1E2D47] rounded-xl p-6 text-center space-y-4">
          <p className="text-sm text-rose-300">{error || 'Portal unavailable'}</p>
          <button
            type="button"
            onClick={loadMemberData}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#F0B90B] text-[#060A13]"
          >
            {isAr ? 'إعادة المحاولة' : 'Retry'}
          </button>
        </div>
      </div>
    );
  }

  const accent = config.general.accentColor || '#F0B90B';
  const compact = config.general.density === 'compact';
  const isMobilePreview = previewViewport === 'mobile';
  const orderedSections = [...config.sections].sort((a, b) => a.order - b.order);
  const orderedFields = [...config.cards.fields].sort((a, b) => a.order - b.order);

  const openDetail = (sig: MemberSignalDTO) => {
    setLocalDetailSignal(sig);
    if (!isPreview && onNavigate) {
      onNavigate(`/members/signals/${sig.id}`);
    }
  };

  const closeDetail = () => {
    setLocalDetailSignal(null);
    if (!isPreview && onNavigate) {
      onNavigate(isDemo ? '/demo' : '/members');
    }
  };

  const renderCardField = (sig: MemberSignalDTO, fieldId: MemberPageCardFieldId) => {
    const el = config.elements;
    const snap = sig.snapshot;

    switch (fieldId) {
      case 'price':
        if (!el.showSignalPrice || sig.currentPrice === null) return null;
        return (
          <div key={fieldId} className="flex items-baseline justify-between gap-2 text-xs">
            <span className="text-slate-400">{isAr ? 'السعر الحالي' : 'Price'}</span>
            <span className="font-mono tabular-nums font-semibold text-white">
              ${formatPrice(sig.currentPrice)}
              {typeof sig.priceChangePercent === 'number' && (
                <span
                  className={`ms-1.5 ${
                    sig.priceChangePercent >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatPct(sig.priceChangePercent)}
                </span>
              )}
            </span>
          </div>
        );

      case 'entry_zone':
        if (!el.showEntryZone || (sig.entryPrice === null && snap.entryPrice === undefined)) {
          return null;
        }
        return (
          <div key={fieldId} className="flex items-baseline justify-between gap-2 text-xs">
            <span className="text-slate-400">{isAr ? 'سعر الدخول' : 'Entry'}</span>
            <span className="font-mono tabular-nums text-slate-200">
              ${formatPrice(snap.entryPrice ?? sig.entryPrice!)}
            </span>
          </div>
        );

      case 'targets_sl': {
        if (!el.showTargetsAndSl || !sig.showFullDetails) return null;
        if (!snap.tp1 && !snap.stopLoss) return null;
        return (
          <div
            key={fieldId}
            className="grid grid-cols-3 gap-2 pt-2 border-t border-[#1E2D47]/80 text-[11px]"
          >
            <div>
              <div className="text-slate-500">TP1</div>
              <div className="font-mono tabular-nums text-emerald-400 font-medium">
                {snap.tp1 ? `$${formatPrice(snap.tp1)}` : '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">TP2</div>
              <div className="font-mono tabular-nums text-emerald-300 font-medium">
                {snap.tp2 ? `$${formatPrice(snap.tp2)}` : '—'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">SL</div>
              <div className="font-mono tabular-nums text-rose-400 font-medium">
                {snap.stopLoss ? `$${formatPrice(snap.stopLoss)}` : '—'}
              </div>
            </div>
          </div>
        );
      }

      case 'rsi':
        if (!el.showIndicatorDetails || !el.showRsi || snap.rsi === undefined) return null;
        return (
          <div key={fieldId} className="flex items-center justify-between text-xs">
            <span className="text-slate-400">RSI</span>
            <span className="font-mono tabular-nums text-slate-200">{snap.rsi.toFixed(1)}</span>
          </div>
        );

      case 'macd':
        if (!el.showIndicatorDetails || !el.showMacd || snap.macdHistogram === undefined) {
          return null;
        }
        return (
          <div key={fieldId} className="flex items-center justify-between text-xs">
            <span className="text-slate-400">MACD Hist</span>
            <span
              className={`font-mono tabular-nums ${
                snap.macdHistogram >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {snap.macdHistogram.toFixed(4)}
            </span>
          </div>
        );

      case 'volume':
        if (!el.showIndicatorDetails || !el.showVolume || snap.volumeRatio20 === undefined) {
          return null;
        }
        return (
          <div key={fieldId} className="flex items-center justify-between text-xs">
            <span className="text-slate-400">{isAr ? 'نسبة الحجم' : 'Vol Ratio'}</span>
            <span className="font-mono tabular-nums text-slate-200">
              {snap.volumeRatio20.toFixed(2)}x
            </span>
          </div>
        );

      case 'sparkline':
        if (!el.showMiniCharts || !snap.sparkline || snap.sparkline.length < 2) return null;
        return (
          <div key={fieldId} className="pt-1">
            <MiniSparklineSvg data={snap.sparkline} accent={accent} />
          </div>
        );

      case 'last_update':
        if (!el.showLastUpdate) return null;
        return (
          <div key={fieldId} className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <Clock className="w-3 h-3 shrink-0" />
            <span className="font-mono tabular-nums">
              {formatDateTime(sig.publishedAt || sig.detectedAt, lang)}
            </span>
          </div>
        );

      case 'binance_link':
        if (!el.showBinanceLink || !sig.binanceUrl) return null;
        return (
          <a
            key={fieldId}
            href={sig.binanceUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
            style={{ color: accent }}
          >
            <span>{isAr ? 'فتح على Binance Spot' : 'Open Binance Spot'}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        );

      default:
        return null;
    }
  };

  const renderSection = (sectionId: MemberPageSectionId, mobileVis: boolean) => {
    const mobileClass = mobileVis ? '' : 'hidden md:block';
    const el = config.elements;

    switch (sectionId) {
      case 'hero_header':
        return (
          <section
            key={sectionId}
            className={`${mobileClass} bg-[#0B1220] border border-[#1E2D47] rounded-xl p-5 sm:p-6`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                {el.showHeaderLogo && (
                  <div
                    className="w-11 h-11 rounded-lg font-bold text-sm flex items-center justify-center text-[#060A13] shrink-0"
                    style={{ backgroundColor: accent }}
                  >
                    {config.general.logoText || 'CS'}
                  </div>
                )}
                <div>
                  <h1 className="text-xl sm:text-2xl font-bold text-white [text-wrap:balance]">
                    {isAr ? config.general.platformNameAr : config.general.platformNameEn}
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl">
                    {isAr ? config.general.shortDescriptionAr : config.general.shortDescriptionEn}
                  </p>
                </div>
              </div>
              {!isPreview && (
                <button
                  type="button"
                  onClick={loadMemberData}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#1E2D47] bg-[#060A13] text-slate-200 hover:border-slate-500 whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تحديث البيانات' : 'Refresh'}</span>
                </button>
              )}
            </div>
          </section>
        );

      case 'stats_bar':
        if (!el.showStatsBar) return null;
        return (
          <section
            key={sectionId}
            className={`${mobileClass} grid grid-cols-2 lg:grid-cols-4 gap-3`}
          >
            {el.showActiveSignalsCount && (
              <div className="bg-[#0B1220] border border-[#1E2D47] rounded-xl p-4">
                <div className="text-xs text-slate-400">
                  {isAr ? 'الإشارات النشطة' : 'Active Signals'}
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                  {activeSignals.length}
                </div>
              </div>
            )}
            <div className="bg-[#0B1220] border border-[#1E2D47] rounded-xl p-4">
              <div className="text-xs text-slate-400">
                {isAr ? 'فرص ما قبل الانفجار' : 'Early / Pre-Breakout'}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                {
                  activeSignals.filter(
                    (s) => s.strategyId === 'earlyDetection' || s.strategyId === 'preBreakout'
                  ).length
                }
              </div>
            </div>
            <div className="bg-[#0B1220] border border-[#1E2D47] rounded-xl p-4">
              <div className="text-xs text-slate-400">
                {isAr ? 'إشارات الاختراق' : 'Breakout Setups'}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                {
                  activeSignals.filter(
                    (s) => s.strategyId === 'breakout' || s.strategyId === 'scalpingExplosion'
                  ).length
                }
              </div>
            </div>
            <div className="bg-[#0B1220] border border-[#1E2D47] rounded-xl p-4">
              <div className="text-xs text-slate-400">
                {isAr ? 'الأزواج المعتمدة' : 'Approved Markets'}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                {markets.length}
              </div>
            </div>
          </section>
        );

      case 'early_opportunities': {
        if (!el.showEarlyDetection) return null;
        const earlyList = activeSignals
          .filter((s) => s.strategyId === 'earlyDetection' || s.strategyId === 'preBreakout')
          .slice(0, 4);
        if (earlyList.length === 0) return null;
        return (
          <section key={sectionId} className={`${mobileClass} space-y-3`}>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">
                {isAr ? 'فرص الاكتشاف المبكر' : 'Early Opportunities'}
              </h2>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {earlyList.length}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {earlyList.map((sig) => (
                <button
                  type="button"
                  key={sig.id}
                  onClick={() => openDetail(sig)}
                  className="text-start bg-[#0B1220] border border-[#1E2D47] hover:border-slate-500 rounded-xl p-4 transition-colors space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white text-sm">{sig.symbol}</span>
                    <span className="text-xs font-mono tabular-nums" style={{ color: accent }}>
                      {sig.score}/100
                    </span>
                  </div>
                  <div className="text-xs text-slate-400">
                    {sig.timeframe} · {isAr ? sig.strategyLabelAr : sig.strategyLabelEn}
                  </div>
                  {sig.currentPrice !== null && (
                    <div className="text-xs font-mono tabular-nums text-slate-200">
                      ${formatPrice(sig.currentPrice)}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </section>
        );
      }

      case 'breakout_signals': {
        if (!el.showBreakoutSignals) return null;
        const brkList = activeSignals
          .filter((s) => s.strategyId === 'breakout' || s.strategyId === 'scalpingExplosion')
          .slice(0, 4);
        if (brkList.length === 0) return null;
        return (
          <section key={sectionId} className={`${mobileClass} space-y-3`}>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">
                {isAr ? 'إشارات الاختراق والانفجار' : 'Breakout Signals'}
              </h2>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {brkList.length}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {brkList.map((sig) => (
                <button
                  type="button"
                  key={sig.id}
                  onClick={() => openDetail(sig)}
                  className="text-start bg-[#0B1220] border border-[#1E2D47] hover:border-slate-500 rounded-xl p-4 transition-colors space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white text-sm">{sig.symbol}</span>
                    <span className="text-xs font-mono tabular-nums text-emerald-400">
                      {sig.score}/100
                    </span>
                  </div>
                  <div className="text-xs text-slate-400">
                    {sig.timeframe} · {isAr ? sig.strategyLabelAr : sig.strategyLabelEn}
                  </div>
                  {sig.currentPrice !== null && (
                    <div className="text-xs font-mono tabular-nums text-slate-200">
                      ${formatPrice(sig.currentPrice)}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </section>
        );
      }

      case 'filters_bar':
        return (
          <section
            key={sectionId}
            className={`${mobileClass} bg-[#0B1220] border border-[#1E2D47] rounded-xl p-4 flex flex-wrap items-center gap-3`}
          >
            {config.filters.enableSearch && (
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isAr ? 'ابحث بالعملة (مثل BTCUSDT)...' : 'Search symbol (e.g. BTCUSDT)...'}
                  className="w-full ps-9 pe-3 py-2 text-xs rounded-lg bg-[#060A13] border border-[#1E2D47] text-white focus:outline-none focus:border-[#F0B90B]"
                />
              </div>
            )}

            {el.showStrategyFilters && config.filters.enableStrategyFilter && (
              <select
                value={strategyFilter}
                onChange={(e) => setStrategyFilter(e.target.value)}
                className="px-3 py-2 text-xs rounded-lg bg-[#060A13] border border-[#1E2D47] text-slate-200"
              >
                <option value="">{isAr ? 'كل الاستراتيجيات' : 'All Strategies'}</option>
                {availableStrategies.map((st) => (
                  <option key={st.strategyKey} value={st.strategyKey}>
                    {isAr ? st.nameAr : st.nameEn}
                  </option>
                ))}
              </select>
            )}

            {el.showTimeframeFilters && config.filters.enableTimeframeFilter && (
              <select
                value={tfFilter}
                onChange={(e) => setTfFilter(e.target.value)}
                className="px-3 py-2 text-xs rounded-lg bg-[#060A13] border border-[#1E2D47] text-slate-200"
              >
                <option value="">{isAr ? 'كل الفريمات' : 'All Timeframes'}</option>
                {availableTimeframes.map((tf) => (
                  <option key={tf} value={tf}>
                    {tf}
                  </option>
                ))}
              </select>
            )}

            {config.filters.enableStatusFilter && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 text-xs rounded-lg bg-[#060A13] border border-[#1E2D47] text-slate-200"
              >
                <option value="">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
                <option value="published">{isAr ? 'منشورة' : 'Published'}</option>
                <option value="active">{isAr ? 'نشطة' : 'Active'}</option>
                <option value="weakened">{isAr ? 'ضعف الزخم' : 'Weakened'}</option>
              </select>
            )}

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="px-3 py-2 text-xs rounded-lg bg-[#060A13] border border-[#1E2D47] text-slate-200"
            >
              <option value="score_desc">{isAr ? 'الأعلى تقييماً' : 'Highest Score'}</option>
              <option value="newest">{isAr ? 'الأحدث نشراً' : 'Newest Published'}</option>
              <option value="symbol_asc">{isAr ? 'العملة (أ - ي)' : 'Symbol (A-Z)'}</option>
            </select>
          </section>
        );

      case 'markets_strip':
        if (!el.showCoinsList || markets.length === 0) return null;
        return (
          <section key={sectionId} className={`${mobileClass} space-y-2.5`}>
            <h2 className="text-sm font-semibold text-white">
              {isAr ? 'قائمة العملات المعتمدة' : 'Approved Spot Pairs'}
            </h2>
            <div className="bg-[#0B1220] border border-[#1E2D47] rounded-xl overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#1E2D47] text-slate-400">
                    <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الزوج' : 'Pair'}</th>
                    <th className="py-2.5 px-4 text-end font-medium">{isAr ? 'السعر' : 'Price'}</th>
                    <th className="py-2.5 px-4 text-end font-medium">{isAr ? 'التغير 24س' : '24h %'}</th>
                    <th className="py-2.5 px-4 text-end font-medium">{isAr ? 'السيولة 24س' : '24h Vol'}</th>
                  </tr>
                </thead>
                <tbody>
                  {markets.slice(0, 12).map((m) => (
                    <tr key={m.id} className="border-b border-[#1E2D47]/50 last:border-0 hover:bg-[#101A2E]">
                      <td className="py-2.5 px-4 font-semibold text-white whitespace-nowrap">{m.symbol}</td>
                      <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-200">
                        {m.lastPrice !== null ? `$${formatPrice(m.lastPrice)}` : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-end font-mono tabular-nums ${
                          (m.priceChangePercent ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {m.priceChangePercent !== null ? formatPct(m.priceChangePercent) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-400">
                        {m.quoteVolume !== null ? formatCompactUsd(m.quoteVolume) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );

      case 'signal_cards':
        if (!el.showSignalCards) return null;
        return (
          <section key={sectionId} className={`${mobileClass} space-y-4`}>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-1 h-5 rounded-full" style={{ backgroundColor: accent }} />
                  <h2 className="text-base sm:text-lg font-bold text-white">
                    {isAr ? 'الإشارات الحية' : 'Live Signals'}
                  </h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-300">
                    <span className={`w-1.5 h-1.5 rounded-full ${streamConnected || isPreview ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
                    {streamConnected || isPreview ? (isAr ? 'تحديث مباشر' : 'LIVE UPDATES') : (isAr ? 'تحديث دوري' : 'PERIODIC SYNC')}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {isAr ? 'الأسعار والحالات تتحدث تلقائياً عند وصول بيانات السوق.' : 'Prices and signal status refresh as new market data arrives.'}
                </p>
              </div>
              <span className="rounded-lg border border-[#263753] bg-[#101A2D] px-3 py-1.5 text-xs font-mono tabular-nums text-slate-300">
                {filteredSignals.length} {isAr ? 'إشارة معروضة' : 'signals'}
              </span>
            </div>

            {filteredSignals.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#263753] bg-[#0B1220] px-6 py-10 text-center space-y-3">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#263753] bg-[#111D31]">
                  <TrendingUp className="w-5 h-5 text-slate-400" />
                </div>
                <div className="text-sm font-semibold text-white">
                  {isAr ? 'لا توجد إشارات مطابقة حالياً' : 'No matching signals right now'}
                </div>
                <p className="mx-auto max-w-md text-xs leading-6 text-slate-400">
                  {isAr
                    ? 'ستظهر هنا الإشارات التي تنشرها الإدارة بعد تحقق شروط الفحص والمراجعة.'
                    : 'Signals published by the administrator appear here after scanner checks and review.'}
                </p>
              </div>
            ) : (
              <div
                className={`grid gap-4 ${isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'}`}
              >
                {filteredSignals.map((sig) => {
                  const st = formatStatusLabel(sig.status, isAr);
                  const positive = (sig.priceChangePercent ?? 0) >= 0;
                  const livePrice = sig.currentPrice;
                  const entry = sig.snapshot.entryPrice ?? sig.entryPrice;
                  const showEntryField = orderedFields.some((field) => field.visible && field.id === 'entry_zone' && (!isMobilePreview || field.mobileVisible));
                  const showTargetsField = orderedFields.some((field) => field.visible && field.id === 'targets_sl' && (!isMobilePreview || field.mobileVisible));
                  const showSparklineField = orderedFields.some((field) => field.visible && field.id === 'sparkline' && (!isMobilePreview || field.mobileVisible));
                  const hasPrice = typeof livePrice === 'number' && livePrice > 0;
                  const priceVsEntry = hasPrice && entry && entry > 0
                    ? ((livePrice! - entry) / entry) * 100
                    : null;
                  const statusTone = sig.status === 'active'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : sig.status === 'weakened'
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                      : 'border-sky-500/30 bg-sky-500/10 text-sky-300';

                  return (
                    <article
                      key={sig.id}
                      onClick={() => openDetail(sig)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openDetail(sig);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      aria-label={`${sig.symbol} ${isAr ? 'تفاصيل الإشارة' : 'signal details'}`}
                      className="group relative min-w-0 cursor-pointer overflow-hidden rounded-2xl border border-[#263753] bg-[#0B1220] text-start shadow-[0_12px_35px_-24px_rgba(0,0,0,0.9)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#55709B] hover:shadow-[0_18px_42px_-24px_rgba(0,0,0,0.95)] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-[#060A13]"
                      style={{ '--tw-ring-color': accent } as React.CSSProperties}
                    >
                      <div className="pointer-events-none absolute inset-x-0 top-0 h-px opacity-80" style={{ background: `linear-gradient(90deg, transparent, ${accent}, transparent)` }} />
                      <div className="space-y-4 p-4 sm:p-5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex h-9 min-w-9 items-center justify-center rounded-xl border border-[#2A3D5C] bg-[#142139] px-2 text-xs font-black text-white">
                                {sig.baseAsset.slice(0, 3)}
                              </span>
                              <div className="min-w-0">
                                <h3 className="truncate text-base font-extrabold tracking-wide text-white group-hover:text-white">
                                  {sig.customTitle || sig.baseAsset}
                                </h3>
                                <p className="mt-0.5 text-[10px] font-mono text-slate-500">
                                  {sig.symbol} <span className="mx-1 text-slate-700">·</span> {sig.timeframe}
                                </p>
                              </div>
                            </div>
                            <p className="mt-2 line-clamp-1 text-xs text-slate-400">
                              {isAr ? sig.strategyLabelAr : sig.strategyLabelEn}
                            </p>
                          </div>
                          <div className="shrink-0 text-end">
                            <div className="text-2xl font-black font-mono tabular-nums leading-none" style={{ color: accent }}>
                              {sig.score}
                            </div>
                            <div className="mt-1 text-[9px] uppercase tracking-wider text-slate-500">
                              {isAr ? 'التقييم' : 'SCORE'} /100
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {el.showSignalStatus && (
                            <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-semibold ${statusTone}`}>
                              <span className="me-1.5 h-1.5 w-1.5 rounded-full bg-current" />
                              {st.label}
                            </span>
                          )}
                          <span className="rounded-full border border-[#2A3D5C] bg-[#101A2D] px-2.5 py-1 text-[10px] font-medium text-slate-300">
                            {sig.timeframe}
                          </span>
                          {sig.isDemo && (
                            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[10px] font-semibold text-amber-300">
                              {isAr ? 'تجريبي' : 'DEMO'}
                            </span>
                          )}
                        </div>

                        {el.showSignalPrice && (
                          <div className="rounded-xl border border-[#243653] bg-gradient-to-br from-[#111E33] to-[#080E19] p-3.5">
                            <div className="flex items-end justify-between gap-3">
                              <div className="min-w-0">
                                <div className="text-[10px] text-slate-400">
                                  {isAr ? 'السعر الحالي' : 'CURRENT PRICE'}
                                </div>
                                <div className="mt-1 truncate text-xl font-bold font-mono tabular-nums text-white">
                                  {hasPrice ? `$${formatPrice(livePrice!)}` : '—'}
                                </div>
                              </div>
                              <div className="shrink-0 text-end">
                                <div className={`text-sm font-bold font-mono tabular-nums ${positive ? 'text-emerald-400' : 'text-rose-400'}`}>
                                  {typeof sig.priceChangePercent === 'number' ? formatPct(sig.priceChangePercent) : '—'}
                                </div>
                                <div className="mt-1 text-[9px] text-slate-500">{isAr ? 'تغير السوق' : 'MARKET CHANGE'}</div>
                              </div>
                            </div>
                            {el.showMiniCharts && showSparklineField && sig.snapshot.sparkline && sig.snapshot.sparkline.length > 1 && (
                              <div className="mt-3 border-t border-[#263753]/70 pt-2">
                                <MiniSparklineSvg data={sig.snapshot.sparkline} accent={positive ? '#10B981' : '#F87171'} />
                              </div>
                            )}
                            {priceVsEntry !== null && (
                              <div className="mt-2 flex items-center justify-between text-[10px]">
                                <span className="text-slate-500">{isAr ? 'مقارنة بسعر الدخول' : 'VS ENTRY'}</span>
                                <span className={`font-mono font-semibold ${priceVsEntry >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                  {formatPct(priceVsEntry)}
                                </span>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2">
                          {el.showEntryZone && showEntryField && (entry !== null && entry !== undefined) && (
                            <div className="rounded-xl border border-[#2B3B55] bg-[#080E19] p-3">
                              <div className="text-[10px] text-slate-500">{isAr ? 'الدخول المرجعي' : 'ENTRY'}</div>
                              <div className="mt-1 truncate font-mono text-sm font-bold tabular-nums text-white">
                                ${formatPrice(entry)}
                              </div>
                            </div>
                          )}
                          {el.showTargetsAndSl && showTargetsField && sig.showFullDetails && (
                            <>
                              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-3">
                                <div className="text-[10px] text-emerald-500/80">TP1</div>
                                <div className="mt-1 truncate font-mono text-sm font-bold tabular-nums text-emerald-300">
                                  {sig.snapshot.tp1 ? `$${formatPrice(sig.snapshot.tp1)}` : '—'}
                                </div>
                              </div>
                              <div className="rounded-xl border border-rose-500/20 bg-rose-500/[0.06] p-3">
                                <div className="text-[10px] text-rose-400/80">{isAr ? 'وقف الخسارة' : 'STOP'}</div>
                                <div className="mt-1 truncate font-mono text-sm font-bold tabular-nums text-rose-300">
                                  {sig.snapshot.stopLoss ? `$${formatPrice(sig.snapshot.stopLoss)}` : '—'}
                                </div>
                              </div>
                            </>
                          )}
                        </div>

                        {showTargetsField && sig.showFullDetails && el.showTargetsAndSl && sig.snapshot.tp2 && (
                          <div className="flex items-center justify-between rounded-lg border border-[#243653] bg-[#080E19] px-3 py-2 text-[11px]">
                            <span className="text-slate-500">{isAr ? 'الهدف الثاني' : 'TARGET 2'}</span>
                            <span className="font-mono font-semibold tabular-nums text-emerald-300">${formatPrice(sig.snapshot.tp2)}</span>
                          </div>
                        )}

                        {orderedFields
                          .filter((f) => f.visible && (!isMobilePreview || f.mobileVisible))
                          .filter((f) => !['price', 'entry_zone', 'targets_sl', 'sparkline', 'binance_link', 'last_update'].includes(f.id))
                          .map((f) => renderCardField(sig, f.id))}

                        <div className="flex items-center justify-between border-t border-[#243653] pt-3 text-[11px]">
                          <span className="text-slate-500">
                            {isAr ? 'نُشرت' : 'PUBLISHED'} · {formatDateTime(sig.publishedAt || sig.detectedAt, lang)}
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-semibold transition-colors group-hover:gap-2" style={{ color: accent }}>
                            {isAr ? 'تفاصيل الإشارة' : 'Signal details'}
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </span>
                        </div>
                        {el.showBinanceLink && sig.binanceUrl && (
                          <a
                            href={sig.binanceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 hover:text-white"
                          >
                            <ExternalLink className="h-3 w-3" />
                            {isAr ? 'فتح الزوج على Binance Spot' : 'Open pair on Binance Spot'}
                          </a>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        );

      case 'past_signals':
        if (!el.showPastSignals || pastSignals.length === 0) return null;
        return (
          <section key={sectionId} className={`${mobileClass} space-y-3`}>
            <h2 className="text-base font-semibold text-white">
              {isAr ? 'الإشارات السابقة والنتائج' : 'Past Signals & Outcomes'}
            </h2>
            <div className="bg-[#0B1220] border border-[#1E2D47] rounded-xl overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#1E2D47] text-slate-400">
                    <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'العملة' : 'Symbol'}</th>
                    <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الاستراتيجية' : 'Strategy'}</th>
                    <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الحالة' : 'Status'}</th>
                    <th className="py-2.5 px-4 text-end font-medium">{isAr ? 'العائد النهائي' : 'Return'}</th>
                  </tr>
                </thead>
                <tbody>
                  {pastSignals.slice(0, 15).map((sig) => {
                    const st = formatStatusLabel(sig.status, isAr);
                    const ret = sig.outcomeSummary?.finalReturnPct;
                    return (
                      <tr
                        key={sig.id}
                        onClick={() => openDetail(sig)}
                        className="border-b border-[#1E2D47]/50 last:border-0 hover:bg-[#101A2E] cursor-pointer"
                      >
                        <td className="py-2.5 px-4 font-semibold text-white">
                          {sig.symbol} · {sig.timeframe}
                        </td>
                        <td className="py-2.5 px-4 text-slate-300">
                          {isAr ? sig.strategyLabelAr : sig.strategyLabelEn}
                        </td>
                        <td className={`py-2.5 px-4 ${st.tone}`}>{st.label}</td>
                        <td
                          className={`py-2.5 px-4 text-end font-mono tabular-nums ${
                            ret !== null && ret !== undefined
                              ? ret >= 0
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {ret !== null && ret !== undefined ? formatPct(ret) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        );
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className={`min-h-screen bg-[#060A13] text-slate-100 ${
        isMobilePreview ? 'max-w-[420px] mx-auto border-x border-[#1E2D47]' : ''
      }`}
    >
      {/* Prominent Isolated Demo Banner */}
      {isDemo && (
        <div className="bg-amber-500/15 border-b border-amber-500/40 px-4 py-2.5 text-center">
          <div className="max-w-7xl mx-auto flex items-center justify-center gap-2 text-xs font-semibold text-amber-300">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              {isAr
                ? demoBanner?.bannerTextAr || 'وضع تجريبي — بيانات غير حقيقية ومفصولة عن النتائج الفعلية'
                : demoBanner?.bannerTextEn || 'DEMO MODE — SIMULATED DATA ONLY (ISOLATED)'}
            </span>
          </div>
        </div>
      )}

      {/* Top Navigation */}
      <header className="border-b border-[#1E2D47] bg-[#0B1220]/90 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-sm sm:text-base font-bold text-white whitespace-nowrap truncate">
              {isAr ? config.general.platformNameAr : config.general.platformNameEn}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!isPreview && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-400 whitespace-nowrap">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    streamConnected ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
                <span>{streamConnected ? (isAr ? 'بث مباشر' : 'Live') : (isAr ? 'متصل' : 'Sync')}</span>
              </span>
            )}

            {user.role === 'admin' && !isPreview && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('/admin')}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#1E2D47] text-slate-200 hover:border-[#F0B90B]/60 whitespace-nowrap shrink-0"
              >
                {isAr ? 'لوحة الإدارة' : 'Admin Console'}
              </button>
            )}

            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border border-[#1E2D47] text-slate-300 hover:text-white whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{isAr ? 'EN' : 'AR'}</span>
            </button>

            {!isPreview && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#060A13] border border-[#1E2D47] text-slate-200 hover:border-rose-500/50 hover:text-rose-300 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{isAr ? 'خروج' : 'Logout'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {localDetailSignal ? (
          <div className="space-y-5">
            <button
              type="button"
              onClick={closeDetail}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-[#1E2D47] bg-[#0B1220] text-slate-200 hover:border-slate-500"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{isAr ? 'العودة إلى الإشارات' : 'Back to Signals'}</span>
            </button>

            <div className="bg-[#0B1220] border border-[#1E2D47] rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1E2D47] pb-4">
                <div>
                  <h2 className="text-2xl font-bold text-white">
                    {localDetailSignal.customTitle || localDetailSignal.symbol}
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    {localDetailSignal.symbol} · {localDetailSignal.timeframe} ·{' '}
                    {isAr ? localDetailSignal.strategyLabelAr : localDetailSignal.strategyLabelEn}
                  </p>
                </div>
                <div className="text-end">
                  <div className="text-2xl font-bold font-mono tabular-nums" style={{ color: accent }}>
                    {localDetailSignal.score}/100
                  </div>
                  <div className="text-xs text-slate-400">
                    {formatStatusLabel(localDetailSignal.status, isAr).label}
                  </div>
                </div>
              </div>

              {localDetailSignal.snapshot.sparkline &&
                localDetailSignal.snapshot.sparkline.length >= 2 && (
                  <div className="bg-[#060A13] border border-[#1E2D47] rounded-lg p-4">
                    <MiniSparklineSvg
                      data={localDetailSignal.snapshot.sparkline}
                      accent={accent}
                    />
                  </div>
                )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-[#060A13] border border-[#1E2D47]">
                  <div className="text-slate-400">{isAr ? 'السعر الحالي' : 'Current Price'}</div>
                  <div className="font-mono tabular-nums text-white font-semibold mt-1">
                    {localDetailSignal.currentPrice !== null
                      ? `$${formatPrice(localDetailSignal.currentPrice)}`
                      : '—'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#060A13] border border-[#1E2D47]">
                  <div className="text-slate-400">{isAr ? 'الدخول المرجعي' : 'Reference Entry'}</div>
                  <div className="font-mono tabular-nums text-white font-semibold mt-1">
                    {localDetailSignal.entryPrice !== null
                      ? `$${formatPrice(localDetailSignal.entryPrice)}`
                      : '—'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#060A13] border border-[#1E2D47]">
                  <div className="text-slate-400">TP1</div>
                  <div className="font-mono tabular-nums text-emerald-400 font-semibold mt-1">
                    {localDetailSignal.snapshot.tp1
                      ? `$${formatPrice(localDetailSignal.snapshot.tp1)}`
                      : '—'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#060A13] border border-[#1E2D47]">
                  <div className="text-slate-400">{isAr ? 'وقف الخسارة' : 'Stop Loss'}</div>
                  <div className="font-mono tabular-nums text-rose-400 font-semibold mt-1">
                    {localDetailSignal.snapshot.stopLoss
                      ? `$${formatPrice(localDetailSignal.snapshot.stopLoss)}`
                      : '—'}
                  </div>
                </div>
              </div>

              {(localDetailSignal.snapshot.reasonsAr?.length ||
                localDetailSignal.snapshot.reasonsEn?.length) && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-white">
                    {isAr ? 'أسباب الإشارة الموثقة' : 'Verified Signal Rationale'}
                  </h3>
                  <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside">
                    {(isAr
                      ? localDetailSignal.snapshot.reasonsAr || []
                      : localDetailSignal.snapshot.reasonsEn || []
                    ).map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}

              {config.elements.showBinanceLink && localDetailSignal.binanceUrl && (
                <div className="pt-2">
                  <a
                    href={localDetailSignal.binanceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg text-[#060A13]"
                    style={{ backgroundColor: accent }}
                  >
                    <span>{isAr ? 'مراجعة الزوج على Binance Spot' : 'Inspect on Binance Spot'}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </div>
          </div>
        ) : (
          orderedSections
            .filter((sec) => sec.visible)
            .map((sec) => renderSection(sec.id, sec.mobileVisible))
        )}
      </main>
    </div>
  );
};
