import { safeFetchJson, setMemorySessionToken, getMemorySessionToken } from './binanceClient.ts';
export { getMemorySessionToken };
import type {
  AuditLogEntry,
  DemoConfig,
  MemberGroup,
  MemberMarketDTO,
  MemberPageConfig,
  MemberPageConfigRecord,
  MemberSignalDTO,
  PlatformBacktestRun,
  PlatformMarket,
  PlatformSettings,
  PlatformSignal,
  PlatformStrategy,
  PlatformUser,
  SignalEventRecord,
  SignalLifecycleStatus,
  SignalOutcomeRecord,
  StrategyIntelligenceRow,
  StrategyRecommendation,
} from './platformTypes.ts';
import type { BacktestSummary, Timeframe } from './types.ts';

export interface AuthSessionState {
  ok: boolean;
  authenticated: boolean;
  user: PlatformUser | null;
  needsAdminSetup: boolean;
  demoEnabled: boolean;
  isDemo?: boolean;
  demoBannerTextAr?: string;
  demoBannerTextEn?: string;
}

async function apiJson<T = unknown>(
  url: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
  body?: unknown,
  timeoutMs = 15000
): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await safeFetchJson<T & { error?: string }>(
    url,
    {
      method,
      credentials: 'same-origin',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    },
    timeoutMs
  );
  if (!res.ok) {
    const serverError =
      (res.data && typeof res.data === 'object' && 'error' in res.data && String(res.data.error)) ||
      res.error ||
      `HTTP ${res.status}`;
    return { ok: false, status: res.status, data: res.data, error: serverError };
  }
  return { ok: true, status: res.status, data: res.data };
}

export const platformApi = {
  // ---- Auth ----
  getSession() {
    return apiJson<AuthSessionState>('/api/auth/session', 'GET');
  },
  async login(identifier: string, password: string) {
    const res = await apiJson<{ ok: boolean; user: PlatformUser; sessionToken?: string }>(
      '/api/auth/login',
      'POST',
      {
        identifier,
        password,
      }
    );
    if (res.ok && res.data?.sessionToken) {
      setMemorySessionToken(res.data.sessionToken);
    }
    return res;
  },
  requestPasswordReset(email: string) {
    return apiJson<{ ok: boolean; message: string }>('/api/auth/forgot-password', 'POST', { email });
  },
  async resetPassword(token: string, password: string) {
    const res = await apiJson<{ ok: boolean }>('/api/auth/reset-password', 'POST', { token, password });
    if (res.ok) setMemorySessionToken(null);
    return res;
  },
  async demoLogin() {
    const res = await apiJson<{
      ok: boolean;
      user: PlatformUser;
      isDemo: boolean;
      sessionToken?: string;
    }>('/api/auth/demo-login', 'POST', {});
    if (res.ok && res.data?.sessionToken) {
      setMemorySessionToken(res.data.sessionToken);
    }
    return res;
  },
  async logout() {
    const res = await apiJson<{ ok: boolean }>('/api/auth/logout', 'POST', {});
    setMemorySessionToken(null);
    return res;
  },

  // ---- Member Portal (also used by Demo with server-enforced isolation) ----
  getMemberConfig() {
    return apiJson<{
      ok: boolean;
      config: MemberPageConfig;
      strategies: Array<{
        strategyKey: string;
        nameAr: string;
        nameEn: string;
        isEnabled: boolean;
      }>;
      isDemo: boolean;
      demoBanner: { bannerTextAr: string; bannerTextEn: string; lastResetAt: number } | null;
    }>('/api/member/config', 'GET');
  },
  getMemberMarkets() {
    return apiJson<{ ok: boolean; isDemo: boolean; markets: MemberMarketDTO[] }>(
      '/api/member/markets',
      'GET'
    );
  },
  getMemberSignals(params?: {
    includePast?: boolean;
    strategy?: string;
    timeframe?: string;
    status?: string;
    search?: string;
    limit?: number;
  }) {
    const q = new URLSearchParams();
    if (params?.includePast) q.set('includePast', 'true');
    if (params?.strategy) q.set('strategy', params.strategy);
    if (params?.timeframe) q.set('timeframe', params.timeframe);
    if (params?.status) q.set('status', params.status);
    if (params?.search) q.set('search', params.search);
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return apiJson<{
      ok: boolean;
      isDemo: boolean;
      total: number;
      signals: MemberSignalDTO[];
    }>(`/api/member/signals${qs ? `?${qs}` : ''}`, 'GET');
  },
  getMemberSignalById(id: string) {
    return apiJson<{ ok: boolean; isDemo: boolean; signal: MemberSignalDTO }>(
      `/api/member/signals/${encodeURIComponent(id)}`,
      'GET'
    );
  },

  // ---- Admin Users & Groups ----
  listUsers() {
    return apiJson<{ ok: boolean; users: PlatformUser[]; groups: MemberGroup[] }>(
      '/api/admin/users',
      'GET'
    );
  },
  createUser(payload: {
    displayName: string;
    username: string;
    email: string;
    password: string;
    role: 'admin' | 'member';
    status: 'pending' | 'active' | 'suspended';
    groupId?: string | null;
    expiresAt?: number | null;
    adminNotes?: string;
  }) {
    return apiJson<{ ok: boolean; user: PlatformUser }>('/api/admin/users', 'POST', payload);
  },
  updateUser(id: string, patch: Partial<PlatformUser>) {
    return apiJson<{ ok: boolean; user: PlatformUser }>(
      `/api/admin/users/${encodeURIComponent(id)}`,
      'PATCH',
      patch
    );
  },
  deleteUser(id: string) {
    return apiJson<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}`, 'DELETE');
  },
  activateUser(id: string) {
    return apiJson<{ ok: boolean; user: PlatformUser }>(
      `/api/admin/users/${encodeURIComponent(id)}/activate`,
      'POST',
      {}
    );
  },
  suspendUser(id: string) {
    return apiJson<{ ok: boolean; user: PlatformUser }>(
      `/api/admin/users/${encodeURIComponent(id)}/suspend`,
      'POST',
      {}
    );
  },
  resetUserPassword(id: string, password: string) {
    return apiJson<{ ok: boolean }>(
      `/api/admin/users/${encodeURIComponent(id)}/reset-password`,
      'POST',
      { password }
    );
  },
  revokeUserSessions(id: string) {
    return apiJson<{ ok: boolean; revokedCount: number }>(
      `/api/admin/users/${encodeURIComponent(id)}/revoke-sessions`,
      'POST',
      {}
    );
  },
  upsertGroup(payload: {
    id?: string;
    name: string;
    description?: string;
    settings?: Partial<MemberGroup['settings']>;
  }) {
    return apiJson<{ ok: boolean; group: MemberGroup; groups: MemberGroup[] }>(
      '/api/admin/groups',
      'POST',
      payload
    );
  },

  // ---- Admin Markets & Signals ----
  listMarkets() {
    return apiJson<{ ok: boolean; markets: PlatformMarket[] }>('/api/admin/markets', 'GET');
  },
  upsertMarket(payload: Partial<PlatformMarket> & { symbol: string }) {
    return apiJson<{ ok: boolean; market: PlatformMarket }>(
      '/api/admin/markets',
      'POST',
      payload
    );
  },
  updateMarket(id: string, patch: Partial<PlatformMarket>) {
    return apiJson<{ ok: boolean; market: PlatformMarket }>(
      `/api/admin/markets/${encodeURIComponent(id)}`,
      'PATCH',
      patch
    );
  },
  listAdminSignals(opts?: { isDemo?: boolean; status?: string }) {
    const q = new URLSearchParams();
    if (opts?.isDemo) q.set('isDemo', 'true');
    if (opts?.status) q.set('status', opts.status);
    const qs = q.toString();
    return apiJson<{ ok: boolean; signals: PlatformSignal[] }>(
      `/api/admin/signals${qs ? `?${qs}` : ''}`,
      'GET'
    );
  },
  getAdminSignalDetail(id: string) {
    return apiJson<{
      ok: boolean;
      signal: PlatformSignal;
      events: SignalEventRecord[];
      outcome: SignalOutcomeRecord | null;
    }>(`/api/admin/signals/${encodeURIComponent(id)}`, 'GET');
  },
  publishSignal(
    id: string,
    body?: {
      customTitle?: string;
      adminNote?: string;
      visibleGroupIds?: string[];
      showFullDetails?: boolean;
    }
  ) {
    return apiJson<{ ok: boolean; signal: PlatformSignal }>(
      `/api/admin/signals/${encodeURIComponent(id)}/publish`,
      'POST',
      body || {}
    );
  },
  hideSignal(id: string) {
    return apiJson<{ ok: boolean; signal: PlatformSignal }>(
      `/api/admin/signals/${encodeURIComponent(id)}/hide`,
      'POST',
      {}
    );
  },
  archiveSignal(id: string) {
    return apiJson<{ ok: boolean; signal: PlatformSignal }>(
      `/api/admin/signals/${encodeURIComponent(id)}/archive`,
      'POST',
      {}
    );
  },
  updateSignal(
    id: string,
    patch: {
      status?: SignalLifecycleStatus;
      customTitle?: string;
      adminNote?: string;
      visibleGroupIds?: string[];
      showFullDetails?: boolean;
    }
  ) {
    return apiJson<{ ok: boolean; signal: PlatformSignal }>(
      `/api/admin/signals/${encodeURIComponent(id)}`,
      'PATCH',
      patch
    );
  },

  // ---- Flexible Member Page Editor ----
  getMemberPageRecord() {
    return apiJson<{ ok: boolean; record: MemberPageConfigRecord }>(
      '/api/admin/member-page/config',
      'GET'
    );
  },
  saveMemberPageDraft(config: MemberPageConfig) {
    return apiJson<{ ok: boolean; record: MemberPageConfigRecord }>(
      '/api/admin/member-page/draft',
      'PUT',
      { config }
    );
  },
  publishMemberPage(note?: string) {
    return apiJson<{ ok: boolean; record: MemberPageConfigRecord }>(
      '/api/admin/member-page/publish',
      'POST',
      { note }
    );
  },
  restoreMemberPage(versionId?: string) {
    return apiJson<{ ok: boolean; record: MemberPageConfigRecord }>(
      '/api/admin/member-page/restore',
      'POST',
      { versionId }
    );
  },

  // ---- Strategy Intelligence Center ----
  getStrategyIntelligenceSummary() {
    return apiJson<{
      ok: boolean;
      summary: {
        minSampleSize: number;
        successDefinition: PlatformSettings['successDefinition'];
        totalRealSignals: number;
        publishedRealSignals: number;
        completedOutcomes: number;
        excludedDemoSignalsCount: number;
        bestStrategyCandidate: {
          strategyId: string;
          winRatePct: number;
          completedCount: number;
        } | null;
        insufficientSampleWarning: boolean;
        strategies: StrategyIntelligenceRow[];
        recommendations: StrategyRecommendation[];
        recentBacktests: PlatformBacktestRun[];
      };
    }>('/api/admin/strategy-intelligence/summary', 'GET');
  },
  getProStrategies() {
    return apiJson<{ ok: boolean; strategies: PlatformStrategy[] }>(
      '/api/admin/pro/strategies',
      'GET'
    );
  },
  explainSymbolWithGemini(symbol: string, lang: 'ar' | 'en' = 'ar') {
    return apiJson<{
      ok: boolean;
      symbol: string;
      model: string;
      grade: 'A' | 'B' | 'C' | 'REJECT';
      explanation: string;
      generatedAt: number;
      error?: string;
    }>('/api/admin/gemini/explain', 'POST', { symbol, lang }, 20000);
  },
  updateStrategyConfig(
    strategyId: string,
    patch: {
      isEnabled?: boolean;
      status?: 'ACTIVE' | 'PAUSED' | 'TESTING' | 'DISABLED';
      version?: string;
      note?: string;
      config?: Record<string, unknown>;
    }
  ) {
    return apiJson<{ ok: boolean; strategy: PlatformStrategy }>(
      `/api/admin/strategy-intelligence/strategies/${encodeURIComponent(strategyId)}`,
      'PATCH',
      patch
    );
  },
  runPlatformBacktest(payload: {
    symbol: string;
    strategy: string;
    timeframe: Timeframe;
    lookbackBars: number;
    holdingBars: number;
    feePct: number;
    slippagePct: number;
    minScore: number;
    note?: string;
  }) {
    return apiJson<{
      ok: boolean;
      run: PlatformBacktestRun;
      fullSummary: BacktestSummary;
    }>('/api/admin/strategy-intelligence/backtests', 'POST', payload, 35000);
  },

  // ---- Demo, Audit, Data & Platform Settings ----
  getAdminDemo() {
    return apiJson<{ ok: boolean; config: DemoConfig; demoSignals: PlatformSignal[] }>(
      '/api/admin/demo',
      'GET'
    );
  },
  updateAdminDemo(patch: Partial<DemoConfig>) {
    return apiJson<{ ok: boolean; config: DemoConfig }>('/api/admin/demo', 'PUT', patch);
  },
  resetAdminDemo() {
    return apiJson<{
      ok: boolean;
      demoSignalsCount: number;
      lastResetAt: number;
      config: DemoConfig;
      demoSignals: PlatformSignal[];
    }>('/api/admin/demo/reset', 'POST', {});
  },
  getAuditLogs(limit = 200) {
    return apiJson<{ ok: boolean; logs: AuditLogEntry[] }>(
      `/api/admin/audit?limit=${limit}`,
      'GET'
    );
  },
  getDataSummary() {
    return apiJson<{
      ok: boolean;
      summary: {
        storageEngine: string;
        filePath: string;
        counts: Record<string, number>;
        latestBackupExportNote: string;
      };
    }>('/api/admin/data/summary', 'GET');
  },
  getPlatformSettings() {
    return apiJson<{ ok: boolean; settings: PlatformSettings }>('/api/admin/settings', 'GET');
  },
  updatePlatformSettings(patch: Partial<PlatformSettings>) {
    return apiJson<{ ok: boolean; settings: PlatformSettings }>(
      '/api/admin/settings',
      'PUT',
      patch
    );
  },

  // ---- Binance Spot Keys & Live Execution Credentials ----
  getBinanceSpotStatus(forceRefresh = false) {
    return apiJson<{ ok: boolean; status: any }>(
      `/api/binance-spot/status${forceRefresh ? '?refresh=1' : ''}`,
      'GET'
    );
  },
  saveBinanceCredentials(credentials: { apiKey: string; apiSecret: string; testnet?: boolean }) {
    return apiJson<{ ok: boolean; status?: any; error?: string }>(
      '/api/binance-spot/credentials',
      'POST',
      credentials,
      12000
    );
  },
  deleteBinanceCredentials() {
    return apiJson<{ ok: boolean; status?: any; error?: string }>(
      '/api/binance-spot/credentials',
      'DELETE'
    );
  },
};
