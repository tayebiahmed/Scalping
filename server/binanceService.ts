import WebSocket from 'ws';
import type {
  BinanceTicker24h,
  BookTickerSnapshot,
  Candle,
  Timeframe,
} from '../src/engine/types.ts';

const REST_ENDPOINTS = [
  'https://api.binance.com',
  'https://data-api.binance.vision',
  'https://api1.binance.com',
];

function getRestEndpoints(): string[] {
  const custom = (process.env.BINANCE_BASE_URL || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/\/+$/, '');
  if (/^https?:\/\//i.test(custom) && !custom.toLowerCase().includes('testnet.binance.vision')) {
    return [custom, ...REST_ENDPOINTS.filter((e) => e !== custom)];
  }
  return REST_ENDPOINTS;
}

const WS_ENDPOINTS = [
  'wss://stream.binance.com:9443/ws/!miniTicker@arr',
  'wss://data-stream.binance.vision/ws/!miniTicker@arr',
];

interface RawExchangeSymbol {
  symbol: string;
  status: string;
  baseAsset: string;
  quoteAsset: string;
  isSpotTradingAllowed: boolean;
}

interface RawTicker24h {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  quoteVolume: string;
  volume: string;
  highPrice: string;
  lowPrice: string;
}

interface ExchangeSymbolMeta {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const TF_TTL_MS: Record<Timeframe, number> = {
  '1m': 25_000,
  '3m': 45_000,
  '5m': 60_000,
  '15m': 90_000,
  '30m': 120_000,
  '1h': 150_000,
  '2h': 240_000,
  '4h': 300_000,
  '6h': 420_000,
  '12h': 600_000,
  '1d': 900_000,
};

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export class BinanceService {
  private activeEndpoint = REST_ENDPOINTS[0];
  private exchangeCache: CacheEntry<Map<string, ExchangeSymbolMeta>> | null = null;
  private bookTickerCache: CacheEntry<Map<string, BookTickerSnapshot>> | null = null;
  private klineCache = new Map<string, CacheEntry<Candle[]>>();
  private depthCache = new Map<
    string,
    CacheEntry<{ bids: Array<[number, number]>; asks: Array<[number, number]> }>
  >();
  private liveTickers = new Map<string, BinanceTicker24h>();
  private ws: WebSocket | null = null;
  private wsEndpointIndex = 0;
  private wsConnected = false;
  private wsReconnectTimer: NodeJS.Timeout | null = null;
  private priorityWs: WebSocket | null = null;
  private priorityWsReconnectTimer: NodeJS.Timeout | null = null;
  private priorityWsEndpointIndex = 0;
  private prioritySymbols: string[] = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT'];
  private priorityStreamKey = '';
  private restFallbackTimer: NodeJS.Timeout | null = null;
  private restFallbackBusy = false;
  private tickerListeners = new Set<() => void>();
  private lastEmitAt = 0;

  public lastTickerUpdateAt: number | null = null;
  public lastDataLatencyMs: number | null = null;
  public lastApiError: string | null = null;
  public rateLimitUsedWeight: number | null = null;
  public restConnected = false;

  onTickerPulse(listener: () => void): () => void {
    this.tickerListeners.add(listener);
    return () => {
      this.tickerListeners.delete(listener);
    };
  }

  private emitTickerPulse(): void {
    const now = Date.now();
    if (now - this.lastEmitAt < 200) return;
    this.lastEmitAt = now;
    for (const fn of this.tickerListeners) {
      try {
        fn();
      } catch {
        // Ignore listener errors
      }
    }
  }

  setPrioritySymbols(symbols: string[]): void {
    const normalized = Array.from(
      new Set(
        ['BTCUSDT', ...symbols]
          .map((s) => (s || '').trim().toUpperCase())
          .filter((s) => /^[A-Z0-9]{2,20}USDT$/.test(s))
      )
    ).slice(0, 12);
    const nextKey = normalized.slice().sort().join(',');
    if (nextKey === this.priorityStreamKey) return;
    this.prioritySymbols = normalized;
    if (this.ws || this.priorityWs) {
      this.reconnectPriorityWs(nextKey);
    }
  }

  startWebSocket(): void {
    if (!this.restFallbackTimer) {
      this.restFallbackTimer = setInterval(() => {
        if (!this.wsConnected && this.liveTickers.size > 0 && !this.restFallbackBusy) {
          this.refreshLiveTickersFallback().catch(() => {
            // Captured cleanly in lastApiError
          });
        }
      }, 8_000);
    }
    if (!this.ws) {
      this.connectWs();
    }
    if (!this.priorityWs && this.prioritySymbols.length > 0) {
      this.reconnectPriorityWs(this.prioritySymbols.slice().sort().join(','));
    }
  }

  stopWebSocket(): void {
    if (this.restFallbackTimer) {
      clearInterval(this.restFallbackTimer);
      this.restFallbackTimer = null;
    }
    if (this.wsReconnectTimer) {
      clearTimeout(this.wsReconnectTimer);
      this.wsReconnectTimer = null;
    }
    if (this.priorityWsReconnectTimer) {
      clearTimeout(this.priorityWsReconnectTimer);
      this.priorityWsReconnectTimer = null;
    }
    if (this.ws) {
      this.ws.removeAllListeners();
      this.ws.terminate();
      this.ws = null;
    }
    if (this.priorityWs) {
      this.priorityWs.removeAllListeners();
      this.priorityWs.terminate();
      this.priorityWs = null;
    }
    this.wsConnected = false;
  }

  private async refreshLiveTickersFallback(): Promise<void> {
    this.restFallbackBusy = true;
    try {
      const [tickers, books] = await Promise.all([
        this.fetchWithFailover<RawTicker24h[]>('/api/v3/ticker/24hr'),
        this.loadBookTickers().catch(() => null),
      ]);
      const now = Date.now();
      let updated = false;
      for (const item of tickers) {
        const existing = this.liveTickers.get(item.symbol);
        if (!existing) continue;
        const lastPrice = Number(item.lastPrice);
        if (!Number.isFinite(lastPrice) || lastPrice <= 0) continue;
        this.liveTickers.set(item.symbol, {
          ...existing,
          lastPrice,
          priceChangePercent: Number(item.priceChangePercent) || existing.priceChangePercent,
          quoteVolume: Number(item.quoteVolume) || existing.quoteVolume,
          volume: Number(item.volume) || existing.volume,
          highPrice: Number(item.highPrice) || existing.highPrice,
          lowPrice: Number(item.lowPrice) || existing.lowPrice,
          updatedAt: now,
        });
        updated = true;
      }
      if (books) {
        this.bookTickerCache = {
          value: books,
          expiresAt: now + 10_000,
        };
      }
      if (updated) {
        this.lastTickerUpdateAt = now;
        this.emitTickerPulse();
      }
    } finally {
      this.restFallbackBusy = false;
    }
  }

  private connectWs(): void {
    const url = WS_ENDPOINTS[this.wsEndpointIndex % WS_ENDPOINTS.length];
    try {
      const ws = new WebSocket(url, { handshakeTimeout: 8000 });
      this.ws = ws;

      ws.on('open', () => {
        this.wsConnected = true;
      });

      ws.on('message', (data) => {
        try {
          const parsed = JSON.parse(data.toString()) as Array<{
            s: string;
            c: string;
            o: string;
            h: string;
            l: string;
            v: string;
            q: string;
          }>;
          if (!Array.isArray(parsed)) return;
          const now = Date.now();
          for (const item of parsed) {
            const existing = this.liveTickers.get(item.s);
            if (!existing) continue;
            const lastPrice = Number(item.c);
            const openPrice = Number(item.o);
            const pct =
              openPrice > 0
                ? ((lastPrice - openPrice) / openPrice) * 100
                : existing.priceChangePercent;
            this.liveTickers.set(item.s, {
              ...existing,
              lastPrice,
              priceChangePercent: pct,
              quoteVolume: Number(item.q) || existing.quoteVolume,
              volume: Number(item.v) || existing.volume,
              highPrice: Number(item.h) || existing.highPrice,
              lowPrice: Number(item.l) || existing.lowPrice,
              updatedAt: now,
            });
          }
          this.lastTickerUpdateAt = now;
          this.emitTickerPulse();
        } catch {
          // Ignore malformed WS frame
        }
      });

      ws.on('error', () => {
        this.wsConnected = false;
      });

      ws.on('close', () => {
        this.wsConnected = false;
        this.ws = null;
        this.wsEndpointIndex++;
        this.wsReconnectTimer = setTimeout(() => this.connectWs(), 10_000);
      });
    } catch {
      this.wsConnected = false;
      this.ws = null;
      this.wsEndpointIndex++;
      this.wsReconnectTimer = setTimeout(() => this.connectWs(), 12_000);
    }
  }

  private reconnectPriorityWs(streamKey: string): void {
    this.priorityStreamKey = streamKey;
    if (this.priorityWsReconnectTimer) {
      clearTimeout(this.priorityWsReconnectTimer);
      this.priorityWsReconnectTimer = null;
    }
    if (this.priorityWs) {
      this.priorityWs.removeAllListeners();
      this.priorityWs.terminate();
      this.priorityWs = null;
    }
    if (this.prioritySymbols.length === 0) return;

    const streams = this.prioritySymbols
      .flatMap((s) => {
        const lower = s.toLowerCase();
        return [`${lower}@aggTrade`, `${lower}@bookTicker`];
      })
      .join('/');
    const baseHosts = [
      'wss://stream.binance.com:9443/stream?streams=',
      'wss://data-stream.binance.vision/stream?streams=',
    ];
    const url = `${baseHosts[this.priorityWsEndpointIndex % baseHosts.length]}${streams}`;

    try {
      const pws = new WebSocket(url, { handshakeTimeout: 8000 });
      this.priorityWs = pws;

      pws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as {
            stream?: string;
            data?: Record<string, unknown>;
          };
          const d = msg?.data;
          if (!d || typeof d.s !== 'string') return;
          const symbol = d.s.toUpperCase();
          const now = Date.now();

          if (d.e === 'aggTrade' && d.p !== undefined) {
            const lastPrice = Number(d.p);
            if (!Number.isFinite(lastPrice) || lastPrice <= 0) return;
            const existing = this.liveTickers.get(symbol);
            if (existing) {
              this.liveTickers.set(symbol, {
                ...existing,
                lastPrice,
                updatedAt: now,
              });
              this.lastTickerUpdateAt = now;
              this.emitTickerPulse();
            }
          } else if (d.b !== undefined && d.a !== undefined) {
            const bestBid = Number(d.b);
            const bestAsk = Number(d.a);
            const bidQty = Number(d.B) || 0;
            const askQty = Number(d.A) || 0;
            if (Number.isFinite(bestBid) && bestBid > 0 && Number.isFinite(bestAsk) && bestAsk > 0) {
              const spreadPct = ((bestAsk - bestBid) / bestBid) * 100;
              const totalQty = bidQty + askQty;
              const orderbookBuyPct = totalQty > 0 ? (bidQty / totalQty) * 100 : 50;
              const currentMap = this.bookTickerCache?.value ?? new Map<string, BookTickerSnapshot>();
              currentMap.set(symbol, {
                symbol,
                bestBid,
                bidQty,
                bestAsk,
                askQty,
                spreadPct,
                orderbookBuyPct,
              });
              this.bookTickerCache = {
                value: currentMap,
                expiresAt: now + 15_000,
              };
            }
          }
        } catch {
          // Ignore malformed priority WS message
        }
      });

      pws.on('error', () => {
        // Handled by close reconnect
      });

      pws.on('close', () => {
        if (this.priorityWs !== pws) return;
        this.priorityWs = null;
        this.priorityWsEndpointIndex++;
        if (this.priorityStreamKey) {
          this.priorityWsReconnectTimer = setTimeout(
            () => this.reconnectPriorityWs(this.priorityStreamKey),
            8_000
          );
        }
      });
    } catch {
      this.priorityWs = null;
      this.priorityWsEndpointIndex++;
      this.priorityWsReconnectTimer = setTimeout(
        () => this.reconnectPriorityWs(this.priorityStreamKey),
        10_000
      );
    }
  }

  private async fetchWithFailover<T>(apiPath: string): Promise<T> {
    let lastErr: Error | null = null;

    // Prioritize configured BINANCE_BASE_URL or currently working endpoint first
    const endpoints = getRestEndpoints();
    const ordered = [
      ...(endpoints.includes(this.activeEndpoint) ? [this.activeEndpoint] : []),
      ...endpoints.filter((e) => e !== this.activeEndpoint),
    ];

    for (const base of ordered) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 12_000);
          const reqStarted = Date.now();
          const res = await fetch(`${base}${apiPath}`, {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          });
          clearTimeout(timer);
          this.lastDataLatencyMs = Date.now() - reqStarted;

          const weightHeader = res.headers.get('x-mbx-used-weight-1m');
          if (weightHeader) {
            const w = Number(weightHeader);
            if (Number.isFinite(w)) this.rateLimitUsedWeight = w;
          }

          if (res.status === 429 || res.status === 418) {
            const retryAfter = Number(res.headers.get('retry-after') || 2);
            await sleep(Math.min(5000, retryAfter * 1000));
            lastErr = new Error(`Binance rate limit (${res.status})`);
            continue;
          }

          if (!res.ok) {
            lastErr = new Error(`Binance HTTP ${res.status} (${base})`);
            // 451 geo-restriction -> jump to next mirror immediately
            if (res.status === 451 || res.status === 403) break;
            await sleep(400 * (attempt + 1));
            continue;
          }

          const json = (await res.json()) as T;
          this.activeEndpoint = base;
          this.restConnected = true;
          this.lastApiError = null;
          return json;
        } catch (err) {
          lastErr =
            err instanceof Error ? err : new Error('Network error fetching Binance');
          await sleep(350 * (attempt + 1));
        }
      }
    }

    this.restConnected = false;
    this.lastApiError = lastErr?.message || 'Binance API unavailable';
    throw new Error(this.lastApiError);
  }

  async getUsdtSpotSymbols(
    excludedAssets: string[]
  ): Promise<Map<string, ExchangeSymbolMeta>> {
    const now = Date.now();
    if (!this.exchangeCache || this.exchangeCache.expiresAt < now) {
      const info = await this.fetchWithFailover<{
        symbols: RawExchangeSymbol[];
      }>('/api/v3/exchangeInfo?permissions=SPOT');

      const map = new Map<string, ExchangeSymbolMeta>();
      for (const s of info.symbols) {
        if (
          s.status === 'TRADING' &&
          s.isSpotTradingAllowed &&
          s.quoteAsset === 'USDT' &&
          !/(UP|DOWN|BULL|BEAR)USDT$/.test(s.symbol)
        ) {
          map.set(s.symbol, {
            symbol: s.symbol,
            baseAsset: s.baseAsset,
            quoteAsset: s.quoteAsset,
          });
        }
      }
      this.exchangeCache = {
        value: map,
        expiresAt: now + 10 * 60_000,
      };
    }

    const excludedSet = new Set(excludedAssets.map((a) => a.toUpperCase()));
    const filtered = new Map<string, ExchangeSymbolMeta>();
    for (const [sym, meta] of this.exchangeCache.value.entries()) {
      if (!excludedSet.has(meta.baseAsset.toUpperCase())) {
        filtered.set(sym, meta);
      }
    }
    return filtered;
  }

  async loadUniverseTickers(
    excludedAssets: string[],
    minQuoteVolume = 0
  ): Promise<BinanceTicker24h[]> {
    const [symbolMap, tickers] = await Promise.all([
      this.getUsdtSpotSymbols(excludedAssets),
      this.fetchWithFailover<RawTicker24h[]>('/api/v3/ticker/24hr'),
    ]);

    const now = Date.now();
    const out: BinanceTicker24h[] = [];

    for (const t of tickers) {
      const meta = symbolMap.get(t.symbol);
      if (!meta) continue;
      const quoteVolume = Number(t.quoteVolume);
      const lastPrice = Number(t.lastPrice);
      if (!Number.isFinite(quoteVolume) || !Number.isFinite(lastPrice) || lastPrice <= 0) {
        continue;
      }
      if (quoteVolume < minQuoteVolume) continue;

      const row: BinanceTicker24h = {
        symbol: t.symbol,
        baseAsset: meta.baseAsset,
        quoteAsset: meta.quoteAsset,
        lastPrice,
        priceChangePercent: Number(t.priceChangePercent) || 0,
        quoteVolume,
        volume: Number(t.volume) || 0,
        highPrice: Number(t.highPrice) || lastPrice,
        lowPrice: Number(t.lowPrice) || lastPrice,
        updatedAt: now,
      };
      this.liveTickers.set(t.symbol, row);
      out.push(row);
    }

    this.lastTickerUpdateAt = now;
    out.sort((a, b) => b.quoteVolume - a.quoteVolume);
    return out;
  }

  getLiveTickersSnapshot(): BinanceTicker24h[] {
    return Array.from(this.liveTickers.values());
  }

  getCachedBookTickers(): Map<string, BookTickerSnapshot> | null {
    return this.bookTickerCache ? this.bookTickerCache.value : null;
  }

  async loadBookTickers(): Promise<Map<string, BookTickerSnapshot>> {
    const now = Date.now();
    if (this.bookTickerCache && this.bookTickerCache.expiresAt > now) {
      return this.bookTickerCache.value;
    }

    const raw = await this.fetchWithFailover<
      Array<{
        symbol: string;
        bidPrice: string;
        bidQty: string;
        askPrice: string;
        askQty: string;
      }>
    >('/api/v3/ticker/bookTicker');

    const map = new Map<string, BookTickerSnapshot>();
    for (const item of raw) {
      if (!item.symbol.endsWith('USDT')) continue;
      const bestBid = Number(item.bidPrice);
      const bestAsk = Number(item.askPrice);
      const bidQty = Number(item.bidQty) || 0;
      const askQty = Number(item.askQty) || 0;
      if (!Number.isFinite(bestBid) || !Number.isFinite(bestAsk) || bestBid <= 0) {
        continue;
      }
      const spreadPct = ((bestAsk - bestBid) / bestBid) * 100;
      const totalQty = bidQty + askQty;
      const orderbookBuyPct = totalQty > 0 ? (bidQty / totalQty) * 100 : 50;
      map.set(item.symbol, {
        symbol: item.symbol,
        bestBid,
        bidQty,
        bestAsk,
        askQty,
        spreadPct,
        orderbookBuyPct,
      });
    }

    this.bookTickerCache = {
      value: map,
      expiresAt: now + 10_000,
    };
    return map;
  }

  async getAllUsdtSymbolNames(): Promise<string[]> {
    const map = await this.getUsdtSpotSymbols([]);
    return Array.from(map.keys()).sort();
  }

  async loadSingleSymbolSnapshot(symbol: string): Promise<{
    ticker: BinanceTicker24h;
    book?: BookTickerSnapshot;
  }> {
    const upper = symbol.trim().toUpperCase();
    const symbolMap = await this.getUsdtSpotSymbols([]);
    const meta = symbolMap.get(upper);
    const baseAsset = meta?.baseAsset || upper.replace(/USDT$/, '');
    const quoteAsset = meta?.quoteAsset || 'USDT';

    const [rawTicker, rawBook] = await Promise.all([
      this.fetchWithFailover<RawTicker24h>(
        `/api/v3/ticker/24hr?symbol=${encodeURIComponent(upper)}`
      ),
      this.fetchWithFailover<{
        symbol: string;
        bidPrice: string;
        bidQty: string;
        askPrice: string;
        askQty: string;
      }>(`/api/v3/ticker/bookTicker?symbol=${encodeURIComponent(upper)}`).catch(
        () => null
      ),
    ]);

    const lastPrice = Number(rawTicker.lastPrice);
    if (!Number.isFinite(lastPrice) || lastPrice <= 0) {
      throw new Error(`Symbol ${upper} returned invalid spot price from Binance`);
    }

    const ticker: BinanceTicker24h = {
      symbol: upper,
      baseAsset,
      quoteAsset,
      lastPrice,
      priceChangePercent: Number(rawTicker.priceChangePercent) || 0,
      quoteVolume: Number(rawTicker.quoteVolume) || 0,
      volume: Number(rawTicker.volume) || 0,
      highPrice: Number(rawTicker.highPrice) || lastPrice,
      lowPrice: Number(rawTicker.lowPrice) || lastPrice,
      updatedAt: Date.now(),
    };
    this.liveTickers.set(upper, ticker);

    let book: BookTickerSnapshot | undefined;
    if (rawBook) {
      const bestBid = Number(rawBook.bidPrice);
      const bestAsk = Number(rawBook.askPrice);
      const bidQty = Number(rawBook.bidQty) || 0;
      const askQty = Number(rawBook.askQty) || 0;
      if (Number.isFinite(bestBid) && bestBid > 0 && Number.isFinite(bestAsk)) {
        const totalQty = bidQty + askQty;
        book = {
          symbol: upper,
          bestBid,
          bidQty,
          bestAsk,
          askQty,
          spreadPct: ((bestAsk - bestBid) / bestBid) * 100,
          orderbookBuyPct: totalQty > 0 ? (bidQty / totalQty) * 100 : 50,
        };
      }
    }

    return { ticker, book };
  }

  /**
   * Fetches OHLCV Klines and STRICTLY excludes the open (unclosed) current candle
   * so final technical signals never rely on incomplete intrabar data.
   */
  async getClosedKlines(
    symbol: string,
    interval: Timeframe,
    limit = 230
  ): Promise<Candle[]> {
    const safeLimit = Math.min(1000, Math.max(60, limit + 1));
    const key = `${symbol}:${interval}:${safeLimit}`;
    const now = Date.now();
    const cached = this.klineCache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }

    const raw = await this.fetchWithFailover<Array<Array<string | number>>>(
      `/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${safeLimit}`
    );

    if (!Array.isArray(raw) || raw.length < 2) {
      return [];
    }

    // Drop the last candle if its closeTime is still in the future (or unconditionally drop the latest active candle)
    const closedOnly = raw
      .filter((k) => Number(k[6]) <= now)
      .map((k) => ({
        openTime: Number(k[0]),
        o: Number(k[1]),
        h: Number(k[2]),
        l: Number(k[3]),
        c: Number(k[4]),
        v: Number(k[5]),
        closeTime: Number(k[6]),
        quoteVol: Number(k[7]),
        tradesCount: Number(k[8]) || 0,
        takerBuyVol: Number(k[9]) || 0,
      }));

    // Always ensure at least the latest live candle was excluded if filter kept it due to clock drift
    const finalClosed =
      closedOnly.length === raw.length ? closedOnly.slice(0, -1) : closedOnly;

    this.klineCache.set(key, {
      value: finalClosed,
      expiresAt: now + (TF_TTL_MS[interval] ?? 60_000),
    });

    return finalClosed;
  }

  async getOrderBookDepth(
    symbol: string,
    limit = 100
  ): Promise<{ bids: Array<[number, number]>; asks: Array<[number, number]> }> {
    const upper = symbol.trim().toUpperCase();
    const safeLimit = [20, 50, 100, 500].includes(limit) ? limit : 100;
    const key = `${upper}:${safeLimit}`;
    const now = Date.now();
    const cached = this.depthCache.get(key);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }

    const raw = await this.fetchWithFailover<{
      bids?: Array<[string, string]>;
      asks?: Array<[string, string]>;
    }>(`/api/v3/depth?symbol=${encodeURIComponent(upper)}&limit=${safeLimit}`);

    const parseSide = (rows?: Array<[string, string]>): Array<[number, number]> =>
      Array.isArray(rows)
        ? rows
            .map(([p, q]) => [Number(p), Number(q)] as [number, number])
            .filter(([p, q]) => Number.isFinite(p) && Number.isFinite(q) && p > 0 && q > 0)
        : [];

    const value = {
      bids: parseSide(raw?.bids),
      asks: parseSide(raw?.asks),
    };

    this.depthCache.set(key, {
      value,
      expiresAt: now + 8_000,
    });
    return value;
  }

  isDataFresh(maxAgeMs = 180_000, now = Date.now()): boolean {
    if (!this.lastTickerUpdateAt) return false;
    return now - this.lastTickerUpdateAt <= maxAgeMs;
  }

  getDataFreshnessInfo(maxAgeMs = 180_000, now = Date.now()): {
    dataLatencyMs: number | null;
    dataFresh: boolean;
    staleWarning: string | null;
  } {
    const ageMs = this.lastTickerUpdateAt ? now - this.lastTickerUpdateAt : null;
    const dataFresh = ageMs !== null && ageMs <= maxAgeMs;
    const staleWarning =
      ageMs === null
        ? 'No ticker updates received yet'
        : !dataFresh
          ? `Market feed stale (${Math.round(ageMs / 1000)}s since last update)`
          : null;
    return {
      dataLatencyMs: this.lastDataLatencyMs,
      dataFresh,
      staleWarning,
    };
  }

  async fetchDepthSafe(
    symbol: string,
    limit = 50
  ): Promise<{ bids: Array<[number, number]>; asks: Array<[number, number]> } | null> {
    if (this.rateLimitUsedWeight !== null && this.rateLimitUsedWeight >= 850) {
      return null;
    }
    try {
      return await this.getOrderBookDepth(symbol, limit);
    } catch {
      return null;
    }
  }

  getConnectionInfo() {
    const freshness = this.getDataFreshnessInfo();
    return {
      binanceRestConnected: this.restConnected,
      binanceEndpoint: this.activeEndpoint,
      binanceWsConnected: this.wsConnected,
      wsMode: this.wsConnected
        ? ('websocket' as const)
        : this.restConnected
          ? ('rest_fallback' as const)
          : ('disconnected' as const),
      lastTickerUpdateAt: this.lastTickerUpdateAt,
      dataLatencyMs: freshness.dataLatencyMs,
      dataFresh: freshness.dataFresh,
      staleWarning: freshness.staleWarning,
      rateLimitUsedWeight: this.rateLimitUsedWeight,
      lastApiError: this.lastApiError,
    };
  }
}

export const binanceService = new BinanceService();
