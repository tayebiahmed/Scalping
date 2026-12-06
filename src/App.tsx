import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  BrainCircuit,
  Compass,
  FileText,
  Globe,
  Layers,
  LineChart,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  Settings,
  ShieldAlert,
  Sliders,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { LoginView } from './components/platform/LoginView.tsx';
import { StrategyTrainingView } from './components/StrategyTrainingView.tsx';
import { QuantIntelligenceView } from './components/QuantIntelligenceView.tsx';
import { BacktestView } from './components/BacktestView.tsx';
import { OutcomesView } from './components/OutcomesView.tsx';
import { PumpAndInvestView } from './components/PumpAndInvestView.tsx';
import { ExplodingScalpsView } from './components/ExplodingScalpsView.tsx';
import { PreExplosionRadarView } from './components/PreExplosionRadarView.tsx';
import { WhaleWallsView } from './components/WhaleWallsView.tsx';
import { PaperPortfolioView } from './components/PaperPortfolioView.tsx';
import { EarlyDetectionView } from './components/EarlyDetectionView.tsx';
import { AlertsAndTelegramView } from './components/AlertsAndTelegramView.tsx';
import { SettingsAndHealthView } from './components/SettingsAndHealthView.tsx';
import type { Language } from './i18n.ts';
import type { PlatformUser } from './engine/platformTypes.ts';

type AppTabId =
  | 'strategy_training'
  | 'quant_intelligence'
  | 'pre_explosion'
  | 'pump_invest'
  | 'exploding_scalps'
  | 'whale_walls'
  | 'paper_portfolio'
  | 'early_detection'
  | 'backtest'
  | 'outcomes'
  | 'alerts_telegram'
  | 'settings';

export default function App() {
  const [token, setToken] = useState<string | null>(localStorage.getItem('binance_scanner_token'));
  const [user, setUser] = useState<PlatformUser | null>(
    localStorage.getItem('binance_scanner_user') ? JSON.parse(localStorage.getItem('binance_scanner_user')!) : null
  );
  const [activeTab, setActiveTab] = useState<AppTabId>('strategy_training');
  const [lang, setLang] = useState<Language>('ar');
  const [results, setResults] = useState<any[]>([]);
  const [trackedSignals, setTrackedSignals] = useState<any[]>([]);
  const [paperPortfolio, setPaperPortfolio] = useState<any>({
    usdtBalance: 10000,
    initialUsdt: 10000,
    positions: [],
    closedTrades: [],
    totalRealizedPnl: 0,
    totalFeesPaid: 0,
    peakEquity: 10000,
    maxDrawdownPct: 0,
    updatedAt: Date.now(),
  });
  const [btcRegime, setBtcRegime] = useState<any | null>(null);
  const [outcomesStats, setOutcomesStats] = useState<any>({
    total: 0,
    wins: 0,
    losses: 0,
    winRate: 0,
  });

  const handleAuthenticated = (authenticatedUser: PlatformUser, isDemo?: boolean) => {
    const mockToken = `token_${Date.now()}_${authenticatedUser.username}`;
    localStorage.setItem('binance_scanner_token', mockToken);
    localStorage.setItem('binance_scanner_user', JSON.stringify(authenticatedUser));
    setToken(mockToken);
    setUser(authenticatedUser);
  };

  const handleLogout = () => {
    localStorage.removeItem('binance_scanner_token');
    localStorage.removeItem('binance_scanner_user');
    setToken(null);
    setUser(null);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans antialiased" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      {!token ? (
        <LoginView
          lang={lang}
          onToggleLang={() => setLang(lang === 'ar' ? 'en' : 'ar')}
          needsAdminSetup={false}
          demoEnabled={true}
          onAuthenticated={handleAuthenticated}
        />
      ) : (
        <div className="flex h-screen overflow-hidden">
          {/* Sidebar Navigation */}
          <aside className="w-72 bg-slate-900 border-l border-slate-800 flex flex-col justify-between hidden lg:flex">
            <div>
              <div className="p-6 border-b border-slate-800 flex items-center gap-3">
                <span className="p-2.5 bg-indigo-600/20 text-indigo-400 rounded-xl">
                  <BrainCircuit className="w-6 h-6" />
                </span>
                <div>
                  <h1 className="font-bold text-base tracking-tight">Binance Smart AI</h1>
                  <p className="text-xs text-slate-400">Scanner & Strategy Training</p>
                </div>
              </div>

              <nav className="p-4 space-y-1.5 overflow-y-auto max-h-[calc(100vh-200px)]">
                {[
                  { id: 'strategy_training', label: 'تدريب الاستراتيجيات', icon: BrainCircuit, badge: 'جدید' },
                  { id: 'quant_intelligence', label: 'الذكاء الكمي', icon: Sliders },
                  { id: 'pre_explosion', label: 'رادار ما قبل الانفجار', icon: Target },
                  { id: 'pump_invest', label: 'بامب واستثمار', icon: Zap },
                  { id: 'exploding_scalps', label: 'سكالبينج متفجر', icon: TrendingUp },
                  { id: 'whale_walls', label: 'جدران الحيتان', icon: ShieldAlert },
                  { id: 'paper_portfolio', label: 'المحفظة الورقية', icon: BarChart3 },
                  { id: 'early_detection', label: 'الكشف المبكر', icon: Compass },
                  { id: 'backtest', label: 'المحاكاة التاريخية', icon: LineChart },
                  { id: 'outcomes', label: 'سجل النتائج', icon: FileText },
                  { id: 'alerts_telegram', label: 'تنبيهات تيليجرام', icon: Bell },
                  { id: 'settings', label: 'الإعدادات والنظام', icon: Settings },
                ].map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setActiveTab(item.id as AppTabId)}
                      className={`w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium transition ${
                        isActive
                          ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20'
                          : 'text-slate-300 hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </div>
                      {item.badge && (
                        <span className="px-2 py-0.5 bg-indigo-500/20 text-indigo-300 text-xs rounded-md">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="p-4 border-t border-slate-800 bg-slate-900/50 flex items-center justify-between">
              <div className="text-xs">
                <div className="font-semibold text-slate-200">{user?.displayName || user?.username || 'Admin'}</div>
                <div className="text-slate-400 capitalize">{user?.role || 'Administrator'}</div>
              </div>
              <button
                onClick={handleLogout}
                className="p-2 bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400 rounded-xl transition"
                title="تسجيل الخروج"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </aside>

          {/* Main Content Area */}
          <main className="flex-1 flex flex-col overflow-hidden bg-slate-950">
            {/* Top Bar */}
            <header className="h-16 bg-slate-900 border-b border-slate-800 px-6 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-4 lg:hidden">
                <span className="font-bold text-indigo-400">Binance Smart AI</span>
              </div>
              <div className="flex items-center gap-4 mr-auto">
                <button
                  onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
                  className="flex items-center gap-2 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg transition"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
                </button>
              </div>
            </header>

            {/* View Container */}
            <div className="flex-1 overflow-y-auto p-6">
              {activeTab === 'strategy_training' && <StrategyTrainingView lang={lang} token={token} />}
              {activeTab === 'quant_intelligence' && (
                <QuantIntelligenceView
                  results={results}
                  trackedSignals={trackedSignals}
                  paperPortfolio={paperPortfolio}
                  btcRegime={btcRegime}
                  availableSymbols={['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT']}
                  lang={lang}
                  onToggleLang={() => setLang(lang === 'ar' ? 'en' : 'ar')}
                  onOpenChart={() => {}}
                  onInspectSignal={() => {}}
                  onRefreshGlobalData={() => {}}
                />
              )}
              {activeTab === 'pre_explosion' && (
                <PreExplosionRadarView
                  {...({
                    results,
                    lang,
                    settings: { minVolume24h: 100000, minPriceChangePct: 2 },
                    onUpdateSettings: async () => {},
                    onRunScan: () => {},
                    onOpenChart: () => {},
                    onInspectSignal: () => {},
                    preExplosionWeights: { volumeWeight: 0.3, volatilityWeight: 0.3, orderBookWeight: 0.4 },
                    onUpdateWeights: () => {},
                  } as any)}
                />
              )}
              {activeTab === 'pump_invest' && (
                <PumpAndInvestView
                  results={results}
                  watchlist={[]}
                  onToggleWatchlist={() => {}}
                  onOpenChart={() => {}}
                  onInspectSignal={() => {}}
                  lang={lang}
                />
              )}
              {activeTab === 'exploding_scalps' && (
                <ExplodingScalpsView
                  {...({
                    results,
                    watchlist: [],
                    scanning: false,
                    onUpdateScalpTimeframe: async () => {},
                    onToggleWatchlist: () => {},
                    onOpenChart: () => {},
                    onInspectSignal: () => {},
                    lang,
                  } as any)}
                />
              )}
              {activeTab === 'whale_walls' && (
                <WhaleWallsView
                  initialSymbol="BTCUSDT"
                  availableSymbols={['BTCUSDT', 'ETHUSDT', 'SOLUSDT']}
                  onOpenChart={() => {}}
                  onOpenAnalyst={() => {}}
                  lang={lang}
                />
              )}
              {activeTab === 'paper_portfolio' && (
                <PaperPortfolioView
                  {...({
                    portfolio: paperPortfolio,
                    stats: { totalTrades: 0, winRatePct: 0 },
                    onUpdateConfig: async () => {},
                    onClosePosition: async () => {},
                    onResetPortfolio: async () => {},
                    onOpenChart: () => {},
                    lang,
                  } as any)}
                />
              )}
              {activeTab === 'early_detection' && (
                <EarlyDetectionView
                  results={results}
                  onOpenChart={() => {}}
                  onInspectSignal={() => {}}
                  lang={lang}
                />
              )}
              {activeTab === 'backtest' && (
                <BacktestView availableSymbols={['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT']} lang={lang} />
              )}
              {activeTab === 'outcomes' && (
                <OutcomesView
                  outcomes={trackedSignals}
                  stats={outcomesStats}
                  lang={lang}
                  onRefresh={() => {}}
                  onClearHistory={async () => {}}
                  onOpenChart={() => {}}
                  onOpenAnalyst={() => {}}
                />
              )}
              {activeTab === 'alerts_telegram' && (
                <AlertsAndTelegramView
                  {...({
                    settings: { telegramEnabled: false, botToken: '', chatId: '' },
                    diagnostics: { connected: false, latencyMs: 0 },
                    alerts: [],
                    signalHistory: [],
                    onUpdateSettings: async () => {},
                    onClearHistory: async () => {},
                    lang,
                  } as any)}
                />
              )}
              {activeTab === 'settings' && <SettingsAndHealthView lang={lang} />}
            </div>
          </main>
        </div>
      )}
    </div>
  );
}
