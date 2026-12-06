import crypto from 'crypto';
import {
  evaluatePreExecutionLiquidity,
  type PreExecutionLiquidityResult,
} from '../src/engine/scalpingAuto.ts';
import { storage } from './storage.ts';

const MAINNET_BASES = [
  'https://api.binance.com',
  'https://api1.binance.com',
  'https://api2.binance.com',
];
const TESTNET_BASE = 'https://testnet.binance.vision';

export interface BinanceSpotConnectionStatus {
  configured: boolean;
  source?: 'custom' | 'env' | 'none';
  maskedKey: string | null;
  testnet: boolean;
  canTrade: boolean;
  usdtFreeBalance: number | null;
  lastCheckedAt: number | null;
  error: string | null;
}

export interface BinanceSpotFillResult {
  ok: boolean;
  orderId?: string;
  clientOrderId?: string;
  status?: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  executedQty: number;
  cummulativeQuoteQty: number;
  avgPrice: number;
  commissionUsd: number;
  error?: string;
}

export interface BinanceLimitSellResult {
  ok: boolean;
  orderId?: string;
  clientOrderId?: string;
  status?: string;
  symbol: string;
  limitPrice: number;
  quantity: number;
  executedQty: number;
  cummulativeQuoteQty: number;
  avgPrice: number;
  commissionUsd: number;
  error?: string;
}

export interface BinanceSpotReconciliationResult {
  state:
    | 'still_open'
    | 'exit_order_filled'
    | 'sold_externally_or_dust'
    | 'exit_order_canceled'
    | 'error';
  exitReason?: 'tp' | 'sl';
  heldQty?: number;
  freeQty?: number;
  lockedQty?: number;
  exitPrice?: number;
  proceedsUsd?: number;
  commissionUsd?: number;
  executedQty?: number;
  sellOrderId?: string;
  exitOrderStatus?: string;
  error?: string;
}

export interface BinanceOcoSellResult {
  ok: boolean;
  orderListId?: string;
  tpOrderId?: string;
  slOrderId?: string;
  tpPrice: number;
  stopPrice: number;
  stopLimitPrice: number;
  quantity: number;
  status?: string;
  error?: string;
}

interface SymbolLotFilter {
  stepSize: string;
  tickSize: string;
  minQty: number;
  minNotional: number;
  cachedAt: number;
}

export function floorToStep(value: number, stepSizeStr: string): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  const step = Number(stepSizeStr);
  if (!Number.isFinite(step) || step <= 0) return value.toFixed(6);
  const decimals = stepSizeStr.includes('.')
    ? stepSizeStr.replace(/0+$/, '').split('.')[1]?.length || 0
    : 0;
  const floored = Math.floor(value / step + 1e-12) * step;
  return floored.toFixed(decimals);
}

export function roundToTickSize(value: number, tickSizeStr: string): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  const tick = Number(tickSizeStr);
  if (!Number.isFinite(tick) || tick <= 0) return value.toFixed(6);
  const decimals = tickSizeStr.includes('.')
    ? tickSizeStr.replace(/0+$/, '').split('.')[1]?.length || 0
    : 0;
  const rounded = Math.round(value / tick) * tick;
  return rounded.toFixed(decimals);
}

export function generateClientOrderId(prefix = 'sdz'): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 10) || 'sdz';
  const rand = crypto.randomBytes(4).toString('hex');
  return `${safePrefix}_${Date.now().toString(36)}_${rand}`.slice(0, 36);
}

function isValidSpotUsdtSymbol(symbol: string): boolean {
  const s = symbol.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,16}USDT$/.test(s)) return false;
  if (/(UP|DOWN|BULL|BEAR)USDT$/.test(s)) return false;
  return true;
}

class BinanceSpotTrader {
  private serverTimeOffsetMs = 0;
  private filterCache = new Map<string, SymbolLotFilter>();
  private statusCache: { expiresAt: number; value: BinanceSpotConnectionStatus } | null = null;
  private tickerPriceCache = new Map<string, { price: number; expiresAt: number }>();

  getCredentials(): {
    apiKey: string;
    apiSecret: string;
    testnet: boolean;
    source: 'custom' | 'env' | 'none';
  } {
    const custom = storage.getBinanceCredentials();
    if (custom && custom.apiKey && custom.apiSecret) {
      return {
        apiKey: custom.apiKey,
        apiSecret: custom.apiSecret,
        testnet: Boolean(custom.testnet),
        source: 'custom',
      };
    }
    const apiKey = (process.env.BINANCE_API_KEY || '').trim();
    const apiSecret = (process.env.BINANCE_API_SECRET || '').trim();
    const configuredBase = (process.env.BINANCE_BASE_URL || '').trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
    const envTestnetFlag = (process.env.BINANCE_USE_TESTNET || '').trim().toLowerCase();
    const testnet =
      envTestnetFlag === 'true' ||
      (envTestnetFlag !== 'false' && configuredBase.toLowerCase().includes('testnet.binance.vision'));
    if (apiKey && apiSecret) {
      return { apiKey, apiSecret, testnet, source: 'env' };
    }
    return { apiKey: '', apiSecret: '', testnet, source: 'none' };
  }

  async testAndSetCredentials(creds: {
    apiKey: string;
    apiSecret: string;
    testnet?: boolean;
  }): Promise<{ ok: boolean; status: BinanceSpotConnectionStatus; error?: string }> {
    const cleanKey = creds.apiKey?.trim();
    const cleanSecret = creds.apiSecret?.trim();
    const testnet = Boolean(creds.testnet);
    if (!cleanKey || cleanKey.length < 16) {
      return {
        ok: false,
        status: await this.getStatus(true),
        error: 'مفتاح API Key غير صالح — يجب أن يتكون من 16 حرفاً على الأقل',
      };
    }
    if (!cleanSecret || cleanSecret.length < 16) {
      return {
        ok: false,
        status: await this.getStatus(true),
        error: 'مفتاح API Secret غير صالح — يجب أن يتكون من 16 حرفاً على الأقل',
      };
    }

    try {
      this.statusCache = null;
      storage.setBinanceCredentials({ apiKey: cleanKey, apiSecret: cleanSecret, testnet });
      const status = await this.getStatus(true);
      if (status.error) {
        storage.setBinanceCredentials(null);
        this.statusCache = null;
        return {
          ok: false,
          status: await this.getStatus(true),
          error: status.error,
        };
      }
      return {
        ok: true,
        status,
      };
    } catch (err) {
      storage.setBinanceCredentials(null);
      this.statusCache = null;
      return {
        ok: false,
        status: await this.getStatus(true),
        error: err instanceof Error ? err.message : 'فشل الاتصال بـ Binance API',
      };
    }
  }

  clearCredentials(): void {
    storage.setBinanceCredentials(null);
    this.statusCache = null;
  }

  isConfigured(): boolean {
    const { apiKey, apiSecret } = this.getCredentials();
    return apiKey.length >= 16 && apiSecret.length >= 16;
  }

  private getBaseUrls(testnet: boolean): string[] {
    const rawBase = (process.env.BINANCE_BASE_URL || '')
      .trim()
      .replace(/^["']|["']$/g, '')
      .replace(/\/+$/, '');
    const defaults = testnet ? [TESTNET_BASE] : MAINNET_BASES;
    if (/^https?:\/\//i.test(rawBase)) {
      const lower = rawBase.toLowerCase();
      if (!testnet && lower.includes('testnet.binance.vision')) {
        return defaults;
      }
      return [rawBase, ...defaults.filter((u) => u !== rawBase)];
    }
    return defaults;
  }

  private signQuery(queryString: string, apiSecret: string): string {
    return crypto
      .createHmac('sha256', apiSecret)
      .update(queryString)
      .digest('hex');
  }

  private async syncServerTime(testnet: boolean): Promise<void> {
    for (const base of this.getBaseUrls(testnet)) {
      try {
        const res = await fetch(`${base}/api/v3/time`, {
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) continue;
        const json = (await res.json()) as { serverTime?: number };
        if (typeof json.serverTime === 'number') {
          this.serverTimeOffsetMs = json.serverTime - Date.now();
          return;
        }
      } catch {
        // Try next mirror
      }
    }
  }

  private async signedRequest<T>(
    method: 'GET' | 'POST' | 'DELETE',
    endpoint: string,
    params: Record<string, string | number> = {}
  ): Promise<T> {
    const { apiKey, apiSecret, testnet } = this.getCredentials();
    if (!apiKey || !apiSecret) {
      throw new Error('Binance API keys are not configured in server secrets');
    }

    const executeOnce = async (): Promise<T> => {
      const search = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) {
        search.set(k, String(v));
      }
      search.set('recvWindow', '5000');
      search.set('timestamp', String(Date.now() + this.serverTimeOffsetMs));
      const unsigned = search.toString();
      const signature = this.signQuery(unsigned, apiSecret);
      const fullQuery = `${unsigned}&signature=${signature}`;

      let lastErr: Error | null = null;
      for (const base of this.getBaseUrls(testnet)) {
        try {
          const url =
            method === 'POST' ? `${base}${endpoint}` : `${base}${endpoint}?${fullQuery}`;
          const res = await fetch(url, {
            method,
            signal: AbortSignal.timeout(10_000),
            headers: {
              'X-MBX-APIKEY': apiKey,
              ...(method === 'POST'
                ? { 'Content-Type': 'application/x-www-form-urlencoded' }
                : {}),
            },
            ...(method === 'POST' ? { body: fullQuery } : {}),
          });

          const rawText = await res.text();
          let parsed: unknown = null;
          try {
            parsed = rawText ? JSON.parse(rawText) : {};
          } catch {
            parsed = { msg: rawText };
          }

          if (!res.ok) {
            const errObj = parsed as { code?: number; msg?: string };
            if (res.status === 451) {
              lastErr = new Error(
                'Binance restricted this server region (HTTP 451). Enable BINANCE_USE_TESTNET=true or deploy in a supported region.'
              );
              continue;
            }
            const err = new Error(
              errObj?.msg
                ? `Binance (${errObj.code ?? res.status}): ${errObj.msg}`
                : `Binance HTTP ${res.status}`
            );
            (err as Error & { binanceCode?: number }).binanceCode = errObj?.code;
            throw err;
          }
          return parsed as T;
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error(String(err));
          if ((lastErr as Error & { binanceCode?: number }).binanceCode === -1021) {
            throw lastErr;
          }
        }
      }
      throw lastErr || new Error('Binance signed request failed');
    };

    try {
      return await executeOnce();
    } catch (err) {
      if ((err as Error & { binanceCode?: number }).binanceCode === -1021) {
        await this.syncServerTime(testnet);
        return await executeOnce();
      }
      throw err;
    }
  }

  async getSpotTickerPrice(symbol: string): Promise<number> {
    const upper = symbol.trim().toUpperCase();
    const now = Date.now();
    const cached = this.tickerPriceCache.get(upper);
    if (cached && cached.expiresAt > now) {
      return cached.price;
    }
    const { testnet } = this.getCredentials();
    for (const base of this.getBaseUrls(testnet)) {
      try {
        const res = await fetch(
          `${base}/api/v3/ticker/price?symbol=${encodeURIComponent(upper)}`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (!res.ok) continue;
        const json = (await res.json()) as { price?: string };
        const price = Number(json.price);
        if (Number.isFinite(price) && price > 0) {
          this.tickerPriceCache.set(upper, { price, expiresAt: now + 15_000 });
          return price;
        }
      } catch {
        // try next mirror
      }
    }
    return cached?.price || 0;
  }

  async getOrderBookDepth(
    symbol: string,
    limit = 20
  ): Promise<{ bids: Array<[number, number]>; asks: Array<[number, number]> }> {
    const upper = symbol.trim().toUpperCase();
    const { testnet } = this.getCredentials();
    const safeLimit = Math.max(5, Math.min(100, limit));
    for (const base of this.getBaseUrls(testnet)) {
      try {
        const res = await fetch(
          `${base}/api/v3/depth?symbol=${encodeURIComponent(upper)}&limit=${safeLimit}`,
          { signal: AbortSignal.timeout(6000) }
        );
        if (!res.ok) continue;
        const json = (await res.json()) as {
          bids?: Array<[string, string]>;
          asks?: Array<[string, string]>;
        };
        const bids: Array<[number, number]> = (json.bids || [])
          .map(([p, q]) => [Number(p), Number(q)] as [number, number])
          .filter(([p, q]) => Number.isFinite(p) && p > 0 && Number.isFinite(q) && q > 0);
        const asks: Array<[number, number]> = (json.asks || [])
          .map(([p, q]) => [Number(p), Number(q)] as [number, number])
          .filter(([p, q]) => Number.isFinite(p) && p > 0 && Number.isFinite(q) && q > 0);
        return { bids, asks };
      } catch {
        // Try next mirror
      }
    }
    return { bids: [], asks: [] };
  }

  async checkPreExecutionLiquidity(
    symbol: string,
    orderUsd: number,
    targetProfitPct?: number
  ): Promise<PreExecutionLiquidityResult> {
    const depth = await this.getOrderBookDepth(symbol, 20);
    return evaluatePreExecutionLiquidity({
      bids: depth.bids,
      asks: depth.asks,
      orderUsd,
      targetProfitPct,
    });
  }

  private async computeCommissionUsd(
    fills: Array<{ price?: string; qty?: string; commission: string; commissionAsset: string }>,
    baseAsset: string,
    fallbackPrice: number
  ): Promise<{ commissionUsd: number; baseCommissionQty: number }> {
    let commissionUsd = 0;
    let baseCommissionQty = 0;
    let bnbPrice = 0;

    for (const fill of fills) {
      const comm = Number(fill.commission) || 0;
      if (comm <= 0) continue;
      const asset = (fill.commissionAsset || '').toUpperCase();
      const fillPrice = Number(fill.price) || fallbackPrice;
      if (asset === 'USDT' || asset === 'USDC' || asset === 'FDUSD') {
        commissionUsd += comm;
      } else if (asset === baseAsset.toUpperCase()) {
        baseCommissionQty += comm;
        commissionUsd += comm * (fillPrice > 0 ? fillPrice : fallbackPrice);
      } else if (asset === 'BNB') {
        if (bnbPrice <= 0) {
          bnbPrice = (await this.getSpotTickerPrice('BNBUSDT')) || 600;
        }
        commissionUsd += comm * bnbPrice;
      }
    }

    return {
      commissionUsd: Number(commissionUsd.toFixed(4)),
      baseCommissionQty,
    };
  }

  async getStatus(forceRefresh = false): Promise<BinanceSpotConnectionStatus> {
    const now = Date.now();
    if (!forceRefresh && this.statusCache && this.statusCache.expiresAt > now) {
      return this.statusCache.value;
    }

    const { apiKey, testnet, source } = this.getCredentials();
    if (!this.isConfigured()) {
      const val: BinanceSpotConnectionStatus = {
        configured: false,
        source: 'none',
        maskedKey: null,
        testnet,
        canTrade: false,
        usdtFreeBalance: null,
        lastCheckedAt: now,
        error: null,
      };
      this.statusCache = { expiresAt: now + 5000, value: val };
      return val;
    }

    const maskedKey = `****${apiKey.slice(-4)}`;
    try {
      const acct = await this.signedRequest<{
        canTrade?: boolean;
        balances?: Array<{ asset: string; free: string; locked: string }>;
      }>('GET', '/api/v3/account');

      const usdtRow = acct.balances?.find((b) => b.asset === 'USDT');
      const usdtFree = usdtRow ? Number(usdtRow.free) : 0;

      const val: BinanceSpotConnectionStatus = {
        configured: true,
        source,
        maskedKey,
        testnet,
        canTrade: Boolean(acct.canTrade),
        usdtFreeBalance: Number.isFinite(usdtFree) ? Number(usdtFree.toFixed(2)) : 0,
        lastCheckedAt: now,
        error: acct.canTrade ? null : 'Spot trading permission is disabled on this Binance API key',
      };
      this.statusCache = { expiresAt: now + 5000, value: val };
      return val;
    } catch (err) {
      const val: BinanceSpotConnectionStatus = {
        configured: true,
        source,
        maskedKey,
        testnet,
        canTrade: false,
        usdtFreeBalance: null,
        lastCheckedAt: now,
        error: err instanceof Error ? err.message : 'Failed to connect to Binance account',
      };
      this.statusCache = { expiresAt: now + 5000, value: val };
      return val;
    }
  }

  private async getSymbolFilters(symbol: string): Promise<SymbolLotFilter> {
    const upper = symbol.trim().toUpperCase();
    const now = Date.now();
    const cached = this.filterCache.get(upper);
    if (cached && now - cached.cachedAt < 10 * 60_000) {
      return cached;
    }

    const { testnet } = this.getCredentials();
    for (const base of this.getBaseUrls(testnet)) {
      try {
        const res = await fetch(
          `${base}/api/v3/exchangeInfo?symbol=${encodeURIComponent(upper)}`,
          { signal: AbortSignal.timeout(8000) }
        );
        if (!res.ok) continue;
        const json = (await res.json()) as {
          symbols?: Array<{
            symbol: string;
            filters?: Array<{
              filterType: string;
              stepSize?: string;
              tickSize?: string;
              minQty?: string;
              minNotional?: string;
            }>;
          }>;
        };
        const meta = json.symbols?.find((s) => s.symbol === upper);
        const lot = meta?.filters?.find((f) => f.filterType === 'LOT_SIZE');
        const priceFilter = meta?.filters?.find((f) => f.filterType === 'PRICE_FILTER');
        const notional =
          meta?.filters?.find((f) => f.filterType === 'NOTIONAL') ||
          meta?.filters?.find((f) => f.filterType === 'MIN_NOTIONAL');

        const filter: SymbolLotFilter = {
          stepSize: lot?.stepSize || '0.00010000',
          tickSize: priceFilter?.tickSize || '0.00010000',
          minQty: Number(lot?.minQty) || 0.0001,
          minNotional: Number(notional?.minNotional) || 5,
          cachedAt: now,
        };
        this.filterCache.set(upper, filter);
        return filter;
      } catch {
        // try next mirror
      }
    }

    return {
      stepSize: '0.00010000',
      tickSize: '0.00010000',
      minQty: 0.0001,
      minNotional: 10,
      cachedAt: now,
    };
  }

  async verifyOrderFill(
    symbol: string,
    orderId: string | number
  ): Promise<{
    status: string;
    price: number;
    executedQty: number;
    cummulativeQuoteQty: number;
  }> {
    const upper = symbol.trim().toUpperCase();
    const res = await this.signedRequest<{
      orderId: number;
      status: string;
      price?: string;
      executedQty: string;
      cummulativeQuoteQty: string;
    }>('GET', '/api/v3/order', {
      symbol: upper,
      orderId: String(orderId),
    });
    return {
      status: res.status || 'UNKNOWN',
      price: Number(res.price) || 0,
      executedQty: Number(res.executedQty) || 0,
      cummulativeQuoteQty: Number(res.cummulativeQuoteQty) || 0,
    };
  }

  async getOpenOrders(symbol?: string): Promise<
    Array<{
      orderId: number;
      symbol: string;
      side: string;
      type: string;
      price: number;
      origQty: number;
      executedQty: number;
      status: string;
    }>
  > {
    if (!this.isConfigured()) return [];
    try {
      const params: Record<string, string | number> = symbol
        ? { symbol: symbol.trim().toUpperCase() }
        : {};
      const rows = await this.signedRequest<
        Array<{
          orderId: number;
          symbol: string;
          side: string;
          type: string;
          price: string;
          origQty: string;
          executedQty: string;
          status: string;
        }>
      >('GET', '/api/v3/openOrders', params);
      return (rows || []).map((o) => ({
        orderId: o.orderId,
        symbol: o.symbol,
        side: o.side,
        type: o.type,
        price: Number(o.price) || 0,
        origQty: Number(o.origQty) || 0,
        executedQty: Number(o.executedQty) || 0,
        status: o.status,
      }));
    } catch {
      return [];
    }
  }

  async getMyTrades(
    symbol: string,
    limit = 20
  ): Promise<
    Array<{
      id: number;
      orderId: number;
      price: number;
      qty: number;
      quoteQty: number;
      commission: string;
      commissionAsset: string;
      time: number;
      isBuyer: boolean;
    }>
  > {
    if (!this.isConfigured()) return [];
    const upper = symbol.trim().toUpperCase();
    try {
      const rows = await this.signedRequest<
        Array<{
          id: number;
          orderId: number;
          price: string;
          qty: string;
          quoteQty: string;
          commission: string;
          commissionAsset: string;
          time: number;
          isBuyer: boolean;
        }>
      >('GET', '/api/v3/myTrades', {
        symbol: upper,
        limit: Math.max(5, Math.min(50, limit)),
      });
      return (rows || []).map((t) => ({
        id: t.id,
        orderId: t.orderId,
        price: Number(t.price) || 0,
        qty: Number(t.qty) || 0,
        quoteQty: Number(t.quoteQty) || 0,
        commission: t.commission,
        commissionAsset: t.commissionAsset,
        time: t.time,
        isBuyer: Boolean(t.isBuyer),
      }));
    } catch {
      return [];
    }
  }

  async cancelOrder(
    symbol: string,
    orderId: string | number
  ): Promise<{
    ok: boolean;
    status?: string;
    executedQty?: number;
    cummulativeQuoteQty?: number;
    alreadyFilledOrMissing?: boolean;
    error?: string;
  }> {
    const upper = symbol.trim().toUpperCase();
    if (!this.isConfigured()) {
      return { ok: false, error: 'Binance API keys are not configured' };
    }
    try {
      const res = await this.signedRequest<{
        orderId: number;
        status: string;
        executedQty?: string;
        cummulativeQuoteQty?: string;
      }>('DELETE', '/api/v3/order', {
        symbol: upper,
        orderId: String(orderId),
      });
      this.statusCache = null;
      return {
        ok: true,
        status: res.status || 'CANCELED',
        executedQty: Number(res.executedQty) || 0,
        cummulativeQuoteQty: Number(res.cummulativeQuoteQty) || 0,
      };
    } catch (err) {
      const code = (err as Error & { binanceCode?: number })?.binanceCode;
      if (code === -2011) {
        return {
          ok: true,
          alreadyFilledOrMissing: true,
          status: 'UNKNOWN_OR_FILLED',
        };
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to cancel Binance order',
      };
    }
  }

  async cancelOrderList(
    symbol: string,
    orderListId: string | number
  ): Promise<{
    ok: boolean;
    alreadyClosedOrMissing?: boolean;
    error?: string;
  }> {
    const upper = symbol.trim().toUpperCase();
    if (!this.isConfigured()) {
      return { ok: false, error: 'Binance API keys are not configured' };
    }
    try {
      await this.signedRequest('DELETE', '/api/v3/orderList', {
        symbol: upper,
        orderListId: String(orderListId),
      });
      this.statusCache = null;
      return { ok: true };
    } catch (err) {
      const code = (err as Error & { binanceCode?: number })?.binanceCode;
      if (code === -2011) {
        return { ok: true, alreadyClosedOrMissing: true };
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to cancel Binance OCO order list',
      };
    }
  }

  async placeSpotMarketBuy(
    symbol: string,
    quoteOrderUsd: number,
    options?: { clientOrderId?: string }
  ): Promise<BinanceSpotFillResult> {
    const upper = symbol.trim().toUpperCase();
    const clientOrderId = options?.clientOrderId || generateClientOrderId('sdz_b');
    if (!isValidSpotUsdtSymbol(upper)) {
      return {
        ok: false,
        symbol: upper,
        side: 'BUY',
        executedQty: 0,
        cummulativeQuoteQty: 0,
        avgPrice: 0,
        commissionUsd: 0,
        error: `Invalid Spot USDT symbol: ${upper}`,
      };
    }

    if (!this.isConfigured()) {
      return {
        ok: false,
        symbol: upper,
        side: 'BUY',
        executedQty: 0,
        cummulativeQuoteQty: 0,
        avgPrice: 0,
        commissionUsd: 0,
        error: 'Binance API keys are not configured in server Secrets',
      };
    }

    try {
      const [filters, acct] = await Promise.all([
        this.getSymbolFilters(upper),
        this.signedRequest<{
          canTrade?: boolean;
          balances?: Array<{ asset: string; free: string }>;
        }>('GET', '/api/v3/account'),
      ]);

      if (!acct.canTrade) {
        return {
          ok: false,
          symbol: upper,
          side: 'BUY',
          executedQty: 0,
          cummulativeQuoteQty: 0,
          avgPrice: 0,
          commissionUsd: 0,
          error: 'Spot trading permission is disabled on this Binance API key',
        };
      }

      const freeUsdt = Number(acct.balances?.find((b) => b.asset === 'USDT')?.free || 0);
      if (freeUsdt < quoteOrderUsd) {
        return {
          ok: false,
          symbol: upper,
          side: 'BUY',
          executedQty: 0,
          cummulativeQuoteQty: 0,
          avgPrice: 0,
          commissionUsd: 0,
          error: `Insufficient free USDT balance ($${freeUsdt.toFixed(2)} < $${quoteOrderUsd.toFixed(2)})`,
        };
      }

      if (quoteOrderUsd < filters.minNotional) {
        return {
          ok: false,
          symbol: upper,
          side: 'BUY',
          executedQty: 0,
          cummulativeQuoteQty: 0,
          avgPrice: 0,
          commissionUsd: 0,
          error: `Order size $${quoteOrderUsd.toFixed(2)} is below Binance minimum notional $${filters.minNotional}`,
        };
      }

      const order = await this.signedRequest<{
        orderId: number;
        clientOrderId?: string;
        symbol: string;
        status?: string;
        executedQty: string;
        cummulativeQuoteQty: string;
        fills?: Array<{
          price: string;
          qty: string;
          commission: string;
          commissionAsset: string;
        }>;
      }>('POST', '/api/v3/order', {
        symbol: upper,
        side: 'BUY',
        type: 'MARKET',
        quoteOrderQty: quoteOrderUsd.toFixed(2),
        newClientOrderId: clientOrderId,
        newOrderRespType: 'FULL',
      });

      let status = order.status || 'UNKNOWN';
      let executedQty = Number(order.executedQty) || 0;
      let cummulativeQuoteQty = Number(order.cummulativeQuoteQty) || 0;

      if (status !== 'FILLED' || executedQty <= 0) {
        for (let attempt = 0; attempt < 2; attempt++) {
          await new Promise((r) => setTimeout(r, 300));
          const verified = await this.verifyOrderFill(upper, order.orderId);
          status = verified.status;
          if (verified.executedQty > 0) {
            executedQty = verified.executedQty;
            cummulativeQuoteQty = verified.cummulativeQuoteQty || cummulativeQuoteQty;
          }
          if (status === 'FILLED' && executedQty > 0) break;
        }
      }

      if (executedQty <= 0 || status === 'REJECTED' || status === 'EXPIRED' || status === 'CANCELED') {
        return {
          ok: false,
          orderId: String(order.orderId),
          clientOrderId: order.clientOrderId || clientOrderId,
          status,
          symbol: upper,
          side: 'BUY',
          executedQty: 0,
          cummulativeQuoteQty: 0,
          avgPrice: 0,
          commissionUsd: 0,
          error: `Binance Spot BUY did not fill (status=${status})`,
        };
      }

      if (cummulativeQuoteQty <= 0) cummulativeQuoteQty = quoteOrderUsd;
      const avgPrice = executedQty > 0 ? cummulativeQuoteQty / executedQty : 0;

      const baseAsset = upper.replace(/USDT$/, '');
      const commInfo = await this.computeCommissionUsd(order.fills || [], baseAsset, avgPrice);
      const netAssetQty = Math.max(0, executedQty - commInfo.baseCommissionQty);

      this.statusCache = null;

      return {
        ok: true,
        orderId: String(order.orderId),
        clientOrderId: order.clientOrderId || clientOrderId,
        status,
        symbol: upper,
        side: 'BUY',
        executedQty: netAssetQty > 0 ? netAssetQty : executedQty,
        cummulativeQuoteQty,
        avgPrice,
        commissionUsd: commInfo.commissionUsd,
      };
    } catch (err) {
      return {
        ok: false,
        clientOrderId,
        symbol: upper,
        side: 'BUY',
        executedQty: 0,
        cummulativeQuoteQty: 0,
        avgPrice: 0,
        commissionUsd: 0,
        error: err instanceof Error ? err.message : 'Binance Spot MARKET BUY failed',
      };
    }
  }

  /**
   * Attempts a Maker-first LIMIT BUY at the top bid price for up to maxWaitMs (default 2000ms),
   * cancels any unfilled remainder, and completes remaining balance via MARKET BUY if needed.
   */
  async placeSpotMakerLimitBuyWithFallback(
    symbol: string,
    quoteOrderUsd: number,
    options?: { clientOrderId?: string; maxWaitMs?: number }
  ): Promise<BinanceSpotFillResult> {
    const upper = symbol.trim().toUpperCase();
    const clientOrderId = options?.clientOrderId || generateClientOrderId('sdz_mb');
    const maxWaitMs = Math.max(0, Math.min(8000, Number(options?.maxWaitMs ?? 2000)));

    if (!isValidSpotUsdtSymbol(upper) || !this.isConfigured()) {
      return this.placeSpotMarketBuy(upper, quoteOrderUsd, { clientOrderId });
    }

    try {
      const [filters, acct, depth] = await Promise.all([
        this.getSymbolFilters(upper),
        this.signedRequest<{
          canTrade?: boolean;
          balances?: Array<{ asset: string; free: string }>;
        }>('GET', '/api/v3/account'),
        this.getOrderBookDepth(upper, 5),
      ]);

      if (!acct.canTrade) {
        return {
          ok: false,
          symbol: upper,
          side: 'BUY',
          executedQty: 0,
          cummulativeQuoteQty: 0,
          avgPrice: 0,
          commissionUsd: 0,
          error: 'Spot trading permission is disabled on this Binance API key',
        };
      }

      const freeUsdt = Number(acct.balances?.find((b) => b.asset === 'USDT')?.free || 0);
      if (freeUsdt < quoteOrderUsd) {
        return {
          ok: false,
          symbol: upper,
          side: 'BUY',
          executedQty: 0,
          cummulativeQuoteQty: 0,
          avgPrice: 0,
          commissionUsd: 0,
          error: `Insufficient free USDT balance ($${freeUsdt.toFixed(2)} < $${quoteOrderUsd.toFixed(2)})`,
        };
      }

      const bestBid = depth.bids[0]?.[0] || 0;
      if (!Number.isFinite(bestBid) || bestBid <= 0 || quoteOrderUsd < filters.minNotional) {
        return this.placeSpotMarketBuy(upper, quoteOrderUsd, { clientOrderId });
      }

      const formattedPrice = roundToTickSize(bestBid, filters.tickSize);
      const limitPrice = Number(formattedPrice);
      const formattedQty = floorToStep(quoteOrderUsd / Math.max(limitPrice, 1e-12), filters.stepSize);
      const buyQtyNum = Number(formattedQty);

      if (
        !Number.isFinite(limitPrice) ||
        limitPrice <= 0 ||
        !Number.isFinite(buyQtyNum) ||
        buyQtyNum < filters.minQty ||
        buyQtyNum * limitPrice < filters.minNotional
      ) {
        return this.placeSpotMarketBuy(upper, quoteOrderUsd, { clientOrderId });
      }

      const limitOrder = await this.signedRequest<{
        orderId: number;
        clientOrderId?: string;
        symbol: string;
        status?: string;
        executedQty?: string;
        cummulativeQuoteQty?: string;
        fills?: Array<{
          price: string;
          qty: string;
          commission: string;
          commissionAsset: string;
        }>;
      }>('POST', '/api/v3/order', {
        symbol: upper,
        side: 'BUY',
        type: 'LIMIT',
        timeInForce: 'GTC',
        quantity: formattedQty,
        price: formattedPrice,
        newClientOrderId: clientOrderId,
        newOrderRespType: 'FULL',
      });

      let status = limitOrder.status || 'NEW';
      let limitQty = Number(limitOrder.executedQty) || 0;
      let limitQuote = Number(limitOrder.cummulativeQuoteQty) || 0;
      const baseAsset = upper.replace(/USDT$/, '');
      let limitComm = await this.computeCommissionUsd(
        limitOrder.fills || [],
        baseAsset,
        limitQty > 0 ? limitQuote / limitQty : limitPrice
      );

      if (status !== 'FILLED' && maxWaitMs > 0) {
        const pollInterval = Math.min(700, maxWaitMs);
        const deadline = Date.now() + maxWaitMs;
        while (Date.now() < deadline && status !== 'FILLED' && status !== 'CANCELED') {
          await new Promise((r) => setTimeout(r, pollInterval));
          const verified = await this.verifyOrderFill(upper, limitOrder.orderId);
          status = verified.status;
          limitQty = verified.executedQty;
          limitQuote = verified.cummulativeQuoteQty;
          if (status === 'FILLED') break;
        }
      }

      if (status !== 'FILLED' && status !== 'CANCELED' && status !== 'REJECTED' && status !== 'EXPIRED') {
        const cancelRes = await this.cancelOrder(upper, limitOrder.orderId);
        if (cancelRes.executedQty && cancelRes.executedQty > limitQty) {
          limitQty = cancelRes.executedQty;
        }
        if (cancelRes.cummulativeQuoteQty && cancelRes.cummulativeQuoteQty > limitQuote) {
          limitQuote = cancelRes.cummulativeQuoteQty;
        }
      }

      // Refresh base commission from myTrades if limit filled asynchronously
      if (limitQty > 0 && limitComm.baseCommissionQty === 0 && limitComm.commissionUsd === 0) {
        const trades = await this.getMyTrades(upper, 10);
        const limitFills = trades.filter(
          (t) => String(t.orderId) === String(limitOrder.orderId) && t.isBuyer
        );
        if (limitFills.length > 0) {
          limitComm = await this.computeCommissionUsd(
            limitFills.map((t) => ({
              price: String(t.price),
              qty: String(t.qty),
              commission: t.commission,
              commissionAsset: t.commissionAsset,
            })),
            baseAsset,
            limitQuote / limitQty
          );
        }
      }

      const netLimitQty = Math.max(0, limitQty - limitComm.baseCommissionQty);
      const remainingUsd = Number((quoteOrderUsd - limitQuote).toFixed(2));

      if (remainingUsd >= Math.max(filters.minNotional, 10)) {
        const mktFallback = await this.placeSpotMarketBuy(upper, remainingUsd, {
          clientOrderId: generateClientOrderId('sdz_mf'),
        });
        if (mktFallback.ok) {
          const totalQty = (netLimitQty > 0 ? netLimitQty : limitQty) + mktFallback.executedQty;
          const totalQuote = limitQuote + mktFallback.cummulativeQuoteQty;
          const totalComm = Number((limitComm.commissionUsd + mktFallback.commissionUsd).toFixed(4));
          this.statusCache = null;
          return {
            ok: true,
            orderId: mktFallback.orderId || String(limitOrder.orderId),
            clientOrderId: limitOrder.clientOrderId || clientOrderId,
            status: 'FILLED',
            symbol: upper,
            side: 'BUY',
            executedQty: totalQty,
            cummulativeQuoteQty: totalQuote,
            avgPrice: totalQty > 0 ? totalQuote / totalQty : mktFallback.avgPrice,
            commissionUsd: totalComm,
          };
        }
        if (limitQty <= 0) {
          return mktFallback;
        }
      }

      if (limitQty > 0) {
        this.statusCache = null;
        return {
          ok: true,
          orderId: String(limitOrder.orderId),
          clientOrderId: limitOrder.clientOrderId || clientOrderId,
          status: 'FILLED',
          symbol: upper,
          side: 'BUY',
          executedQty: netLimitQty > 0 ? netLimitQty : limitQty,
          cummulativeQuoteQty: limitQuote > 0 ? limitQuote : limitQty * limitPrice,
          avgPrice: limitQuote > 0 ? limitQuote / limitQty : limitPrice,
          commissionUsd: limitComm.commissionUsd,
        };
      }

      return this.placeSpotMarketBuy(upper, quoteOrderUsd, { clientOrderId });
    } catch {
      return this.placeSpotMarketBuy(upper, quoteOrderUsd, { clientOrderId });
    }
  }

  async placeSpotLimitSell(
    symbol: string,
    baseAsset: string,
    requestedQty: number,
    limitPrice: number,
    options?: { clientOrderId?: string }
  ): Promise<BinanceLimitSellResult> {
    const upper = symbol.trim().toUpperCase();
    const asset = baseAsset.trim().toUpperCase();
    const clientOrderId = options?.clientOrderId || generateClientOrderId('sdz_tp');

    if (!isValidSpotUsdtSymbol(upper) || !Number.isFinite(limitPrice) || limitPrice <= 0) {
      return {
        ok: false,
        symbol: upper,
        limitPrice: 0,
        quantity: 0,
        executedQty: 0,
        cummulativeQuoteQty: 0,
        avgPrice: 0,
        commissionUsd: 0,
        error: `Invalid LIMIT SELL parameters for ${upper}`,
      };
    }

    if (!this.isConfigured()) {
      return {
        ok: false,
        symbol: upper,
        limitPrice,
        quantity: 0,
        executedQty: 0,
        cummulativeQuoteQty: 0,
        avgPrice: 0,
        commissionUsd: 0,
        error: 'Binance API keys are not configured in server Secrets',
      };
    }

    try {
      const [filters, acct] = await Promise.all([
        this.getSymbolFilters(upper),
        this.signedRequest<{
          balances?: Array<{ asset: string; free: string }>;
        }>('GET', '/api/v3/account'),
      ]);

      const freeBalance = Number(
        acct.balances?.find((b) => b.asset === asset)?.free || 0
      );
      if (!Number.isFinite(freeBalance) || freeBalance <= 0) {
        return {
          ok: false,
          symbol: upper,
          limitPrice,
          quantity: 0,
          executedQty: 0,
          cummulativeQuoteQty: 0,
          avgPrice: 0,
          commissionUsd: 0,
          error: `No free ${asset} balance available for LIMIT SELL`,
        };
      }

      const rawQty = Math.min(requestedQty, freeBalance);
      const formattedQty = floorToStep(rawQty, filters.stepSize);
      const sellQtyNum = Number(formattedQty);
      const formattedPrice = roundToTickSize(limitPrice, filters.tickSize);
      const sellPriceNum = Number(formattedPrice);

      if (!Number.isFinite(sellQtyNum) || sellQtyNum < filters.minQty) {
        return {
          ok: false,
          symbol: upper,
          limitPrice: sellPriceNum,
          quantity: sellQtyNum,
          executedQty: 0,
          cummulativeQuoteQty: 0,
          avgPrice: 0,
          commissionUsd: 0,
          error: `LIMIT SELL qty (${rawQty.toFixed(6)}) below Binance minQty (${filters.minQty})`,
        };
      }

      if (!Number.isFinite(sellPriceNum) || sellQtyNum * sellPriceNum < filters.minNotional) {
        return {
          ok: false,
          symbol: upper,
          limitPrice: sellPriceNum,
          quantity: sellQtyNum,
          executedQty: 0,
          cummulativeQuoteQty: 0,
          avgPrice: 0,
          commissionUsd: 0,
          error: `LIMIT SELL notional below Binance minNotional ($${filters.minNotional})`,
        };
      }

      const order = await this.signedRequest<{
        orderId: number;
        clientOrderId?: string;
        symbol: string;
        price?: string;
        status?: string;
        executedQty?: string;
        cummulativeQuoteQty?: string;
        fills?: Array<{
          price: string;
          qty: string;
          commission: string;
          commissionAsset: string;
        }>;
      }>('POST', '/api/v3/order', {
        symbol: upper,
        side: 'SELL',
        type: 'LIMIT',
        timeInForce: 'GTC',
        quantity: formattedQty,
        price: formattedPrice,
        newClientOrderId: clientOrderId,
        newOrderRespType: 'FULL',
      });

      const executedQty = Number(order.executedQty) || 0;
      const cummulativeQuoteQty = Number(order.cummulativeQuoteQty) || 0;
      const avgPrice = executedQty > 0 ? cummulativeQuoteQty / executedQty : 0;
      const commInfo = await this.computeCommissionUsd(
        order.fills || [],
        asset,
        avgPrice || sellPriceNum
      );

      this.statusCache = null;

      return {
        ok: true,
        orderId: String(order.orderId),
        clientOrderId: order.clientOrderId || clientOrderId,
        status: order.status || 'NEW',
        symbol: upper,
        limitPrice: Number(order.price) || sellPriceNum,
        quantity: sellQtyNum,
        executedQty,
        cummulativeQuoteQty,
        avgPrice,
        commissionUsd: commInfo.commissionUsd,
      };
    } catch (err) {
      return {
        ok: false,
        clientOrderId,
        symbol: upper,
        limitPrice,
        quantity: 0,
        executedQty: 0,
        cummulativeQuoteQty: 0,
        avgPrice: 0,
        commissionUsd: 0,
        error: err instanceof Error ? err.message : 'Binance Spot LIMIT SELL failed',
      };
    }
  }

  /**
   * Places a standalone STOP_LOSS_LIMIT sell order on Binance Spot so the position is protected on-exchange
   * even if the server restarts.
   */
  async placeSpotStopLossLimitSell(
    symbol: string,
    baseAsset: string,
    requestedQty: number,
    stopPrice: number,
    options?: { clientOrderId?: string }
  ): Promise<BinanceLimitSellResult> {
    const upper = symbol.trim().toUpperCase();
    const asset = baseAsset.trim().toUpperCase();
    const clientOrderId = options?.clientOrderId || generateClientOrderId('sdz_sl');

    if (!isValidSpotUsdtSymbol(upper) || !Number.isFinite(stopPrice) || stopPrice <= 0) {
      return {
        ok: false,
        symbol: upper,
        limitPrice: 0,
        quantity: 0,
        executedQty: 0,
        cummulativeQuoteQty: 0,
        avgPrice: 0,
        commissionUsd: 0,
        error: `Invalid STOP_LOSS_LIMIT parameters for ${upper}`,
      };
    }

    if (!this.isConfigured()) {
      return {
        ok: false,
        symbol: upper,
        limitPrice: stopPrice,
        quantity: 0,
        executedQty: 0,
        cummulativeQuoteQty: 0,
        avgPrice: 0,
        commissionUsd: 0,
        error: 'Binance API keys are not configured in server Secrets',
      };
    }

    try {
      const [filters, acct] = await Promise.all([
        this.getSymbolFilters(upper),
        this.signedRequest<{
          balances?: Array<{ asset: string; free: string }>;
        }>('GET', '/api/v3/account'),
      ]);

      const freeBalance = Number(
        acct.balances?.find((b) => b.asset === asset)?.free || 0
      );
      if (!Number.isFinite(freeBalance) || freeBalance <= 0) {
        return {
          ok: false,
          symbol: upper,
          limitPrice: stopPrice,
          quantity: 0,
          executedQty: 0,
          cummulativeQuoteQty: 0,
          avgPrice: 0,
          commissionUsd: 0,
          error: `No free ${asset} balance available for STOP_LOSS_LIMIT`,
        };
      }

      const rawQty = Math.min(requestedQty, freeBalance);
      const formattedQty = floorToStep(rawQty, filters.stepSize);
      const sellQtyNum = Number(formattedQty);
      const formattedStopPrice = roundToTickSize(stopPrice, filters.tickSize);
      const stopPriceNum = Number(formattedStopPrice);
      const rawLimit = stopPriceNum * 0.9985;
      const formattedLimitPrice = roundToTickSize(rawLimit, filters.tickSize);
      const limitPriceNum = Number(formattedLimitPrice);

      if (
        !Number.isFinite(sellQtyNum) ||
        sellQtyNum < filters.minQty ||
        !Number.isFinite(limitPriceNum) ||
        limitPriceNum <= 0 ||
        sellQtyNum * limitPriceNum < filters.minNotional
      ) {
        return {
          ok: false,
          symbol: upper,
          limitPrice: limitPriceNum,
          quantity: sellQtyNum,
          executedQty: 0,
          cummulativeQuoteQty: 0,
          avgPrice: 0,
          commissionUsd: 0,
          error: `STOP_LOSS_LIMIT order below Binance minQty/minNotional`,
        };
      }

      const order = await this.signedRequest<{
        orderId: number;
        clientOrderId?: string;
        symbol: string;
        price?: string;
        status?: string;
      }>('POST', '/api/v3/order', {
        symbol: upper,
        side: 'SELL',
        type: 'STOP_LOSS_LIMIT',
        timeInForce: 'GTC',
        quantity: formattedQty,
        stopPrice: formattedStopPrice,
        price: formattedLimitPrice,
        newClientOrderId: clientOrderId,
      });

      this.statusCache = null;
      return {
        ok: true,
        orderId: String(order.orderId),
        clientOrderId: order.clientOrderId || clientOrderId,
        status: order.status || 'NEW',
        symbol: upper,
        limitPrice: stopPriceNum,
        quantity: sellQtyNum,
        executedQty: 0,
        cummulativeQuoteQty: 0,
        avgPrice: 0,
        commissionUsd: 0,
      };
    } catch (err) {
      return {
        ok: false,
        clientOrderId,
        symbol: upper,
        limitPrice: stopPrice,
        quantity: 0,
        executedQty: 0,
        cummulativeQuoteQty: 0,
        avgPrice: 0,
        commissionUsd: 0,
        error: err instanceof Error ? err.message : 'Binance Spot STOP_LOSS_LIMIT failed',
      };
    }
  }

  /**
   * Places a Binance Spot OCO Sell combining Take-Profit (LIMIT_MAKER) + Stop-Loss (STOP_LOSS_LIMIT)
   * without double-locking the Spot asset balance.
   */
  async placeSpotOcoSell(
    symbol: string,
    baseAsset: string,
    requestedQty: number,
    tpPrice: number,
    stopPrice: number
  ): Promise<BinanceOcoSellResult> {
    const upper = symbol.trim().toUpperCase();
    const asset = baseAsset.trim().toUpperCase();
    if (
      !isValidSpotUsdtSymbol(upper) ||
      !Number.isFinite(tpPrice) ||
      tpPrice <= 0 ||
      !Number.isFinite(stopPrice) ||
      stopPrice <= 0 ||
      stopPrice >= tpPrice
    ) {
      return {
        ok: false,
        tpPrice,
        stopPrice,
        stopLimitPrice: stopPrice,
        quantity: 0,
        error: `Invalid OCO prices for ${upper}`,
      };
    }

    if (!this.isConfigured()) {
      return {
        ok: false,
        tpPrice,
        stopPrice,
        stopLimitPrice: stopPrice,
        quantity: 0,
        error: 'Binance API keys are not configured',
      };
    }

    try {
      const [filters, acct] = await Promise.all([
        this.getSymbolFilters(upper),
        this.signedRequest<{
          balances?: Array<{ asset: string; free: string }>;
        }>('GET', '/api/v3/account'),
      ]);

      const freeBalance = Number(
        acct.balances?.find((b) => b.asset === asset)?.free || 0
      );
      if (!Number.isFinite(freeBalance) || freeBalance <= 0) {
        return {
          ok: false,
          tpPrice,
          stopPrice,
          stopLimitPrice: stopPrice,
          quantity: 0,
          error: `No free ${asset} balance available for OCO`,
        };
      }

      const rawQty = Math.min(requestedQty, freeBalance);
      const formattedQty = floorToStep(rawQty, filters.stepSize);
      const qtyNum = Number(formattedQty);
      const formattedTp = roundToTickSize(tpPrice, filters.tickSize);
      const tpNum = Number(formattedTp);
      const formattedStop = roundToTickSize(stopPrice, filters.tickSize);
      const stopNum = Number(formattedStop);
      const formattedStopLimit = roundToTickSize(stopNum * 0.9985, filters.tickSize);
      const stopLimitNum = Number(formattedStopLimit);

      if (
        !Number.isFinite(qtyNum) ||
        qtyNum < filters.minQty ||
        qtyNum * stopLimitNum < filters.minNotional
      ) {
        return {
          ok: false,
          tpPrice: tpNum,
          stopPrice: stopNum,
          stopLimitPrice: stopLimitNum,
          quantity: qtyNum,
          error: `OCO order below Binance minQty/minNotional`,
        };
      }

      const listClientOrderId = generateClientOrderId('sdz_oco');
      let resp: {
        orderListId?: number;
        listOrderStatus?: string;
        orders?: Array<{ orderId: number; clientOrderId?: string }>;
        orderReports?: Array<{ orderId: number; type: string }>;
      };
      try {
        resp = await this.signedRequest('POST', '/api/v3/orderList/oco', {
          symbol: upper,
          side: 'SELL',
          quantity: formattedQty,
          aboveType: 'LIMIT_MAKER',
          abovePrice: formattedTp,
          belowType: 'STOP_LOSS_LIMIT',
          belowStopPrice: formattedStop,
          belowPrice: formattedStopLimit,
          belowTimeInForce: 'GTC',
          listClientOrderId,
        });
      } catch {
        // Fallback to classic /api/v3/order/oco if endpoint expects legacy fields
        resp = await this.signedRequest('POST', '/api/v3/order/oco', {
          symbol: upper,
          side: 'SELL',
          quantity: formattedQty,
          price: formattedTp,
          stopPrice: formattedStop,
          stopLimitPrice: formattedStopLimit,
          stopLimitTimeInForce: 'GTC',
          listClientOrderId,
        });
      }

      const reports = resp.orderReports || [];
      const tpReport = reports.find((o) => o.type === 'LIMIT_MAKER' || o.type === 'LIMIT');
      const slReport = reports.find((o) => o.type === 'STOP_LOSS_LIMIT');
      const fallbackFirst = resp.orders?.[0]?.orderId;
      const fallbackSecond = resp.orders?.[1]?.orderId;

      this.statusCache = null;
      return {
        ok: true,
        orderListId: resp.orderListId !== undefined ? String(resp.orderListId) : undefined,
        tpOrderId: tpReport?.orderId ? String(tpReport.orderId) : fallbackSecond ? String(fallbackSecond) : undefined,
        slOrderId: slReport?.orderId ? String(slReport.orderId) : fallbackFirst ? String(fallbackFirst) : undefined,
        tpPrice: tpNum,
        stopPrice: stopNum,
        stopLimitPrice: stopLimitNum,
        quantity: qtyNum,
        status: resp.listOrderStatus || 'EXECUTING',
      };
    } catch (err) {
      return {
        ok: false,
        tpPrice,
        stopPrice,
        stopLimitPrice: stopPrice,
        quantity: 0,
        error: err instanceof Error ? err.message : 'Binance Spot OCO SELL failed',
      };
    }
  }

  async placeSpotMarketSell(
    symbol: string,
    baseAsset: string,
    requestedQty: number,
    options?: { clientOrderId?: string }
  ): Promise<BinanceSpotFillResult> {
    const upper = symbol.trim().toUpperCase();
    const asset = baseAsset.trim().toUpperCase();
    const clientOrderId = options?.clientOrderId || generateClientOrderId('sdz_s');
    if (!isValidSpotUsdtSymbol(upper)) {
      return {
        ok: false,
        symbol: upper,
        side: 'SELL',
        executedQty: 0,
        cummulativeQuoteQty: 0,
        avgPrice: 0,
        commissionUsd: 0,
        error: `Invalid Spot USDT symbol: ${upper}`,
      };
    }

    if (!this.isConfigured()) {
      return {
        ok: false,
        symbol: upper,
        side: 'SELL',
        executedQty: 0,
        cummulativeQuoteQty: 0,
        avgPrice: 0,
        commissionUsd: 0,
        error: 'Binance API keys are not configured in server Secrets',
      };
    }

    try {
      const [filters, acct] = await Promise.all([
        this.getSymbolFilters(upper),
        this.signedRequest<{
          balances?: Array<{ asset: string; free: string }>;
        }>('GET', '/api/v3/account'),
      ]);

      const freeBalance = Number(
        acct.balances?.find((b) => b.asset === asset)?.free || 0
      );
      if (!Number.isFinite(freeBalance) || freeBalance <= 0) {
        return {
          ok: false,
          symbol: upper,
          side: 'SELL',
          executedQty: 0,
          cummulativeQuoteQty: 0,
          avgPrice: 0,
          commissionUsd: 0,
          error: `No free ${asset} balance available on Binance Spot to sell`,
        };
      }
      const rawQty = Math.min(requestedQty, freeBalance);
      const formattedQty = floorToStep(rawQty, filters.stepSize);
      const sellQtyNum = Number(formattedQty);

      if (!Number.isFinite(sellQtyNum) || sellQtyNum < filters.minQty) {
        return {
          ok: false,
          symbol: upper,
          side: 'SELL',
          executedQty: 0,
          cummulativeQuoteQty: 0,
          avgPrice: 0,
          commissionUsd: 0,
          error: `Sellable ${asset} balance (${rawQty.toFixed(6)}) is below Binance minQty (${filters.minQty})`,
        };
      }

      const order = await this.signedRequest<{
        orderId: number;
        clientOrderId?: string;
        symbol: string;
        status?: string;
        executedQty: string;
        cummulativeQuoteQty: string;
        fills?: Array<{
          price: string;
          qty: string;
          commission: string;
          commissionAsset: string;
        }>;
      }>('POST', '/api/v3/order', {
        symbol: upper,
        side: 'SELL',
        type: 'MARKET',
        quantity: formattedQty,
        newClientOrderId: clientOrderId,
        newOrderRespType: 'FULL',
      });

      let status = order.status || 'UNKNOWN';
      let executedQty = Number(order.executedQty) || 0;
      let cummulativeQuoteQty = Number(order.cummulativeQuoteQty) || 0;

      if (status !== 'FILLED' || executedQty <= 0) {
        for (let attempt = 0; attempt < 2; attempt++) {
          await new Promise((r) => setTimeout(r, 300));
          const verified = await this.verifyOrderFill(upper, order.orderId);
          status = verified.status;
          if (verified.executedQty > 0) {
            executedQty = verified.executedQty;
            cummulativeQuoteQty = verified.cummulativeQuoteQty || cummulativeQuoteQty;
          }
          if (status === 'FILLED' && executedQty > 0) break;
        }
      }

      if (executedQty <= 0 || status === 'REJECTED' || status === 'EXPIRED' || status === 'CANCELED') {
        return {
          ok: false,
          orderId: String(order.orderId),
          clientOrderId: order.clientOrderId || clientOrderId,
          status,
          symbol: upper,
          side: 'SELL',
          executedQty: 0,
          cummulativeQuoteQty: 0,
          avgPrice: 0,
          commissionUsd: 0,
          error: `Binance Spot SELL did not fill (status=${status})`,
        };
      }

      const avgPrice = executedQty > 0 ? cummulativeQuoteQty / executedQty : 0;
      const commInfo = await this.computeCommissionUsd(order.fills || [], asset, avgPrice);

      this.statusCache = null;

      return {
        ok: true,
        orderId: String(order.orderId),
        clientOrderId: order.clientOrderId || clientOrderId,
        status,
        symbol: upper,
        side: 'SELL',
        executedQty,
        cummulativeQuoteQty,
        avgPrice,
        commissionUsd: commInfo.commissionUsd,
      };
    } catch (err) {
      return {
        ok: false,
        clientOrderId,
        symbol: upper,
        side: 'SELL',
        executedQty: 0,
        cummulativeQuoteQty: 0,
        avgPrice: 0,
        commissionUsd: 0,
        error: err instanceof Error ? err.message : 'Binance Spot MARKET SELL failed',
      };
    }
  }

  /**
   * Reconciles a live Binance Spot position against real account balances, exit LIMIT order status,
   * and recent trade fills so filled Limit Sells or manual exits synchronize cleanly.
   */
  async reconcileSpotPosition(params: {
    symbol: string;
    baseAsset: string;
    expectedQty: number;
    binanceExitOrderId?: string;
    binanceSlOrderId?: string;
    binanceOrderListId?: string;
    openedAt: number;
  }): Promise<BinanceSpotReconciliationResult> {
    if (!this.isConfigured()) {
      return { state: 'error', error: 'Binance API keys are not configured' };
    }
    const upper = params.symbol.trim().toUpperCase();
    const asset = (params.baseAsset || upper.replace(/USDT$/, '')).trim().toUpperCase();

    try {
      let exitOrderStatus: string | undefined;

      const checkOrderFill = async (orderId: string, exitReason: 'tp' | 'sl'): Promise<BinanceSpotReconciliationResult | null> => {
        try {
          const order = await this.verifyOrderFill(upper, orderId);
          if (exitReason === 'tp') {
            exitOrderStatus = order.status;
          }
          if (order.status === 'FILLED' && order.executedQty > 0) {
            const avgPrice = order.cummulativeQuoteQty / order.executedQty;
            const trades = await this.getMyTrades(upper, 15);
            const matchingFills = trades.filter(
              (t) => String(t.orderId) === String(orderId) && !t.isBuyer
            );
            const commInfo = await this.computeCommissionUsd(
              matchingFills.map((t) => ({
                price: String(t.price),
                qty: String(t.qty),
                commission: t.commission,
                commissionAsset: t.commissionAsset,
              })),
              asset,
              avgPrice
            );
            return {
              state: 'exit_order_filled',
              exitReason,
              exitPrice: Number(avgPrice.toFixed(8)),
              proceedsUsd: order.cummulativeQuoteQty,
              commissionUsd: commInfo.commissionUsd,
              executedQty: order.executedQty,
              sellOrderId: String(orderId),
              exitOrderStatus: 'FILLED',
            };
          }
        } catch {
          // Proceed
        }
        return null;
      };

      if (params.binanceExitOrderId) {
        const tpFilled = await checkOrderFill(params.binanceExitOrderId, 'tp');
        if (tpFilled) return tpFilled;
      }
      if (params.binanceSlOrderId) {
        const slFilled = await checkOrderFill(params.binanceSlOrderId, 'sl');
        if (slFilled) return slFilled;
      }

      const [acct, filters, tickerPrice] = await Promise.all([
        this.signedRequest<{
          balances?: Array<{ asset: string; free: string; locked: string }>;
        }>('GET', '/api/v3/account'),
        this.getSymbolFilters(upper),
        this.getSpotTickerPrice(upper),
      ]);

      const balRow = acct.balances?.find((b) => b.asset.toUpperCase() === asset);
      const freeQty = Number(balRow?.free || 0);
      const lockedQty = Number(balRow?.locked || 0);
      const heldQty = freeQty + lockedQty;
      const estimatedUsd = tickerPrice > 0 ? heldQty * tickerPrice : heldQty;

      if (
        !Number.isFinite(heldQty) ||
        heldQty < filters.minQty ||
        (tickerPrice > 0 && estimatedUsd < Math.min(2.0, filters.minNotional * 0.45))
      ) {
        // Asset is no longer held in Spot wallet (sold manually on Binance or via TP/SL/other order)
        const trades = await this.getMyTrades(upper, 20);
        const sellTrades = trades.filter(
          (t) => !t.isBuyer && t.time >= Math.max(0, params.openedAt - 10_000)
        );
        if (sellTrades.length > 0) {
          const latestOrderId = sellTrades[sellTrades.length - 1].orderId;
          const group = sellTrades.filter((t) => t.orderId === latestOrderId);
          const totalQty = group.reduce((s, t) => s + t.qty, 0);
          const totalQuote = group.reduce((s, t) => s + t.quoteQty, 0);
          const avgPrice = totalQty > 0 ? totalQuote / totalQty : tickerPrice;
          const commInfo = await this.computeCommissionUsd(
            group.map((t) => ({
              price: String(t.price),
              qty: String(t.qty),
              commission: t.commission,
              commissionAsset: t.commissionAsset,
            })),
            asset,
            avgPrice
          );
          const isSlOrder =
            params.binanceSlOrderId && String(latestOrderId) === String(params.binanceSlOrderId);
          return {
            state: 'sold_externally_or_dust',
            exitReason: isSlOrder ? 'sl' : 'tp',
            heldQty,
            freeQty,
            lockedQty,
            exitPrice: Number(avgPrice.toFixed(8)),
            proceedsUsd: Number(totalQuote.toFixed(4)),
            commissionUsd: commInfo.commissionUsd,
            executedQty: totalQty,
            sellOrderId: String(latestOrderId),
            exitOrderStatus,
          };
        }

        const fallbackPrice = tickerPrice > 0 ? tickerPrice : 0;
        return {
          state: 'sold_externally_or_dust',
          heldQty,
          freeQty,
          lockedQty,
          exitPrice: fallbackPrice,
          proceedsUsd: Number((params.expectedQty * fallbackPrice).toFixed(4)),
          commissionUsd: 0,
          executedQty: params.expectedQty,
          sellOrderId: 'RECONCILED_EXTERNAL',
          exitOrderStatus,
        };
      }

      if (
        exitOrderStatus === 'CANCELED' ||
        exitOrderStatus === 'EXPIRED' ||
        exitOrderStatus === 'REJECTED'
      ) {
        return {
          state: 'exit_order_canceled',
          heldQty,
          freeQty,
          lockedQty,
          exitOrderStatus,
        };
      }

      return {
        state: 'still_open',
        heldQty,
        freeQty,
        lockedQty,
        exitOrderStatus,
      };
    } catch (err) {
      return {
        state: 'error',
        error: err instanceof Error ? err.message : 'Reconciliation failed',
      };
    }
  }
}

export const binanceSpotTrader = new BinanceSpotTrader();

