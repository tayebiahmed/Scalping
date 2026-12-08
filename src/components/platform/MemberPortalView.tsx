import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  BarChart2,
  BarChart3,
  Bell,
  Clock,
  ExternalLink,
  FileText,
  Flame,
  Globe,
  Home,
  LayoutGrid,
  List,
  LogOut,
  Radar,
  RefreshCw,
  Rocket,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import { getMemorySessionToken, platformApi } from '../../engine/platformClient.ts';
import type {
  MemberMarketDTO,
  MemberPageConfig,
  MemberPageSectionId,
  MemberSignalDTO,
  PlatformUser,
  SignalLifecycleStatus,
} from '../../engine/platformTypes.ts';
import type { Language } from '../../i18n.ts';
import { formatCompactUsd, formatDateTime, formatPct, formatPrice, formatTime, getCandleRemainingInfo, getSignalElapsedInfo } from '../../utils/format.ts';
import { evaluateAnalysisAdvice } from '../../engine/scalpingAuto.ts';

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

type RailTabId = 'radar' | 'early' | 'breakout' | 'scalping' | 'strong' | 'history' | 'results';

function formatStatusLabel(status: SignalLifecycleStatus, isAr: boolean): { label: string; tone: string } {
  const map: Record<SignalLifecycleStatus, { ar: string; en: string; tone: string }> = {
    detected: { ar: 'مكتشفة', en: 'Detected', tone: 'text-slate-600' },
    review: { ar: 'قيد المراجعة', en: 'In Review', tone: 'text-amber-700' },
    published: { ar: 'منشورة', en: 'Published', tone: 'text-emerald-700' },
    active: { ar: 'نشطة الآن', en: 'Active', tone: 'text-emerald-700' },
    weakened: { ar: 'ضعف الزخم', en: 'Weakened', tone: 'text-amber-700' },
    expired: { ar: 'منتهية', en: 'Expired', tone: 'text-slate-600' },
    invalidated: { ar: 'ملغاة فنياً', en: 'Invalidated', tone: 'text-rose-700' },
    archived: { ar: 'مؤرشفة', en: 'Archived', tone: 'text-slate-600' },
  };
  const found = map[status] || map.published;
  return { label: isAr ? found.ar : found.en, tone: found.tone };
}

function formatRelativeAge(ts: number | null | undefined, isAr: boolean): string {
  if (!ts) return '—';
  const diffMin = Math.max(1, Math.round((Date.now() - ts) / 60_000));
  if (diffMin < 60) {
    return isAr ? `منذ ${diffMin} دقيقة` : `${diffMin}m ago`;
  }
  const diffHrs = Math.round(diffMin / 60);
  if (diffHrs < 24) {
    return isAr ? `منذ ${diffHrs} ساعة` : `${diffHrs}h ago`;
  }
  const diffDays = Math.round(diffHrs / 24);
  return isAr ? `منذ ${diffDays} يوم` : `${diffDays}d ago`;
}

function getStrategyStageBadge(strategyId: string, isAr: boolean): { tag: string; cls: string } {
  switch (strategyId) {
    case 'preBreakout':
      return {
        tag: isAr ? 'ما قبل الاختراق' : 'PRE-BREAKOUT',
        cls: 'border-teal-200 bg-teal-50 text-teal-800',
      };
    case 'earlyDetection':
      return {
        tag: isAr ? 'الكشف المبكر' : 'EARLY RADAR',
        cls: 'border-sky-200 bg-sky-50 text-sky-800',
      };
    case 'breakout':
      return {
        tag: isAr ? 'اختراق مؤكد' : 'BREAKOUT',
        cls: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      };
    case 'scalpingExplosion':
    case 'scalping':
      return {
        tag: isAr ? 'سكالبينغ لحظي' : 'SCALPING',
        cls: 'border-violet-200 bg-violet-50 text-violet-800',
      };
    case 'momentum':
      return {
        tag: isAr ? 'زخم صاعد' : 'MOMENTUM',
        cls: 'border-violet-200 bg-violet-50 text-violet-800',
      };
    default:
      return {
        tag: strategyId.toUpperCase().slice(0, 14),
        cls: 'border-cyan-200 bg-cyan-50 text-cyan-800',
      };
  }
}

const COIN_STYLE_MAP: Record<string, { bg: string; fg: string; glyph: string }> = {
  BTC: { bg: 'from-amber-400 to-orange-500', fg: 'text-white', glyph: '₿' },
  ETH: { bg: 'from-indigo-400 to-violet-600', fg: 'text-white', glyph: 'Ξ' },
  SOL: { bg: 'from-teal-400 to-indigo-500', fg: 'text-white', glyph: 'S' },
  BNB: { bg: 'from-yellow-400 to-amber-500', fg: 'text-slate-950', glyph: 'B' },
  XRP: { bg: 'from-slate-600 to-slate-800', fg: 'text-white', glyph: 'X' },
  DOGE: { bg: 'from-amber-300 to-yellow-600', fg: 'text-slate-950', glyph: 'Ð' },
  SUI: { bg: 'from-sky-400 to-blue-600', fg: 'text-white', glyph: 'SUI' },
  AVAX: { bg: 'from-rose-500 to-red-600', fg: 'text-white', glyph: 'A' },
};

const CoinEmblem: React.FC<{ baseAsset: string; size?: 'sm' | 'md' }> = ({
  baseAsset,
  size = 'md',
}) => {
  const clean = (baseAsset || 'CS').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const style = COIN_STYLE_MAP[clean] || {
    bg: 'from-emerald-500 to-teal-700',
    fg: 'text-white',
    glyph: clean.slice(0, 3) || 'CS',
  };
  const dim = size === 'sm' ? 'w-8 h-8 text-[11px]' : 'w-10 h-10 text-sm';
  return (
    <div
      className={`${dim} rounded-full bg-gradient-to-br ${style.bg} ${style.fg} font-extrabold flex items-center justify-center shrink-0 shadow-inner ring-1 ring-white/15 select-none`}
      aria-hidden="true"
    >
      {style.glyph.length > 2 ? style.glyph.slice(0, 3) : style.glyph}
    </div>
  );
};

const ScoreGaugeSvg: React.FC<{ score: number; size?: 'sm' | 'md' }> = ({
  score,
  size = 'md',
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const strokeColor =
    clamped >= 80 ? '#38D6C5' : clamped >= 60 ? '#A78BFA' : '#38BDF8';

  if (size === 'sm') {
    const r = 14;
    const c = 2 * Math.PI * r;
    const offset = c - (clamped / 100) * c;
    return (
      <div className="relative w-9 h-9 flex items-center justify-center shrink-0">
        <svg viewBox="0 0 36 36" className="w-9 h-9 -rotate-90">
          <circle cx="18" cy="18" r={r} fill="none" stroke="#E2E8F0" strokeWidth="3" />
          <circle
            cx="18"
            cy="18"
            r={r}
            fill="none"
            stroke={strokeColor}
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
          />
        </svg>
        <span className="absolute text-[10px] font-bold font-mono tabular-nums text-white">
          {clamped}
        </span>
      </div>
    );
  }

  const r = 38;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;

  return (
    <div className="relative w-24 h-24 flex items-center justify-center shrink-0 mx-auto">
      <svg viewBox="0 0 92 92" className="w-24 h-24 -rotate-90">
        <circle cx="46" cy="46" r={r} fill="none" stroke="#E2E8F0" strokeWidth="7" />
        <circle
          cx="46"
          cy="46"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="text-2xl font-extrabold font-mono tabular-nums text-white">
          {clamped}
        </span>
        <span className="text-[11px] font-mono text-slate-400 mt-1">/100</span>
      </div>
    </div>
  );
};

const MiniKpiSparkSvg: React.FC<{ values: number[]; color: string; id: string }> = ({
  values,
  color,
  id,
}) => {
  const safe = values.length >= 2 ? values : [40, 44, 42, 48, 52, 50, 58];
  const min = Math.min(...safe);
  const max = Math.max(...safe);
  const span = max - min || 1;
  const w = 90;
  const h = 32;
  const pts = safe.map((v, idx) => {
    const x = (idx / (safe.length - 1)) * w;
    const y = h - ((v - min) / span) * (h - 6) - 3;
    return [x, y] as const;
  });
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `0,${h} ${line} ${w},${h}`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-20 h-8 shrink-0 overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.32" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill={`url(#${id})`} />
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={line}
      />
    </svg>
  );
};

const SignalMiniCandlesSvg: React.FC<{
  sparkline?: number[];
  entryPrice?: number | null;
  currentPrice?: number | null;
  tall?: boolean;
}> = ({ sparkline, entryPrice, currentPrice, tall = false }) => {
  const baseSeries = useMemo(() => {
    if (sparkline && sparkline.length >= 4) return sparkline;
    if (entryPrice && currentPrice) {
      const mid = (entryPrice + currentPrice) / 2;
      return [
        entryPrice * 0.992,
        entryPrice * 0.996,
        entryPrice,
        mid,
        currentPrice * 0.997,
        currentPrice,
      ];
    }
    return [];
  }, [currentPrice, entryPrice, sparkline]);

  if (baseSeries.length < 2) {
    return (
      <div
        className={`${
          tall ? 'h-40' : 'h-24'
        } w-full rounded-lg bg-[#0A1224] border border-[#263452] flex items-center justify-center text-[11px] text-slate-500`}
      >
        —
      </div>
    );
  }

  // Synthesize deterministic OHLC bars strictly from consecutive real sparkline points
  const bars = baseSeries.slice(1).map((close, idx) => {
    const open = baseSeries[idx];
    const delta = Math.abs(close - open);
    const pad = Math.max(delta * 0.45, Math.abs(close) * 0.0012);
    const high = Math.max(open, close) + pad;
    const low = Math.min(open, close) - pad;
    return { open, high, low, close, bullish: close >= open };
  });

  const min = Math.min(...bars.map((b) => b.low));
  const max = Math.max(...bars.map((b) => b.high));
  const span = max - min || 1;
  const w = 260;
  const h = tall ? 132 : 88;
  const stepX = w / bars.length;
  const bodyW = Math.max(3, Math.min(8, stepX * 0.56));
  const toY = (val: number) => h - 8 - ((val - min) / span) * (h - 16);

  const overallUp = baseSeries[baseSeries.length - 1] >= baseSeries[0];
  const entryY = entryPrice && entryPrice >= min && entryPrice <= max ? toY(entryPrice) : null;

  return (
    <div className="relative rounded-lg bg-[#040B10] border border-[#263452] p-2 overflow-hidden">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className={`w-full ${tall ? 'h-36' : 'h-22'} block`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {/* Subtle terminal grid lines */}
        <line x1="0" y1={h * 0.25} x2={w} y2={h * 0.25} stroke="#0F222C" strokeWidth="0.8" />
        <line x1="0" y1={h * 0.5} x2={w} y2={h * 0.5} stroke="#0F222C" strokeWidth="0.8" />
        <line x1="0" y1={h * 0.75} x2={w} y2={h * 0.75} stroke="#0F222C" strokeWidth="0.8" />

        {entryY !== null && (
          <line
            x1="0"
            y1={entryY}
            x2={w}
            y2={entryY}
            stroke="#38D6C5"
            strokeOpacity="0.35"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
        )}

        {bars.map((bar, i) => {
          const cx = i * stepX + stepX / 2;
          const yHigh = toY(bar.high);
          const yLow = toY(bar.low);
          const yOpen = toY(bar.open);
          const yClose = toY(bar.close);
          const top = Math.min(yOpen, yClose);
          const bodyH = Math.max(2, Math.abs(yClose - yOpen));
          const color = bar.bullish ? '#38D6C5' : '#EF4444';
          return (
            <g key={i}>
              <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={color} strokeWidth="1.2" />
              <rect
                x={cx - bodyW / 2}
                y={top}
                width={bodyW}
                height={bodyH}
                rx="0.8"
                fill={color}
              />
            </g>
          );
        })}
      </svg>
      {overallUp && (
        <span
          className="absolute top-1.5 end-2 text-[10px] font-bold text-[#38D6C5] bg-[#38D6C5]/10 border border-[#38D6C5]/30 rounded px-1.5 py-0.5 leading-none"
          aria-hidden="true"
        >
          ▲
        </span>
      )}
    </div>
  );
};

const PREVIEW_SAMPLE_SIGNALS: MemberSignalDTO[] = [
  {
    id: 'preview-btc',
    symbol: 'BTCUSDT',
    baseAsset: 'BTC',
    strategyId: 'preBreakout',
    strategyLabelAr: 'ما قبل الاختراق والضغط',
    strategyLabelEn: 'Pre-Breakout Compression',
    timeframe: '15m',
    detectedAt: Date.now() - 720_000,
    publishedAt: Date.now() - 600_000,
    updatedAt: Date.now(),
    status: 'active',
    score: 96,
    entryPrice: 67245.8,
    currentPrice: 67612.3,
    priceChangePercent: 2.15,
    isDemo: false,
    showFullDetails: true,
    binanceUrl: 'https://www.binance.com/en/trade/BTC_USDT?type=spot',
    snapshot: {
      schemaVersion: 1,
      rsi: 68.7,
      macdHistogram: 0.82,
      volumeRatio20: 2.4,
      entryPrice: 67245.8,
      stopLoss: 66400,
      tp1: 68400,
      tp2: 69500,
      tp3: 71000,
      riskRewardRatio: 2.7,
      reasonsAr: ['تلاقي مؤشرات الزخم مع زيادة في الحجم', 'اختراق ضغط بولينجر على فريم 15 دقيقة'],
      reasonsEn: ['Momentum confluence with rising spot volume', 'Bollinger squeeze breakout on 15m'],
      sparkline: [
        66720, 66840, 66790, 66910, 67030, 66980, 67110, 67080, 67190, 67245.8, 67320, 67410,
        67380, 67520, 67612.3,
      ],
    },
  },
  {
    id: 'preview-eth',
    symbol: 'ETHUSDT',
    baseAsset: 'ETH',
    strategyId: 'momentum',
    strategyLabelAr: 'زخم صاعد مؤكد',
    strategyLabelEn: 'Confirmed Momentum',
    timeframe: '5m',
    detectedAt: Date.now() - 1680_000,
    publishedAt: Date.now() - 1500_000,
    updatedAt: Date.now(),
    status: 'published',
    score: 92,
    entryPrice: 3438.2,
    currentPrice: 3465.1,
    priceChangePercent: 3.12,
    isDemo: false,
    showFullDetails: true,
    binanceUrl: 'https://www.binance.com/en/trade/ETH_USDT?type=spot',
    snapshot: {
      schemaVersion: 1,
      rsi: 71.4,
      macdHistogram: 1.12,
      volumeRatio20: 1.8,
      entryPrice: 3438.2,
      stopLoss: 3390,
      tp1: 3510,
      tp2: 3580,
      tp3: 3650,
      riskRewardRatio: 2.2,
      reasonsAr: ['ارتفاع في الحجم وتجاوز المقاومة', 'تدفق شراء مؤسسي صافي'],
      reasonsEn: ['Volume expansion breaking resistance', 'Positive net taker flow'],
      sparkline: [
        3395, 3404, 3401, 3418, 3412, 3425, 3438.2, 3434, 3447, 3453, 3449, 3461, 3465.1,
      ],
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
  const isMobilePreview = previewViewport === 'mobile';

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
  const [lastTickAt, setLastTickAt] = useState<number>(() => Date.now());
  const [loading, setLoading] = useState(!isPreview);
  const [error, setError] = useState<string | null>(null);

  // Navigation & Filters
  const [railTab, setRailTab] = useState<RailTabId>('radar');
  const [search, setSearch] = useState('');
  const [strategyFilter, setStrategyFilter] = useState('');
  const [tfFilter, setTfFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState<'score_desc' | 'newest' | 'symbol_asc'>('score_desc');
  const [localDetailSignal, setLocalDetailSignal] = useState<MemberSignalDTO | null>(null);
  const [popupToasts, setPopupToasts] = useState<MemberSignalDTO[]>([]);
  const seenSignalIdsRef = useRef<Set<string>>(new Set());
  const initialLoadedRef = useRef(false);

  // Live ticks map
  const [liveTicks, setLiveTicks] = useState<
    Record<string, { currentPrice: number; priceChangePercent?: number | null; updatedAt: number }>
  >({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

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
      setLastTickAt(Date.now());
    } finally {
      setLoading(false);
    }
  }, [isAr, isPreview]);

  useEffect(() => {
    loadMemberData();
  }, [loadMemberData]);

  // Connect safe Member SSE stream
  const esRef = useRef<EventSource | null>(null);
  useEffect(() => {
    if (isPreview) return;
    const memToken = getMemorySessionToken();
    const streamUrl = memToken
      ? `/api/member/stream?token=${encodeURIComponent(memToken)}`
      : '/api/member/stream';
    const es = new EventSource(streamUrl, { withCredentials: true });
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
          for (const tk of parsed.ticks) {
            if (typeof tk.currentPrice === 'number' && tk.currentPrice > 0) {
              nextMap[tk.symbol] = {
                currentPrice: tk.currentPrice,
                priceChangePercent: tk.priceChangePercent,
                updatedAt: tk.updatedAt,
              };
            }
          }
          setLiveTicks((prev) => ({ ...prev, ...nextMap }));
          setLastTickAt(Date.now());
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
    const base = signals.length === 0 ? PREVIEW_SAMPLE_SIGNALS : signals;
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

  useEffect(() => {
    if (!effectiveSignals.length) return;
    if (!initialLoadedRef.current) {
      for (const s of effectiveSignals) {
        seenSignalIdsRef.current.add(s.id);
      }
      initialLoadedRef.current = true;
      return;
    }
    const brandNew = effectiveSignals.filter(
      (s) => !seenSignalIdsRef.current.has(s.id) && (s.status === 'published' || s.status === 'active')
    );
    if (brandNew.length > 0) {
      for (const s of brandNew) {
        seenSignalIdsRef.current.add(s.id);
      }
      setPopupToasts((prev) => [...brandNew, ...prev].slice(0, 3));
    }
  }, [effectiveSignals]);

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

    // Rail category quick filter
    if (railTab === 'early') {
      list = list.filter(
        (s) => s.strategyId === 'earlyDetection' || s.strategyId === 'preBreakout'
      );
    } else if (railTab === 'breakout') {
      list = list.filter((s) => s.strategyId === 'breakout');
    } else if (railTab === 'scalping') {
      list = list.filter(
        (s) => s.strategyId === 'scalpingExplosion' || s.strategyId === 'scalping'
      );
    } else if (railTab === 'strong') {
      list = list.filter((s) => s.score >= 75);
    }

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
  }, [activeSignals, config, railTab, search, sortBy, statusFilter, strategyFilter, tfFilter]);

  const latestFeed = useMemo(
    () =>
      [...activeSignals]
        .sort((a, b) => (b.publishedAt || b.detectedAt) - (a.publishedAt || a.detectedAt))
        .slice(0, 5),
    [activeSignals]
  );

  const realKpiMetrics = useMemo(() => {
    const now = Date.now();
    const breakoutsCount = activeSignals.filter(
      (s) => s.strategyId === 'breakout' || s.strategyId === 'scalpingExplosion'
    ).length;
    const preBreakoutCount = activeSignals.filter(
      (s) => s.strategyId === 'earlyDetection' || s.strategyId === 'preBreakout'
    ).length;
    const todayCount = effectiveSignals.filter(
      (s) => now - (s.publishedAt || s.detectedAt) <= 86_400_000
    ).length;
    const allCount = effectiveSignals.length;

    const scoreSeries = activeSignals
      .slice(0, 10)
      .map((s) => s.score)
      .reverse();

    const resolved = effectiveSignals.filter(
      (s) =>
        s.outcomeSummary?.finalReturnPct !== null &&
        s.outcomeSummary?.finalReturnPct !== undefined
    );
    const wins = resolved.filter((s) => (s.outcomeSummary?.finalReturnPct ?? 0) > 0);
    const winRatePct =
      resolved.length > 0 ? Math.round((wins.length / resolved.length) * 100) : null;

    const avgScore =
      activeSignals.length > 0
        ? Math.round(activeSignals.reduce((acc, s) => acc + s.score, 0) / activeSignals.length)
        : null;

    const returnsPool: number[] = [];
    for (const s of effectiveSignals) {
      if (typeof s.outcomeSummary?.maxFavorableMovePct === 'number') {
        returnsPool.push(s.outcomeSummary.maxFavorableMovePct);
      } else if (typeof s.outcomeSummary?.finalReturnPct === 'number') {
        returnsPool.push(s.outcomeSummary.finalReturnPct);
      } else if (s.entryPrice && s.currentPrice && s.entryPrice > 0) {
        returnsPool.push(((s.currentPrice - s.entryPrice) / s.entryPrice) * 100);
      }
    }
    const bestReturnPct = returnsPool.length > 0 ? Math.max(...returnsPool) : null;

    return {
      breakoutsCount,
      preBreakoutCount,
      todayCount,
      allCount,
      scoreSeries,
      winRatePct,
      resolvedCount: resolved.length,
      avgScore,
      bestReturnPct,
    };
  }, [activeSignals, effectiveSignals]);

  const availableStrategies = useMemo(() => {
    if (!config?.filters.hideEmptyOptions) {
      return strategies.length
        ? strategies
        : [
            {
              strategyKey: 'earlyDetection',
              nameAr: 'الاكتشاف المبكر',
              nameEn: 'Early Detection',
              isEnabled: true,
            },
            {
              strategyKey: 'preBreakout',
              nameAr: 'ما قبل الاختراق',
              nameEn: 'Pre-Breakout',
              isEnabled: true,
            },
            {
              strategyKey: 'breakout',
              nameAr: 'الاختراق المؤكد',
              nameEn: 'Breakout',
              isEnabled: true,
            },
            {
              strategyKey: 'scalpingExplosion',
              nameAr: 'انفجار السكالبينج',
              nameEn: 'Scalping Ignition',
              isEnabled: true,
            },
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
      <div className="min-h-screen bg-[#070A16] text-slate-100 flex items-center justify-center p-8">
        <div className="text-sm text-slate-400">
          {isAr ? 'جاري تحميل محطة الإشارات الحية...' : 'Loading live signals terminal...'}
        </div>
      </div>
    );
  }

  if (error || !config) {
    return (
      <div className="min-h-screen bg-[#070A16] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#101A31] border border-[#122B36] rounded-xl p-6 text-center space-y-4">
          <p className="text-sm text-rose-300">{error || 'Portal unavailable'}</p>
          <button
            type="button"
            onClick={loadMemberData}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#38D6C5] text-[#04120D]"
          >
            {isAr ? 'إعادة المحاولة' : 'Retry'}
          </button>
        </div>
      </div>
    );
  }

  const orderedSections = [...config.sections].sort((a, b) => a.order - b.order);
  const el = config.elements;
  const visibleMap = new Map<MemberPageSectionId, { visible: boolean; mobileVisible: boolean }>(
    orderedSections.map((s) => [s.id, { visible: s.visible, mobileVisible: s.mobileVisible }])
  );
  const isSectionShown = (id: MemberPageSectionId): boolean => {
    const sec = visibleMap.get(id);
    if (!sec || !sec.visible) return false;
    if (isMobilePreview && !sec.mobileVisible) return false;
    return true;
  };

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

  const resetToRadar = () => {
    setRailTab('radar');
    setStrategyFilter('');
    setTfFilter('');
    setStatusFilter('');
    setSearch('');
  };

  const railNavItems: Array<{
    id: RailTabId;
    label: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'radar', label: isAr ? 'الرادار' : 'Radar', icon: Home },
    { id: 'early', label: isAr ? 'المبكرة' : 'Early', icon: Zap },
    { id: 'breakout', label: isAr ? 'الاختراقات' : 'Breakout', icon: TrendingUp },
    { id: 'scalping', label: 'Scalping', icon: Flame },
    { id: 'strong', label: isAr ? 'القوية' : 'Strong', icon: Star },
    { id: 'history', label: isAr ? 'السجل' : 'History', icon: FileText },
    { id: 'results', label: isAr ? 'النتائج' : 'Results', icon: BarChart2 },
  ];

  const categoryQuickTabs: Array<{ id: RailTabId; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'radar', label: isAr ? 'الكل' : 'All', icon: Radar },
    { id: 'early', label: isAr ? 'مبكرة' : 'Early', icon: Zap },
    { id: 'breakout', label: isAr ? 'اختراق' : 'Breakout', icon: TrendingUp },
    { id: 'scalping', label: 'Scalping', icon: Flame },
    { id: 'strong', label: isAr ? 'قوية' : 'Strong', icon: Star },
  ];

  const isCustomArTitle =
    config.general.platformNameAr && !config.general.platformNameAr.includes('بوابة الإشارات الحية');
  const isCustomEnTitle =
    config.general.platformNameEn && !config.general.platformNameEn.includes('Live Signals Portal');
  const heroHeadline = isAr
    ? isCustomArTitle
      ? config.general.platformNameAr
      : 'رادار الفرص المبكرة'
    : isCustomEnTitle
      ? config.general.platformNameEn
      : 'Early Opportunity Radar';

  const heroSubtitle = isAr
    ? config.general.shortDescriptionAr || 'اكتشف حركة السوق قبل أن يلاحظها الجميع'
    : config.general.shortDescriptionEn || 'Spot validated market momentum before the crowd';

  const lastUpdateTime = new Date(lastTickAt).toLocaleTimeString(isAr ? 'en-GB' : 'en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const renderSignalCard = (sig: MemberSignalDTO) => {
    const st = formatStatusLabel(sig.status, isAr);
    const stage = getStrategyStageBadge(sig.strategyId, isAr);
    const snap = sig.snapshot;
    const entryVal = snap.entryPrice ?? sig.entryPrice;
    const currentVal = sig.currentPrice;
    const liveDeltaPct =
      entryVal && currentVal && entryVal > 0
        ? ((currentVal - entryVal) / entryVal) * 100
        : sig.priceChangePercent;

    const reasonText = isAr
      ? snap.reasonAr || snap.reasonsAr?.[0] || sig.strategyLabelAr
      : snap.reason || snap.reasonsEn?.[0] || sig.strategyLabelEn;

    const advice = evaluateAnalysisAdvice({
      symbol: sig.symbol,
      totalScore: sig.score,
      reliabilityScore: typeof snap.reliabilityScore === 'number' ? snap.reliabilityScore : undefined,
      primaryIndicators: { rsi: snap.rsi },
    });

    return (
      <article
        key={sig.id}
        onClick={() => openDetail(sig)}
        className="group relative cursor-pointer overflow-hidden transition-all duration-300 rounded-2xl bg-[#0B1321] border border-[#1E2E4A] hover:border-[#38D6C5]/70 hover:shadow-[0_12px_45px_rgba(0,0,0,0.6)] p-5 space-y-4"
      >
        {/* Top Accent Gradient Line */}
        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-[#38D6C5] via-[#38BDF8] to-[#A78BFA] opacity-80 group-hover:opacity-100 transition-opacity" />

        {/* Top Header Row: Emblem + Symbol + Status + Stage + Telegram Badge */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <CoinEmblem baseAsset={sig.baseAsset} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono bg-[#111C33] px-2.5 py-1 rounded-lg border border-[#233554] text-lg sm:text-xl font-extrabold text-white tracking-wide flex items-center gap-1.5 shadow-xs">
                  <span>{sig.baseAsset}</span>
                  <span className="text-[#F0B90B] text-xs font-bold">/USDT</span>
                </span>
                <span className="text-xs font-mono font-bold text-slate-400 bg-[#101A2E] px-2 py-0.5 rounded border border-[#1F2E4A]">
                  {sig.timeframe}
                </span>
                {el.showSignalStatus && (
                  <span className={`text-[11px] font-medium ${st.tone}`}>· {st.label}</span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono mt-1">
                <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" aria-hidden="true" />
                <span className="text-slate-300 font-semibold">{isAr ? sig.strategyLabelAr : sig.strategyLabelEn}</span>
                <span className="text-slate-600">·</span>
                <span className="text-slate-400">BINANCE SPOT</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Analysis Advice Badge */}
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-[11px] font-bold ${
                advice.tone === 'emerald'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : advice.tone === 'amber'
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                    : advice.tone === 'sky'
                      ? 'border-sky-500/40 bg-sky-500/15 text-sky-200'
                      : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
              }`}
            >
              <span>{isAr ? advice.textAr : advice.textEn}</span>
            </span>

            {/* Telegram Delivery Pill */}
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-300 text-[11px] font-bold tracking-wide uppercase">
              <span className="text-sm">📢</span>
              <span>{(isAr ? snap.telegramAlertTypeAr : snap.telegramAlertType) || stage.tag}</span>
            </span>

            {/* Score Pill */}
            <div className="flex items-center gap-1 px-3 py-1 rounded-lg border border-[#38D6C5]/30 bg-[#38D6C5]/10 font-mono text-xs font-extrabold text-[#38D6C5]">
              <span>★</span>
              <span>{sig.score}/100</span>
            </div>
          </div>
        </div>

        {/* 3-Zone Body: Score Gauge | Entry, Live Price & Targets Ladder | Candlestick Preview */}
        <div
          className={`grid gap-4 items-center ${
            isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-12'
          }`}
        >
          {/* Gauge column */}
          <div className={isMobilePreview ? '' : 'md:col-span-3 flex flex-col items-center justify-center'}>
            <ScoreGaugeSvg score={sig.score} />
            <span className="text-[11px] font-mono text-emerald-400 font-semibold mt-1">
              {snap.reliabilityScore ? `${snap.reliabilityScore}% ${isAr ? 'اعتمادية' : 'Rel.'}` : isAr ? 'إشارة ممتازة' : 'Strong Signal'}
            </span>
          </div>

          {/* Pricing & Targets column */}
          <div className={`${isMobilePreview ? '' : 'md:col-span-5'} space-y-3`}>
            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-[#060D1A] border border-[#162238]">
              {el.showEntryZone && entryVal !== null && entryVal !== undefined && (
                <div>
                  <div className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                    {isAr ? 'سعر الدخول' : 'Entry Price'}
                  </div>
                  <div className="text-base sm:text-lg font-black font-mono tabular-nums text-white mt-0.5">
                    ${formatPrice(entryVal)}
                  </div>
                </div>
              )}

              {el.showSignalPrice && currentVal !== null && (
                <div>
                  <div className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                    {isAr ? 'السعر الحالي' : 'Live Binance'}
                  </div>
                  <div className="flex items-baseline gap-1.5 mt-0.5">
                    <span className="text-base sm:text-lg font-black font-mono tabular-nums text-slate-100">
                      ${formatPrice(currentVal)}
                    </span>
                    {typeof liveDeltaPct === 'number' && Number.isFinite(liveDeltaPct) && (
                      <span
                        className={`text-xs font-bold font-mono tabular-nums ${
                          liveDeltaPct >= 0 ? 'text-[#10B981]' : 'text-rose-400'
                        }`}
                      >
                        {liveDeltaPct >= 0 ? '▲ +' : '▼ '}{formatPct(Math.abs(liveDeltaPct))}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Target Matrix / SL */}
            {el.showTargetsAndSl && sig.showFullDetails && (snap.tp1 || snap.tp2 || snap.tp3 || snap.stopLoss) && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono tabular-nums">
                {snap.tp1 && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-2 flex flex-col justify-between">
                    <span className="text-[10px] font-bold text-emerald-400">TP1</span>
                    <span className="text-white font-black">${formatPrice(snap.tp1)}</span>
                  </div>
                )}
                {snap.tp2 && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-2 flex flex-col justify-between">
                    <span className="text-[10px] font-bold text-emerald-400">TP2</span>
                    <span className="text-white font-black">${formatPrice(snap.tp2)}</span>
                  </div>
                )}
                {snap.tp3 && (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-2 flex flex-col justify-between">
                    <span className="text-[10px] font-bold text-emerald-400">TP3</span>
                    <span className="text-white font-black">${formatPrice(snap.tp3)}</span>
                  </div>
                )}
                {snap.stopLoss && (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-2 flex flex-col justify-between">
                    <span className="text-[10px] font-bold text-rose-400">SL (وقف)</span>
                    <span className="text-white font-black">${formatPrice(snap.stopLoss)}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Mini Candlestick / Chart Preview */}
          {el.showMiniCharts && (
            <div className={isMobilePreview ? '' : 'md:col-span-4'}>
              <SignalMiniCandlesSvg
                sparkline={snap.sparkline}
                entryPrice={entryVal}
                currentPrice={currentVal}
              />
            </div>
          )}
        </div>

        {/* Indicators Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl bg-[#070D18] border border-[#162238] text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {snap.rsi !== undefined && (
              <div className="flex items-center gap-1.5 font-mono">
                <span className="text-slate-400 text-[11px]">RSI:</span>
                <span className="font-bold text-indigo-400">{snap.rsi.toFixed(1)}</span>
              </div>
            )}
            {snap.volumeRatio20 !== undefined && (
              <div className="flex items-center gap-1.5 font-mono">
                <span className="text-slate-400 text-[11px]">Volume:</span>
                <span className="font-bold text-sky-400">{snap.volumeRatio20.toFixed(2)}x</span>
              </div>
            )}
            {snap.macdHistogram !== undefined && (
              <div className="flex items-center gap-1.5 font-mono">
                <span className="text-slate-400 text-[11px]">MACD:</span>
                <span className={`font-bold ${snap.macdHistogram >= 0 ? 'text-[#10B981]' : 'text-rose-400'}`}>
                  {snap.macdHistogram >= 0 ? '+' : ''}{snap.macdHistogram.toFixed(2)}
                </span>
              </div>
            )}
            {snap.riskRewardRatio && (
              <div className="flex items-center gap-1.5 font-mono">
                <span className="text-slate-400 text-[11px]">R:R:</span>
                <span className="font-bold text-amber-300">1:{snap.riskRewardRatio.toFixed(2)}</span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
            <span className="inline-flex items-center gap-1 text-slate-300">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>
                {isAr ? 'وقت الصفقة:' : 'Time:'} {formatTime(sig.publishedAt || sig.detectedAt, lang)} ({getSignalElapsedInfo(sig.publishedAt || sig.detectedAt, nowMs, lang).text})
              </span>
            </span>
            <span className="text-slate-600">·</span>
            {(() => {
              const candleRem = getCandleRemainingInfo(sig.timeframe, nowMs, lang);
              return (
                <span className={candleRem.closingSoon ? 'text-[#F0B90B] font-bold' : 'text-[#10B981] font-bold'}>
                  {candleRem.text} ({sig.timeframe})
                </span>
              );
            })()}
          </div>
        </div>

        {/* Rationale line */}
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <span className="text-[#F0B90B] shrink-0 text-sm">💡</span>
          <span className="text-slate-400 shrink-0">{isAr ? 'أسباب الدخول:' : 'Rationale:'}</span>
          <span className="text-slate-200 truncate">{reasonText}</span>
        </div>

        {/* Footer Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#162238]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openDetail(sig);
            }}
            className="py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors shadow-md shadow-sky-600/20"
          >
            <BarChart2 className="w-4 h-4" />
            <span>{isAr ? 'تفاصيل التحليل' : 'Analysis Details'}</span>
          </button>

          {sig.binanceUrl ? (
            <a
              href={sig.binanceUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="py-2.5 px-4 rounded-xl bg-[#F0B90B] hover:bg-[#ffc91b] text-[#050C09] text-xs font-black inline-flex items-center justify-center gap-1.5 transition-colors shadow-md shadow-[#F0B90B]/20"
            >
              <span>Binance Spot</span>
              <ArrowUpRight className="w-4 h-4" />
            </a>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openDetail(sig);
              }}
              className="py-2.5 px-4 rounded-xl bg-[#111C33] hover:bg-[#1A2A4D] border border-[#233554] text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>{isAr ? 'عرض الإعداد' : 'View Setup'}</span>
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      data-member-card-style={config?.cards.template === 'compact' ? 'compact' : 'glow'}
      className={`${isPreview ? 'min-h-[700px]' : 'min-h-screen'} bg-[#070A16] text-slate-100 flex flex-col member-portal-root ${
        isMobilePreview ? 'max-w-[420px] mx-auto border-x border-[#263452]' : ''
      }`}
    >
      {/* Isolated Demo Banner */}
      {isDemo && (
        <div className="bg-amber-500/15 border-b border-amber-500/40 px-4 py-2 text-center">
          <div className="max-w-[1480px] mx-auto flex items-center justify-center gap-2 text-xs font-semibold text-amber-300">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              {isAr
                ? demoBanner?.bannerTextAr || 'وضع تجريبي — بيانات غير حقيقية ومفصولة عن النتائج الفعلية'
                : demoBanner?.bannerTextEn || 'DEMO MODE — SIMULATED DATA ONLY (ISOLATED)'}
            </span>
          </div>
        </div>
      )}

      {/* Terminal Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#202944] bg-[#090F20]/90 backdrop-blur px-3 sm:px-6 h-15 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-full bg-[#09211D] border border-[#38D6C5]/50 flex items-center justify-center text-[#38D6C5] shrink-0">
            <Radar className="w-5 h-5" />
          </div>
          <div className="min-w-0 leading-tight">
            <div className="text-sm sm:text-base font-extrabold tracking-tight text-white whitespace-nowrap truncate">
              CRYPTO<span className="text-[#38D6C5]">SCANNER</span>
            </div>
            <div className="text-[10px] tracking-[0.16em] uppercase text-slate-400 font-medium hidden sm:block">
              LIVE SIGNALS TERMINAL
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {!isPreview && (
            <div className="hidden sm:flex flex-col items-end leading-tight me-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#0A251D] border border-[#38D6C5]/50 text-[11px] font-bold text-[#38D6C5]">
                <span>LIVE</span>
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    streamConnected ? 'bg-[#38D6C5] animate-pulse' : 'bg-emerald-400'
                  }`}
                />
              </span>
              <span className="text-[10px] font-mono tabular-nums text-slate-400 mt-0.5">
                {isAr ? `آخر تحديث: ${lastUpdateTime}` : `Updated: ${lastUpdateTime}`}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border border-[#2A3858] bg-[#111C33] text-slate-200 hover:border-[#38D6C5]/50 whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5 text-[#38D6C5]" />
            <span>{isAr ? 'العربية' : 'EN'}</span>
          </button>

          {!isPreview && (
            <button
              type="button"
              onClick={loadMemberData}
              title={isAr ? 'تحديث' : 'Refresh'}
              className="p-2 rounded-lg border border-[#2A3858] bg-[#111C33] text-slate-300 hover:text-white hover:border-[#38D6C5]/50 shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}

          {user.role === 'admin' && !isPreview && onNavigate && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('/admin/strategy-intelligence')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border border-[#0F9D78]/60 bg-[#0F9D78]/15 text-[#38D6C5] hover:bg-[#0F9D78]/25 whitespace-nowrap shrink-0 shadow-sm"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isAr ? 'مركز ذكاء الاستراتيجيات' : 'Strategy Intel Center'}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/admin/users')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-teal-200 bg-teal-50 text-teal-800 hover:bg-[#38D6C5]/20 whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isAr ? 'لوحة الإدارة' : 'Admin Console'}</span>
              </button>
            </>
          )}

          {!isPreview && (
            <button
              type="button"
              onClick={onLogout}
              title={isAr ? 'خروج' : 'Logout'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#2A3858] bg-[#111C33] text-slate-300 hover:border-rose-500/50 hover:text-rose-300 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{isAr ? 'خروج' : 'Logout'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Appearance is selected and published by the administrator. */}
      {!isPreview && (
        <div className="mx-auto w-full max-w-[1600px] px-3 sm:px-6 pt-3">
          <div className="flex items-center gap-2 rounded-xl border border-[#263852] bg-[#101C31]/80 px-4 py-2.5 text-[11px] text-slate-400">
            <LayoutGrid className="h-4 w-4 text-[#38D6C5]" />
            <span>{isAr ? 'يعرض هذا الحساب التصميم الذي اعتمدته الإدارة.' : 'This portal uses the appearance published by the administrator.'}</span>
            <span className="ms-auto rounded-full border border-[#38D6C5]/30 bg-[#38D6C5]/10 px-2 py-1 font-semibold text-[#5CE6D6]">
              {config?.cards.template === 'compact' ? 'INSTITUTIONAL' : config?.cards.template === 'detailed' ? 'PREMIUM DETAILED' : 'INSTITUTIONAL'}
            </span>
          </div>
        </div>
      )}

      {/* Shell Body: Vertical Rail + Main Terminal Area */}
      <div className="flex-1 flex min-w-0 w-full max-w-[1600px] mx-auto">
        {/* Desktop Vertical Navigation Rail */}
        {!isMobilePreview && (
          <aside className="hidden md:flex w-44 shrink-0 flex-col justify-between bg-[#0B1224] border-e border-[#202944] p-3">
            <nav className="space-y-1.5" aria-label={isAr ? 'قائمة المحطة' : 'Terminal Navigation'}>
              {railNavItems.map((item) => {
                const Icon = item.icon;
                const active = railTab === item.id && !localDetailSignal;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setLocalDetailSignal(null);
                      setRailTab(item.id);
                    }}
                    className={`w-full flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-xl text-xs font-semibold transition-all border ${
                      active
                        ? 'bg-gradient-to-b from-[#38D6C5]/20 to-[#08221B] text-[#5CE6D6] border-[#38D6C5]/45 shadow-[0_0_18px_rgba(16,185,129,0.12)]'
                        : 'bg-transparent border-transparent text-slate-400 hover:text-white hover:bg-[#091820]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-[#38D6C5]' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Bottom Promo Box */}
            <div className="mt-6 rounded-xl bg-gradient-to-b from-[#0A1E24] to-[#061117] border border-[#163B43] p-3 text-center space-y-2.5">
              <div className="w-9 h-9 mx-auto rounded-full bg-[#A78BFA]/15 border border-[#A78BFA]/40 flex items-center justify-center text-[#A78BFA]">
                <Rocket className="w-4 h-4" />
              </div>
              <p className="text-[11px] leading-relaxed font-semibold text-slate-200">
                {isAr
                  ? 'كن دائماً في المقدمة مع CryptoScanner'
                  : 'Stay ahead of the market with CryptoScanner'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setLocalDetailSignal(null);
                  resetToRadar();
                }}
                className="w-full py-1.5 px-2 rounded-lg bg-[#38D6C5] hover:bg-[#0ea271] text-[#04140E] text-[11px] font-bold transition-colors"
              >
                {isAr ? '← متابعة الإشارات' : 'Follow Signals →'}
              </button>
            </div>
          </aside>
        )}

        {/* Main Workspace Content */}
        <main className="flex-1 min-w-0 p-3 sm:p-5 space-y-5">
          {/* Mobile / Compact Quick Nav Strip */}
          <div className={`${isMobilePreview ? 'flex' : 'flex md:hidden'} items-center gap-1.5 overflow-x-auto pb-1`}>
            {railNavItems.map((item) => {
              const Icon = item.icon;
              const active = railTab === item.id && !localDetailSignal;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setLocalDetailSignal(null);
                    setRailTab(item.id);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 border ${
                    active
                      ? 'bg-[#38D6C5]/20 border-[#38D6C5] text-[#5CE6D6]'
                      : 'bg-[#101A31] border-[#2A3858] text-slate-300'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {localDetailSignal ? (
            /* Signal Detail Inspection View */
            <div className="space-y-5">
              <button
                type="button"
                onClick={closeDetail}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#2A3858] bg-[#111C33] text-slate-200 hover:border-[#38D6C5]/50"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{isAr ? 'العودة إلى الإشارات' : 'Back to Signals'}</span>
              </button>

              <div className="relative overflow-hidden rounded-[1.7rem] bg-[radial-gradient(ellipse_at_top_right,rgba(167,139,250,0.12),transparent_38%),linear-gradient(145deg,#121D37,#090F20)] border border-[#344568] p-5 sm:p-7 space-y-6 shadow-[0_24px_70px_rgba(0,0,0,0.34)]">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#263452] pb-4">
                  <div className="flex items-center gap-3.5">
                    <CoinEmblem baseAsset={localDetailSignal.baseAsset} />
                    <div>
                      <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                        {localDetailSignal.customTitle || `${localDetailSignal.baseAsset}/USDT`}
                      </h2>
                      <p className="text-xs text-slate-400 mt-1 font-mono">
                        BINANCE SPOT · {localDetailSignal.timeframe} ·{' '}
                        {isAr ? localDetailSignal.strategyLabelAr : localDetailSignal.strategyLabelEn}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <ScoreGaugeSvg score={localDetailSignal.score} />
                    <div className="text-end">
                      <div className={`text-xs font-bold ${formatStatusLabel(localDetailSignal.status, isAr).tone}`}>
                        {formatStatusLabel(localDetailSignal.status, isAr).label}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        {formatDateTime(localDetailSignal.publishedAt || localDetailSignal.detectedAt, lang)}
                      </div>
                    </div>
                  </div>
                </div>

                <SignalMiniCandlesSvg
                  sparkline={localDetailSignal.snapshot.sparkline}
                  entryPrice={localDetailSignal.snapshot.entryPrice ?? localDetailSignal.entryPrice}
                  currentPrice={localDetailSignal.currentPrice}
                  tall
                />

                <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
                  <div className="p-3.5 rounded-2xl bg-gradient-to-br from-[#172441] to-[#0B1224] border border-[#344568] shadow-inner">
                    <div className="text-slate-400">{isAr ? 'السعر وقت الإشارة' : 'Entry'}</div>
                    <div className="font-mono tabular-nums text-white font-bold mt-1 text-sm">
                      {localDetailSignal.entryPrice !== null
                        ? `$${formatPrice(localDetailSignal.entryPrice)}`
                        : '—'}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-gradient-to-br from-[#172441] to-[#0B1224] border border-[#344568] shadow-inner">
                    <div className="text-slate-400">{isAr ? 'السعر الحالي' : 'Current Price'}</div>
                    <div className="font-mono tabular-nums text-white font-bold mt-1 text-sm">
                      {localDetailSignal.currentPrice !== null
                        ? `$${formatPrice(localDetailSignal.currentPrice)}`
                        : '—'}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-gradient-to-br from-[#172441] to-[#0B1224] border border-[#344568] shadow-inner">
                    <div className="text-slate-400">TP1</div>
                    <div className="font-mono tabular-nums text-[#38D6C5] font-bold mt-1 text-sm">
                      {localDetailSignal.snapshot.tp1
                        ? `$${formatPrice(localDetailSignal.snapshot.tp1)}`
                        : '—'}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-gradient-to-br from-[#172441] to-[#0B1224] border border-[#344568] shadow-inner">
                    <div className="text-slate-400">TP2</div>
                    <div className="font-mono tabular-nums text-emerald-300 font-bold mt-1 text-sm">
                      {localDetailSignal.snapshot.tp2
                        ? `${formatPrice(localDetailSignal.snapshot.tp2)}`
                        : '—'}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-gradient-to-br from-[#172441] to-[#0B1224] border border-[#344568] shadow-inner">
                    <div className="text-slate-400">TP3</div>
                    <div className="font-mono tabular-nums text-emerald-200 font-bold mt-1 text-sm">
                      {localDetailSignal.snapshot.tp3
                        ? `${formatPrice(localDetailSignal.snapshot.tp3)}`
                        : '—'}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-gradient-to-br from-[#172441] to-[#0B1224] border border-[#344568] shadow-inner">
                    <div className="text-slate-400">{isAr ? 'وقف الخسارة' : 'Stop Loss'}</div>
                    <div className="font-mono tabular-nums text-rose-400 font-bold mt-1 text-sm">
                      {localDetailSignal.snapshot.stopLoss
                        ? `$${formatPrice(localDetailSignal.snapshot.stopLoss)}`
                        : '—'}
                    </div>
                  </div>
                </div>

                {(localDetailSignal.snapshot.reasonsAr?.length ||
                  localDetailSignal.snapshot.reasonsEn?.length) && (
                  <div className="rounded-2xl bg-[#101A31] border border-[#344568] p-4 shadow-inner space-y-2">
                    <h3 className="text-sm font-bold text-white">
                      {isAr ? 'أسباب الإشارة الموثقة' : 'Verified Signal Rationale'}
                    </h3>
                    <ul className="space-y-1.5 text-xs text-slate-300 list-disc list-inside">
                      {(isAr
                        ? localDetailSignal.snapshot.reasonsAr || []
                        : localDetailSignal.snapshot.reasonsEn || []
                      ).map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {(localDetailSignal.snapshot.telegramAlertType ||
                  localDetailSignal.snapshot.indicatorsSummary ||
                  localDetailSignal.snapshot.riskFactors ||
                  localDetailSignal.snapshot.strategySummary ||
                  localDetailSignal.snapshot.entryProximity ||
                  (localDetailSignal.snapshot.strategyVotes?.length || 0) > 0) && (
                  <div className="rounded-2xl bg-[#101A31] border border-[#344568] p-4 shadow-inner space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-white">
                        {isAr ? 'تفاصيل رسالة Telegram الأصلية' : 'Original Telegram Alert Details'}
                      </h3>
                      {localDetailSignal.snapshot.telegramDeliveryConfirmed && (
                        <span className="text-[10px] rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-300">
                          {isAr ? 'تم الإرسال بنجاح' : 'Telegram delivered'}
                        </span>
                      )}
                    </div>

                    {localDetailSignal.snapshot.telegramStatusAr ||
                    localDetailSignal.snapshot.telegramStatus ? (
                      <div className="text-xs text-slate-300">
                        <span className="text-slate-500">{isAr ? 'حالة الإشارة: ' : 'Signal state: '}</span>
                        {isAr
                          ? localDetailSignal.snapshot.telegramStatusAr
                          : localDetailSignal.snapshot.telegramStatus}
                      </div>
                    ) : null}

                    {localDetailSignal.snapshot.entryProximity && (
                      <div className="text-xs text-cyan-200">
                        {isAr ? 'القرب من الدخول: ' : 'Entry proximity: '}
                        {localDetailSignal.snapshot.entryProximity}
                      </div>
                    )}

                    {localDetailSignal.snapshot.indicatorsSummary && (
                      <div>
                        <div className="text-[11px] text-slate-500 mb-1">
                          {isAr ? 'ملخص المؤشرات' : 'Indicators Summary'}
                        </div>
                        <p className="text-xs leading-6 text-slate-200 break-words">
                          {localDetailSignal.snapshot.indicatorsSummary}
                        </p>
                      </div>
                    )}

                    {localDetailSignal.snapshot.strategySummary && (
                      <div>
                        <div className="text-[11px] text-slate-500 mb-1">
                          {isAr ? 'توافق الاستراتيجيات' : 'Strategy Confluence'}
                        </div>
                        <p className="text-xs leading-6 text-slate-200">
                          {localDetailSignal.snapshot.strategySummary}
                        </p>
                      </div>
                    )}

                    {(localDetailSignal.snapshot.alignedStrategiesCount !== undefined ||
                      localDetailSignal.snapshot.reliabilityScore !== undefined) && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {localDetailSignal.snapshot.alignedStrategiesCount !== undefined && (
                          <div className="rounded-lg bg-[#0A1820] p-2.5">
                            <div className="text-[10px] text-slate-500">
                              {isAr ? 'الاستراتيجيات المتوافقة' : 'Aligned Strategies'}
                            </div>
                            <div className="text-sm font-bold text-white mt-1">
                              {localDetailSignal.snapshot.alignedStrategiesCount}
                              {localDetailSignal.snapshot.totalStrategies !== undefined
                                ? ` / ${localDetailSignal.snapshot.totalStrategies}`
                                : ''}
                            </div>
                          </div>
                        )}
                        {localDetailSignal.snapshot.reliabilityScore !== undefined && (
                          <div className="rounded-lg bg-[#0A1820] p-2.5">
                            <div className="text-[10px] text-slate-500">
                              {isAr ? 'الاعتمادية' : 'Reliability'}
                            </div>
                            <div className="text-sm font-bold text-emerald-300 mt-1">
                              {localDetailSignal.snapshot.reliabilityScore}/100
                            </div>
                            {localDetailSignal.snapshot.reliabilityLabel && (
                              <div className="text-[10px] text-slate-400 mt-1">
                                {localDetailSignal.snapshot.reliabilityLabel}
                              </div>
                            )}
                          </div>
                        )}
                        {localDetailSignal.snapshot.tradesSurgeRatio !== undefined && (
                          <div className="rounded-lg bg-[#0A1820] p-2.5">
                            <div className="text-[10px] text-slate-500">Trades Surge</div>
                            <div className="text-sm font-bold text-white mt-1">
                              {localDetailSignal.snapshot.tradesSurgeRatio.toFixed(2)}x
                            </div>
                          </div>
                        )}
                        {localDetailSignal.snapshot.spreadPct !== undefined &&
                          localDetailSignal.snapshot.spreadPct !== null && (
                            <div className="rounded-lg bg-[#0A1820] p-2.5">
                              <div className="text-[10px] text-slate-500">Spread</div>
                              <div className="text-sm font-bold text-white mt-1">
                                {localDetailSignal.snapshot.spreadPct.toFixed(3)}%
                              </div>
                            </div>
                          )}
                      </div>
                    )}

                    {localDetailSignal.snapshot.strategyVotes?.length ? (
                      <div>
                        <div className="text-[11px] text-slate-500 mb-2">
                          {isAr ? 'تفصيل تصويت الاستراتيجيات' : 'Strategy Votes'}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {localDetailSignal.snapshot.strategyVotes.map((vote) => (
                            <div key={vote.id} className="flex items-center justify-between gap-3 rounded-lg bg-[#0A1820] px-3 py-2">
                              <span className="text-xs text-slate-200">
                                {isAr ? vote.labelAr : vote.labelEn}
                              </span>
                              <span className={`text-xs font-mono font-bold ${vote.aligned ? 'text-emerald-300' : 'text-slate-400'}`}>
                                {vote.score}/100 {vote.aligned ? '✓' : '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {(localDetailSignal.snapshot.riskFactorsAr ||
                      localDetailSignal.snapshot.riskFactors) && (
                      <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3">
                        <div className="text-[11px] font-bold text-amber-300 mb-1">
                          {isAr ? 'عوامل المخاطرة والتنبيهات' : 'Risk Factors & Warnings'}
                        </div>
                        <p className="text-xs leading-6 text-slate-300">
                          {isAr
                            ? localDetailSignal.snapshot.riskFactorsAr || localDetailSignal.snapshot.riskFactors
                            : localDetailSignal.snapshot.riskFactors || localDetailSignal.snapshot.riskFactorsAr}
                        </p>
                      </div>
                    )}

                    {localDetailSignal.snapshot.telegramDeliveredAt && (
                      <div className="text-[10px] text-slate-500">
                        {isAr ? 'وقت تأكيد الإرسال: ' : 'Telegram delivery confirmed: '}
                        {formatDateTime(localDetailSignal.snapshot.telegramDeliveredAt, lang)}
                      </div>
                    )}
                  </div>
                )}

                {el.showBinanceLink && localDetailSignal.binanceUrl && (
                  <div className="pt-1">
                    <a
                      href={localDetailSignal.binanceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-xl bg-[#A78BFA] hover:bg-[#e5ae06] text-[#050C09]"
                    >
                      <span>{isAr ? 'مراجعة الزوج على Binance Spot' : 'Inspect on Binance Spot'}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}
              </div>
            </div>
          ) : railTab === 'history' || railTab === 'results' ? (
            /* History / Results Rail Tab View */
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-white">
                    {railTab === 'results'
                      ? isAr
                        ? 'نتائج الإشارات السابقة'
                        : 'Past Signals & Outcomes'
                      : isAr
                        ? 'سجل الإشارات والأزواج المعتمدة'
                        : 'Signals History & Approved Pairs'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {isAr
                      ? 'بيانات موثقة ومحسوبة مباشرة من الصفقات المغلقة والنشطة.'
                      : 'Verified tracking from resolved and active published setups.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetToRadar}
                  className="px-3.5 py-2 rounded-lg bg-[#38D6C5] text-[#04140E] text-xs font-bold"
                >
                  {isAr ? 'العودة إلى الرادار الحي' : 'Back to Live Radar'}
                </button>
              </div>

              <div className="rounded-2xl bg-[#0C1428] border border-[#263452] overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#263452] text-slate-400">
                      <th className="py-3 px-4 text-start font-medium">{isAr ? 'العملة' : 'Symbol'}</th>
                      <th className="py-3 px-4 text-start font-medium">{isAr ? 'الاستراتيجية' : 'Strategy'}</th>
                      <th className="py-3 px-4 text-start font-medium">{isAr ? 'الحالة' : 'Status'}</th>
                      <th className="py-3 px-4 text-end font-medium">{isAr ? 'التقييم' : 'Score'}</th>
                      <th className="py-3 px-4 text-end font-medium">{isAr ? 'العائد' : 'Return'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(railTab === 'results' ? pastSignals : effectiveSignals).slice(0, 30).map((sig) => {
                      const st = formatStatusLabel(sig.status, isAr);
                      const ret = sig.outcomeSummary?.finalReturnPct;
                      return (
                        <tr
                          key={sig.id}
                          onClick={() => openDetail(sig)}
                          className="border-b border-[#263452]/60 last:border-0 hover:bg-[#0B1C26] cursor-pointer"
                        >
                          <td className="py-3 px-4 font-bold text-white">
                            {sig.baseAsset}/USDT · {sig.timeframe}
                          </td>
                          <td className="py-3 px-4 text-slate-300">
                            {isAr ? sig.strategyLabelAr : sig.strategyLabelEn}
                          </td>
                          <td className={`py-3 px-4 font-medium ${st.tone}`}>{st.label}</td>
                          <td className="py-3 px-4 text-end font-mono tabular-nums text-[#38D6C5] font-bold">
                            {sig.score}/100
                          </td>
                          <td
                            className={`py-3 px-4 text-end font-mono tabular-nums font-semibold ${
                              ret !== null && ret !== undefined
                                ? ret >= 0
                                  ? 'text-[#38D6C5]'
                                  : 'text-rose-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {ret !== null && ret !== undefined ? formatPct(ret) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                    {(railTab === 'results' ? pastSignals : effectiveSignals).length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          {isAr ? 'لا توجد إشارات مسجلة في هذا القسم حالياً.' : 'No recorded signals yet.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* Main Live Radar Terminal View */
            <>
              {/* Hero Banner */}
              {isSectionShown('hero_header') && (
                <section className="relative overflow-hidden rounded-2xl border border-[#13333D] bg-gradient-to-br from-[#06151C] via-[#040D13] to-[#081F1A] min-h-[126px] sm:min-h-[150px] flex items-center">
                  <img
                    src="/src/assets/images/member_radar_hero_bg_1796257383615.jpg"
                    alt={heroHeadline}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-80"
                  />
                  <div
                    className={`absolute inset-0 ${
                      isAr
                        ? 'bg-gradient-to-l from-[#040B0F]/95 via-[#051218]/75 to-transparent'
                        : 'bg-gradient-to-r from-[#040B0F]/95 via-[#051218]/75 to-transparent'
                    }`}
                  />
                  <div className="relative z-10 w-full px-5 sm:px-8 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1.5 max-w-xl">
                      <div className="flex items-center gap-2.5">
                        <Rocket className="w-6 h-6 text-[#38D6C5] shrink-0" />
                        <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight [text-wrap:balance]">
                          {heroHeadline}
                        </h1>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-200/90">{heroSubtitle}</p>
                    </div>
                  </div>
                </section>
              )}

              {/* 4 KPI Stat Cards Strip */}
              {isSectionShown('stats_bar') && el.showStatsBar && (
                <section
                  className={`grid gap-3 ${
                    isMobilePreview ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setRailTab('breakout')}
                    className="text-start rounded-2xl bg-[#07131B] border border-[#263452] hover:border-[#38D6C5]/50 p-4 flex items-center justify-between gap-2 transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-300 font-medium">
                        <span className="w-7 h-7 rounded-lg bg-[#A78BFA]/15 text-[#A78BFA] flex items-center justify-center shrink-0">
                          <Trophy className="w-3.5 h-3.5" />
                        </span>
                        <span className="truncate">
                          {isAr ? 'الاختراقات المؤكدة' : 'Breakouts'}
                        </span>
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-extrabold font-mono tabular-nums text-white">
                          {realKpiMetrics.breakoutsCount}
                        </span>
                        <span className="text-[11px] font-mono text-[#38D6C5]">
                          {activeSignals.length > 0
                            ? `${Math.round((realKpiMetrics.breakoutsCount / activeSignals.length) * 100)}%`
                            : ''}
                        </span>
                      </div>
                    </div>
                    <MiniKpiSparkSvg values={realKpiMetrics.scoreSeries} color="#38D6C5" id="kpi-brk" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setRailTab('early')}
                    className="text-start rounded-2xl bg-[#07131B] border border-[#263452] hover:border-sky-400/50 p-4 flex items-center justify-between gap-2 transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-300 font-medium">
                        <span className="w-7 h-7 rounded-lg bg-[#38D6C5]/15 text-[#38D6C5] flex items-center justify-center shrink-0">
                          <Radar className="w-3.5 h-3.5" />
                        </span>
                        <span className="truncate">
                          {isAr ? 'فرص ما قبل الانفجار' : 'Pre-Breakout'}
                        </span>
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-extrabold font-mono tabular-nums text-white">
                          {realKpiMetrics.preBreakoutCount}
                        </span>
                        <span className="text-[11px] font-mono text-sky-400">
                          {activeSignals.length > 0
                            ? `${Math.round((realKpiMetrics.preBreakoutCount / activeSignals.length) * 100)}%`
                            : ''}
                        </span>
                      </div>
                    </div>
                    <MiniKpiSparkSvg values={realKpiMetrics.scoreSeries} color="#38BDF8" id="kpi-pre" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setRailTab('radar')}
                    className="text-start rounded-2xl bg-[#07131B] border border-[#263452] hover:border-violet-400/50 p-4 flex items-center justify-between gap-2 transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-300 font-medium">
                        <span className="w-7 h-7 rounded-lg bg-amber-400/15 text-amber-300 flex items-center justify-center shrink-0">
                          <Bell className="w-3.5 h-3.5" />
                        </span>
                        <span className="truncate">
                          {isAr ? 'إشارات اليوم' : "Today's Signals"}
                        </span>
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-extrabold font-mono tabular-nums text-white">
                          {realKpiMetrics.todayCount}
                        </span>
                        <span className="text-[11px] font-mono text-violet-300">24h</span>
                      </div>
                    </div>
                    <MiniKpiSparkSvg values={realKpiMetrics.scoreSeries} color="#C084FC" id="kpi-day" />
                  </button>

                  {el.showActiveSignalsCount && (
                    <button
                      type="button"
                      onClick={resetToRadar}
                      className="text-start rounded-2xl bg-[#07131B] border border-[#263452] hover:border-[#38D6C5]/50 p-4 flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 text-xs text-slate-300 font-medium">
                          <span className="w-7 h-7 rounded-lg bg-[#A78BFA]/15 text-[#A78BFA] flex items-center justify-center shrink-0">
                            <BarChart2 className="w-3.5 h-3.5" />
                          </span>
                          <span className="truncate">
                            {isAr ? 'كل الإشارات' : 'All Signals'}
                          </span>
                        </div>
                        <div className="flex items-baseline gap-2">
                          <span className="text-2xl font-extrabold font-mono tabular-nums text-white">
                            {realKpiMetrics.allCount}
                          </span>
                          <span className="text-[11px] font-mono text-slate-400">
                            {activeSignals.length} {isAr ? 'نشط' : 'live'}
                          </span>
                        </div>
                      </div>
                      <MiniKpiSparkSvg values={realKpiMetrics.scoreSeries} color="#38D6C5" id="kpi-all" />
                    </button>
                  )}
                </section>
              )}

              {/* Beginner Guidance & Top Opportunities Advisor */}
              {isAr && (
                <section className="rounded-2xl bg-[#08131D] border border-[#1B3547] p-5 space-y-4 shadow-[0_10px_30px_rgba(0,0,0,0.4)]">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center font-bold text-lg shrink-0">
                      💡
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-white">دليل المبتدئ السريع: كيف تدخل، كم تدخل، ومتى تنتظر؟</h2>
                      <p className="text-xs text-slate-400">إرشادات مفصلة خطوة بخطوة لتداول فوري (Spot) آمن وموثوق</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="p-4 rounded-xl bg-[#040B12] border border-[#162D3D] space-y-2">
                      <div className="font-bold text-emerald-300 flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center font-mono text-[11px]">1</span>
                        <span>ادخل الآن (فرصة ممتازة)</span>
                      </div>
                      <p className="text-slate-300 leading-relaxed text-[11px]">
                        عندما تكون الدرجة 85+ وتوافق السيولة عالياً (Unusual Volume)، فهذا يعني أن الزخم صاعد ومؤكد. يمكنك الدخول الفوري بسعر السوق.
                      </p>
                    </div>

                    <div className="p-4 rounded-xl bg-[#040B12] border border-[#162D3D] space-y-2">
                      <div className="font-bold text-amber-300 flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-300 flex items-center justify-center font-mono text-[11px]">2</span>
                        <span>كم تدخل؟ (إدارة رأس المال)</span>
                      </div>
                      <p className="text-slate-300 leading-relaxed text-[11px]">
                        لا تخاطر بكامل رأس مالك! استثمر من 5% إلى 10% كحد أقصى من رصيد محفظتك لكل صفقة Spot لضمان حماية رأس المال.
                      </p>
                    </div>

                    <div className="p-4 rounded-xl bg-[#040B12] border border-[#162D3D] space-y-2">
                      <div className="font-bold text-sky-300 flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-sky-500/20 text-sky-300 flex items-center justify-center font-mono text-[11px]">3</span>
                        <span>انتظر قليلاً (تريث)</span>
                      </div>
                      <p className="text-slate-300 leading-relaxed text-[11px]">
                        إذا لاحظت أن مؤشر RSI أعلى من 70 أو أن السعر يختبر مقاومة قوية، انتظر قليلاً لحين هدوء السعر واختباره لمنطقة الدعم.
                      </p>
                    </div>
                  </div>
                </section>
              )}

              {/* Segmented Quick Filter Tabs & Search Strip */}
              {isSectionShown('filters_bar') && (
                <section className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {categoryQuickTabs.map((tab) => {
                        const Icon = tab.icon;
                        const active = railTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setRailTab(tab.id)}
                            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 border ${
                              active
                                ? 'bg-gradient-to-r from-[#38D6C5] to-[#059669] text-[#03120D] border-[#38D6C5] shadow-[0_0_20px_rgba(16,185,129,0.25)]'
                                : 'bg-[#111C33] border-[#132E38] text-slate-200 hover:border-[#38D6C5]/45'
                            }`}
                          >
                            <Icon
                              className={`w-3.5 h-3.5 ${
                                active
                                  ? 'text-[#03120D]'
                                  : tab.id === 'strong' || tab.id === 'early' || tab.id === 'scalping'
                                    ? 'text-[#A78BFA]'
                                    : 'text-[#38D6C5]'
                              }`}
                            />
                            <span>{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {config.filters.enableSearch && (
                      <div className="relative min-w-[210px] flex-1 sm:flex-initial sm:w-64">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 end-3" />
                        <input
                          type="text"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder={isAr ? 'البحث عن عملة...' : 'Search pair...'}
                          className="w-full pe-9 ps-3 py-2 text-xs rounded-xl bg-[#0C1428] border border-[#132E38] text-white placeholder:text-slate-500 focus:outline-none focus:border-[#38D6C5]"
                        />
                      </div>
                    )}
                  </div>

                  {/* Secondary Precision Selects (only rendered when enabled in Admin config) */}
                  {(el.showStrategyFilters || el.showTimeframeFilters || config.filters.enableStatusFilter) && (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {el.showStrategyFilters && config.filters.enableStrategyFilter && (
                        <select
                          value={strategyFilter}
                          onChange={(e) => setStrategyFilter(e.target.value)}
                          className="px-3 py-1.5 rounded-lg bg-[#0C1428] border border-[#263452] text-slate-200"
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
                          className="px-3 py-1.5 rounded-lg bg-[#0C1428] border border-[#263452] text-slate-200"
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
                          className="px-3 py-1.5 rounded-lg bg-[#0C1428] border border-[#263452] text-slate-200"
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
                        className="px-3 py-1.5 rounded-lg bg-[#0C1428] border border-[#263452] text-slate-200"
                      >
                        <option value="score_desc">{isAr ? 'الأعلى تقييماً' : 'Highest Score'}</option>
                        <option value="newest">{isAr ? 'الأحدث نشراً' : 'Newest Published'}</option>
                        <option value="symbol_asc">{isAr ? 'العملة (أ - ي)' : 'Symbol (A-Z)'}</option>
                      </select>
                    </div>
                  )}
                </section>
              )}

              {/* 12-Col Terminal Split: 8-Col Signal Cards + 4-Col Latest Signals & Quick Stats */}
              <div
                className={`grid gap-5 items-start ${
                  isMobilePreview ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
                }`}
              >
                {/* Signal Cards Stream */}
                {isSectionShown('signal_cards') && el.showSignalCards && (
                  <section className={isMobilePreview ? 'space-y-4' : 'lg:col-span-8 space-y-4'}>
                    {filteredSignals.length === 0 ? (
                      <div className="rounded-2xl bg-[#0C1428] border border-[#263452] p-10 text-center space-y-2">
                        <Radar className="w-7 h-7 text-[#38D6C5]/60 mx-auto" />
                        <div className="text-sm font-bold text-white">
                          {isAr
                            ? 'لا توجد إشارات مطابقة للفلاتر الحالية'
                            : 'No published signals match current filters'}
                        </div>
                        <p className="text-xs text-slate-400">
                          {isAr
                            ? 'تظهر هنا الإشارات المنشورة والمعتمدة فور توفر شروط الفحص الفني.'
                            : 'Approved and published setups appear automatically once detected.'}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-4">{filteredSignals.map(renderSignalCard)}</div>
                    )}
                  </section>
                )}

                {/* Right / End Sidebar Feed: Latest Signals + Real Quick Stats */}
                <aside
                  className={`${
                    isMobilePreview ? 'space-y-4' : 'lg:col-span-4 space-y-4'
                  }`}
                >
                  {/* Latest Signals Feed */}
                  <div className="rounded-2xl bg-[#0C1428] border border-[#263452] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-white flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-[#38D6C5]" />
                        <span>{isAr ? 'أحدث الإشارات' : 'Latest Signals'}</span>
                      </h2>
                      <span className="text-[11px] font-mono text-slate-400">
                        {activeSignals.length}
                      </span>
                    </div>

                    <div className="divide-y divide-[#112832]">
                      {latestFeed.map((sig) => (
                        <button
                          key={sig.id}
                          type="button"
                          onClick={() => openDetail(sig)}
                          className="w-full py-2.5 flex items-center justify-between gap-2.5 text-start hover:bg-[#0B1C26]/70 px-1.5 rounded-lg transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <CoinEmblem baseAsset={sig.baseAsset} size="sm" />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">
                                {sig.baseAsset}/USDT
                              </div>
                              <div className="text-[11px] text-[#5CE6D6] truncate">
                                {isAr ? sig.strategyLabelAr : sig.strategyLabelEn}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="text-[11px] font-mono tabular-nums text-slate-400">
                              {new Date(sig.publishedAt || sig.detectedAt).toLocaleTimeString(
                                isAr ? 'en-GB' : 'en-US',
                                { hour: '2-digit', minute: '2-digit', hour12: false }
                              )}
                            </span>
                            <ScoreGaugeSvg score={sig.score} size="sm" />
                          </div>
                        </button>
                      ))}
                      {latestFeed.length === 0 && (
                        <div className="py-5 text-center text-xs text-slate-500">
                          {isAr ? 'بانتظار إشارات منشورة جديدة' : 'Waiting for published signals'}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={resetToRadar}
                      className="w-full pt-2 border-t border-[#112832] text-xs font-semibold text-[#38D6C5] hover:text-[#5CE6D6] text-center"
                    >
                      {isAr ? '← عرض جميع الإشارات' : 'View all signals →'}
                    </button>
                  </div>

                  {/* Real Computed Quick Stats */}
                  <div className="rounded-2xl bg-[#0C1428] border border-[#263452] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-white flex items-center gap-2">
                        <BarChart2 className="w-4 h-4 text-[#38D6C5]" />
                        <span>{isAr ? 'إحصائيات سريعة' : 'Quick Stats'}</span>
                      </h2>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-xl bg-[#0B1224] border border-[#112832] p-3 text-center space-y-1">
                        <Rocket className="w-4 h-4 text-[#38D6C5] mx-auto" />
                        <div className="text-lg font-extrabold font-mono tabular-nums text-white">
                          {realKpiMetrics.winRatePct !== null
                            ? `${realKpiMetrics.winRatePct}%`
                            : '—'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {isAr ? 'نسبة النجاح' : 'Win Rate'}
                        </div>
                      </div>

                      <div className="rounded-xl bg-[#0B1224] border border-[#112832] p-3 text-center space-y-1">
                        <Star className="w-4 h-4 text-[#A78BFA] mx-auto" />
                        <div className="text-lg font-extrabold font-mono tabular-nums text-white">
                          {realKpiMetrics.avgScore !== null
                            ? `${realKpiMetrics.avgScore}/100`
                            : '—'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {isAr ? 'متوسط التقييم' : 'Avg Score'}
                        </div>
                      </div>

                      <div className="rounded-xl bg-[#0B1224] border border-[#112832] p-3 text-center space-y-1">
                        <TrendingUp className="w-4 h-4 text-sky-400 mx-auto" />
                        <div className="text-lg font-extrabold font-mono tabular-nums text-white">
                          {markets.length}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {isAr ? 'الأزواج المعتمدة' : 'Approved Pairs'}
                        </div>
                      </div>

                      <div className="rounded-xl bg-[#0B1224] border border-[#112832] p-3 text-center space-y-1">
                        <Activity className="w-4 h-4 text-violet-400 mx-auto" />
                        <div className="text-lg font-extrabold font-mono tabular-nums text-[#38D6C5]">
                          {realKpiMetrics.bestReturnPct !== null
                            ? formatPct(realKpiMetrics.bestReturnPct)
                            : '—'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {isAr ? 'أعلى عائد' : 'Best Return'}
                        </div>
                      </div>
                    </div>
                  </div>
                </aside>
              </div>

              {/* Optional Approved Markets Strip (Controlled by MemberPageConfig) */}
              {isSectionShown('markets_strip') && el.showCoinsList && markets.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="text-sm font-bold text-white">
                    {isAr ? 'قائمة العملات المعتمدة' : 'Approved Spot Pairs'}
                  </h2>
                  <div className="rounded-2xl bg-[#0C1428] border border-[#263452] overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[#263452] text-slate-400">
                          <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الزوج' : 'Pair'}</th>
                          <th className="py-2.5 px-4 text-end font-medium">{isAr ? 'السعر' : 'Price'}</th>
                          <th className="py-2.5 px-4 text-end font-medium">{isAr ? 'التغير 24س' : '24h %'}</th>
                          <th className="py-2.5 px-4 text-end font-medium">{isAr ? 'السيولة 24س' : '24h Vol'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {markets.slice(0, 10).map((m) => (
                          <tr
                            key={m.id}
                            className="border-b border-[#263452]/50 last:border-0 hover:bg-[#0B1C26]"
                          >
                            <td className="py-2.5 px-4 font-bold text-white whitespace-nowrap">
                              {m.symbol}
                            </td>
                            <td className="py-2.5 px-4 text-end font-mono tabular-nums text-slate-200">
                              {m.lastPrice !== null ? `$${formatPrice(m.lastPrice)}` : '—'}
                            </td>
                            <td
                              className={`py-2.5 px-4 text-end font-mono tabular-nums ${
                                (m.priceChangePercent ?? 0) >= 0 ? 'text-[#38D6C5]' : 'text-rose-400'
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
              )}

              {/* Optional Past Signals Table (Controlled by MemberPageConfig) */}
              {isSectionShown('past_signals') && el.showPastSignals && pastSignals.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="text-sm font-bold text-white">
                    {isAr ? 'الإشارات السابقة والنتائج' : 'Past Signals & Outcomes'}
                  </h2>
                  <div className="rounded-2xl bg-[#0C1428] border border-[#263452] overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[#263452] text-slate-400">
                          <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'العملة' : 'Symbol'}</th>
                          <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الاستراتيجية' : 'Strategy'}</th>
                          <th className="py-2.5 px-4 text-start font-medium">{isAr ? 'الحالة' : 'Status'}</th>
                          <th className="py-2.5 px-4 text-end font-medium">{isAr ? 'العائد النهائي' : 'Return'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pastSignals.slice(0, 12).map((sig) => {
                          const st = formatStatusLabel(sig.status, isAr);
                          const ret = sig.outcomeSummary?.finalReturnPct;
                          return (
                            <tr
                              key={sig.id}
                              onClick={() => openDetail(sig)}
                              className="border-b border-[#263452]/50 last:border-0 hover:bg-[#0B1C26] cursor-pointer"
                            >
                              <td className="py-2.5 px-4 font-bold text-white">
                                {sig.baseAsset}/USDT · {sig.timeframe}
                              </td>
                              <td className="py-2.5 px-4 text-slate-300">
                                {isAr ? sig.strategyLabelAr : sig.strategyLabelEn}
                              </td>
                              <td className={`py-2.5 px-4 ${st.tone}`}>{st.label}</td>
                              <td
                                className={`py-2.5 px-4 text-end font-mono tabular-nums ${
                                  ret !== null && ret !== undefined
                                    ? ret >= 0
                                      ? 'text-[#38D6C5]'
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
              )}
            </>
          )}
        </main>
      </div>

      {/* Floating Telegram-like Signal Popups / Toasts */}
      {popupToasts.length > 0 && (
        <div className="fixed bottom-5 end-5 z-50 space-y-3 max-w-sm w-full pointer-events-auto">
          {popupToasts.map((sig) => {
            const stage = getStrategyStageBadge(sig.strategyId, isAr);
            const snap = sig.snapshot;
            const entryVal = snap.entryPrice ?? sig.entryPrice;
            return (
              <div
                key={`toast-${sig.id}`}
                className="rounded-2xl bg-[#091426] border-2 border-[#38D6C5]/70 p-4 shadow-[0_12px_40px_rgba(0,0,0,0.6)] relative overflow-hidden"
              >
                <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-[#38D6C5] to-[#A78BFA]" />
                <div className="flex items-start justify-between gap-3 mb-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-[#38D6C5]/20 text-[#38D6C5] flex items-center justify-center font-bold text-xs">
                      📢
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[#38D6C5]">
                        {isAr ? 'إشارة تيليجرام فورية جديدة' : 'New Telegram Signal Alert'}
                      </div>
                      <div className="text-sm font-extrabold text-white mt-0.5">
                        {sig.baseAsset}/USDT · {sig.timeframe}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPopupToasts((prev) => prev.filter((t) => t.id !== sig.id))}
                    className="text-slate-400 hover:text-white text-xs p-1"
                  >
                    ✕
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 py-2 border-y border-[#1B2942] text-xs">
                  <div>
                    <div className="text-[10px] text-slate-400">{isAr ? 'التقييم' : 'Score'}</div>
                    <div className="font-mono font-bold text-[#38D6C5] mt-0.5">{sig.score}/100</div>
                  </div>
                  {entryVal && (
                    <div>
                      <div className="text-[10px] text-slate-400">{isAr ? 'الدخول' : 'Entry'}</div>
                      <div className="font-mono font-bold text-white mt-0.5">${formatPrice(entryVal)}</div>
                    </div>
                  )}
                  {snap.tp1 && (
                    <div>
                      <div className="text-[10px] text-slate-400">TP1</div>
                      <div className="font-mono font-bold text-emerald-400 mt-0.5">${formatPrice(snap.tp1)}</div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-[10px] font-bold px-2.5 py-1 rounded-md border ${stage.cls}`}>
                      {stage.tag}
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-emerald-300">
                      {getCandleRemainingInfo(sig.timeframe, nowMs, lang).text}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      openDetail(sig);
                      setPopupToasts((prev) => prev.filter((t) => t.id !== sig.id));
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#38D6C5] hover:bg-[#5CE6D6] text-[#03120D] text-xs font-bold transition-colors"
                  >
                    {isAr ? 'عرض التفاصيل' : 'View Setup'}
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
