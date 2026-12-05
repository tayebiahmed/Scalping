import { getMemorySessionToken, safeFetchJson } from '../../engine/binanceClient.ts';
import type {
  CenterSnapshotDto,
  SymbolDeepAnalysisDto,
} from '../../engine/strategyIntelligenceTypes.ts';

async function getReadOnlyJson<T>(
  url: string,
  timeoutMs = 15000
): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  const memToken = getMemorySessionToken();
  if (memToken) {
    headers['Authorization'] = `Bearer ${memToken}`;
  }
  const res = await safeFetchJson<T & { ok?: boolean; error?: string }>(
    url,
    {
      method: 'GET',
      credentials: 'include',
      headers,
    },
    timeoutMs
  );
  if (!res.ok) {
    const errBody = res.data as { error?: string } | undefined;
    return {
      ok: false,
      status: res.status,
      error: errBody?.error || res.error || `HTTP ${res.status}`,
    };
  }
  return {
    ok: true,
    status: res.status,
    data: res.data,
  };
}

export async function fetchStrategyIntelSnapshot(
  period: 'all' | '24h' | '7d' | '30d' = 'all'
): Promise<{ ok: boolean; data?: CenterSnapshotDto; error?: string }> {
  const res = await getReadOnlyJson<{ ok: boolean; snapshot: CenterSnapshotDto }>(
    `/api/admin/strategy-intel-center/snapshot?period=${encodeURIComponent(period)}`
  );
  if (!res.ok || !res.data?.snapshot) {
    return { ok: false, error: res.error || 'Failed to load Strategy Intelligence Center' };
  }
  return { ok: true, data: res.data.snapshot };
}

export async function fetchSymbolDeepAnalysis(
  symbol: string,
  timeframe?: string
): Promise<{ ok: boolean; data?: SymbolDeepAnalysisDto; error?: string }> {
  const cleanSymbol = symbol.trim().toUpperCase();
  const qs = timeframe ? `?timeframe=${encodeURIComponent(timeframe)}` : '';
  const res = await getReadOnlyJson<{ ok: boolean; analysis: SymbolDeepAnalysisDto }>(
    `/api/admin/strategy-intel-center/symbol/${encodeURIComponent(cleanSymbol)}${qs}`,
    18000
  );
  if (!res.ok || !res.data?.analysis) {
    return { ok: false, error: res.error || `Failed to inspect ${cleanSymbol}` };
  }
  return { ok: true, data: res.data.analysis };
}
