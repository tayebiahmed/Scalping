import crypto from 'crypto';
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
  status?: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  executedQty: number;
  cummulativeQuoteQty: number;
  avgPrice: number;
  commissionUsd: number;
  error?: string;
}

interface SymbolLotFilter {
  stepSize: string;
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
    const testnet = (process.env.BINANCE_USE_TESTNET || '').trim().toLowerCase() === 'true';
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
    return testnet ? [TESTNET_BASE] : MAINNET_BASES;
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
    method: 'GET' | 'POST',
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
            method === 'GET' ? `${base}${endpoint}?${fullQuery}` : `${base}${endpoint}`;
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
              minQty?: string;
              minNotional?: string;
            }>;
          }>;
        };
        const meta = json.symbols?.find((s) => s.symbol === upper);
        const lot = meta?.filters?.find((f) => f.filterType === 'LOT_SIZE');
        const notional =
          meta?.filters?.find((f) => f.filterType === 'NOTIONAL') ||
          meta?.filters?.find((f) => f.filterType === 'MIN_NOTIONAL');

        const filter: SymbolLotFilter = {
          stepSize: lot?.stepSize || '0.00010000',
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
    executedQty: number;
    cummulativeQuoteQty: number;
  }> {
    const upper = symbol.trim().toUpperCase();
    const res = await this.signedRequest<{
      orderId: number;
      status: string;
      executedQty: string;
      cummulativeQuoteQty: string;
    }>('GET', '/api/v3/order', {
      symbol: upper,
      orderId: String(orderId),
    });
    return {
      status: res.status || 'UNKNOWN',
      executedQty: Number(res.executedQty) || 0,
      cummulativeQuoteQty: Number(res.cummulativeQuoteQty) || 0,
    };
  }

  async placeSpotMarketBuy(
    symbol: string,
    quoteOrderUsd: number
  ): Promise<BinanceSpotFillResult> {
    const upper = symbol.trim().toUpperCase();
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
        newOrderRespType: 'FULL',
      });

      let status = order.status || 'UNKNOWN';
      let executedQty = Number(order.executedQty) || 0;
      let cummulativeQuoteQty = Number(order.cummulativeQuoteQty) || 0;

      // Confirm exact execution state with Binance GET /api/v3/order if immediate response is not yet FILLED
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

      // Account for Spot fees paid in USDT or base asset
      let feeUsd = 0;
      let netAssetQty = executedQty;
      const baseAsset = upper.replace(/USDT$/, '');
      for (const fill of order.fills || []) {
        const comm = Number(fill.commission) || 0;
        const fillPrice = Number(fill.price) || avgPrice;
        if (fill.commissionAsset === 'USDT') {
          feeUsd += comm;
        } else if (fill.commissionAsset === baseAsset) {
          netAssetQty = Math.max(0, netAssetQty - comm);
          feeUsd += comm * fillPrice;
        }
      }

      this.statusCache = null;

      return {
        ok: true,
        orderId: String(order.orderId),
        status,
        symbol: upper,
        side: 'BUY',
        executedQty: netAssetQty > 0 ? netAssetQty : executedQty,
        cummulativeQuoteQty,
        avgPrice,
        commissionUsd: Number(feeUsd.toFixed(4)),
      };
    } catch (err) {
      return {
        ok: false,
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

  async placeSpotMarketSell(
    symbol: string,
    baseAsset: string,
    requestedQty: number
  ): Promise<BinanceSpotFillResult> {
    const upper = symbol.trim().toUpperCase();
    const asset = baseAsset.trim().toUpperCase();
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

      let feeUsd = 0;
      for (const fill of order.fills || []) {
        const comm = Number(fill.commission) || 0;
        const fillPrice = Number(fill.price) || avgPrice;
        if (fill.commissionAsset === 'USDT') {
          feeUsd += comm;
        } else if (fill.commissionAsset === asset) {
          feeUsd += comm * fillPrice;
        }
      }

      this.statusCache = null;

      return {
        ok: true,
        orderId: String(order.orderId),
        status,
        symbol: upper,
        side: 'SELL',
        executedQty,
        cummulativeQuoteQty,
        avgPrice,
        commissionUsd: Number(feeUsd.toFixed(4)),
      };
    } catch (err) {
      return {
        ok: false,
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
}

export const binanceSpotTrader = new BinanceSpotTrader();
