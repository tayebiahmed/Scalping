import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  BrainCircuit,
  Clock,
  Compass,
  ExternalLink,
  Flame,
  FlaskConical,
  Globe,
  Layers,
  LayoutDashboard,
  LineChart,
  LogOut,
  Menu,
  Pause,
  Play,
  Radar,
  Radio,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Table2,
  Target,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertsAndTelegramView } from './components/AlertsAndTelegramView.tsx';
import { AnalystModeView } from './components/AnalystModeView.tsx';
import { BacktestView } from './components/BacktestView.tsx';
import { BtcRegimeBanner } from './components/BtcRegimeBanner.tsx';
import { CandlestickWorkspace } from './components/CandlestickWorkspace.tsx';
import { CoinCard } from './components/CoinCard.tsx';
import { EarlyDetectionView } from './components/EarlyDetectionView.tsx';
import { ExplodingScalpsView } from './components/ExplodingScalpsView.tsx';
import { HowToTradeGuideView } from './components/HowToTradeGuideView.tsx';
import { OpportunityIntelligenceView } from './components/OpportunityIntelligenceView.tsx';
import { OutcomesView } from './components/OutcomesView.tsx';
import {
  PaperPortfolioView,
  type BinanceSpotStatus,
  type PaperAutoTradingStatus,
} from './components/PaperPortfolioView.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton.tsx';
import {
  PumpAndInvestView,
  type PumpInvestTab,
} from './components/PumpAndInvestView.tsx';
import { PreExplosionRadarView } from './components/PreExplosionRadarView.tsx';
import { QuantIntelligenceView } from './components/QuantIntelligenceView.tsx';
import { RankingTable } from './components/RankingTable.tsx';
import { SettingsAndHealthView } from './components/SettingsAndHealthView.tsx';
import { StrategyTrainingView } from './components/StrategyTrainingView.tsx';
import { ImportanceLegend, SetupImportanceIcon } from './components/SetupImportanceIcon.tsx';
import { SignalDetailDrawer } from './components/SignalDetailDrawer.tsx';
import { SignalLadderBar } from './components/SignalLadderBar.tsx';
import { WhaleWallsView } from './components/WhaleWallsView.tsx';
import {
  AdminConsoleShell,
  type AdminConsolePageId,
} from './components/platform/AdminConsoleShell.tsx';
import { StrategyIntelligenceCenterView } from './components/strategy-intelligence/StrategyIntelligenceCenterView.tsx';
import { StrategyIntelligenceStandalonePage } from './components/strategy-intelligence/StrategyIntelligenceStandalonePage.tsx';
import { LoginView } from './components/platform/LoginView.tsx';
import { MemberPortalView } from './components/platform/MemberPortalView.tsx';
import {
  getLastClientBtcRegime,
  runClientScan,
  safeFetchJson,
} from './engine/binanceClient.ts';
import {
  getMemorySessionToken,
  platformApi,
  type AuthSessionState,
} from './engine/platformClient.ts';
import type {
  PlatformStrategy,
  PlatformUser,
  UnifiedStrategyLifecycleStatus,
} from './engine/platformTypes.ts';
import { ProSummaryPanel } from './components/ProSummaryPanel.tsx';
import { ProFloatingAlertStack } from './pro/components/ProFloatingAlertStack.tsx';
import { ProNotificationCenterDrawer } from './pro/components/ProNotificationCenterDrawer.tsx';
import { ProVisualConfigDrawer } from './pro/components/ProVisualConfigDrawer.tsx';
import type { GeminiExplainResult } from './pro/components/ProTradeIntelligencePage.tsx';
import {
  createDefaultSettings,
  DEFAULT_PRO_OPERATIONS_CONFIG,
  normalizeScannerSettings,
} from './engine/defaultSettings.ts';
import {
  buildProInsightsSnapshot,
  type ProInsightsSnapshot,
} from './engine/proInsights.ts';
import {
  detectProNotificationEvents,
  isWithinQuietHours,
  mergeNotificationHistory,
  shouldDeliverPopupNotification,
  type ProNotificationEvent,
} from './engine/proNotifications.ts';
import { computeTrackedOutcomeStats } from './engine/outcomes.ts';
import {
  closePaperPositionManually,
  computePaperPortfolioStats,
  createInitialPaperPortfolio,
  isPaperPositionOpen,
  normalizePaperPortfolioState,
  openPaperPosition,
} from './engine/paperTrading.ts';
import { evaluateAnalysisAdvice } from './engine/scalpingAuto.ts';
import { compareByEntryProximity, compareSignalsDescending, getSetupGlowTier } from './engine/scoring.ts';
import { computeEntryProximity, computeSignalLadderState } from './engine/strategies.ts';
import { useBinanceLiveStream, type LiveStreamTickUpdate } from './hooks/useBinanceLiveStream.ts';
import type {
  AlertLogEntry,
  BtcRegimeSnapshot,
  ConnectionDiagnostics,
  Language,
  PaperPortfolioConfig,
  PaperPortfolioState,
  PaperPortfolioStats,
  PaperStrategyOpportunity,
  ScannerSettings,
  SignalHistoryEntry,
  StrategyId,
  Timeframe,
  TrackedOutcomeStats,
  TrackedSignalRecord,
  UnifiedScanResult,
} from './engine/types.ts';
import type { TrainingParameterSuggestion } from './engine/trainingTypes.ts';
import { t } from './i18n.ts';

const ScalpingDZProPage = React.lazy(() =>
  import('./pro/components/ScalpingDZProPage.tsx').then((module) => ({ default: module.ScalpingDZProPage }))
);
const ProStrategyLibraryPage = React.lazy(() =>
  import('./pro/components/ProStrategyLibraryPage.tsx').then((module) => ({ default: module.ProStrategyLibraryPage }))
);
const ProOperationsPage = React.lazy(() =>
  import('./pro/components/ProOperationsPage.tsx').then((module) => ({ default: module.ProOperationsPage }))
);
const ProSignalResearchPage = React.lazy(() =>
  import('./pro/components/ProSignalResearchPage.tsx').then((module) => ({ default: module.ProSignalResearchPage }))
);
const ProTradeIntelligencePage = React.lazy(() =>
  import('./pro/components/ProTradeIntelligencePage.tsx').then((module) => ({ default: module.ProTradeIntelligencePage }))
);
const ProPerformancePage = React.lazy(() =>
  import('./pro/components/ProPerformancePage.tsx').then((module) => ({ default: module.ProPerformancePage }))
);
const ProSystemPage = React.lazy(() =>
  import('./pro/components/ProSystemPage.tsx').then((module) => ({ default: module.ProSystemPage }))
);
const ProOpportunityPage = React.lazy(() =>
  import('./pro/components/ProOpportunityPage.tsx').then((module) => ({ default: module.ProOpportunityPage }))
);
const ProMarketEnginesPage = React.lazy(() =>
  import('./pro/components/ProMarketEnginesPage.tsx').then((module) => ({ default: module.ProMarketEnginesPage }))
);
const ProQuantResearchPage = React.lazy(() =>
  import('./pro/components/ProQuantResearchPage.tsx').then((module) => ({ default: module.ProQuantResearchPage }))
);
const ProMemberAdminPage = React.lazy(() =>
  import('./pro/components/ProMemberAdminPage.tsx').then((module) => ({ default: module.ProMemberAdminPage }))
);
const ProContentPage = React.lazy(() =>
  import('./pro/components/ProContentPage.tsx').then((module) => ({ default: module.ProContentPage }))
);
const ProPaperTradingPage = React.lazy(() =>
  import('./pro/components/ProPaperTradingPage.tsx').then((module) => ({ default: module.ProPaperTradingPage }))
);
import {
  formatCompactUsd,
  formatDateTime,
  formatPct,
  formatPrice,
  getCandleRemainingInfo,
  getSignalElapsedInfo,
} from './utils/format.ts';

type PageId =
  | 'dashboard'
  | 'quantIntel'
  | 'opportunityIntel'
  | 'strategyIntel'
  | 'preExplosionRadar'
  | 'paperPortfolio'
  | 'pumpInvest'
  | 'explodingScalps'
  | 'outcomes'
  | 'strategyTraining'
  | 'whales'
  | 'cards'
  | 'ranking'
  | 'early'
  | 'chart'
  | 'backtest'
  | 'alerts'
  | 'guide'
  | 'settings'
  | 'analyst';

const ADMIN_CONSOLE_ROUTE_BY_PAGE: Record<AdminConsolePageId, string> = {
  adminUsers: '/admin/users',
  adminMarkets: '/admin/markets',
  adminSignals: '/admin/signals',
  adminMemberPage: '/admin/member-page',
  adminStrategyIntel: '/admin/strategy-intelligence',
  adminPaperTrading: '/admin/paper-trading',
  adminDemo: '/admin/demo',
  adminAudit: '/admin/audit',
  adminData: '/admin/data',
  adminSettings: '/admin/settings',
};

function adminConsolePageFromPath(pathname: string): AdminConsolePageId | null {
  if (pathname === '/admin' || pathname === '/admin/') return 'adminUsers';
  if (pathname === '/admin/users') return 'adminUsers';
  if (pathname === '/admin/markets') return 'adminMarkets';
  if (pathname === '/admin/signals') return 'adminSignals';
  if (pathname === '/admin/member-page') return 'adminMemberPage';
  if (
    pathname === '/admin/strategy-intelligence' ||
    pathname === '/strategy-intelligence' ||
    pathname === '/admin/strategy-intel'
  ) {
    return 'adminStrategyIntel';
  }
  if (pathname === '/admin/paper-trading') return 'adminPaperTrading';
  if (pathname === '/admin/demo') return 'adminDemo';
  if (pathname === '/admin/audit') return 'adminAudit';
  if (pathname === '/admin/data') return 'adminData';
  if (pathname === '/admin/settings') return 'adminSettings';
  return null;
}

function isAdminConsolePath(pathname: string): boolean {
  return (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/strategy-intelligence'
  );
}

interface ProgressSnapshot {
  running: boolean;
  scanned: number;
  total: number;
  lastCompletedAt: number | null;
  lastError: string | null;
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname || '/' : '/'
  );
  const [authSession, setAuthSession] = useState<AuthSessionState | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [page, setPage] = useState<PageId>('dashboard');
  const [adminSettingsSection, setAdminSettingsSection] = useState<'ai' | 'telegram' | 'scanner' | 'platform'>('ai');
  const [adminConsolePage, setAdminConsolePage] = useState<AdminConsolePageId>(() => {
    const initialPath = typeof window !== 'undefined' ? window.location.pathname : '/';
    return adminConsolePageFromPath(initialPath) || 'adminUsers';
  });
  const [pumpInvestTab, setPumpInvestTab] = useState<PumpInvestTab>('pump');
  const [pendingTrainingProposal, setPendingTrainingProposal] =
    useState<TrainingParameterSuggestion | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settings, setSettings] = useState<ScannerSettings>(() => {
    try {
      const cached = localStorage.getItem('binance_scanner_settings');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === 'object') {
          return normalizeScannerSettings(parsed);
        }
      }
    } catch {
      // ignore
    }
    return createDefaultSettings();
  });
  const [results, setResults] = useState<UnifiedScanResult[]>(() => {
    try {
      const cached = localStorage.getItem('binance_scanner_results');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [watchlist, setWatchlist] = useState<string[]>(() => {
    try {
      const cached = localStorage.getItem('binance_scanner_watchlist');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [alerts, setAlerts] = useState<AlertLogEntry[]>([]);
  const [signalHistory, setSignalHistory] = useState<SignalHistoryEntry[]>([]);
  const [outcomes, setOutcomes] = useState<TrackedSignalRecord[]>([]);
  const [outcomeStats, setOutcomeStats] = useState<TrackedOutcomeStats>(() =>
    computeTrackedOutcomeStats([])
  );
  const [btcRegime, setBtcRegime] = useState<BtcRegimeSnapshot | null>(null);
  // Hydrate the paper portfolio from a short-lived browser snapshot so open
  // Spot cards render immediately after refresh, before the API responds.
  // The server remains authoritative and polling reconciles this snapshot.
  const PAPER_PORTFOLIO_CACHE_KEY = 'cryptoscanner:paper-spot-portfolio:v1';
  const [paperPortfolio, setPaperPortfolio] = useState<PaperPortfolioState>(() => {
    try {
      if (typeof window !== 'undefined') {
        const raw = window.localStorage.getItem(PAPER_PORTFOLIO_CACHE_KEY);
        if (raw) {
          const cached = JSON.parse(raw) as { savedAt?: number; portfolio?: PaperPortfolioState };
          const fresh = Number.isFinite(cached.savedAt) && Date.now() - Number(cached.savedAt) < 10 * 60 * 1000;
          if (
            fresh &&
            cached.portfolio &&
            Array.isArray(cached.portfolio.positions) &&
            cached.portfolio.config
          ) return normalizePaperPortfolioState(cached.portfolio);
        }
      }
    } catch {
      // Ignore unavailable or malformed browser cache and load from the API.
    }
    return createInitialPaperPortfolio();
  });
  const paperPortfolioRef = useRef(paperPortfolio);
  useEffect(() => { paperPortfolioRef.current = paperPortfolio; }, [paperPortfolio]);
  useEffect(() => {
    try {
      window.localStorage.setItem(PAPER_PORTFOLIO_CACHE_KEY, JSON.stringify({
        savedAt: Date.now(),
        portfolio: paperPortfolio,
      }));
    } catch {
      // Storage can be disabled or full; server-side persistence remains available.
    }
  }, [paperPortfolio]);
  const [paperStats, setPaperStats] = useState<PaperPortfolioStats>(() =>
    computePaperPortfolioStats(createInitialPaperPortfolio())
  );
  const [diagnostics, setDiagnostics] = useState<ConnectionDiagnostics | null>(
    null
  );
  const [autoPaperTradingStatus, setAutoPaperTradingStatus] = useState<PaperAutoTradingStatus | null>(null);
  const [binanceSpotStatus, setBinanceSpotStatus] = useState<BinanceSpotStatus | null>(null);
  const [platformStrategies, setPlatformStrategies] = useState<PlatformStrategy[]>([]);
  const [geminiExplain, setGeminiExplain] = useState<GeminiExplainResult | null>(null);
  const [progress, setProgress] = useState<ProgressSnapshot>({
    running: false,
    scanned: 0,
    total: 0,
    lastCompletedAt: null,
    lastError: null,
  });
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const [selectedSymbol, setSelectedSymbol] = useState<string>('BTCUSDT');
  const [inspectedSymbol, setInspectedSymbol] = useState<string | null>(null);
  const [analystSymbol, setAnalystSymbol] = useState<string>('BTCUSDT');
  const [quantSymbol, setQuantSymbol] = useState<string | null>(null);
  const [chartTimeframe, setChartTimeframe] = useState<Timeframe>('1h');
  const [activeStrategyTab, setActiveStrategyTab] = useState<
    StrategyId | 'all' | 'watchlist'
  >('all');
  const [cardsReliabilityFilter, setCardsReliabilityFilter] = useState<
    'all' | 'verified' | 'elite'
  >('all');
  const [cardsSort, setCardsSort] = useState<
    'reliability' | 'proximity' | 'totalScore' | 'ignition' | 'volume'
  >('reliability');
  const [cardSearch, setCardSearch] = useState('');
  const [visibleCardsCount, setVisibleCardsCount] = useState(300);
  const [scanError, setScanError] = useState<string | null>(null);
  const [sseConnected, setSseConnected] = useState(false);
  const [lastLiveTickAt, setLastLiveTickAt] = useState<number | null>(null);
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  const [liveToasts, setLiveToasts] = useState<AlertLogEntry[]>([]);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('scanner_inapp_sound') !== 'false';
    } catch {
      return true;
    }
  });
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [proNotifications, setProNotifications] = useState<ProNotificationEvent[]>(() => {
    try {
      const raw = localStorage.getItem('scalpingdz_pro_notifications_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.slice(0, 80);
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [floatingPopups, setFloatingPopups] = useState<ProNotificationEvent[]>([]);
  const [notificationsMuted, setNotificationsMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem('scalpingdz_pro_muted_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [notificationCenterOpen, setNotificationCenterOpen] = useState(false);
  const [visualConfigOpen, setVisualConfigOpen] = useState(false);
  const seenAlertIdsRef = useRef<Set<string> | null>(null);
  const prevProSnapshotRef = useRef<ProInsightsSnapshot | null>(null);
  const prevDiagnosticsRef = useRef<ConnectionDiagnostics | null>(null);
  const proNotificationSignaturesRef = useRef<Record<string, number>>({});
  const lastBeepAtRef = useRef(0);
  // Ignore late polling responses so an older snapshot cannot overwrite newer paper trades.
  const fetchRequestIdRef = useRef(0);
  const liveTicksRef = useRef<Map<string, LiveStreamTickUpdate>>(new Map());

  const applyLiveTicksToResults = useCallback((list: UnifiedScanResult[]): UnifiedScanResult[] => {
    const map = liveTicksRef.current;
    if (map.size === 0 || list.length === 0) return list;
    let anyUpdated = false;
    const next = list.map((r) => {
      const tk = map.get(r.symbol);
      if (!tk || tk.updatedAt < r.updatedAt) return r;
      const priceChanged = tk.price > 0 && tk.price !== r.price;
      const bookChanged =
        (tk.bestBid !== undefined && tk.bestBid !== r.ignition.bestBid) ||
        (tk.bestAsk !== undefined && tk.bestAsk !== r.ignition.bestAsk) ||
        (tk.spreadPct !== undefined && tk.spreadPct !== r.ignition.spreadPct);
      if (!priceChanged && !bookChanged && tk.updatedAt <= r.updatedAt) return r;
      anyUpdated = true;
      const livePrice = tk.price > 0 ? tk.price : r.price;
      const prox = computeEntryProximity(livePrice, r.referenceLevels.entryPrice);
      const ladder = computeSignalLadderState(livePrice, r.referenceLevels);
      return {
        ...r,
        price: livePrice,
        priceChangePercent: tk.priceChangePercent ?? r.priceChangePercent,
        quoteVolume: tk.quoteVolume ?? r.quoteVolume,
        updatedAt: Math.max(r.updatedAt, tk.updatedAt),
        ignition: {
          ...r.ignition,
          ...prox,
          ...ladder,
          spreadPct: tk.spreadPct ?? r.ignition.spreadPct,
          orderbookBuyPct: tk.orderbookBuyPct ?? r.ignition.orderbookBuyPct,
          bestBid: tk.bestBid ?? r.ignition.bestBid,
          bestAsk: tk.bestAsk ?? r.ignition.bestAsk,
        },
      };
    });
    return anyUpdated ? next : list;
  }, []);

  const mergeTickUpdates = useCallback(
    (ticks: LiveStreamTickUpdate[]) => {
      if (!Array.isArray(ticks) || ticks.length === 0) return;
      const map = liveTicksRef.current;
      let latestTs = 0;
      let btcPrice: number | null = null;
      let btcUpdatedAt = 0;

      for (const tk of ticks) {
        if (!tk || !tk.symbol || !Number.isFinite(tk.price) || tk.price <= 0) continue;
        const prev = map.get(tk.symbol);
        if (prev && tk.updatedAt < prev.updatedAt) continue;
        const merged: LiveStreamTickUpdate = {
          symbol: tk.symbol,
          price: tk.price,
          priceChangePercent: tk.priceChangePercent ?? prev?.priceChangePercent,
          quoteVolume: tk.quoteVolume ?? prev?.quoteVolume,
          bestBid: tk.bestBid ?? prev?.bestBid,
          bestAsk: tk.bestAsk ?? prev?.bestAsk,
          spreadPct: tk.spreadPct ?? prev?.spreadPct,
          orderbookBuyPct: tk.orderbookBuyPct ?? prev?.orderbookBuyPct,
          updatedAt: tk.updatedAt,
        };
        map.set(tk.symbol, merged);
        if (tk.updatedAt > latestTs) latestTs = tk.updatedAt;
        if (tk.symbol === 'BTCUSDT') {
          btcPrice = merged.price;
          btcUpdatedAt = merged.updatedAt;
        }
      }

      if (latestTs > 0) setLastLiveTickAt(latestTs);
      setResults((prev) => applyLiveTicksToResults(prev));
      if (btcPrice !== null) {
        setBtcRegime((prev) =>
          prev && btcUpdatedAt >= (prev.updatedAt || 0)
            ? { ...prev, btcPrice, updatedAt: btcUpdatedAt }
            : prev
        );
      }
    },
    [applyLiveTicksToResults]
  );

  const isAdminActive = Boolean(
    authSession?.authenticated && authSession.user?.role === 'admin'
  );
  const isMemberActive = Boolean(
    authSession?.authenticated && authSession.user?.role === 'member'
  );
  const isDemoMode = Boolean(
    (authSession?.authenticated && authSession.user?.role === 'demo') ||
      pathname === '/demo'
  );
  const isMemberMode = Boolean(
    !isDemoMode &&
      (isMemberActive || pathname === '/members' || pathname.startsWith('/members/'))
  );
  const canReadScanner = isAdminActive || isMemberActive;

  const [memberLang, setMemberLang] = useState<Language>(() => {
    try {
      return localStorage.getItem('scanner_member_language') === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  });

  const lang: Language = isMemberMode ? memberLang : settings?.language || 'ar';
  const dict = t(lang);
  const isAr = lang === 'ar';

  useEffect(() => {
    if (isMemberMode && page === 'paperPortfolio') {
      setPage('dashboard');
    }
  }, [isMemberMode, page]);

  useEffect(() => {
    if (!isMemberMode) return;
    try {
      const saved = localStorage.getItem('scanner_member_watchlist');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setWatchlist(parsed);
      } else {
        setWatchlist([]);
      }
    } catch {
      // ignore
    }
  }, [isMemberMode]);

  const navigatePath = useCallback((nextPath: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
    setPathname(nextPath);
    const mappedAdmin = adminConsolePageFromPath(nextPath);
    if (mappedAdmin) setAdminConsolePage(mappedAdmin);
  }, []);

  const selectScannerPage = useCallback((nextPage: PageId) => {
    if (isMemberMode && nextPage === 'paperPortfolio') return;
    if (!isMemberMode && (nextPage === 'settings' || nextPage === 'alerts')) {
      setAdminSettingsSection(nextPage === 'alerts' ? 'telegram' : 'scanner');
      navigatePath('/admin/settings');
      return;
    }
    if (nextPage === 'strategyIntel') {
      navigatePath('/admin/strategy-intelligence');
      return;
    }
    setPage(nextPage);
    if (isMemberMode) {
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/members')) {
        window.history.pushState(null, '', '/members');
        setPathname('/members');
      }
      return;
    }
    if (typeof window !== 'undefined' && window.location.pathname !== '/scanner') {
      window.history.pushState(null, '', '/scanner');
      setPathname('/scanner');
    }
  }, [isMemberMode, navigatePath]);

  const selectAdminConsolePage = useCallback((nextAdminPage: AdminConsolePageId) => {
    setAdminConsolePage(nextAdminPage);
    const targetPath = ADMIN_CONSOLE_ROUTE_BY_PAGE[nextAdminPage];
    if (typeof window !== 'undefined' && window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
      setPathname(targetPath);
    }
  }, []);

  useEffect(() => {
    const onPop = () => {
      const p = window.location.pathname || '/';
      setPathname(p);
      const mappedAdmin = adminConsolePageFromPath(p);
      if (mappedAdmin) setAdminConsolePage(mappedAdmin);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    let mounted = true;
    platformApi.getSession().then((res) => {
      if (!mounted) return;
      if (res.ok && res.data) {
        setAuthSession(res.data);
        const role = res.data.user?.role;
        const curPath = window.location.pathname || '/';
        if (!res.data.authenticated) {
          if (curPath !== '/login') {
            window.history.replaceState(null, '', '/login');
            setPathname('/login');
          }
        } else if (role === 'demo') {
          if (curPath !== '/demo') {
            window.history.replaceState(null, '', '/demo');
            setPathname('/demo');
          }
        } else if (role === 'member') {
          if (!curPath.startsWith('/members')) {
            window.history.replaceState(null, '', '/members');
            setPathname('/members');
          }
        } else if (role === 'admin' && (curPath === '/' || curPath === '/login')) {
          window.history.replaceState(null, '', '/scanner');
          setPathname('/scanner');
        }
      } else {
        setAuthSession({
          ok: false,
          authenticated: false,
          user: null,
          needsAdminSetup: false,
          demoEnabled: false,
        });
      }
      setAuthLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const handleAuthenticated = useCallback(
    (user: PlatformUser, isDemoUser = false) => {
      setAuthSession((prev) => ({
        ok: true,
        authenticated: true,
        user,
        needsAdminSetup: false,
        demoEnabled: prev?.demoEnabled ?? true,
        isDemo: isDemoUser || user.role === 'demo',
      }));
      if (user.role === 'demo' || isDemoUser) {
        navigatePath('/demo');
      } else if (user.role === 'member') {
        setPage('dashboard');
        navigatePath('/members');
      } else {
        setPage('dashboard');
        navigatePath('/scanner');
      }
    },
    [navigatePath]
  );

  const handleLogout = useCallback(async () => {
    await platformApi.logout();
    setAuthSession((prev) => ({
      ok: true,
      authenticated: false,
      user: null,
      needsAdminSetup: false,
      demoEnabled: prev?.demoEnabled ?? true,
    }));
    setPaperPortfolio(createInitialPaperPortfolio());
    setBinanceSpotStatus(null);
    setAutoPaperTradingStatus(null);
    setAlerts([]);
    setSignalHistory([]);
    navigatePath('/login');
  }, [navigatePath]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  const playAlertChime = useCallback(() => {
    const now = Date.now();
    if (now - lastBeepAtRef.current < 2500) return;
    lastBeepAtRef.current = now;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(740, ctx.currentTime);
        osc.frequency.setValueAtTime(988, ctx.currentTime + 0.09);
        gain.gain.setValueAtTime(0.06, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.26);
      }
    } catch {
      // Browser autoplay policy may block audio before interaction
    }
  }, []);

  const processIncomingAlerts = useCallback(
    (incoming: AlertLogEntry[]) => {
      setAlerts(incoming);
      if (seenAlertIdsRef.current === null) {
        seenAlertIdsRef.current = new Set(incoming.map((a) => a.id));
        return;
      }
      const fresh = incoming.filter(
        (a) => !seenAlertIdsRef.current!.has(a.id) && a.symbol !== 'SYSTEM'
      );
      for (const a of incoming) seenAlertIdsRef.current.add(a.id);

      if (fresh.length > 0) {
        setLiveToasts((prev) => [...fresh.slice(0, 3), ...prev].slice(0, 3));
        if (page !== 'alerts') {
          setUnreadAlerts((n) => n + fresh.length);
        }
        if (soundEnabled) {
          playAlertChime();
        }
        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          const top = fresh[0];
          try {
            new Notification(`${top.symbol} · ${top.alertType}`, {
              body: `${top.statusAtAlert} (${top.score}/100)`,
            });
          } catch {
            // Ignore Notification errors
          }
        }
      }
    },
    [page, soundEnabled, playAlertChime]
  );

  // Persist PRO Operations Room notifications locally across reloads
  useEffect(() => {
    try {
      localStorage.setItem(
        'scalpingdz_pro_notifications_v1',
        JSON.stringify(proNotifications.slice(0, 80))
      );
    } catch {
      // ignore storage errors
    }
  }, [proNotifications]);

  useEffect(() => {
    try {
      localStorage.setItem('scalpingdz_pro_muted_v1', String(notificationsMuted));
    } catch {
      // ignore
    }
  }, [notificationsMuted]);

  const liveProSnapshot = useMemo(
    () => buildProInsightsSnapshot(results, btcRegime, { platformStrategies, settings }),
    [results, btcRegime, platformStrategies, settings]
  );

  const proVisualConfig = settings?.proOperationsConfig || DEFAULT_PRO_OPERATIONS_CONFIG;

  // Event-driven notification detector (real snapshot transitions, Telegram alerts, connection diagnostics)
  useEffect(() => {
    if (!canReadScanner) return;
    const seenIds = seenAlertIdsRef.current ?? new Set<string>();
    const detection = detectProNotificationEvents({
      prevSnapshot: prevProSnapshotRef.current,
      nextSnapshot: liveProSnapshot,
      incomingAlerts: alerts,
      seenAlertIds: seenIds,
      prevDiagnostics: prevDiagnosticsRef.current,
      nextDiagnostics: diagnostics,
      seenSignatures: proNotificationSignaturesRef.current,
      config: proVisualConfig,
    });

    prevProSnapshotRef.current = liveProSnapshot;
    prevDiagnosticsRef.current = diagnostics;
    proNotificationSignaturesRef.current = detection.nextSeenSignatures;
    if (seenAlertIdsRef.current === null) {
      seenAlertIdsRef.current = new Set(alerts.map((a) => a.id));
    } else {
      for (const id of detection.newlySeenAlertIds) {
        seenAlertIdsRef.current.add(id);
      }
    }

    if (detection.events.length > 0) {
      setProNotifications((prev) => mergeNotificationHistory(prev, detection.events, 80));
      const popupsToQueue = detection.events.filter((ev) =>
        shouldDeliverPopupNotification(ev, proVisualConfig, notificationsMuted)
      );
      if (popupsToQueue.length > 0) {
        setFloatingPopups((prev) => [...popupsToQueue, ...prev].slice(0, 3));
        if (
          proVisualConfig.soundEnabled &&
          !notificationsMuted &&
          popupsToQueue.some((ev) => ev.priority === 'critical' || ev.priority === 'high')
        ) {
          playAlertChime();
        }
        const duration = Math.max(3000, proVisualConfig.popupDurationMs || 7500);
        for (const ev of popupsToQueue) {
          window.setTimeout(() => {
            setFloatingPopups((curr) => curr.filter((x) => x.id !== ev.id));
          }, duration);
        }
      }
    }
  }, [canReadScanner, liveProSnapshot, alerts, diagnostics, proVisualConfig, notificationsMuted, playAlertChime]);

  const fetchAllData = useCallback(async () => {
    const requestId = ++fetchRequestIdRef.current;
    const allowPrivateTrading = isAdminActive && !isMemberMode;
    try {
      const [settingsRes, scanRes, diagRes, alertsRes, outcomesRes, paperRes, binanceSpotRes, proStratsRes] =
        await Promise.all([
          safeFetchJson<{ settings: ScannerSettings }>('/api/settings', undefined, 4000),
          safeFetchJson<{
            results: UnifiedScanResult[];
            progress: ProgressSnapshot;
            watchlist: string[];
            btcRegime?: BtcRegimeSnapshot | null;
          }>('/api/scan/results', undefined, 4000),
          safeFetchJson<{
            diagnostics: ConnectionDiagnostics;
            progress?: ProgressSnapshot;
            autoPaperTrading?: PaperAutoTradingStatus;
          }>('/api/diagnostics', undefined, 4000),
          safeFetchJson<{
            alerts: AlertLogEntry[];
            signalHistory: SignalHistoryEntry[];
          }>('/api/alerts', undefined, 4000),
          safeFetchJson<{
            outcomes: TrackedSignalRecord[];
            stats: TrackedOutcomeStats;
          }>('/api/outcomes', undefined, 4000),
          allowPrivateTrading
            ? safeFetchJson<{
                ok: boolean;
                portfolio: PaperPortfolioState;
                stats: PaperPortfolioStats;
                autoPaperTrading?: PaperAutoTradingStatus;
              }>('/api/paper-portfolio', undefined, 4000)
            : Promise.resolve(null),
          allowPrivateTrading
            ? safeFetchJson<{
                ok: boolean;
                status?: BinanceSpotStatus;
              }>('/api/binance-spot/status', undefined, 4000)
            : Promise.resolve(null),
          allowPrivateTrading
            ? platformApi.getProStrategies().catch(() => null)
            : Promise.resolve(null),
        ]);

      // Polls can overlap; only the newest complete snapshot may update the UI.
      if (requestId !== fetchRequestIdRef.current) return;

      if (settingsRes.ok && settingsRes.data?.settings) {
        const normalizedSettings = normalizeScannerSettings(settingsRes.data.settings);
        setSettings(normalizedSettings);
        if (!isMemberMode) {
          try {
            localStorage.setItem(
              'binance_scanner_settings',
              JSON.stringify(normalizedSettings)
            );
          } catch {
            // ignore
          }
        }
      }

      if (scanRes.ok && scanRes.data) {
        if (Array.isArray(scanRes.data.results) && scanRes.data.results.length > 0) {
          const mergedScanResults = applyLiveTicksToResults(scanRes.data.results);
          setResults(mergedScanResults);
          try {
            localStorage.setItem(
              'binance_scanner_results',
              JSON.stringify(mergedScanResults.slice(0, 100))
            );
          } catch {
            // ignore
          }
        }
        if (scanRes.data.progress) {
          setProgress(scanRes.data.progress);
        }
        if (Array.isArray(scanRes.data.watchlist) && !isMemberMode) {
          setWatchlist(scanRes.data.watchlist);
        }
        if (scanRes.data.btcRegime) {
          setBtcRegime(scanRes.data.btcRegime);
        }
        if (
          scanRes.data.results?.length &&
          !scanRes.data.results.some((x: UnifiedScanResult) => x.symbol === selectedSymbol)
        ) {
          setSelectedSymbol(scanRes.data.results[0].symbol);
        }
      }

      if (diagRes.ok && diagRes.data) {
        if (diagRes.data.diagnostics) {
          setDiagnostics(diagRes.data.diagnostics);
          if (diagRes.data.diagnostics.btcRegime) {
            setBtcRegime(diagRes.data.diagnostics.btcRegime);
          }
        }
        if (diagRes.data.progress) setProgress(diagRes.data.progress);
        if (allowPrivateTrading && diagRes.data.autoPaperTrading) {
          setAutoPaperTradingStatus(diagRes.data.autoPaperTrading);
        }
      }

      if (alertsRes.ok && alertsRes.data) {
        if (Array.isArray(alertsRes.data.alerts)) {
          processIncomingAlerts(alertsRes.data.alerts);
        }
        if (Array.isArray(alertsRes.data.signalHistory)) {
          setSignalHistory(alertsRes.data.signalHistory);
        }
      }

      if (outcomesRes.ok && outcomesRes.data) {
        if (Array.isArray(outcomesRes.data.outcomes)) {
          setOutcomes(outcomesRes.data.outcomes);
          setOutcomeStats(
            outcomesRes.data.stats ||
              computeTrackedOutcomeStats(outcomesRes.data.outcomes)
          );
        }
      }

      if (allowPrivateTrading && paperRes && paperRes.ok && paperRes.data?.portfolio) {
        const incoming = normalizePaperPortfolioState(paperRes.data.portfolio);
        const previous = normalizePaperPortfolioState(paperPortfolioRef.current);
        // Merge by stable position ID. Polling may return a partial/stale snapshot;
        // never let it erase trades already seen by this browser session.
        const positionsById = new Map(previous.positions.map((position) => [position.id, position]));
        for (const position of incoming.positions) positionsById.set(position.id, position);
        const merged: PaperPortfolioState = normalizePaperPortfolioState({
          ...incoming,
          positions: [...positionsById.values()]
            .sort((a, b) => (b.closedAt || b.updatedAt) - (a.closedAt || a.updatedAt))
            .slice(0, 150),
        });
        paperPortfolioRef.current = merged;
        setPaperPortfolio(merged);
        setPaperStats(computePaperPortfolioStats(merged));
        if (paperRes.data.autoPaperTrading) {
          setAutoPaperTradingStatus(paperRes.data.autoPaperTrading);
        }
      }

      if (allowPrivateTrading && binanceSpotRes && binanceSpotRes.ok && binanceSpotRes.data?.status) {
        setBinanceSpotStatus(binanceSpotRes.data.status);
      }
      if (allowPrivateTrading && proStratsRes && proStratsRes.ok && Array.isArray(proStratsRes.data?.strategies)) {
        setPlatformStrategies(proStratsRes.data.strategies);
      }
    } catch {
      // Handled by diagnostics display
    }
  }, [selectedSymbol, processIncomingAlerts, isAdminActive, isMemberMode]);

  const handleRetryTelegramEvent = useCallback(
    async (ev: ProNotificationEvent) => {
      if (!ev.symbol || ev.symbol === 'SYSTEM' || isMemberMode) return;
      const res = await safeFetchJson<{ ok: boolean; error?: string }>(
        '/api/telegram/send-symbol',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: ev.symbol,
            timeframe: ev.timeframe || '1h',
          }),
        },
        6000
      );
      await fetchAllData();
      if (!res.ok) {
        setProNotifications((prev) =>
          mergeNotificationHistory(
            prev,
            [
              {
                ...ev,
                id: `tg-retry-fail-${Date.now()}`,
                signature: `tg:retry:${ev.symbol}:${Date.now()}`,
                category: 'telegram_failure',
                priority: 'critical',
                statusAr: res.error || 'تعذرت إعادة الإرسال إلى Telegram',
                statusEn: res.error || 'Telegram retry failed',
                createdAt: Date.now(),
                read: false,
              },
            ],
            80
          )
        );
      }
    },
    [isMemberMode, fetchAllData]
  );

  const fetchBinanceSpotStatus = useCallback(async (forceRefresh = false) => {
    if (!isAdminActive || isMemberMode) return;
    const res = await safeFetchJson<{ ok: boolean; status?: BinanceSpotStatus }>(
      `/api/binance-spot/status${forceRefresh ? '?refresh=1' : ''}`,
      undefined,
      6000
    );
    if (res.ok && res.data?.status) {
      setBinanceSpotStatus(res.data.status);
    }
  }, [isAdminActive, isMemberMode]);

  useEffect(() => {
    if (!canReadScanner) return;
    fetchAllData();
    const poll = setInterval(fetchAllData, 10_000);
    return () => clearInterval(poll);
  }, [fetchAllData, canReadScanner]);

  // Real-time Server-Sent Events subscription for instant live price & ladder updates
  useEffect(() => {
    if (!canReadScanner || typeof EventSource === 'undefined') return;
    const memToken = getMemorySessionToken();
    const streamUrl = memToken
      ? `/api/stream?token=${encodeURIComponent(memToken)}`
      : '/api/stream';
    const es = new EventSource(streamUrl, { withCredentials: true });

    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);

    es.addEventListener('ticks', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          ts: number;
          ticks: Array<{
            symbol: string;
            price: number;
            priceChangePercent: number;
            quoteVolume: number;
            updatedAt: number;
            distanceToEntryPct: number;
            entryProximityAr: string;
            entryProximityEn: string;
            ladderPhase: UnifiedScanResult['ignition']['ladderPhase'];
            ladderLabelAr: string;
            ladderLabelEn: string;
            ladderProgressPct: number;
            spreadPct: number | null;
            orderbookBuyPct: number | null;
            bestBid?: number;
            bestAsk?: number;
          }>;
          progress?: ProgressSnapshot;
        };
        setSseConnected(true);
        if (data.progress) setProgress(data.progress);
        if (Array.isArray(data.ticks) && data.ticks.length > 0) {
          mergeTickUpdates(
            data.ticks.map((tk) => ({
              symbol: tk.symbol,
              price: tk.price,
              priceChangePercent: tk.priceChangePercent,
              quoteVolume: tk.quoteVolume,
              bestBid: tk.bestBid,
              bestAsk: tk.bestAsk,
              spreadPct: tk.spreadPct ?? undefined,
              orderbookBuyPct: tk.orderbookBuyPct ?? undefined,
              updatedAt: tk.updatedAt || data.ts || Date.now(),
            }))
          );
        }
      } catch {
        // Ignore malformed SSE event
      }
    });

    es.addEventListener('scan_update', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          results?: UnifiedScanResult[];
          progress?: ProgressSnapshot;
          alerts?: AlertLogEntry[];
          btcRegime?: BtcRegimeSnapshot | null;
        };
        if (Array.isArray(data.results)) setResults(applyLiveTicksToResults(data.results));
        if (data.progress) setProgress(data.progress);
        if (Array.isArray(data.alerts)) processIncomingAlerts(data.alerts);
        if (data.btcRegime) setBtcRegime(data.btcRegime);
      } catch {
        // Ignore malformed SSE scan update
      }
    });

    es.addEventListener('outcomes_update', (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          outcomes?: TrackedSignalRecord[];
          stats?: TrackedOutcomeStats;
        };
        if (Array.isArray(data.outcomes)) {
          setOutcomes(data.outcomes);
          setOutcomeStats(
            data.stats || computeTrackedOutcomeStats(data.outcomes)
          );
        }
      } catch {
        // Ignore malformed SSE outcomes update
      }
    });

    es.addEventListener('paper_update', (ev) => {
      if (!isAdminActive || isMemberMode) return;
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          portfolio?: PaperPortfolioState;
          stats?: PaperPortfolioStats;
        };
        if (data.portfolio) {
          const normalizedPortfolio = normalizePaperPortfolioState(data.portfolio);
          paperPortfolioRef.current = normalizedPortfolio;
          setPaperPortfolio(normalizedPortfolio);
          setPaperStats(
            data.stats || computePaperPortfolioStats(normalizedPortfolio)
          );
        }
      } catch {
        // Ignore malformed SSE paper update
      }
    });

    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [canReadScanner, isAdminActive, isMemberMode, processIncomingAlerts, mergeTickUpdates, applyLiveTicksToResults]);

  const directStreamPrioritySymbols = useMemo(() => {
    const openSyms = paperPortfolio.positions
      .filter((p) => isPaperPositionOpen(p.status))
      .map((p) => p.symbol);
    const pinnedSym = paperPortfolio.config?.pinnedScalpSymbol;
    const topResultSyms = results.slice(0, 6).map((r) => r.symbol);
    return [
      'BTCUSDT',
      selectedSymbol,
      analystSymbol,
      ...(inspectedSymbol ? [inspectedSymbol] : []),
      ...(pinnedSym ? [pinnedSym] : []),
      ...openSyms,
      ...topResultSyms,
    ];
  }, [
    paperPortfolio.positions,
    paperPortfolio.config?.pinnedScalpSymbol,
    results,
    selectedSymbol,
    analystSymbol,
    inspectedSymbol,
  ]);

  const { directWsConnected } = useBinanceLiveStream({
    enabled: canReadScanner,
    prioritySymbols: directStreamPrioritySymbols,
    onTicksBatch: mergeTickUpdates,
  });

  // 1-second clock for accurate auto-scan countdown
  useEffect(() => {
    const id = setInterval(() => setNowTickMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Global Quick-Jump shortcut (Ctrl+K / Cmd+K)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
      } else if (e.key === 'Escape' && commandOpen) {
        setCommandOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandOpen]);

  const handleRunScan = async () => {
    setScanError(null);
    setProgress((p) => ({ ...p, running: true, scanned: 0, lastError: null }));
    try {
      // 1. Try Express backend API first
      const res = await safeFetchJson<{ ok: boolean; error?: string }>(
        '/api/scan/run',
        { method: 'POST' },
        4000
      );

      if (res.ok && res.data && res.data.ok) {
        await fetchAllData();
        return;
      }

      // 2. Direct client-side Binance scan fallback (works 100% on GitHub Pages & static hosting)
      const currentSettings = settings || createDefaultSettings();
      const clientResults = await runClientScan(
        currentSettings,
        (scanned, total) => {
          setProgress({
            running: true,
            scanned,
            total,
            lastCompletedAt: null,
            lastError: null,
          });
        }
      );

      setResults(clientResults);
      const clientBtc = getLastClientBtcRegime();
      if (clientBtc) setBtcRegime(clientBtc);
      setProgress({
        running: false,
        scanned: clientResults.length,
        total: clientResults.length,
        lastCompletedAt: Date.now(),
        lastError: null,
      });

      if (
        clientResults.length > 0 &&
        !clientResults.some((x) => x.symbol === selectedSymbol)
      ) {
        setSelectedSymbol(clientResults[0].symbol);
      }

      try {
        localStorage.setItem(
          'binance_scanner_results',
          JSON.stringify(clientResults.slice(0, 100))
        );
      } catch {
        // ignore
      }
    } catch (err) {
      setProgress((p) => ({ ...p, running: false }));
      setScanError(err instanceof Error ? err.message : 'Scan request failed');
    }
  };

  // Auto-trigger first scan ONLY when active Admin console has no cached results
  const initialClientScanTriggeredRef = useRef(false);
  useEffect(() => {
    if (!isAdminActive || isMemberMode) return;
    const timer = setTimeout(() => {
      if (!initialClientScanTriggeredRef.current && results.length === 0 && !progress.running) {
        initialClientScanTriggeredRef.current = true;
        handleRunScan();
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [isAdminActive, isMemberMode, results.length, progress.running]);

  const handleStopScan = async () => {
    if (isMemberMode || !isAdminActive) return;
    setProgress((p) => ({ ...p, running: false }));
    await safeFetchJson('/api/scan/stop', { method: 'POST' }, 3000);
    await fetchAllData();
  };

  const handleUpdateSettings = async (patch: Partial<ScannerSettings>) => {
    if (isMemberMode || !isAdminActive) return;
    const current = normalizeScannerSettings(settings);
    const updated = normalizeScannerSettings(patch, current);
    setSettings(updated);
    try {
      localStorage.setItem('binance_scanner_settings', JSON.stringify(updated));
    } catch {
      // ignore
    }

    const res = await safeFetchJson<{ ok: boolean; settings: ScannerSettings; error?: string }>(
      '/api/settings',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      },
      5000
    );

    if (res.ok && res.data?.settings) {
      setSettings(normalizeScannerSettings(res.data.settings));
    }
    await fetchAllData();
  };

  const handleResetSettings = async (preserveTelegramConnection = true) => {
    const res = await safeFetchJson<{
      ok: boolean;
      settings?: ScannerSettings;
      error?: string;
    }>(
      '/api/settings/reset',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preserveTelegramConnection }),
      },
      5000
    );

    if (res.ok && res.data?.settings) {
      const normalized = normalizeScannerSettings(res.data.settings);
      setSettings(normalized);
      try {
        localStorage.setItem(
          'binance_scanner_settings',
          JSON.stringify(normalized)
        );
      } catch {
        // ignore
      }
      await fetchAllData();
      return normalized;
    }

    const fallback = createDefaultSettings();
    if (preserveTelegramConnection && settings) {
      fallback.telegram.chatId = settings.telegram.chatId;
      fallback.telegram.enabled = settings.telegram.enabled;
    }
    setSettings(fallback);
    try {
      localStorage.setItem('binance_scanner_settings', JSON.stringify(fallback));
    } catch {
      // ignore
    }
    return fallback;
  };

  const handleToggleLanguage = () => {
    const nextLang: Language = lang === 'ar' ? 'en' : 'ar';
    if (isMemberMode) {
      setMemberLang(nextLang);
      try {
        localStorage.setItem('scanner_member_language', nextLang);
      } catch {
        // ignore
      }
      return;
    }
    if (settings) {
      void handleUpdateSettings({ language: nextLang });
    }
  };

  const handleToggleWatchlist = async (symbol: string) => {
    setWatchlist((prev) => {
      const next = prev.includes(symbol)
        ? prev.filter((s) => s !== symbol)
        : [...prev, symbol];
      try {
        localStorage.setItem(
          isMemberMode ? 'scanner_member_watchlist' : 'binance_scanner_watchlist',
          JSON.stringify(next)
        );
      } catch {
        // ignore
      }
      return next;
    });

    if (isMemberMode || !isAdminActive) return;

    const res = await safeFetchJson<{ ok: boolean; watchlist: string[] }>(
      '/api/watchlist/toggle',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol }),
      },
      3000
    );
    if (res.ok && res.data?.watchlist) {
      setWatchlist(res.data.watchlist);
    }
  };

  const handleOpenChart = (symbol: string, tf?: Timeframe) => {
    setSelectedSymbol(symbol);
    if (tf) setChartTimeframe(tf);
    setPage('chart');
  };

  const handleUpdateScalpTimeframe = async (tf: Timeframe) => {
    if (!settings) return;
    await handleUpdateSettings({
      timeframes: {
        ...settings.timeframes,
        scalping: tf,
      },
    });
    await handleRunScan();
  };

  const handleToggleScheduler = async (pause: boolean) => {
    await safeFetchJson(
      pause ? '/api/scheduler/pause' : '/api/scheduler/resume',
      { method: 'POST' },
      3000
    );
    await fetchAllData();
  };

  const handleClearAlerts = async () => {
    setAlerts([]);
    await safeFetchJson('/api/alerts', { method: 'DELETE' }, 3000);
    await fetchAllData();
  };

  const handleClearOutcomes = async () => {
    setOutcomes([]);
    setOutcomeStats(computeTrackedOutcomeStats([]));
    await safeFetchJson('/api/outcomes', { method: 'DELETE' }, 3000);
    await fetchAllData();
  };

  const handleOpenPaperTrade = async (coin: UnifiedScanResult) => {
    const refs = coin.referenceLevels;
    const pe = coin.preExplosion;
    const payload = {
      symbol: coin.symbol,
      timeframe: settings?.primaryTimeframe || coin.earlyDetection?.timeframe || '1h',
      stageAtEntry: pe?.lifecycle.stage || coin.gradeEn,
      scoreAtEntry: pe?.preExplosionScore ?? coin.totalScore,
      entryPrice: coin.price,
      stopLoss:
        pe && pe.lifecycle.invalidationLevel > 0 && pe.lifecycle.invalidationLevel < coin.price
          ? pe.lifecycle.invalidationLevel
          : refs.stopLoss,
      tp1: refs.tp1,
      tp2: refs.tp2,
      tp3: refs.tp3,
    };

    const res = await safeFetchJson<{
      ok: boolean;
      portfolio?: PaperPortfolioState;
      stats?: PaperPortfolioStats;
    }>(
      '/api/paper-portfolio/open',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      4000
    );

    if (res.ok && res.data?.portfolio) {
      const normalized = normalizePaperPortfolioState(res.data.portfolio);
      paperPortfolioRef.current = normalized;
      setPaperPortfolio(normalized);
      setPaperStats(res.data.stats || computePaperPortfolioStats(normalized));
      return;
    }

    // Client fallback for static builds
    const local = openPaperPosition(normalizePaperPortfolioState(paperPortfolio), payload);
    if (local.ok) {
      const normalized = normalizePaperPortfolioState(local.portfolio);
      paperPortfolioRef.current = normalized;
      setPaperPortfolio(normalized);
      setPaperStats(computePaperPortfolioStats(normalized));
    }
  };

  const handleOpenPaperOpportunity = async (
    opp: PaperStrategyOpportunity
  ): Promise<{ ok: boolean; error?: string }> => {
    const isVerifiedOrigin =
      opp.signalOrigin === 'telegram_verified' || opp.signalOrigin === 'intelligence_center';
    const originPrefix =
      opp.signalOrigin === 'telegram_verified'
        ? 'TG_'
        : opp.signalOrigin === 'intelligence_center'
          ? 'INTEL_'
          : '';
    const payload = {
      symbol: opp.symbol,
      timeframe: opp.timeframe,
      stageAtEntry: `${originPrefix}${opp.strategyKey.toUpperCase()} (${opp.timeframe})`,
      scoreAtEntry: opp.compositeScore,
      entryPrice: opp.price || opp.entryPrice,
      stopLoss: opp.stopLoss,
      tp1: opp.tp1,
      tp2: opp.tp2,
      tp3: opp.tp3,
      isVerifiedSignal: isVerifiedOrigin,
      source:
        opp.signalOrigin === 'telegram_verified'
          ? 'telegram'
          : opp.signalOrigin === 'intelligence_center'
            ? 'intelligence'
            : 'smart_algorithm',
    };

    const res = await safeFetchJson<{
      ok: boolean;
      error?: string;
      portfolio?: PaperPortfolioState;
      stats?: PaperPortfolioStats;
    }>(
      '/api/paper-portfolio/open',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      4000
    );

    if (res.ok && res.data?.portfolio) {
      const normalized = normalizePaperPortfolioState(res.data.portfolio);
      paperPortfolioRef.current = normalized;
      setPaperPortfolio(normalized);
      setPaperStats(res.data.stats || computePaperPortfolioStats(normalized));
      await fetchAllData();
      return { ok: true };
    }

    if (res.data?.error) {
      return { ok: false, error: res.data.error };
    }

    // Client fallback for static builds
    const local = openPaperPosition(normalizePaperPortfolioState(paperPortfolio), payload);
    if (local.ok) {
      const normalized = normalizePaperPortfolioState(local.portfolio);
      paperPortfolioRef.current = normalized;
      setPaperPortfolio(normalized);
      setPaperStats(computePaperPortfolioStats(normalized));
      return { ok: true };
    }
    return { ok: false, error: local.reason || 'Failed to open virtual trade' };
  };

  const handleClosePaperPosition = async (
    id: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await safeFetchJson<{
      ok: boolean;
      error?: string;
      portfolio?: PaperPortfolioState;
      stats?: PaperPortfolioStats;
    }>(
      '/api/paper-portfolio/close',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      },
      8000
    );
    if (res.ok && res.data?.portfolio) {
      const normalized = normalizePaperPortfolioState(res.data.portfolio);
      paperPortfolioRef.current = normalized;
      setPaperPortfolio(normalized);
      setPaperStats(res.data.stats || computePaperPortfolioStats(normalized));
      return { ok: true };
    }
    if (res.data?.error) {
      return { ok: false, error: res.data.error };
    }
    const local = closePaperPositionManually(normalizePaperPortfolioState(paperPortfolio), id);
    if (local.ok) {
      const normalized = normalizePaperPortfolioState(local.portfolio);
      paperPortfolioRef.current = normalized;
      setPaperPortfolio(normalized);
      setPaperStats(computePaperPortfolioStats(normalized));
      return { ok: true };
    }
    return { ok: false, error: 'Failed to close position' };
  };

  const handleUpdatePaperConfig = async (
    patch: Partial<PaperPortfolioConfig>
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await safeFetchJson<{
      ok: boolean;
      error?: string;
      portfolio?: PaperPortfolioState;
      stats?: PaperPortfolioStats;
      autoPaperTrading?: PaperAutoTradingStatus;
    }>(
      '/api/paper-portfolio/config',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      },
      5000
    );
    if (res.ok && res.data?.portfolio) {
      const normalized = normalizePaperPortfolioState(res.data.portfolio);
      paperPortfolioRef.current = normalized;
      setPaperPortfolio(normalized);
      setPaperStats(res.data.stats || computePaperPortfolioStats(normalized));
      if (res.data.autoPaperTrading) {
        setAutoPaperTradingStatus(res.data.autoPaperTrading);
      }
      return { ok: true };
    }
    if (res.data?.error) {
      return { ok: false, error: res.data.error };
    }
    const basePortfolio = normalizePaperPortfolioState(paperPortfolio);
    const next = normalizePaperPortfolioState({
      ...basePortfolio,
      config: { ...basePortfolio.config, ...patch },
    });
    paperPortfolioRef.current = next;
    setPaperPortfolio(next);
    setPaperStats(computePaperPortfolioStats(next));
    return { ok: true };
  };

  const handleResetPaperPortfolio = async (startingBalanceUsd?: number) => {
    const res = await safeFetchJson<{
      ok: boolean;
      portfolio?: PaperPortfolioState;
      stats?: PaperPortfolioStats;
    }>(
      '/api/paper-portfolio/reset',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startingBalanceUsd }),
      },
      4000
    );
    if (res.ok && res.data?.portfolio) {
      const normalized = normalizePaperPortfolioState(res.data.portfolio);
      paperPortfolioRef.current = normalized;
      setPaperPortfolio(normalized);
      setPaperStats(res.data.stats || computePaperPortfolioStats(normalized));
      return;
    }
    const basePortfolio = normalizePaperPortfolioState(paperPortfolio);
    const fresh = createInitialPaperPortfolio({
      ...basePortfolio.config,
      ...(startingBalanceUsd ? { startingBalanceUsd } : {}),
    });
    paperPortfolioRef.current = fresh;
    setPaperPortfolio(fresh);
    setPaperStats(computePaperPortfolioStats(fresh));
  };

  const handleUpdateProStrategy = async (
    strategyId: string,
    patch: {
      isEnabled?: boolean;
      status?: UnifiedStrategyLifecycleStatus;
      version?: string;
      note?: string;
      config?: Record<string, unknown>;
    }
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await platformApi.updateStrategyConfig(strategyId, patch);
    if (res.ok && res.data?.strategy) {
      const updated = res.data.strategy;
      setPlatformStrategies((prev) => {
        const exists = prev.some((s) => s.strategyKey === updated.strategyKey || s.id === updated.id);
        return exists
          ? prev.map((s) => (s.strategyKey === updated.strategyKey || s.id === updated.id ? updated : s))
          : [...prev, updated];
      });
      return { ok: true };
    }
    return { ok: false, error: res.error || 'Failed to update strategy' };
  };

  const handleExplainSymbolWithGemini = async (symbol: string) => {
    setGeminiExplain({ symbol, loading: true, text: null, error: null });
    const res = await platformApi.explainSymbolWithGemini(symbol, lang === 'en' ? 'en' : 'ar');
    if (res.ok && res.data?.explanation) {
      setGeminiExplain({
        symbol,
        loading: false,
        text: res.data.explanation,
        error: null,
        model: res.data.model,
        generatedAt: res.data.generatedAt,
      });
      return;
    }
    setGeminiExplain({
      symbol,
      loading: false,
      text: null,
      error: res.error || res.data?.error || (lang === 'ar' ? 'تعذر الحصول على شرح Gemini (تأكد من إعداد GEMINI_API_KEY)' : 'Gemini explain unavailable (check GEMINI_API_KEY)'),
    });
  };

  // Dashboard Metrics
  const kpis = useMemo(() => {
    const ignitionEntriesCount = results.filter(
      (r) => r.ignition?.stage === 'ignition_entry'
    ).length;
    const explodingScalpsCount = results.filter(
      (r) =>
        r.scalpingExplosion?.phase === 'exploding_now' ||
        r.scalpingExplosion?.phase === 'ignition_starting' ||
        r.ignition?.stage === 'ignition_entry'
    ).length;
    const explosionCount = results.filter((r) => r.explosion.score >= 55).length;
    const preBreakoutCount = results.filter(
      (r) =>
        r.preBreakout.score >= 60 ||
        r.ignition?.stage === 'pre_ignition' ||
        r.earlyDetection?.classification === 'Near Breakout' ||
        r.earlyDetection?.classification === 'Building Momentum'
    ).length;
    const momentumCount = results.filter((r) => r.momentum.score >= 60).length;
    const mtfCount = results.filter((r) => r.mtf.aligned).length;
    const unusualVolCount = results.filter((r) => r.unusualVolume).length;
    const bullishCount = results.filter((r) => r.priceChangePercent > 0).length;
    const bullishBreadthPct =
      results.length > 0 ? Math.round((bullishCount / results.length) * 100) : 0;
    const avgRsi =
      results.length > 0
        ? results.reduce((acc, r) => acc + r.primaryIndicators.rsi, 0) /
          results.length
        : 0;
    const topGainer =
      results.length > 0
        ? results.reduce(
            (best, cur) =>
              cur.priceChangePercent > best.priceChangePercent ? cur : best,
            results[0]
          )
        : null;
    const prePumpCount = results.filter(
      (r) =>
        r.pumpCandidate &&
        !r.pumpCandidate.alreadyExtended &&
        (r.pumpCandidate.stage === 'imminent_pump_setup' ||
          r.pumpCandidate.score >= 68)
    ).length;
    const investReadyCount = results.filter(
      (r) =>
        r.investmentOutlook &&
        (r.investmentOutlook.horizons['1m'].score >= 65 ||
          r.investmentOutlook.horizons['2m'].score >= 65 ||
          r.investmentOutlook.horizons['1y'].score >= 65)
    ).length;
    const eliteCount = results.filter(
      (r) =>
        (r.reliabilityScore ?? 0) >= 65 &&
        r.riskLevel !== 'high' &&
        r.ignition?.stage !== 'late_chasing' &&
        r.earlyDetection?.classification !== 'Failed Breakout'
    ).length;
    return {
      monitored: results.length,
      eliteCount,
      ignitionEntriesCount,
      explodingScalpsCount,
      prePumpCount,
      investReadyCount,
      explosionCount,
      preBreakoutCount,
      momentumCount,
      mtfCount,
      unusualVolCount,
      bullishBreadthPct,
      avgRsi,
      topGainer,
    };
  }, [results]);

  const topPrePump = useMemo(() => {
    const glowRank = (t: ReturnType<typeof getSetupGlowTier>) =>
      t === 'elite' ? 2 : t === 'verified' ? 1 : 0;
    return results
      .filter((r) => r.pumpCandidate && !r.pumpCandidate.alreadyExtended)
      .sort((a, b) => {
        const gDiff = glowRank(getSetupGlowTier(b)) - glowRank(getSetupGlowTier(a));
        if (gDiff !== 0) return gDiff;
        const pDiff = (b.pumpCandidate?.score ?? 0) - (a.pumpCandidate?.score ?? 0);
        if (pDiff !== 0) return pDiff;
        return compareSignalsDescending(a, b);
      })
      .slice(0, 6);
  }, [results]);

  const topInvestLeaders = useMemo(() => {
    const glowRank = (t: ReturnType<typeof getSetupGlowTier>) =>
      t === 'elite' ? 2 : t === 'verified' ? 1 : 0;
    const pickBest = (hid: '1m' | '2m' | '1y') =>
      results
        .filter((r) => Boolean(r.investmentOutlook))
        .sort((a, b) => {
          const gDiff = glowRank(getSetupGlowTier(b)) - glowRank(getSetupGlowTier(a));
          if (gDiff !== 0) return gDiff;
          const hDiff =
            (b.investmentOutlook?.horizons[hid].score ?? 0) -
            (a.investmentOutlook?.horizons[hid].score ?? 0);
          if (hDiff !== 0) return hDiff;
          return compareSignalsDescending(a, b);
        })
        .slice(0, 3);

    return {
      '1m': pickBest('1m'),
      '2m': pickBest('2m'),
      '1y': pickBest('1y'),
    };
  }, [results]);

  const topExplodingScalps = useMemo(() => {
    const active = results.filter(
      (r) =>
        r.ignition?.stage === 'ignition_entry' ||
        r.ignition?.stage === 'pre_ignition' ||
        (r.scalpingExplosion &&
          (r.scalpingExplosion.phase === 'exploding_now' ||
            r.scalpingExplosion.phase === 'ignition_starting' ||
            r.scalpingExplosion.score >= 45))
    );
    const pool = active.length >= 3 ? active : results.filter((r) => Boolean(r.scalpingExplosion));
    return [...pool]
      .sort((a, b) => {
        const aRank =
          a.ignition?.stage === 'ignition_entry'
            ? 2
            : a.ignition?.stage === 'pre_ignition'
              ? 1
              : 0;
        const bRank =
          b.ignition?.stage === 'ignition_entry'
            ? 2
            : b.ignition?.stage === 'pre_ignition'
              ? 1
              : 0;
        if (bRank !== aRank) return bRank - aRank;
        const relDiff =
          (b.reliabilityScore ?? b.totalScore) -
          (a.reliabilityScore ?? a.totalScore);
        if (relDiff !== 0) return relDiff;
        return (
          Math.max(b.ignition?.score ?? 0, b.scalpingExplosion?.score ?? 0) -
          Math.max(a.ignition?.score ?? 0, a.scalpingExplosion?.score ?? 0)
        );
      })
      .slice(0, 9);
  }, [results]);

  const topReliableSetups = useMemo(() => {
    return [...results].sort(compareSignalsDescending).slice(0, 20);
  }, [results]);

  const topSpotlightCards = useMemo(() => {
    return topReliableSetups.slice(0, 6);
  }, [topReliableSetups]);

  const openPaperSymbols = useMemo(() => {
    return new Set(
      paperPortfolio.positions
        .filter((p) => isPaperPositionOpen(p.status))
        .map((p) => p.symbol)
    );
  }, [paperPortfolio.positions]);

  const top3ImminentCoins = useMemo(() => {
    const getTier = (r: UnifiedScanResult): number => {
      const pe = r.preExplosion;
      if (!pe) return 99;
      if (pe.squeeze.illiquidDeadMarket || pe.accumulation.regime === 'distribution') return 8;
      switch (pe.lifecycle.stage) {
        case 'Pre-Breakout':
          return 1;
        case 'Building Momentum':
          return 2;
        case 'Compression':
          return 3;
        case 'Accumulation':
          return 4;
        case 'Breakout Confirmation':
        case 'Retest':
          return 5;
        default:
          return 7;
      }
    };
    return results
      .filter((r) => Boolean(r.preExplosion))
      .sort((a, b) => {
        const tDiff = getTier(a) - getTier(b);
        if (tDiff !== 0) return tDiff;
        return (
          (b.preExplosion?.earlyOpportunityPriorityScore ?? 0) -
          (a.preExplosion?.earlyOpportunityPriorityScore ?? 0)
        );
      })
      .slice(0, 3);
  }, [results]);

  // Filtered Cards for Cards View (virtualized via visibleCardsCount)
  const filteredCards = useMemo(() => {
    const q = cardSearch.trim().toUpperCase();
    const watchSet = new Set(watchlist);
    const minScore = settings?.minScoreFilter ?? 0;

    const list = results.filter((r) => {
      if (q && !r.symbol.includes(q)) return false;
      if (r.totalScore < minScore) return false;
      if (cardsReliabilityFilter === 'elite') {
        if (getSetupGlowTier(r) !== 'elite') return false;
      } else if (cardsReliabilityFilter === 'verified') {
        if (
          (r.reliabilityScore ?? r.totalScore) < 65 ||
          r.riskLevel === 'high' ||
          r.ignition?.stage === 'late_chasing' ||
          r.earlyDetection?.classification === 'Failed Breakout'
        ) {
          return false;
        }
      }
      if (activeStrategyTab === 'watchlist') return watchSet.has(r.symbol);
      if (activeStrategyTab === 'scalpingExplosion')
        return (r.scalpingExplosion?.score ?? 0) >= 45;
      if (activeStrategyTab === 'explosion') return r.explosion.score >= 35;
      if (activeStrategyTab === 'preBreakout') return r.preBreakout.score >= 40;
      if (activeStrategyTab === 'momentum') return r.momentum.score >= 45;
      if (activeStrategyTab === 'scalping') return r.scalping.score >= 45;
      if (activeStrategyTab === 'breakout') return r.breakout.score >= 45;
      if (activeStrategyTab === 'mtf') return r.mtf.aligned;
      if (activeStrategyTab === 'earlyDetection')
        return (r.earlyDetection?.score ?? 0) >= 40;
      return true;
    });

    return list.sort((a, b) => {
      if (cardsSort === 'proximity') {
        return compareByEntryProximity(a, b);
      }
      if (cardsSort === 'reliability') {
        return compareSignalsDescending(a, b);
      }
      if (cardsSort === 'ignition') {
        return (
          Math.max(b.ignition?.score ?? 0, b.scalpingExplosion?.score ?? 0) -
          Math.max(a.ignition?.score ?? 0, a.scalpingExplosion?.score ?? 0)
        );
      }
      if (cardsSort === 'volume') {
        return b.quoteVolume - a.quoteVolume;
      }
      if (activeStrategyTab === 'scalpingExplosion')
        return (
          (b.scalpingExplosion?.score ?? 0) - (a.scalpingExplosion?.score ?? 0)
        );
      if (activeStrategyTab === 'explosion')
        return b.explosion.score - a.explosion.score;
      if (activeStrategyTab === 'preBreakout')
        return b.preBreakout.score - a.preBreakout.score;
      if (activeStrategyTab === 'momentum')
        return b.momentum.score - a.momentum.score;
      if (activeStrategyTab === 'scalping')
        return b.scalping.score - a.scalping.score;
      if (activeStrategyTab === 'breakout')
        return b.breakout.score - a.breakout.score;
      if (activeStrategyTab === 'mtf') return b.mtf.score - a.mtf.score;
      if (activeStrategyTab === 'earlyDetection')
        return (b.earlyDetection?.score ?? 0) - (a.earlyDetection?.score ?? 0);
      return b.totalScore - a.totalScore;
    });
  }, [
    results,
    cardSearch,
    activeStrategyTab,
    watchlist,
    settings?.minScoreFilter,
    cardsReliabilityFilter,
    cardsSort,
  ]);

  const availableSymbols = useMemo(() => {
    if (results.length > 0) return results.map((r) => r.symbol);
    return [
      'BTCUSDT',
      'ETHUSDT',
      'SOLUSDT',
      'XRPUSDT',
      'BNBUSDT',
      'DOGEUSDT',
      'ADAUSDT',
      'SUIUSDT',
      'AVAXUSDT',
      'LINKUSDT',
      'NEARUSDT',
      'RENDERUSDT',
      'PEPEUSDT',
      'SHIBUSDT',
      'LTCUSDT',
      'DOTUSDT',
      'FETUSDT',
      'INJUSDT',
      'APTUSDT',
      'ARBUSDT',
    ];
  }, [results]);

  const navGroups: Array<{
    groupLabel: string;
    items: Array<{
      id: PageId;
      label: string;
      icon: React.FC<{ className?: string }>;
    }>;
  }> = [
    {
      groupLabel: isAr ? 'الباب الأول · الفرص والنتائج' : '01. Opportunities & Outcomes',
      items: [
        { id: 'dashboard', label: dict.navDashboard, icon: LayoutDashboard },
        {
          id: 'strategyIntel',
          label: isAr ? 'مركز ذكاء الاستراتيجيات' : 'Strategy Intel Center',
          icon: BarChart3,
        },
        { id: 'quantIntel', label: dict.navQuantIntel, icon: BrainCircuit },
        { id: 'opportunityIntel', label: dict.navOpportunityIntel, icon: Compass },
        { id: 'preExplosionRadar', label: dict.navPreExplosionRadar, icon: Radar },
        ...(!isMemberMode
          ? [{ id: 'paperPortfolio' as PageId, label: dict.navPaperPortfolio, icon: Wallet }]
          : []),
        { id: 'cards', label: dict.navCards, icon: Layers },
        { id: 'ranking', label: dict.navRanking, icon: Table2 },
        { id: 'explodingScalps', label: dict.navExplodingScalps, icon: Flame },
        { id: 'outcomes', label: dict.navOutcomes, icon: Target },
        ...(!isMemberMode
          ? [
              {
                id: 'strategyTraining' as PageId,
                label: dict.navStrategyTraining,
                icon: FlaskConical,
              },
            ]
          : []),
      ],
    },
    {
      groupLabel: isAr ? 'الباب الثاني · التحليل والسيولة' : '02. Pro Analysis & Liquidity',
      items: [
        { id: 'whales', label: dict.navWhales, icon: Layers },
        { id: 'analyst', label: dict.navAnalyst, icon: Sparkles },
        { id: 'pumpInvest', label: dict.navPumpInvest, icon: Rocket },
        { id: 'early', label: dict.navEarly, icon: Activity },
        { id: 'chart', label: dict.navChart, icon: LineChart },
        { id: 'backtest', label: dict.navBacktest, icon: BarChart3 },
      ],
    },
    {
      groupLabel: isAr ? 'الباب الثالث · التنبيهات والنظام' : '03. Alerts & System',
      items: [
        { id: 'guide', label: dict.navGuide, icon: BookOpen },
        { id: 'alerts', label: dict.navAlerts, icon: Bell },
        { id: 'settings', label: dict.navSettings, icon: Settings },
      ],
    },
  ];

  const allNavItems = navGroups.flatMap((g) => g.items);

  const topNavItems: Array<{ id: PageId; label: string }> = [
    { id: 'dashboard', label: dict.navDashboard },
    {
      id: 'strategyIntel',
      label: isAr ? 'مركز ذكاء الاستراتيجيات' : 'Strategy Intel Center',
    },
    { id: 'quantIntel', label: isAr ? 'الذكاء الكمي 5Q' : 'Quant Intel' },
    { id: 'preExplosionRadar', label: dict.navPreExplosionRadar },
    ...(!isMemberMode
      ? [{ id: 'paperPortfolio' as PageId, label: dict.navPaperPortfolio }]
      : []),
    { id: 'explodingScalps', label: dict.navExplodingScalps },
  ];

  const progressPct =
    progress.total > 0
      ? Math.min(100, Math.round((progress.scanned / progress.total) * 100))
      : 0;

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#060A13] text-slate-200 flex items-center justify-center p-8 text-xs">
        {isAr ? 'جاري التحقق من الجلسة...' : 'Verifying platform session...'}
      </div>
    );
  }

  if (!authSession?.authenticated || !authSession.user) {
    return (
      <LoginView
        lang={lang}
        onToggleLang={() =>
          setSettings((prev) => ({ ...prev, language: lang === 'ar' ? 'en' : 'ar' }))
        }
        needsAdminSetup={Boolean(authSession?.needsAdminSetup)}
        demoEnabled={Boolean(authSession?.demoEnabled)}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const currentUser = authSession.user;

  if (currentUser.role === 'admin' && pathname === '/pro/operations') {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#060A13] text-slate-300 flex items-center justify-center text-sm">{lang === 'ar' ? 'جاري تحميل مركز العمليات...' : 'Loading operations center...'}</div>}>
        <ProOperationsPage
          lang={lang}
          onNavigate={navigatePath}
          onLogout={handleLogout}
          scanner={{ symbols: results.length, lastUpdatedAt: results.reduce((max, item) => Math.max(max, item.updatedAt || 0), 0) || null, btcLabel: btcRegime ? (lang === 'ar' ? btcRegime.labelAr : btcRegime.labelEn) : '—' }}
          signals={{ total: outcomeStats.totalTracked, active: outcomeStats.activeCount, resolved: outcomeStats.resolvedCount, winRatePct: outcomeStats.overallWinRatePct }}
          paper={{ openPositions: paperStats.openPositionsCount, closedTrades: paperStats.closedTradesCount, totalPnlUsd: paperStats.totalPnlUsd, winRatePct: paperStats.winRatePct, profitFactor: paperStats.profitFactor }}
          automation={{ enabled: Boolean(autoPaperTradingStatus?.enabled), hasError: Boolean(autoPaperTradingStatus?.lastError) }}
          integration={{ configured: Boolean(binanceSpotStatus?.configured), testnet: Boolean(binanceSpotStatus?.testnet), hasError: Boolean(binanceSpotStatus?.error) }}
          alertsCount={alerts.length}
          signalHistoryCount={signalHistory.length}
          trackedSignals={outcomes}
        />
      </React.Suspense>
    );
  }

  if (currentUser.role === 'admin' && pathname === '/pro/content') {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#060A13] text-slate-300 flex items-center justify-center text-sm">{lang === 'ar' ? 'جاري تحميل مركز المحتوى...' : 'Loading content center...'}</div>}>
        <ProContentPage lang={lang} onNavigate={navigatePath} onLogout={handleLogout}/>
      </React.Suspense>
    );
  }

  if (currentUser.role === 'admin' && pathname === '/pro/admin') {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#060A13] text-slate-300 flex items-center justify-center text-sm">{lang === 'ar' ? 'جاري تحميل إدارة الأعضاء...' : 'Loading member administration...'}</div>}>
        <ProMemberAdminPage
          lang={lang}
          currentUser={currentUser}
          onToggleLang={handleToggleLanguage}
          onNavigate={navigatePath}
          onLogout={handleLogout}
        />
      </React.Suspense>
    );
  }

  if (currentUser.role === 'admin' && pathname === '/pro/quant') {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#060A13] text-slate-300 flex items-center justify-center text-sm">{lang === 'ar' ? 'جاري تحميل مركز البحث الكمي...' : 'Loading quant research...'}</div>}>
        <ProQuantResearchPage
          lang={lang}
          results={results}
          trackedSignals={outcomes}
          paperPortfolio={paperPortfolio}
          btcRegime={btcRegime}
          availableSymbols={availableSymbols}
          initialSymbol={selectedSymbol}
          preExplosionWeights={settings?.preExplosionWeights}
          onToggleLang={handleToggleLanguage}
          onOpenChart={(symbol, tf) => {
            setSelectedSymbol(symbol);
            if (tf) setChartTimeframe(tf);
            navigatePath('/pro/intelligence');
          }}
          onInspectSignal={(symbol) => {
            setSelectedSymbol(symbol);
            navigatePath('/pro/intelligence');
          }}
          onRefreshGlobalData={fetchAllData}
          onNavigate={navigatePath}
          onLogout={handleLogout}
        />
      </React.Suspense>
    );
  }

  if (currentUser.role === 'admin' && pathname === '/pro/strategy-intelligence') {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#060A13] text-slate-300 flex items-center justify-center text-sm">{lang === 'ar' ? 'جاري تحميل مركز ذكاء الاستراتيجيات...' : 'Loading strategy intelligence center...'}</div>}>
        <StrategyIntelligenceStandalonePage
          lang={lang}
          onToggleLang={handleToggleLanguage}
          currentUser={currentUser}
          onNavigate={navigatePath}
          onLogout={handleLogout}
        />
      </React.Suspense>
    );
  }

  if (currentUser.role === 'admin' && pathname === '/pro/engines' && settings) {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#060A13] text-slate-300 flex items-center justify-center text-sm">{lang === 'ar' ? 'جاري تحميل محركات السوق...' : 'Loading market engines...'}</div>}>
        <ProMarketEnginesPage
          lang={lang}
          results={results}
          settings={settings}
          btcRegime={btcRegime}
          watchlist={watchlist}
          scanning={progress.running}
          onUpdateSettings={handleUpdateSettings}
          onRunScan={handleRunScan}
          onUpdateScalpTimeframe={handleUpdateScalpTimeframe}
          onToggleWatchlist={handleToggleWatchlist}
          onOpenChart={(symbol, tf) => {
            setSelectedSymbol(symbol);
            if (tf) setChartTimeframe(tf);
            navigatePath('/pro/intelligence');
          }}
          onInspectSignal={(symbol) => {
            setSelectedSymbol(symbol);
            navigatePath('/pro/intelligence');
          }}
          onOpenAnalyst={(symbol, tf) => {
            setSelectedSymbol(symbol);
            if (tf) setChartTimeframe(tf);
            navigatePath('/pro/intelligence');
          }}
          onNavigate={navigatePath}
          onLogout={handleLogout}
        />
      </React.Suspense>
    );
  }

  if (currentUser.role === 'admin' && pathname === '/pro/paper') {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#060A13] text-slate-300 flex items-center justify-center text-sm">{lang === 'ar' ? 'جاري تحميل التداول الورقي...' : 'Loading paper trading...'}</div>}>
        <ProPaperTradingPage
          lang={lang}
          results={results}
          btcRegime={btcRegime}
          paperPortfolio={paperPortfolio}
          paperStats={paperStats}
          binanceSpotStatus={binanceSpotStatus}
          onUpdateConfig={handleUpdatePaperConfig}
          onOpenPaperTrade={handleOpenPaperTrade}
          onClosePosition={handleClosePaperPosition}
          onNavigate={navigatePath}
          onLogout={handleLogout}
        />
      </React.Suspense>
    );
  }

  if (currentUser.role === 'admin' && pathname === '/pro/opportunities') {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#060A13] text-slate-300 flex items-center justify-center text-sm">{lang === 'ar' ? 'جاري تحميل مركز الفرص...' : 'Loading opportunity intelligence...'}</div>}>
        <ProOpportunityPage
          lang={lang}
          results={results}
          progress={progress}
          btcRegime={btcRegime}
          settings={settings}
          platformStrategies={platformStrategies}
          watchlist={watchlist}
          onToggleWatchlist={handleToggleWatchlist}
          onOpenChart={(symbol, tf) => {
            setSelectedSymbol(symbol);
            if (tf) setChartTimeframe(tf);
            navigatePath('/pro/intelligence');
          }}
          onPaperSimulate={handleOpenPaperTrade}
          onExplainCoin={(insight) => {
            setSelectedSymbol(insight.symbol);
            navigatePath('/pro/intelligence');
            void handleExplainSymbolWithGemini(insight.symbol);
          }}
          onNavigate={navigatePath}
          onLogout={handleLogout}
        />
      </React.Suspense>
    );
  }

  if (currentUser.role === 'admin' && pathname === '/pro/system' && settings) {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#060A13] text-slate-300 flex items-center justify-center text-sm">{lang === 'ar' ? 'جاري تحميل مركز النظام...' : 'Loading system center...'}</div>}>
        <ProSystemPage
          lang={lang}
          settings={settings}
          diagnostics={diagnostics}
          alerts={alerts}
          signalHistory={signalHistory}
          availableSymbols={availableSymbols}
          soundEnabled={soundEnabled}
          binanceSpotStatus={binanceSpotStatus}
          paperConfig={paperPortfolio.config}
          pendingTrainingProposal={pendingTrainingProposal}
          onClearPendingTrainingProposal={() => setPendingTrainingProposal(null)}
          onToggleScheduler={handleToggleScheduler}
          onRefreshDiagnostics={fetchAllData}
          onUpdatePaperConfig={handleUpdatePaperConfig}
          onRefreshBinanceStatus={fetchBinanceSpotStatus}
          onUpdateSettings={handleUpdateSettings}
          onResetSettings={handleResetSettings}
          onRefreshAlerts={fetchAllData}
          onClearAlerts={handleClearAlerts}
          onToggleSound={(enabled) => {
            setSoundEnabled(enabled);
            try { localStorage.setItem('scanner_inapp_sound', String(enabled)); } catch { /* ignore storage errors */ }
          }}
          onNavigate={navigatePath}
          onLogout={handleLogout}
        />
      </React.Suspense>
    );
  }

  if (currentUser.role === 'admin' && pathname === '/pro/performance') {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#060A13] text-slate-300 flex items-center justify-center text-sm">{lang === 'ar' ? 'جاري تحميل مركز الأداء...' : 'Loading performance center...'}</div>}>
        <ProPerformancePage
          lang={lang}
          availableSymbols={availableSymbols}
          trackedSignals={outcomes}
          signalStats={outcomeStats}
          paperPositions={paperPortfolio.positions.filter((position) => position.executionMode === 'paper')}
          platformStrategies={platformStrategies}
          onNavigate={navigatePath}
          onLogout={handleLogout}
        />
      </React.Suspense>
    );
  }

  if (currentUser.role === 'admin' && pathname === '/pro/intelligence' && settings) {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#060A13] text-slate-300 flex items-center justify-center text-sm">{lang === 'ar' ? 'جاري تحميل مركز التحليل...' : 'Loading market intelligence...'}</div>}>
        <ProTradeIntelligencePage
          lang={lang}
          settings={settings}
          results={results}
          btcRegime={btcRegime}
          platformStrategies={platformStrategies}
          initialSymbol={selectedSymbol || results[0]?.symbol || 'BTCUSDT'}
          geminiExplain={geminiExplain}
          onExplainSymbol={handleExplainSymbolWithGemini}
          onNavigate={navigatePath}
          onLogout={handleLogout}
        />
      </React.Suspense>
    );
  }

  if (currentUser.role === 'admin' && pathname === '/pro/research') {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#060A13] text-slate-300 flex items-center justify-center text-sm">{lang === 'ar' ? 'جاري تحميل مختبر الإشارات...' : 'Loading signal research...'}</div>}>
        <ProSignalResearchPage
          lang={lang}
          results={results}
          trackedSignals={outcomes}
          onNavigate={navigatePath}
          onLogout={handleLogout}
        />
      </React.Suspense>
    );
  }

  if (currentUser.role === 'admin' && pathname === '/pro/strategies') {
    return (
      <React.Suspense fallback={<div className="min-h-screen bg-[#060A13] text-slate-300 flex items-center justify-center text-sm">{lang === 'ar' ? 'جاري تحميل مكتبة الاستراتيجيات...' : 'Loading strategy library...'}</div>}>
        <ProStrategyLibraryPage
          lang={lang}
          platformStrategies={platformStrategies}
          settings={settings}
          onUpdateStrategy={handleUpdateProStrategy}
          onNavigate={navigatePath}
          onLogout={handleLogout}
        />
      </React.Suspense>
    );
  }

  if (currentUser.role === 'admin' && pathname === '/pro') {
    const unreadProCount = proNotifications.filter((n) => !n.read).length;
    return (
      <>
        <React.Suspense fallback={<div className="min-h-screen bg-[#060A13] text-slate-300 flex items-center justify-center text-sm">{lang === 'ar' ? 'جاري تحميل ScalpingDZ Pro...' : 'Loading ScalpingDZ Pro...'}</div>}>
          <ScalpingDZProPage
            results={results}
            btcRegime={btcRegime}
            lang={lang}
            settings={settings}
            platformStrategies={platformStrategies}
            paperStats={paperStats}
            paperPositions={paperPortfolio.positions}
            diagnostics={diagnostics}
            alerts={alerts}
            signalHistory={signalHistory}
            alertsCount={alerts.length}
            notifications={proNotifications}
            unreadNotificationsCount={unreadProCount}
            notificationsMuted={notificationsMuted}
            scanRunning={progress.running}
            onInspectSymbol={(symbol) => setInspectedSymbol(symbol)}
            onOpenNotificationCenter={() => setNotificationCenterOpen(true)}
            onOpenVisualConfig={() => setVisualConfigOpen(true)}
            onToggleNotificationsMute={() => setNotificationsMuted((v) => !v)}
            onRetryTelegram={handleRetryTelegramEvent}
            onTriggerScan={handleRunScan}
            onToggleLang={handleToggleLanguage}
            onNavigate={navigatePath}
            onLogout={handleLogout}
          />
        </React.Suspense>

        <ProFloatingAlertStack
          items={floatingPopups}
          lang={lang}
          muted={notificationsMuted}
          onDismiss={(id) => setFloatingPopups((prev) => prev.filter((x) => x.id !== id))}
          onInspectSymbol={(sym) => setInspectedSymbol(sym)}
          onToggleMute={() => setNotificationsMuted((v) => !v)}
          onRetryTelegram={handleRetryTelegramEvent}
        />

        <ProNotificationCenterDrawer
          open={notificationCenterOpen}
          notifications={proNotifications}
          lang={lang}
          muted={notificationsMuted}
          quietHoursActive={isWithinQuietHours(proVisualConfig)}
          config={proVisualConfig}
          onClose={() => setNotificationCenterOpen(false)}
          onMarkAllRead={() =>
            setProNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
          }
          onClearHistory={() => setProNotifications([])}
          onToggleMute={() => setNotificationsMuted((v) => !v)}
          onInspectSymbol={(sym) => setInspectedSymbol(sym)}
          onRetryTelegram={handleRetryTelegramEvent}
          onOpenSettings={() => setVisualConfigOpen(true)}
        />

        <ProVisualConfigDrawer
          open={visualConfigOpen}
          settings={settings}
          lang={lang}
          onClose={() => setVisualConfigOpen(false)}
          onUpdateSettings={handleUpdateSettings}
          onToggleLanguage={handleToggleLanguage}
        />

        <SignalDetailDrawer
          coin={results.find((r) => r.symbol === inspectedSymbol) || null}
          lang={lang}
          isWatchlisted={inspectedSymbol ? watchlist.includes(inspectedSymbol) : false}
          btcRegime={btcRegime}
          platformStrategies={platformStrategies}
          settings={settings}
          paperPositions={paperPortfolio.positions}
          geminiExplain={geminiExplain}
          onClose={() => setInspectedSymbol(null)}
          onToggleWatchlist={handleToggleWatchlist}
          onOpenChart={(sym) => {
            handleOpenChart(sym);
            navigatePath('/scanner');
          }}
          onOpenAnalyst={(sym) => {
            setAnalystSymbol(sym);
            setPage('analyst');
            navigatePath('/scanner');
          }}
          onOpenQuantIntel={(sym) => {
            setSelectedSymbol(sym);
            navigatePath('/pro/quant');
          }}
          onOpenPaperSim={handleOpenPaperTrade}
          onExplainAi={handleExplainSymbolWithGemini}
          onOpenProIntelligence={(sym) => {
            setSelectedSymbol(sym);
            navigatePath('/pro/intelligence');
          }}
        />
      </>
    );
  }
  const memberSignalMatch = pathname.match(/^\/members\/signals\/([^/]+)/);
  const memberSignalId = memberSignalMatch ? decodeURIComponent(memberSignalMatch[1]) : null;

  if (isDemoMode) {
    return (
      <MemberPortalView
        lang={lang}
        onToggleLang={() =>
          setSettings((prev) => ({ ...prev, language: lang === 'ar' ? 'en' : 'ar' }))
        }
        user={currentUser}
        onLogout={handleLogout}
        onNavigate={(nextPath) => {
          if (currentUser.role === 'admin' && nextPath === '/scanner') {
            setPage('dashboard');
          }
          navigatePath(nextPath);
        }}
        selectedSignalId={memberSignalId}
      />
    );
  }

  if (
    currentUser.role === 'admin' &&
    (pathname === '/admin/strategy-intelligence' ||
      pathname === '/strategy-intelligence' ||
      pathname === '/admin/strategy-intel')
  ) {
    return (
      <StrategyIntelligenceStandalonePage
        lang={lang}
        onToggleLang={handleToggleLanguage}
        currentUser={currentUser}
        onNavigate={navigatePath}
        onLogout={handleLogout}
      />
    );
  }

  if (currentUser.role === 'admin' && isAdminConsolePath(pathname)) {
    return (
      <AdminConsoleShell
        lang={lang}
        onToggleLang={() =>
          settings &&
          handleUpdateSettings({
            language: lang === 'ar' ? 'en' : 'ar',
          })
        }
        currentUser={currentUser}
        activePage={adminConsolePage}
        onSelectPage={selectAdminConsolePage}
        onOpenScanner={() => {
          setPage('dashboard');
          navigatePath('/scanner');
        }}
        onOpenMemberPortal={() => navigatePath('/members')}
        onLogout={handleLogout}
        paperPortfolio={paperPortfolio}
        paperStats={paperStats}
        autoTradingStatus={autoPaperTradingStatus}
        binanceSpotStatus={binanceSpotStatus}
        scanResults={results}
        onUpdatePaperConfig={handleUpdatePaperConfig}
        onOpenPaperOpportunity={handleOpenPaperOpportunity}
        onClosePaperPosition={handleClosePaperPosition}
        onResetPaperPortfolio={handleResetPaperPortfolio}
        onOpenPaperChart={(symbol, tf) => {
          handleOpenChart(symbol, tf);
          navigatePath('/scanner');
        }}
        onTriggerScan={handleRunScan}
        onRefreshBinanceStatus={fetchBinanceSpotStatus}
        settings={settings}
        diagnostics={diagnostics}
        alerts={alerts}
        signalHistory={signalHistory}
        availableSymbols={availableSymbols}
        soundEnabled={soundEnabled}
        pendingTrainingProposal={pendingTrainingProposal}
        onClearPendingTrainingProposal={() => setPendingTrainingProposal(null)}
        onUpdateSettings={handleUpdateSettings}
        onResetSettings={handleResetSettings}
        onToggleScheduler={handleToggleScheduler}
        onRefreshDiagnostics={fetchAllData}
        onRefreshAlerts={fetchAllData}
        onClearAlerts={handleClearAlerts}
        onToggleSound={(enabled) => {
          setSoundEnabled(enabled);
          try {
            localStorage.setItem('scanner_inapp_sound', String(enabled));
          } catch {
            // ignore storage errors
          }
        }}
        initialSettingsSection={adminSettingsSection}
      />
    );
  }

  return (
    <div className="scalping-shell min-h-screen w-full max-w-full overflow-x-clip bg-[#060A13] text-[#E6EDF7] flex flex-col">
      {/* Top Bar Contract: 3 clean zones (Brand wordmark — concise nav links — 1 primary CTA) */}
      <header className="scalping-topbar sticky top-0 z-30 w-full bg-[#060A13]/95 backdrop-blur border-b border-[#1B2942] px-3 sm:px-4 lg:px-6 h-14 flex items-center justify-between gap-3 lg:gap-8">
        <div className="flex items-center gap-2.5 min-w-0 flex-1 xl:flex-initial">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-2 rounded-lg border border-[#1B2942] text-slate-300 shrink-0"
            aria-label="Menu"
          >
            {mobileMenuOpen ? (
              <X className="w-4 h-4" />
            ) : (
              <Menu className="w-4 h-4" />
            )}
          </button>
          <a
            href="#dashboard"
            onClick={(e) => {
              e.preventDefault();
              setPage('dashboard');
            }}
            className="text-xs sm:text-sm md:text-base font-bold tracking-tight text-white truncate whitespace-nowrap min-w-0"
          >
            SCALPING <span className="text-[#10B981]">DZ</span>
          </a>
        </div>

        <nav className="hidden xl:flex items-center gap-6 text-xs font-medium text-slate-400">
          {topNavItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => selectScannerPage(item.id)}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                page === item.id
                  ? 'text-[#F0B90B] underline underline-offset-8 decoration-[#F0B90B]'
                  : ''
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => { selectScannerPage('alerts'); setUnreadAlerts(0); }}
            aria-label={isAr ? 'التنبيهات وTelegram' : 'Alerts and Telegram'}
            title={isAr ? 'التنبيهات وTelegram' : 'Alerts and Telegram'}
            className="scalping-telegram-shortcut relative inline-flex items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.07] px-3 py-2 text-xs font-semibold text-emerald-200 transition-all hover:border-emerald-300/50 hover:bg-emerald-400/15"
          >
            <Bell className="h-4 w-4" />
            <span className="hidden 2xl:inline">{isAr ? 'التنبيهات وTelegram' : 'Alerts & Telegram'}</span>
            {unreadAlerts > 0 && <span className="absolute -end-1 -top-1 min-w-4 rounded-full bg-rose-500 px-1 text-[9px] leading-4 text-white">{unreadAlerts > 9 ? '9+' : unreadAlerts}</span>}
          </button>
          {isMemberMode ? (
            <>
              {currentUser.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => navigatePath('/scanner')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#F0B90B]/50 bg-[#F0B90B]/10 text-xs font-semibold text-[#F0B90B] hover:bg-[#F0B90B]/20 whitespace-nowrap shrink-0 transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{isAr ? 'عودة للإدارة' : 'Back to Admin'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleToggleLanguage}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1B2942] bg-[#0B1220] text-xs font-semibold text-slate-200 hover:border-[#F0B90B]/50 whitespace-nowrap shrink-0"
              >
                <Globe className="w-3.5 h-3.5 text-[#3B82F6]" />
                <span>{dict.langSwitch}</span>
              </button>
              <PWAInstallButton lang={lang} />
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => navigatePath('/admin/strategy-intelligence')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#0F9D78]/60 bg-[#0F9D78]/20 text-xs font-bold text-[#38D6C5] hover:bg-[#0F9D78]/30 whitespace-nowrap shrink-0 transition-all shadow-sm"
              >
                <BarChart3 className="w-3.5 h-3.5 text-[#38D6C5]" />
                <span>{isAr ? 'مركز ذكاء الاستراتيجيات' : 'Strategy Intel Center'}</span>
              </button>
              <button
                type="button"
                onClick={() => navigatePath('/pro')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-400/50 bg-cyan-400/10 text-xs font-bold text-cyan-200 hover:bg-cyan-400/20 whitespace-nowrap shrink-0 transition-colors"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>ScalpingDZ Pro</span>
              </button>
              <button
                type="button"
                onClick={() => navigatePath('/admin/users')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#10B981]/50 bg-[#10B981]/10 text-xs font-semibold text-[#10B981] hover:bg-[#10B981]/20 whitespace-nowrap shrink-0 transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{isAr ? 'لوحة الإدارة' : 'Admin Console'}</span>
              </button>
              <button
                type="button"
                onClick={() => navigatePath('/members')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1B2942] bg-[#0B1220] text-xs font-medium text-slate-200 hover:border-[#F0B90B]/50 whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#F0B90B]" />
                <span>{dict.navMemberPortalPreview}</span>
              </button>
              <PWAInstallButton lang={lang} />
              {progress.running ? (
                <button
                  type="button"
                  onClick={handleStopScan}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-lg bg-[#EF4444] text-white font-bold text-xs whitespace-nowrap shrink-0"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>{dict.stopScan}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRunScan}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] text-[#060A13] font-bold text-xs whitespace-nowrap shrink-0 transition-colors"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{dict.scanNow}</span>
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={handleLogout}
            title={isAr ? 'تسجيل الخروج' : 'Sign Out'}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#1B2942] text-slate-300 hover:text-rose-300 hover:border-rose-500/40 text-xs shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-w-0 w-full relative">
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 top-14 z-20 bg-black/60 backdrop-blur-xs lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}
        {/* Sidebar Navigation (Scanner Doors 01-03) */}
        <aside
          className={`scalping-sidebar ${
            mobileMenuOpen
              ? 'fixed inset-y-14 start-0 z-30 block w-72 max-w-[85vw] overflow-y-auto shadow-2xl'
              : 'hidden'
          } lg:block lg:w-64 shrink-0 bg-[#080D18] border-e border-[#1B2942] p-4 space-y-5`}
        >
          <div className="space-y-5">
            {navGroups.map((group) => (
              <div key={group.groupLabel} className="space-y-1">
                <div className="px-3 pb-1 text-[10px] font-semibold tracking-wider text-slate-500">
                  {group.groupLabel}
                </div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = page === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        selectScannerPage(item.id);
                        if (item.id === 'alerts') setUnreadAlerts(0);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#121D33] text-[#F0B90B] border border-[#243759]'
                          : 'text-slate-400 hover:text-white hover:bg-[#0D1424]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'cards' && kpis.eliteCount > 0 && (
                        <span className="font-mono tabular-nums text-[11px] font-bold text-[#10B981]">
                          {kpis.eliteCount}
                        </span>
                      )}
                      {item.id === 'explodingScalps' && kpis.explodingScalpsCount > 0 && (
                        <span className="font-mono tabular-nums text-[11px] font-bold text-[#F0B90B]">
                          {kpis.explodingScalpsCount}
                        </span>
                      )}
                      {item.id === 'outcomes' && outcomeStats.resolvedCount > 0 && (
                        <span className="font-mono tabular-nums text-[11px] font-bold text-[#10B981]">
                          {outcomeStats.overallWinRatePct}%
                        </span>
                      )}
                      {item.id === 'alerts' && unreadAlerts > 0 && (
                        <span className="font-mono tabular-nums text-[11px] font-bold text-[#F0B90B]">
                          +{unreadAlerts}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Workspace Language & Quick Telemetry */}
          <div className="pt-4 border-t border-[#1E2D47] space-y-3 text-xs">
            <button
              type="button"
              onClick={handleToggleLanguage}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#0D1424] border border-[#1E2D47] text-slate-300 hover:text-white"
            >
              <span className="inline-flex items-center gap-2">
                <Globe className="w-3.5 h-3.5 text-[#3B82F6]" />
                <span>{isAr ? 'اللغة' : 'Language'}</span>
              </span>
              <span className="font-semibold text-[#F0B90B]">
                {dict.langSwitch}
              </span>
            </button>

            <div className="px-1 space-y-1.5 text-[11px] text-slate-400">
              <div className="flex items-center justify-between">
                <span>Binance</span>
                <span
                  className={
                    diagnostics?.binanceRestConnected
                      ? 'text-[#10B981]'
                      : 'text-[#EF4444]'
                  }
                >
                  {diagnostics?.binanceRestConnected
                    ? diagnostics.binanceWsConnected
                      ? 'WS + REST'
                      : 'REST'
                    : dict.disconnected}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Telegram</span>
                <span
                  className={
                    diagnostics?.telegramTokenConfigured &&
                    settings?.telegram.enabled
                      ? 'text-[#10B981]'
                      : 'text-slate-500'
                  }
                >
                  {diagnostics?.telegramTokenConfigured
                    ? settings?.telegram.enabled
                      ? dict.active
                      : dict.paused
                    : dict.notConfigured}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>{dict.lastUpdate}</span>
                <span className="font-mono tabular-nums text-slate-300">
                  {diagnostics?.lastScanCompletedAt
                    ? formatDateTime(diagnostics.lastScanCompletedAt, lang)
                    : '—'}
                </span>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="scalping-main flex-1 min-w-0 w-full p-3 sm:p-4 lg:p-6 space-y-5 max-w-[1440px] mx-auto">
          {/* Mobile / Tablet Quick Door Strip (Non-sticky, smooth horizontal scroll) */}
          <nav
            aria-label={isAr ? 'أبواب التطبيق' : 'App Doors'}
            className="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
          >
            {allNavItems.map((item) => {
              const Icon = item.icon;
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    selectScannerPage(item.id);
                    if (item.id === 'alerts') setUnreadAlerts(0);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
                    active
                      ? 'bg-[#121D33] text-[#F0B90B] border-[#F0B90B]/60'
                      : 'bg-[#0B1220] text-slate-300 border-[#1B2942] hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Workspace Live Stream Bar & Analytical Disclaimer */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl px-4 py-3 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <span className="text-[#F0B90B] font-bold me-1.5">
                {dict.disclaimerTitle}
              </span>
              <span className="text-slate-400">{dict.disclaimerBody}</span>
            </div>

            <div className="flex flex-wrap items-center gap-3.5 shrink-0 font-mono tabular-nums text-[11px]">
              {(results.find((x) => x.symbol === 'BTCUSDT')?.price || btcRegime?.btcPrice) && (
                <span className="inline-flex items-center gap-1.5 text-slate-200">
                  <span className="text-slate-500">BTC</span>
                  <span className="font-bold text-white">
                    $
                    {formatPrice(
                      results.find((x) => x.symbol === 'BTCUSDT')?.price ??
                        btcRegime?.btcPrice ??
                        0
                    )}
                  </span>
                </span>
              )}

              <span
                title={
                  isAr
                    ? 'الأسعار ومناطق القنص والأهداف تتحدث لحظياً عبر بث Binance WebSocket، بينما تؤكَّد أنماط الشموع على الإغلاق لمنع الإشارات الكاذبة.'
                    : 'Prices & entry/TP triggers stream live via Binance WebSocket; candle patterns verify on closed bars.'
                }
                className="inline-flex items-center gap-1.5 text-slate-300"
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    directWsConnected
                      ? 'bg-[#10B981] animate-pulse'
                      : sseConnected
                        ? 'bg-sky-400'
                        : 'bg-slate-500'
                  }`}
                />
                <span className={directWsConnected ? 'text-emerald-300 font-semibold' : ''}>
                  {directWsConnected
                    ? isAr
                      ? 'بث Binance المباشر'
                      : 'Binance Direct WS'
                    : sseConnected
                      ? isAr
                        ? 'بث الخادم الحي'
                        : 'Server Stream'
                      : isAr
                        ? 'تحديث دوري'
                        : 'Polling'}
                </span>
                {lastLiveTickAt && (
                  <span className="text-slate-500">
                    {new Date(lastLiveTickAt).toLocaleTimeString()}
                  </span>
                )}
              </span>

              {diagnostics?.nextScheduledScanAt && !diagnostics.schedulerPaused && (
                <span className="text-slate-400">
                  {isAr ? 'الفحص التالي:' : 'Next Scan:'}{' '}
                  <span className="text-[#F0B90B] font-semibold">
                    {(() => {
                      const sec = Math.max(
                        0,
                        Math.ceil((diagnostics.nextScheduledScanAt - nowTickMs) / 1000)
                      );
                      const m = Math.floor(sec / 60);
                      const s = sec % 60;
                      return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
                    })()}
                  </span>
                </span>
              )}

              <button
                type="button"
                onClick={() => {
                  setCommandQuery('');
                  setCommandOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#1B2942] bg-[#060A13] hover:border-[#F0B90B]/60 text-slate-300 font-sans text-[11px]"
              >
                <Search className="w-3 h-3 text-[#F0B90B]" />
                <span>{isAr ? 'انتقال سريع' : 'Quick Jump'}</span>
                <kbd className="text-[10px] text-slate-500 font-mono hidden sm:inline">
                  ⌘K
                </kbd>
              </button>

              {!isMemberMode && (
                <button
                  type="button"
                  onClick={() => handleToggleScheduler(!diagnostics?.schedulerPaused)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#1E2D47] bg-[#060A13] hover:border-[#324B75] text-slate-200 font-sans text-[11px]"
                >
                  {diagnostics?.schedulerPaused ? (
                    <>
                      <Play className="w-3 h-3 text-[#10B981]" />
                      <span>{isAr ? 'استئناف التلقائي' : 'Resume Auto'}</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3 h-3 text-[#F0B90B]" />
                      <span>{isAr ? 'إيقاف مؤقت' : 'Pause Auto'}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {(progress.running || scanError || progress.lastError) && (
            <div className="bg-[#0D1424] border border-[#1E2D47] rounded-xl p-3 space-y-2">
              {progress.running && (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#F0B90B] font-medium">
                      {dict.scanning} ({progress.scanned} / {progress.total || '...'})
                    </span>
                    <span className="font-mono tabular-nums text-slate-300">
                      {progressPct}%
                    </span>
                  </div>
                  <div className="h-1.5 bg-[#060A13] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#F0B90B] transition-all duration-200"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </>
              )}
              {(scanError || progress.lastError) && (
                <div className="text-xs text-[#EF4444]">
                  {scanError || progress.lastError}
                </div>
              )}
            </div>
          )}

          {/* PAGE 1: DASHBOARD */}
          {page === 'dashboard' && (
            <div className="space-y-5">
              {/* BTC Regime Guard Banner */}
              <BtcRegimeBanner
                btcRegime={btcRegime}
                enabled={settings?.btcGuardEnabled !== false}
                lang={lang}
                onToggleEnabled={
                  isMemberMode ? undefined : (next) => handleUpdateSettings({ btcGuardEnabled: next })
                }
              />

              {/* Unified PRO Summary Panel (Shared Live Snapshot with /pro) */}
              <ProSummaryPanel
                results={results}
                btcRegime={btcRegime}
                lang={lang}
                platformStrategies={platformStrategies}
                settings={settings}
                isMemberMode={isMemberMode}
                openPaperSymbols={openPaperSymbols}
                onInspectSymbol={(symbol) => setInspectedSymbol(symbol)}
                onOpenPro={() => navigatePath('/pro')}
                onOpenPaperTrade={isMemberMode ? undefined : handleOpenPaperTrade}
              />

              {/* Top 3 Imminent Pre-Explosion Spotlight */}
              {top3ImminentCoins.length > 0 && (
                <section className="bg-gradient-to-b from-[#0E182B] to-[#080F1D] border border-[#F0B90B]/35 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xl shadow-black/25">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <Radar className="w-5 h-5 text-[#F0B90B] shrink-0" />
                      <div>
                        <h2 className="text-sm font-bold text-white tracking-tight">
                          {isAr
                            ? 'أقوى 3 عملات قريبة من الانفجار الآن'
                            : 'Top 3 Coins Closest to Breakout Now'}
                        </h2>
                        <p className="text-[11px] text-slate-400">
                          {isMemberMode
                            ? isAr
                              ? 'مختارة تلقائياً من رادار ما قبل الانفجار مع نقاط الدخول والأهداف.'
                              : 'Top imminent Pre-Explosion Radar picks with entry & target levels.'
                            : isAr
                              ? 'مختارة تلقائياً من رادار ما قبل الانفجار مع إمكانية المحاكاة الفورية.'
                              : 'Top imminent Pre-Explosion Radar picks ready for instant simulation.'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      {!isMemberMode && (
                        <button
                          type="button"
                          onClick={() => setPage('paperPortfolio')}
                          className="px-3 py-1 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] border border-[#283B5E] text-[#10B981] font-semibold whitespace-nowrap shrink-0"
                        >
                          {isAr
                            ? `المحفظة التجريبية ($${paperStats.totalEquityUsd.toFixed(0)})`
                            : `Paper ($${paperStats.totalEquityUsd.toFixed(0)})`}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPage('preExplosionRadar')}
                        className="px-3 py-1 rounded-lg bg-[#F0B90B] text-[#060A13] font-bold whitespace-nowrap shrink-0"
                      >
                        {isAr ? 'فتح الرادار الكامل' : 'Full Radar'}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {top3ImminentCoins.map((coin, idx) => {
                      const pe = coin.preExplosion!;
                      const lc = pe.lifecycle;
                      const refs = coin.referenceLevels;
                      const inPaper = openPaperSymbols.has(coin.symbol);
                      return (
                        <div
                          key={coin.symbol}
                          onClick={() => setInspectedSymbol(coin.symbol)}
                          className="bg-gradient-to-b from-[#0A1222] to-[#060A13] border border-[#1E2D47] hover:border-[#F0B90B]/60 rounded-2xl p-4 space-y-2.5 cursor-pointer transition-all duration-200 hover:-translate-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#F0B90B] text-[#060A13]">
                                #{idx + 1}
                              </span>
                              <span className="font-mono font-bold text-sm text-white">
                                {coin.symbol}
                              </span>
                            </div>
                            <span className="font-mono text-xs font-bold text-[#F0B90B] tabular-nums">
                              {pe.preExplosionScore}/100
                            </span>
                          </div>

                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono font-bold text-slate-100 tabular-nums">
                              ${formatPrice(coin.price)}
                            </span>
                            <span className="text-[11px] font-semibold text-[#10B981]">
                              {isAr ? lc.stageAr : lc.stageEn} ·{' '}
                              {lc.distanceToBreakoutPct >= 0 ? '+' : ''}
                              {lc.distanceToBreakoutPct}%
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono tabular-nums pt-1.5 border-t border-[#152036]">
                            <div>
                              <span className="text-slate-500">TP1 </span>
                              <span className="text-[#10B981] font-bold">
                                ${formatPrice(refs.tp1)}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500">SL </span>
                              <span className="text-[#EF4444] font-bold">
                                ${formatPrice(lc.invalidationLevel)}
                              </span>
                            </div>
                            {isMemberMode ? (
                              <div className="text-end">
                                <span className="text-slate-500">R:R </span>
                                <span className="text-[#F0B90B] font-bold">
                                  {refs.riskRewardRatio}:1
                                </span>
                              </div>
                            ) : (
                              <div
                                className="text-end"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {inPaper ? (
                                  <span className="text-[#10B981] font-sans font-bold">
                                    {isAr ? 'مفتوحة ✓' : 'In Paper ✓'}
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenPaperTrade(coin)}
                                    className="text-[#F0B90B] hover:underline font-sans font-bold"
                                  >
                                    {isAr ? '+ محاكاة شراء' : '+ Paper Buy'}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Institutional Market Regime & Breadth Strip */}
              {results.length > 0 && (
                <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl px-4 py-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-center text-xs">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center justify-between text-slate-400">
                      <span>{isAr ? 'اتساع السوق (24س)' : 'Market Breadth (24h)'}</span>
                      <span className="font-mono tabular-nums font-bold text-white">
                        {kpis.bullishBreadthPct}% {isAr ? 'صاعد' : 'Bull'}
                      </span>
                    </div>
                    <div className="h-1.5 bg-[#EF4444]/40 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#10B981] transition-all"
                        style={{ width: `${kpis.bullishBreadthPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <div className="text-slate-400">
                      {isAr ? 'متوسط RSI السوق' : 'Market Avg RSI'}
                    </div>
                    <div className="font-mono tabular-nums text-sm font-bold text-white mt-0.5">
                      {kpis.avgRsi.toFixed(1)}{' '}
                      <span
                        className={`text-[11px] font-sans font-semibold ${
                          kpis.avgRsi >= 55
                            ? 'text-[#10B981]'
                            : kpis.avgRsi <= 40
                              ? 'text-[#EF4444]'
                              : 'text-[#F0B90B]'
                        }`}
                      >
                        {kpis.avgRsi >= 55
                          ? isAr
                            ? 'زخم إيجابي'
                            : 'Bullish Regime'
                          : kpis.avgRsi <= 40
                            ? isAr
                              ? 'ضغط بيعي'
                              : 'Oversold Regime'
                            : isAr
                              ? 'توازن محايد'
                              : 'Neutral / Balanced'}
                      </span>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <div className="text-slate-400">
                      {isAr ? 'توافق متعدد الأطر (MTF)' : 'MTF Aligned Pairs'}
                    </div>
                    <div className="font-mono tabular-nums text-sm font-bold text-[#3B82F6] mt-0.5">
                      {kpis.mtfCount} / {kpis.monitored}
                    </div>
                  </div>

                  <div className="min-w-0">
                    <div className="text-slate-400">
                      {isAr ? 'الأقوى صعوداً (24س)' : 'Top 24h Gainer'}
                    </div>
                    {kpis.topGainer ? (
                      <button
                        type="button"
                        onClick={() => setInspectedSymbol(kpis.topGainer!.symbol)}
                        className="font-mono tabular-nums text-sm font-bold text-[#10B981] hover:underline mt-0.5 truncate max-w-full block text-start"
                      >
                        {kpis.topGainer.symbol} ({formatPct(kpis.topGainer.priceChangePercent)})
                      </button>
                    ) : (
                      <div className="text-slate-500 mt-0.5">—</div>
                    )}
                  </div>
                </section>
              )}

              {/* 6-KPI Strip */}
              <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setActiveStrategyTab('all');
                    setCardsReliabilityFilter('verified');
                    setCardsSort('reliability');
                    setPage('cards');
                  }}
                  className="min-w-0 text-start bg-[#0B1220] border rounded-xl p-4 transition-all duration-200 setup-glow-elite"
                >
                  <div className="text-xs text-[#10B981] font-medium flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={2.25} />
                    <span className="truncate">{isAr ? 'أهمية عالية وموثوقة' : 'High Importance'}</span>
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#10B981] mt-1.5">
                    {kpis.eliteCount}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setPage('explodingScalps')}
                  className="text-start bg-[#0B1220] border border-[#F0B90B]/40 hover:border-[#F0B90B] rounded-xl p-4 transition-colors"
                >
                  <div className="text-xs text-[#F0B90B] font-medium">
                    {dict.kpiExplodingScalps}
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1.5">
                    {kpis.explodingScalpsCount}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPumpInvestTab('pump');
                    setPage('pumpInvest');
                  }}
                  className="text-start bg-[#0B1220] border border-[#3B82F6]/40 hover:border-[#3B82F6] rounded-xl p-4 transition-colors"
                >
                  <div className="text-xs text-[#3B82F6] font-medium">
                    {isAr ? 'مرشحو البامب القريب' : 'Pre-Pump Setups'}
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1.5">
                    {kpis.prePumpCount}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPumpInvestTab('1y');
                    setPage('pumpInvest');
                  }}
                  className="text-start bg-[#0B1220] border border-[#1B2942] hover:border-[#06B6D4]/60 rounded-xl p-4 transition-colors"
                >
                  <div className="text-xs text-slate-400">
                    {isAr ? 'استثمار (1M / 2M / 1Y)' : 'Invest Ready (1M–1Y)'}
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#06B6D4] mt-1.5">
                    {kpis.investReadyCount}
                  </div>
                </button>
                <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4">
                  <div className="text-xs text-slate-400">{dict.kpiPreBreakout}</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#3B82F6] mt-1.5">
                    {kpis.preBreakoutCount}
                  </div>
                </div>
                <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4">
                  <div className="text-xs text-slate-400">{dict.kpiUnusualVol}</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-[#F0B90B] mt-1.5">
                    {kpis.unusualVolCount}
                  </div>
                </div>
              </section>

              {/* Priority #1 Spotlight: Top Verified & Elite Successful Setups (Descending) */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1.5">
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#10B981] shrink-0" />
                      <span>
                        {isAr
                          ? 'أفضل الصفقات المضمونة والأكثر نجاحاً (مرتبة تلقائياً حسب الأهمية)'
                          : 'Top Verified & Highest-Success Setups (Auto-Sorted by Importance)'}
                      </span>
                    </h2>
                    <p className="text-[11px] text-slate-400">
                      {isAr
                        ? 'يُرتّب النظام تلقائياً الصفقات ذات الأهمية القصوى (النخبة) ثم المتوسطة مع تمييز أفضل فرصة حالية وتوقيت الدخول'
                        : 'Automatically ranks Elite High-Importance setups first, then Verified setups with entry timing'}
                    </p>
                    <ImportanceLegend lang={lang} />
                  </div>
                  <div className="flex items-center gap-3 text-xs shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveStrategyTab('all');
                        setCardsReliabilityFilter('all');
                        setCardSearch('');
                        setVisibleCardsCount(Math.max(300, results.length));
                        setCardsSort('reliability');
                        setPage('cards');
                      }}
                      className="text-white hover:text-[#F0B90B] font-semibold"
                    >
                      {isAr ? `إظهار كل النتائج (${results.length})` : `Show All (${results.length})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveStrategyTab('all');
                        setCardsReliabilityFilter('verified');
                        setCardsSort('reliability');
                        setPage('cards');
                      }}
                      className="text-[#10B981] hover:underline font-medium"
                    >
                      {isAr ? 'البطاقات الموثوقة' : 'Verified Cards'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPage('ranking')}
                      className="text-[#F0B90B] hover:underline"
                    >
                      {isAr ? 'جدول الترتيب' : 'Full Ranking'}
                    </button>
                  </div>
                </div>

                {topSpotlightCards.length === 0 ? (
                  <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-8 text-center text-xs text-slate-400">
                    {progress.running ? dict.scanning : dict.runFirstScan}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {topSpotlightCards.map((coin) => (
                      <CoinCard
                        key={coin.symbol}
                        coin={coin}
                        lang={lang}
                        activeStrategy="all"
                        isWatchlisted={watchlist.includes(coin.symbol)}
                        onToggleWatchlist={handleToggleWatchlist}
                        onOpenChart={handleOpenChart}
                        onInspectSignal={(sym) => setInspectedSymbol(sym)}
                        onOpenAnalyst={(sym) => {
                          setAnalystSymbol(sym);
                          setPage('analyst');
                        }}
                      />
                    ))}
                  </div>
                )}
              </section>

              {/* Top Reliable & Strongest Setups (Auto-sorted by Importance) + Unusual Volume */}
              <section className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                <div className="xl:col-span-2 min-w-0 bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-sm font-bold text-white flex items-center gap-2">
                        <span>
                          {isAr
                            ? 'أفضل الصفقات (مرتبة تلقائياً حسب الأهمية)'
                            : 'Best Trades (Auto-Sorted by Importance)'}
                        </span>
                      </h2>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {isAr
                          ? 'الترتيب التلقائي: الأهمية القصوى (النخبة) ← الأهمية المتوسطة ← الأعلى اعتمادية وتوافقاً'
                          : 'Auto-ranked: Elite High-Importance → Verified Medium-Importance → Highest Reliability & Confluence'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPage('ranking')}
                      className="text-xs text-[#F0B90B] hover:underline shrink-0"
                    >
                      {isAr ? 'عرض الجدول الكامل' : 'Full Ranking Table'}
                    </button>
                  </div>

                  {/* Beginner Immediate-Entry Decision Guide */}
                  <div className="rounded-lg bg-[#070D19] border border-[#1B2942] p-3.5 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-[#F0B90B] flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0" />
                        <span>
                          {isAr
                            ? 'دليل المبتدئ: كيف تتخذ قرار الدخول الفوري من الجدول؟'
                            : 'Beginner Guide: How to Decide on Immediate Entry'}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
                        {isAr ? 'تداول فوري Spot فقط' : 'Spot Only'}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {isAr
                        ? 'يُرتّب النظام الصفوف تلقائياً بحيث يظهر أقوى إعداد في الصف الأول باسم «أفضل فرصة حالية». للدخول الفوري بثقة: (١) تأكد أن الاعتمادية 78%+ والتقييم 80+، (٢) أن العائد R:R لا يقل عن 1.5:1، (٣) راجع عمود «وقت الصفقة» للتأكد أن السعر ما زال قريباً من سعر الدخول ولم تغلق الشمعة بعيداً، ثم ادخل بـ 5% إلى 10% من رأس المال.'
                        : 'Rows are automatically ordered so the strongest setup appears in Row #1 labeled "Best Current Opportunity". For confident immediate Spot entry: verify Reliability ≥ 78%, Score ≥ 80, R:R ≥ 1.5:1, and check "Trade Time" to ensure price is still near Entry before buying 5%–10% of capital.'}
                    </p>

                    {topReliableSetups[0] && (() => {
                      const top0 = topReliableSetups[0];
                      const topRel = top0.reliabilityScore ?? top0.totalScore;
                      const topTf = top0.scalpingExplosion?.timeframe || top0.earlyDetection?.timeframe || '1h';
                      const topRem = getCandleRemainingInfo(topTf, nowMs, lang);
                      const topElapsed = getSignalElapsedInfo(top0.updatedAt, nowMs, lang);
                      const topAdvice = evaluateAnalysisAdvice(
                        top0,
                        topRel >= 78 && top0.totalScore >= 80
                      );
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#152036] text-[11px]">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-200">
                            <span className="font-bold text-[#10B981]">
                              {isAr ? 'أفضل فرصة حالية:' : 'Top Current:'}
                            </span>
                            <span className="font-mono font-bold text-white">{top0.symbol}</span>
                            <span className="text-slate-500">·</span>
                            <span
                              className={
                                topAdvice.tone === 'emerald'
                                  ? 'text-[#10B981] font-semibold'
                                  : topAdvice.tone === 'amber'
                                    ? 'text-[#F0B90B] font-semibold'
                                    : 'text-[#38BDF8] font-semibold'
                              }
                            >
                              {isAr ? topAdvice.textAr : topAdvice.textEn}
                            </span>
                            <span className="text-slate-500">·</span>
                            <span className="font-mono tabular-nums text-[#F0B90B]">
                              {isAr ? 'الدخول' : 'Entry'} ${formatPrice(top0.referenceLevels.entryPrice)}
                            </span>
                            <span className="text-slate-500">·</span>
                            <span className="font-mono tabular-nums text-slate-300">
                              {topElapsed.text} ({topRem.text})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setInspectedSymbol(top0.symbol)}
                            className="px-2.5 py-1 rounded bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/40 text-[#10B981] font-semibold"
                          >
                            {isAr ? 'فحص ودخول فوري' : 'Inspect & Enter'}
                          </button>
                        </div>
                      );
                    })()}
                  </div>

                  {topReliableSetups.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      {progress.running ? dict.scanning : dict.runFirstScan}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-slate-400 border-b border-[#1E2D47]">
                            <th className="py-2 text-start">#</th>
                            <th className="py-2 text-start">{dict.pair}</th>
                            <th className="py-2 text-start">
                              {isAr ? 'وقت الصفقة' : 'Trade Time'}
                            </th>
                            <th className="py-2 text-end">
                              {isAr ? 'الاعتمادية' : 'Rel %'}
                            </th>
                            <th className="py-2 text-end">{dict.totalScore}</th>
                            <th className="py-2 text-end">
                              {isAr ? 'توافق' : 'Strat'}
                            </th>
                            <th className="py-2 text-end">R:R</th>
                            <th className="py-2 text-end">{dict.price}</th>
                            <th className="py-2 text-end">{isAr ? 'الدخول' : 'Entry'}</th>
                            <th className="py-2 text-end">{isAr ? 'ستوب' : 'SL'}</th>
                            <th className="py-2 text-end">TP1</th>
                            <th className="py-2 text-end">TP2</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#152036]">
                          {topReliableSetups.map((r, idx) => {
                            const rel = r.reliabilityScore ?? r.totalScore;
                            const glowTier = getSetupGlowTier(r);
                            const rowTf = r.scalpingExplosion?.timeframe || r.earlyDetection?.timeframe || '1h';
                            const elapsed = getSignalElapsedInfo(r.updatedAt, nowMs, lang);
                            const candleRem = getCandleRemainingInfo(rowTf, nowMs, lang);
                            const isTopCurrent = idx === 0;
                            const relCol =
                              rel >= 78
                                ? 'text-[#10B981]'
                                : rel >= 65
                                  ? 'text-[#3B82F6]'
                                  : 'text-slate-300';
                            return (
                              <tr
                                key={r.symbol}
                                onClick={() => setInspectedSymbol(r.symbol)}
                                className={`hover:bg-[#131E34] cursor-pointer transition-colors ${
                                  isTopCurrent
                                    ? 'bg-[#09211B]/80 ring-1 ring-inset ring-[#10B981]/50'
                                    : glowTier === 'elite'
                                      ? 'row-glow-elite'
                                      : glowTier === 'verified'
                                        ? 'row-glow-verified'
                                        : ''
                                }`}
                              >
                                <td className="py-2.5 font-mono tabular-nums text-slate-400">
                                  {idx + 1}
                                </td>
                                <td className="py-2.5 font-bold text-white">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <SetupImportanceIcon item={r} lang={lang} size="sm" />
                                    <span>{r.symbol}</span>
                                    {isTopCurrent && (
                                      <span className="text-[#10B981] text-[10px] font-bold whitespace-nowrap">
                                        · {isAr ? 'أفضل فرصة حالية' : 'Best Current Opportunity'}
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setAnalystSymbol(r.symbol);
                                        setPage('analyst');
                                      }}
                                      title={isAr ? 'فتح في وضع المحلل' : 'Open Analyst Mode'}
                                      className="text-slate-500 hover:text-[#F0B90B]"
                                    >
                                      <Sparkles className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenChart(r.symbol);
                                      }}
                                      title={isAr ? 'فتح الشارت' : 'Open Chart'}
                                      className="text-slate-500 hover:text-[#3B82F6]"
                                    >
                                      <LineChart className="w-3 h-3" />
                                    </button>
                                    <a
                                      href={r.binanceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      className="text-slate-500 hover:text-[#F0B90B]"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  </div>
                                </td>
                                <td className="py-2.5 font-mono tabular-nums whitespace-nowrap">
                                  <div className="flex items-center gap-1 text-[11px] text-slate-200">
                                    <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                                    <span>{elapsed.text}</span>
                                  </div>
                                  <div
                                    className={`text-[10px] ${
                                      candleRem.closingSoon ? 'text-[#F0B90B]' : 'text-[#10B981]'
                                    }`}
                                  >
                                    {rowTf} · {candleRem.text}
                                  </div>
                                </td>
                                <td className={`py-2.5 text-end font-mono tabular-nums font-bold ${relCol}`}>
                                  {rel}%
                                </td>
                                <td className="py-2.5 text-end font-mono tabular-nums font-bold text-[#F0B90B]">
                                  {r.totalScore}/100
                                </td>
                                <td className="py-2.5 text-end font-mono tabular-nums text-[#10B981]">
                                  {r.ignition
                                    ? `${r.ignition.alignedStrategiesCount}/${r.ignition.totalStrategies}`
                                    : '—'}
                                </td>
                                <td className="py-2.5 text-end font-mono tabular-nums text-slate-200">
                                  {r.referenceLevels.riskRewardRatio}:1
                                </td>
                                <td className="py-2.5 text-end font-mono tabular-nums text-slate-100">
                                  ${formatPrice(r.price)}
                                </td>
                                <td className="py-2.5 text-end font-mono tabular-nums text-[#F0B90B]">
                                  ${formatPrice(r.referenceLevels.entryPrice)}
                                </td>
                                <td className="py-2.5 text-end font-mono tabular-nums text-[#EF4444]">
                                  ${formatPrice(r.referenceLevels.stopLoss)}
                                </td>
                                <td className="py-2.5 text-end font-mono tabular-nums text-[#10B981]">
                                  ${formatPrice(r.referenceLevels.tp1)}
                                </td>
                                <td className="py-2.5 text-end font-mono tabular-nums text-[#06B6D4]">
                                  ${formatPrice(r.referenceLevels.tp2)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Unusual Volume & Recent Alerts */}
                <div className="space-y-4 min-w-0">
                  <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-2.5">
                    <h3 className="text-sm font-bold text-white">
                      {dict.unusualVolumePairs}
                    </h3>
                    {results
                      .filter((r) => r.unusualVolume)
                      .sort(
                        (a, b) =>
                          b.primaryIndicators.volumeRatio20 -
                          a.primaryIndicators.volumeRatio20
                      )
                      .slice(0, 5)
                      .map((r) => (
                        <button
                          key={r.symbol}
                          type="button"
                          onClick={() => handleOpenChart(r.symbol)}
                          className="w-full flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-[#060A13] hover:bg-[#131E34] text-xs"
                        >
                          <span className="font-bold text-white">{r.symbol}</span>
                          <span className="font-mono tabular-nums text-[#3B82F6]">
                            {r.primaryIndicators.volumeRatio20.toFixed(2)}x ·{' '}
                            {formatCompactUsd(r.quoteVolume)}
                          </span>
                        </button>
                      ))}
                    {results.filter((r) => r.unusualVolume).length === 0 && (
                      <div className="text-xs text-slate-500 py-2">
                        {isAr ? 'لا توجد طفرات حجم مرصودة حالياً.' : 'No unusual volume spikes currently.'}
                      </div>
                    )}
                  </div>

                  <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-white">
                        {dict.recentAlerts}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setPage('alerts')}
                        className="text-xs text-[#F0B90B] hover:underline"
                      >
                        {isAr ? 'الكل' : 'View All'}
                      </button>
                    </div>
                    {alerts.slice(0, 4).map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-[#060A13] text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate">
                            {a.symbol} · {a.alertType}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {a.statusAtAlert}
                          </div>
                        </div>
                        <span className="font-mono tabular-nums text-[#F0B90B] shrink-0">
                          {a.score}
                        </span>
                      </div>
                    ))}
                    {alerts.length === 0 && (
                      <div className="text-xs text-slate-500 py-2">
                        {isAr ? 'لا توجد تنبيهات مسجلة بعد.' : 'No alerts logged yet.'}
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Live Exploding Scalping & Pre-Ignition Signals Spotlight */}
              <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Flame className="w-4 h-4 text-[#F0B90B]" />
                    <h2 className="text-sm font-bold text-white">
                      {isAr
                        ? `إشارات بداية الانفجار ودخول السكالبينغ (${settings?.timeframes.scalping || '5m'}) · جاهز للدخول: ${kpis.ignitionEntriesCount}`
                        : `Ignition & Exploding Scalping Signals (${settings?.timeframes.scalping || '5m'}) · Entry Ready: ${kpis.ignitionEntriesCount}`}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPage('explodingScalps')}
                    className="text-xs text-[#F0B90B] hover:underline"
                  >
                    {isAr ? 'فتح رادار بداية الانفجار الكامل' : 'Open Full Ignition & Scalp Radar'}
                  </button>
                </div>

                {topExplodingScalps.length === 0 ? (
                  <div className="text-xs text-slate-400 py-3">
                    {isAr
                      ? 'لا توجد أزواج في بداية انفجار أو توافق سكالبينغ في المسح الحالي.'
                      : 'No pairs currently show active ignition or scalping expansion in the latest scan.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {topExplodingScalps.map((r) => {
                      const se = r.scalpingExplosion;
                      const ig = r.ignition;
                      const refs = r.referenceLevels;
                      const glowTier = getSetupGlowTier(r);
                      const stageColor =
                        ig?.stage === 'ignition_entry'
                          ? 'text-[#10B981]'
                          : ig?.stage === 'pre_ignition'
                            ? 'text-[#3B82F6]'
                            : ig?.stage === 'late_chasing'
                              ? 'text-[#EF4444]'
                              : 'text-[#F0B90B]';
                      return (
                        <article
                          key={r.symbol}
                          className={`rounded-2xl bg-gradient-to-b from-[#0C1425] to-[#070D19] border shadow-md shadow-black/20 transition-all duration-200 hover:-translate-y-0.5 flex flex-col divide-y divide-[#162238] ${
                            glowTier === 'elite'
                              ? 'setup-glow-elite border-[#10B981]/40'
                              : glowTier === 'verified'
                                ? 'setup-glow-verified border-[#3B82F6]/35'
                                : 'border-[#1B2942] hover:border-[#324B75]'
                          }`}
                        >
                          <div className="p-3.5 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-sm text-white inline-flex items-center gap-1.5 min-w-0">
                                <SetupImportanceIcon item={r} lang={lang} size="sm" />
                                <span className="truncate">{r.symbol}</span>
                                {r.reliabilityScore !== undefined && (
                                  <span
                                    className={`font-mono tabular-nums text-[11px] font-semibold shrink-0 ${
                                      r.reliabilityScore >= 78
                                        ? 'text-[#10B981]'
                                        : r.reliabilityScore >= 65
                                          ? 'text-[#3B82F6]'
                                          : 'text-slate-400'
                                    }`}
                                  >
                                    · {r.reliabilityScore}%
                                  </span>
                                )}
                              </span>
                              <span className={`text-[11px] font-semibold truncate ${stageColor}`}>
                                {ig
                                  ? isAr
                                    ? ig.stageAr
                                    : ig.stageEn
                                  : isAr
                                    ? se.phaseAr
                                    : se.phaseEn}
                              </span>
                            </div>

                            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                              <span className="text-base font-bold text-white">
                                ${formatPrice(r.price)}
                              </span>
                              <span className="text-[#10B981]">
                                {ig
                                  ? `${ig.alignedStrategiesCount}/${ig.totalStrategies} ${isAr ? 'استراتيجيات' : 'strat'}`
                                  : formatPct(se.priceExpansionPct)}
                              </span>
                            </div>

                            <SignalLadderBar
                              progressPct={ig?.ladderProgressPct ?? 25}
                              phase={ig?.ladderPhase}
                              labelAr={ig?.ladderLabelAr}
                              labelEn={ig?.ladderLabelEn}
                              lang={lang}
                              compact
                            />
                          </div>

                          <div className="px-3.5 py-2.5 grid grid-cols-3 gap-1.5 text-[10px] font-mono tabular-nums bg-[#060A13]">
                            <div>
                              <span className="text-slate-500">{isAr ? 'دخول' : 'Entry'} </span>
                              <span className="text-[#F0B90B] font-semibold">
                                ${formatPrice(refs.entryPrice)}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500">{isAr ? 'ستوب' : 'SL'} </span>
                              <span className="text-[#EF4444] font-semibold">
                                ${formatPrice(refs.stopLoss)}
                              </span>
                            </div>
                            <div className="text-end">
                              <span className="text-slate-500">TP1 </span>
                              <span className="text-[#10B981] font-semibold">
                                ${formatPrice(refs.tp1)}
                              </span>
                            </div>
                          </div>

                          <div className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono tabular-nums">
                            <span>Buy: {(ig?.takerBuyPct ?? 50).toFixed(0)}%</span>
                            <span>Trades: {(ig?.tradesSurgeRatio ?? se.volumeSurgeRatio).toFixed(1)}x</span>
                            <div className="flex items-center gap-1.5 font-sans">
                              <button
                                type="button"
                                onClick={() => setInspectedSymbol(r.symbol)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#243757] text-slate-200 hover:text-white"
                              >
                                <SlidersHorizontal className="w-3 h-3 text-[#3B82F6]" />
                                <span>{isAr ? 'التفاصيل' : 'Info'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenChart(r.symbol, se.timeframe)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#162238] border border-[#283B5E] text-white hover:bg-[#1E2E4A]"
                              >
                                <LineChart className="w-3 h-3 text-[#F0B90B]" />
                                <span>{isAr ? 'الشارت' : 'Chart'}</span>
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Pre-Pump Candidates & Multi-Horizon Investment (1M · 2M · 1Y) Spotlight */}
              <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {/* Pre-Pump Spotlight */}
                <div className="min-w-0 bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Rocket className="w-4 h-4 text-[#F0B90B]" />
                      <h2 className="text-sm font-bold text-white">
                        {isAr
                          ? 'مرشحو البامب القريب (انضغاط + سيولة مسبقة)'
                          : 'Pre-Pump Candidates (Coiled & Accumulating)'}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPumpInvestTab('pump');
                        setPage('pumpInvest');
                      }}
                      className="text-xs text-[#F0B90B] hover:underline"
                    >
                      {isAr ? 'عرض الكل' : 'Open Pre-Pump'}
                    </button>
                  </div>

                  {topPrePump.length === 0 ? (
                    <div className="text-xs text-slate-400 py-3">
                      {isAr
                        ? 'جاري تحليل التقلبات والسيولة لاكتشاف مرشحي ما قبل البامب.'
                        : 'Scanning compression & taker flow for coiled pre-pump candidates.'}
                    </div>
                  ) : (
                    <div className="divide-y divide-[#162238] border border-[#162238] rounded-lg bg-[#080E1B] overflow-hidden">
                      {topPrePump.map((r) => {
                        const pc = r.pumpCandidate!;
                        const glowTier = getSetupGlowTier(r);
                        return (
                          <div
                            key={r.symbol}
                            onClick={() => setInspectedSymbol(r.symbol)}
                            className={`px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#0D172B] cursor-pointer text-xs transition-colors ${
                              glowTier === 'elite'
                                ? 'row-glow-elite'
                                : glowTier === 'verified'
                                  ? 'row-glow-verified'
                                  : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-white flex items-center gap-2">
                                <SetupImportanceIcon item={r} lang={lang} size="sm" />
                                <span>{r.symbol}</span>
                                <span className="text-[11px] font-mono text-[#F0B90B]">
                                  BB P{pc.compressionPercentile} · {pc.volumeAccumulationRatio.toFixed(1)}x
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 truncate mt-0.5">
                                {isAr ? pc.stageAr : pc.stageEn}
                              </div>
                            </div>
                            <div className="text-end font-mono tabular-nums shrink-0">
                              <div className="text-[#10B981] font-bold">
                                {pc.score}/100
                              </div>
                              <div className="text-[10px] text-slate-400">
                                ${formatPrice(r.price)}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Multi-Horizon Investment Readiness Spotlight */}
                <div className="min-w-0 bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-[#10B981]" />
                      <h2 className="text-sm font-bold text-white">
                        {isAr
                          ? 'أفضل العملات للاستثمار (شهر · شهرين · عام)'
                          : 'Investment Readiness Leaders (1M · 2M · 1Y)'}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPumpInvestTab('matrix');
                        setPage('pumpInvest');
                      }}
                      className="text-xs text-[#F0B90B] hover:underline"
                    >
                      {isAr ? 'مصفوفة الآفاق' : 'Horizon Matrix'}
                    </button>
                  </div>

                  {results.every((r) => !r.investmentOutlook) ? (
                    <div className="text-xs text-slate-400 py-3">
                      {isAr
                        ? 'اضغط «فحص الآن» لجلب شموع 1D (حتى 365 يوم) وتقييم آفاق الاستثمار.'
                        : 'Run a scan to evaluate 1M, 2M, and 1Y investment readiness from 1D Binance history.'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          ['1m', isAr ? 'شهر (1M)' : '1M (30D)', 'text-[#10B981]'],
                          ['2m', isAr ? 'شهرين (2M)' : '2M (60D)', 'text-[#3B82F6]'],
                          ['1y', isAr ? 'عام (1Y)' : '1Y (365D)', 'text-[#06B6D4]'],
                        ] as const
                      ).map(([hid, label, accent]) => (
                        <div
                          key={hid}
                          className="rounded-lg bg-[#080E1B] border border-[#162238] p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className={`font-bold ${accent}`}>{label}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setPumpInvestTab(hid);
                                setPage('pumpInvest');
                              }}
                              className="text-slate-400 hover:text-white"
                            >
                              {isAr ? 'المزيد' : 'More'}
                            </button>
                          </div>
                          <div className="space-y-1.5">
                            {topInvestLeaders[hid].map((r) => {
                              const ev = r.investmentOutlook!.horizons[hid];
                              return (
                                <button
                                  key={r.symbol}
                                  type="button"
                                  onClick={() => setInspectedSymbol(r.symbol)}
                                  className="w-full flex items-center justify-between gap-2 text-xs hover:text-[#F0B90B]"
                                >
                                  <span className="inline-flex items-center gap-1.5 font-bold text-white truncate">
                                    <SetupImportanceIcon item={r} lang={lang} size="xs" />
                                    <span className="truncate">{r.symbol}</span>
                                  </span>
                                  <span className={`font-mono tabular-nums font-bold shrink-0 ${accent}`}>
                                    {ev.score}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              {/* Connection Status Summary */}
              <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                <div>
                  <div className="text-slate-400">{dict.binanceRest}</div>
                  <div
                    className={`font-semibold mt-1 ${
                      diagnostics?.binanceRestConnected
                        ? 'text-[#10B981]'
                        : 'text-[#EF4444]'
                    }`}
                  >
                    {diagnostics?.binanceRestConnected
                      ? dict.connected
                      : dict.disconnected}
                    {!isMemberMode && diagnostics?.binanceEndpoint
                      ? ` (${diagnostics.binanceEndpoint.replace('https://', '')})`
                      : ''}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">{dict.binanceWs}</div>
                  <div className="font-semibold text-slate-200 mt-1">
                    {diagnostics?.binanceWsConnected
                      ? dict.connected
                      : dict.restFallback}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">{dict.telegramBot}</div>
                  <div
                    className={`font-semibold mt-1 ${
                      diagnostics?.telegramTokenConfigured
                        ? 'text-[#10B981]'
                        : 'text-[#F0B90B]'
                    }`}
                  >
                    {diagnostics?.telegramTokenConfigured
                      ? dict.configured
                      : dict.notConfigured}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">{dict.schedulerStatus}</div>
                  <div className="font-semibold text-slate-200 mt-1">
                    {diagnostics?.schedulerPaused ? dict.paused : dict.active}
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* PAGE: PRE-PUMP & MULTI-HORIZON INVESTMENT */}
          {page === 'pumpInvest' && (
            <PumpAndInvestView
              key={pumpInvestTab}
              results={results}
              watchlist={watchlist}
              lang={lang}
              initialTab={pumpInvestTab}
              onToggleWatchlist={handleToggleWatchlist}
              onOpenChart={handleOpenChart}
              onInspectSignal={(sym) => setInspectedSymbol(sym)}
              onOpenAnalyst={(sym, tf) => {
                setAnalystSymbol(sym);
                if (tf) setChartTimeframe(tf);
                setPage('analyst');
              }}
            />
          )}

          {/* PAGE: EXPLODING SCALPS RADAR */}
          {page === 'explodingScalps' && settings && (
            <ExplodingScalpsView
              results={results}
              settings={settings}
              watchlist={watchlist}
              lang={lang}
              scanning={progress.running}
              onUpdateScalpTimeframe={handleUpdateScalpTimeframe}
              onToggleWatchlist={handleToggleWatchlist}
              onOpenChart={handleOpenChart}
              onInspectSignal={(sym) => setInspectedSymbol(sym)}
              onOpenAnalyst={(sym, tf) => {
                setAnalystSymbol(sym);
                if (tf) setChartTimeframe(tf);
                setPage('analyst');
              }}
              readOnly={isMemberMode}
            />
          )}

          {/* PAGE: SIGNAL OUTCOMES & TARGET WIN RATE */}
          {page === 'outcomes' && (
            <OutcomesView
              outcomes={outcomes}
              stats={outcomeStats}
              lang={lang}
              onRefresh={fetchAllData}
              onClearHistory={handleClearOutcomes}
              onOpenChart={handleOpenChart}
              onOpenAnalyst={(sym, tf) => {
                setAnalystSymbol(sym);
                if (tf) setChartTimeframe(tf);
                setPage('analyst');
              }}
              readOnly={isMemberMode}
            />
          )}

          {/* PAGE: STANDALONE WHALE WALLS & CVD VALUES */}
          {page === 'whales' && (
            <WhaleWallsView
              initialSymbol={selectedSymbol || 'BTCUSDT'}
              availableSymbols={availableSymbols}
              lang={lang}
              onOpenChart={handleOpenChart}
              onOpenAnalyst={(sym, tf) => {
                setAnalystSymbol(sym);
                if (tf) setChartTimeframe(tf);
                setPage('analyst');
              }}
            />
          )}

          {/* PAGE 2: SCANNER CARDS */}
          {page === 'cards' && (
            <div className="space-y-4">
              <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['all', dict.allStrategies],
                        ['scalpingExplosion', dict.scalpingExplosion],
                        ['earlyDetection', dict.earlyDetection],
                        ['preBreakout', dict.preBreakout],
                        ['mtf', dict.mtf],
                        ['momentum', dict.momentum],
                        ['breakout', dict.breakout],
                        ['scalping', dict.scalping],
                        ['explosion', dict.explosion],
                        ['watchlist', dict.watchlistOnly],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setActiveStrategyTab(id);
                          setVisibleCardsCount(Math.max(300, results.length));
                          if (
                            id === 'earlyDetection' ||
                            id === 'scalping' ||
                            id === 'scalpingExplosion'
                          ) {
                            setCardsSort('proximity');
                          }
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
                          activeStrategyTab === id
                            ? 'bg-[#F0B90B] text-[#060A13] border-[#F0B90B] font-bold'
                            : 'bg-[#060A13] text-slate-300 border-[#1B2942] hover:border-[#2F466E]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center rounded-lg bg-[#060A13] border border-[#1B2942] p-0.5 text-xs">
                      {(
                        [
                          ['all', isAr ? 'الكل' : 'All'],
                          ['verified', isAr ? 'الموثوقة 65%+' : 'Verified 65%+'],
                          ['elite', isAr ? '★ مضمونة النخبة' : '★ Elite 78%+'],
                        ] as const
                      ).map(([mode, lbl]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => {
                            setCardsReliabilityFilter(mode);
                            setVisibleCardsCount(Math.max(300, results.length));
                          }}
                          className={`px-2.5 py-1 rounded-md transition-colors whitespace-nowrap ${
                            cardsReliabilityFilter === mode
                              ? mode === 'elite'
                                ? 'bg-[#10B981]/20 text-[#10B981] font-bold'
                                : 'bg-[#162238] text-white font-semibold'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    <select
                      value={cardsSort}
                      onChange={(e) =>
                        setCardsSort(
                          e.target.value as
                            | 'reliability'
                            | 'proximity'
                            | 'totalScore'
                            | 'ignition'
                            | 'volume'
                        )
                      }
                      aria-label="Sort cards"
                      className="bg-[#060A13] border border-[#1B2942] rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
                    >
                      <option value="reliability">
                        {isAr
                          ? 'الأكثر نجاحاً ثم الأقوى (تنازلياً)'
                          : 'Most Reliable → Strongest (Desc)'}
                      </option>
                      <option value="proximity">
                        {isAr
                          ? 'الأقرب للدخول والوقت (أولاً)'
                          : 'Closest to Entry & Timing (First)'}
                      </option>
                      <option value="totalScore">
                        {isAr ? 'التقييم الموحد (تنازلياً)' : 'Unified Score (Desc)'}
                      </option>
                      <option value="ignition">
                        {isAr ? 'نقاط الانفجار اللحظي' : 'Ignition Score (Desc)'}
                      </option>
                      <option value="volume">
                        {isAr ? 'سيولة التداول 24س' : '24h Liquidity (Desc)'}
                      </option>
                    </select>

                    <div className="relative flex-1 sm:flex-initial min-w-0 w-full sm:w-auto sm:min-w-[200px]">
                      <Search className="w-4 h-4 text-slate-500 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                      <input
                        type="text"
                        value={cardSearch}
                        onChange={(e) => setCardSearch(e.target.value)}
                        placeholder={dict.searchPlaceholder}
                        className="w-full bg-[#060A13] border border-[#1B2942] rounded-lg ps-9 pe-3 py-1.5 text-xs text-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-2 border-t border-[#152036]">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>
                      {isAr
                        ? `عرض ${Math.min(visibleCardsCount, filteredCards.length)} من أصل ${results.length} عملة مفحوصة · الترتيب التنازلي مفعل`
                        : `Showing ${Math.min(visibleCardsCount, filteredCards.length)} of ${results.length} scanned pairs · Descending sort active`}
                    </span>
                    {filteredCards.length < results.length && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveStrategyTab('all');
                          setCardsReliabilityFilter('all');
                          setCardSearch('');
                          setVisibleCardsCount(Math.max(300, results.length));
                          if (!isMemberMode && settings && settings.minScoreFilter > 0) {
                            handleUpdateSettings({ minScoreFilter: 0 });
                          }
                        }}
                        className="px-3 py-1 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-[#F0B90B] font-semibold border border-[#F0B90B]/40 transition-colors"
                      >
                        {isAr
                          ? `إظهار كل النتائج (${results.length})`
                          : `Show All Results (${results.length})`}
                      </button>
                    )}
                  </div>
                  <ImportanceLegend lang={lang} />
                </div>
              </div>

              {filteredCards.length === 0 ? (
                <div className="bg-[#0D1424] border border-[#1E2D47] rounded-xl p-10 text-center space-y-3 text-sm text-slate-400">
                  <div>{results.length === 0 ? dict.runFirstScan : dict.noResults}</div>
                  {results.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveStrategyTab('all');
                        setCardsReliabilityFilter('all');
                        setCardSearch('');
                        setVisibleCardsCount(Math.max(300, results.length));
                        if (!isMemberMode && settings && settings.minScoreFilter > 0) {
                          handleUpdateSettings({ minScoreFilter: 0 });
                        }
                      }}
                      className="px-4 py-2 rounded-lg bg-[#F0B90B] text-[#060A13] font-bold text-xs"
                    >
                      {isAr
                        ? `إظهار كل النتائج (${results.length})`
                        : `Show All Results (${results.length})`}
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredCards.slice(0, visibleCardsCount).map((coin) => (
                      <CoinCard
                        key={coin.symbol}
                        coin={coin}
                        lang={lang}
                        activeStrategy={activeStrategyTab}
                        isWatchlisted={watchlist.includes(coin.symbol)}
                        onToggleWatchlist={handleToggleWatchlist}
                        onOpenChart={handleOpenChart}
                        onInspectSignal={(sym) => setInspectedSymbol(sym)}
                        onOpenAnalyst={(sym) => {
                          setAnalystSymbol(sym);
                          setPage('analyst');
                        }}
                      />
                    ))}
                  </div>
                  {visibleCardsCount < filteredCards.length && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        onClick={() => setVisibleCardsCount(filteredCards.length)}
                        className="px-5 py-2 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-xs font-semibold text-white border border-[#283B5E]"
                      >
                        {isAr
                          ? `إظهار كل البطاقات المتبقية (${filteredCards.length})`
                          : `Show All ${filteredCards.length} Pairs`}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* PAGE: SCALPINGDZ STRATEGY INTELLIGENCE CENTER */}
          {page === 'strategyIntel' && (
            <div className="w-full">
              <StrategyIntelligenceCenterView lang={lang} />
            </div>
          )}

          {/* PAGE: STRATEGY TRAINING */}
          {page === 'strategyTraining' && !isMemberMode && (
            <StrategyTrainingView
              lang={lang}
              readOnly={isMemberMode}
              onOpenSettingsWithProposal={(suggestion) => {
                setPendingTrainingProposal(suggestion);
                setPage('settings');
              }}
            />
          )}

          {/* PAGE: SCALPINGDZ QUANT INTELLIGENCE HUB */}
          {page === 'quantIntel' && (
            <QuantIntelligenceView
              results={results}
              trackedSignals={outcomes}
              paperPortfolio={paperPortfolio}
              btcRegime={btcRegime}
              availableSymbols={availableSymbols}
              initialSymbol={quantSymbol}
              preExplosionWeights={settings?.preExplosionWeights}
              lang={lang}
              onToggleLang={handleToggleLanguage}
              onOpenChart={handleOpenChart}
              onInspectSignal={(sym) => setInspectedSymbol(sym)}
              onRefreshGlobalData={fetchAllData}
              readOnly={isMemberMode}
            />
          )}

          {/* PAGE: OPPORTUNITY INTELLIGENCE CENTER */}
          {page === 'opportunityIntel' && (
            <OpportunityIntelligenceView
              results={results}
              progress={progress}
              btcRegime={btcRegime}
              watchlist={watchlist}
              lang={lang}
              onRunScan={handleRunScan}
              onStopScan={handleStopScan}
              onOpenChart={handleOpenChart}
              onOpenPaperTrade={isMemberMode ? undefined : handleOpenPaperTrade}
              onToggleWatchlist={handleToggleWatchlist}
              readOnly={isMemberMode}
            />
          )}

          {/* PAGE: PRE-EXPLOSION RADAR */}
          {page === 'preExplosionRadar' && settings && (
            <PreExplosionRadarView
              results={results}
              settings={settings}
              btcRegime={btcRegime}
              openPaperSymbols={openPaperSymbols}
              lang={lang}
              onUpdateSettings={handleUpdateSettings}
              onRunScan={handleRunScan}
              onOpenChart={handleOpenChart}
              onInspectSignal={(sym) => setInspectedSymbol(sym)}
              onOpenAnalyst={(sym, tf) => {
                setAnalystSymbol(sym);
                if (tf) setChartTimeframe(tf);
                setPage('analyst');
              }}
              onOpenGuide={() => setPage('guide')}
              onPaperBuy={isMemberMode ? undefined : handleOpenPaperTrade}
              readOnly={isMemberMode}
            />
          )}

          {/* PAGE: LIVE PAPER PORTFOLIO SIMULATOR */}
          {!isMemberMode && page === 'paperPortfolio' && (
            <PaperPortfolioView
              portfolio={paperPortfolio}
              stats={paperStats}
              autoTradingStatus={autoPaperTradingStatus}
              binanceSpotStatus={binanceSpotStatus}
              btcRegime={btcRegime}
              scanResults={results}
              lang={lang}
              onUpdateConfig={handleUpdatePaperConfig}
              onOpenOpportunity={handleOpenPaperOpportunity}
              onClosePosition={handleClosePaperPosition}
              onResetPortfolio={handleResetPaperPortfolio}
              onOpenChart={handleOpenChart}
              onTriggerScan={handleRunScan}
              onRefreshBinanceStatus={fetchBinanceSpotStatus}
              onGoToRadar={() => setPage('preExplosionRadar')}
            />
          )}

          {/* PAGE: SITE GUIDE & WINNING SETUPS */}
          {page === 'guide' && (
            <HowToTradeGuideView
              lang={lang}
              onNavigate={(target) => setPage(target)}
            />
          )}

          {/* PAGE 3: RANKING TABLE */}
          {page === 'ranking' && (
            <RankingTable
              results={results}
              lang={lang}
              onOpenChart={handleOpenChart}
              onInspectSignal={(sym) => setInspectedSymbol(sym)}
              onOpenAnalyst={(sym) => {
                setAnalystSymbol(sym);
                setPage('analyst');
              }}
            />
          )}

          {/* PAGE 4: ADVANCED EARLY DETECTION ENGINE */}
          {page === 'early' && (
            <EarlyDetectionView
              results={results}
              lang={lang}
              onOpenChart={handleOpenChart}
              onInspectSignal={(sym) => setInspectedSymbol(sym)}
            />
          )}

          {/* PAGE 5: INTERACTIVE CHART & DETAILS */}
          {page === 'chart' && (
            <CandlestickWorkspace
              symbol={selectedSymbol}
              initialTimeframe={chartTimeframe}
              coinResult={results.find((r) => r.symbol === selectedSymbol)}
              availableSymbols={availableSymbols}
              onSelectSymbol={setSelectedSymbol}
              onInspectSignal={(sym) => setInspectedSymbol(sym)}
              lang={lang}
            />
          )}

          {/* PAGE 6: BACKTESTING */}
          {page === 'backtest' && (
            <BacktestView availableSymbols={availableSymbols} lang={lang} />
          )}

          {/* PAGE 7: ALERTS & TELEGRAM */}
          {page === 'alerts' && settings && (
            <AlertsAndTelegramView
              settings={settings}
              diagnostics={diagnostics}
              alerts={alerts}
              signalHistory={signalHistory}
              availableSymbols={availableSymbols}
              lang={lang}
              onUpdateSettings={handleUpdateSettings}
              onResetSettings={handleResetSettings}
              onRefreshAlerts={fetchAllData}
              onClearAlerts={handleClearAlerts}
              soundEnabled={soundEnabled}
              onToggleSound={(val) => {
                setSoundEnabled(val);
                try {
                  localStorage.setItem('scanner_inapp_sound', String(val));
                } catch {
                  // ignore storage errors
                }
              }}
              readOnly={isMemberMode}
            />
          )}

          {/* PAGE: ANALYST MODE */}
          {page === 'analyst' && settings && (
            <AnalystModeView
              initialSymbol={analystSymbol}
              availableSymbols={availableSymbols}
              settings={settings}
              lang={lang}
              onOpenChart={handleOpenChart}
              readOnly={isMemberMode}
            />
          )}

          {/* PAGE 8: SETTINGS & API HEALTH */}
          {page === 'settings' && settings && (
            <SettingsAndHealthView
              settings={settings}
              diagnostics={diagnostics}
              binanceSpotStatus={binanceSpotStatus}
              paperConfig={paperPortfolio.config}
              lang={lang}
              pendingTrainingProposal={pendingTrainingProposal}
              onClearPendingTrainingProposal={() => setPendingTrainingProposal(null)}
              onUpdateSettings={handleUpdateSettings}
              onResetSettings={handleResetSettings}
              onToggleScheduler={handleToggleScheduler}
              onRefreshDiagnostics={fetchAllData}
              onUpdatePaperConfig={handleUpdatePaperConfig}
              onRefreshBinanceStatus={fetchBinanceSpotStatus}
              onOpenTelegramSettings={() => selectScannerPage('alerts')}
              alerts={alerts}
              signalHistory={signalHistory}
              availableSymbols={availableSymbols}
              onRefreshAlerts={fetchAllData}
              onClearAlerts={handleClearAlerts}
              soundEnabled={soundEnabled}
              onToggleSound={(val) => { setSoundEnabled(val); try { localStorage.setItem('scanner_inapp_sound', String(val)); } catch { /* ignore storage errors */ } }}
              readOnly={isMemberMode}
            />
          )}

        </main>
      </div>

      {/* Live In-App Alert Toasts */}
      {liveToasts.length > 0 && (
        <div className="fixed bottom-4 end-4 z-40 flex flex-col gap-2 w-84 max-w-[calc(100vw-2rem)]">
          {liveToasts.map((toast) => {
            const score = toast.score ?? 70;
            const isTopTier = score >= 88;
            const isWarning = score < 72;
            const toneBorder = isTopTier
              ? 'border-emerald-500/70 bg-emerald-950/40 text-emerald-300 shadow-[0_0_25px_rgba(16,185,129,0.25)]'
              : isWarning
                ? 'border-amber-500/60 bg-amber-950/40 text-amber-200'
                : 'border-sky-500/60 bg-sky-950/40 text-sky-200';
            const accentText = isTopTier ? 'text-emerald-400' : isWarning ? 'text-amber-300' : 'text-sky-300';
            return (
              <div
                key={toast.id}
                className={`backdrop-blur-md border rounded-2xl p-3.5 shadow-2xl space-y-2 text-xs transition-all duration-300 ${toneBorder}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Bell className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
                    <span className={`font-black font-mono tracking-wide truncate ${accentText}`}>
                      {toast.symbol} · {toast.alertType}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setLiveToasts((prev) => prev.filter((x) => x.id !== toast.id))
                    }
                    className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10"
                    aria-label="Dismiss"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="text-slate-200 text-[11px] leading-relaxed truncate">
                  {toast.statusAtAlert}
                </div>
                <div className="flex items-center justify-between pt-1 font-mono tabular-nums text-[11px]">
                  <span className="font-extrabold text-white bg-black/30 px-2 py-0.5 rounded border border-white/10">
                    ★ {score}/100 · ${formatPrice(toast.price)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      handleOpenChart(toast.symbol, toast.timeframe);
                      setLiveToasts((prev) => prev.filter((x) => x.id !== toast.id));
                    }}
                    className="font-sans font-bold hover:underline px-2.5 py-1 rounded-lg border border-white/15 bg-white/10 text-white"
                  >
                    {isAr ? 'فتح الشارت' : 'Open Chart'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Unified Event-Driven Floating Alerts (when active in Classic view) */}
      <ProFloatingAlertStack
        items={floatingPopups}
        lang={lang}
        muted={notificationsMuted}
        onDismiss={(id) => setFloatingPopups((prev) => prev.filter((x) => x.id !== id))}
        onInspectSymbol={(sym) => setInspectedSymbol(sym)}
        onToggleMute={() => setNotificationsMuted((v) => !v)}
        onRetryTelegram={isMemberMode ? undefined : handleRetryTelegramEvent}
      />

      {/* Signal Detail Inspector Drawer */}
      <SignalDetailDrawer
        coin={results.find((r) => r.symbol === inspectedSymbol) || null}
        lang={lang}
        isWatchlisted={inspectedSymbol ? watchlist.includes(inspectedSymbol) : false}
        btcRegime={btcRegime}
        platformStrategies={platformStrategies}
        settings={settings}
        paperPositions={paperPortfolio.positions}
        geminiExplain={geminiExplain}
        onClose={() => setInspectedSymbol(null)}
        onToggleWatchlist={handleToggleWatchlist}
        onOpenChart={(sym) => handleOpenChart(sym)}
        onOpenAnalyst={(sym) => {
          setAnalystSymbol(sym);
          setPage('analyst');
        }}
        onOpenQuantIntel={(sym) => {
          setQuantSymbol(sym);
          setPage('quantIntel');
        }}
        onOpenPaperSim={isMemberMode ? undefined : handleOpenPaperTrade}
        onExplainAi={isMemberMode ? undefined : handleExplainSymbolWithGemini}
        onOpenProIntelligence={
          currentUser.role === 'admin'
            ? (sym) => {
                setSelectedSymbol(sym);
                navigatePath('/pro/intelligence');
              }
            : undefined
        }
      />

      {/* Global Quick-Jump Symbol Palette (Ctrl+K) */}
      {commandOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-start justify-center pt-20 px-4"
          onClick={() => setCommandOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-[#0B1220] border border-[#283B5E] rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#1B2942]">
              <Search className="w-4 h-4 text-[#F0B90B] shrink-0" />
              <input
                type="text"
                autoFocus
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const q = commandQuery.trim().toUpperCase();
                    const first = results.find((r) => r.symbol.includes(q));
                    if (first) {
                      setInspectedSymbol(first.symbol);
                      setCommandOpen(false);
                    }
                  }
                }}
                placeholder={
                  isAr
                    ? 'اكتب اسم العملة للانتقال السريع (مثال: SOL, BTC, PEPE)...'
                    : 'Search scanned pairs (e.g. SOL, BTC, PEPE)...'
                }
                className="flex-1 bg-transparent text-sm text-white outline-hidden font-mono uppercase"
              />
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-[#152036]">
              {results
                .filter((r) =>
                  r.symbol.includes(commandQuery.trim().toUpperCase())
                )
                .slice(0, 12)
                .map((r) => (
                  <div
                    key={r.symbol}
                    className="flex items-center justify-between px-4 py-2.5 hover:bg-[#131E34] text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setInspectedSymbol(r.symbol);
                        setCommandOpen(false);
                      }}
                      className="flex items-center gap-3 text-start flex-1 min-w-0"
                    >
                      <span className="font-bold text-white font-mono">
                        {r.symbol}
                      </span>
                      <span className="font-mono tabular-nums text-slate-300">
                        ${formatPrice(r.price)}
                      </span>
                      <span
                        className={`font-mono tabular-nums ${
                          r.priceChangePercent >= 0
                            ? 'text-[#10B981]'
                            : 'text-[#EF4444]'
                        }`}
                      >
                        {formatPct(r.priceChangePercent)}
                      </span>
                      <span className="text-[#F0B90B] font-mono tabular-nums">
                        {r.totalScore}/100
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleOpenChart(r.symbol, r.scalpingExplosion?.timeframe);
                        setCommandOpen(false);
                      }}
                      className="px-2.5 py-1 rounded bg-[#162238] border border-[#283B5E] text-white hover:bg-[#1E2E4A] shrink-0"
                    >
                      {isAr ? 'الشارت' : 'Chart'}
                    </button>
                  </div>
                ))}
              {results.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-400">
                  {dict.runFirstScan}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Offline Status Indicator */}
      <OfflineIndicator lang={lang} />

      {/* Quiet Footer */}
      <footer className="border-t border-[#1E2D47] px-6 py-4 text-center text-[11px] text-slate-500">
        BINANCE SMART SCANNER AI ·{' '}
        {isAr
          ? 'بيانات سوق عامة للتحليل والمراقبة والمحاكاة فقط — لا توجد أوامر تداول آلية'
          : 'Public market data for technical monitoring & simulation only — no automated trade execution'}
      </footer>
    </div>
  );
}
