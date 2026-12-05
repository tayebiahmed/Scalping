import { useEffect, useRef, useState } from 'react';

export interface LiveStreamTickUpdate {
  symbol: string;
  price: number;
  priceChangePercent?: number;
  quoteVolume?: number;
  bestBid?: number;
  bestAsk?: number;
  spreadPct?: number;
  orderbookBuyPct?: number;
  updatedAt: number;
}

const BINANCE_WS_HOSTS = [
  'wss://stream.binance.com:9443/stream?streams=',
  'wss://data-stream.binance.vision/stream?streams=',
];

/**
 * Connects directly from the browser to Binance Spot edge WebSockets
 * (!miniTicker@arr + priority <symbol>@aggTrade & <symbol>@bookTicker)
 * so displayed prices & entry/target proximity match Binance.com in real time (<100ms),
 * batching React state flushes smoothly every ~120ms.
 */
export function useBinanceLiveStream(options: {
  enabled: boolean;
  prioritySymbols: string[];
  onTicksBatch: (ticks: LiveStreamTickUpdate[]) => void;
}) {
  const { enabled, prioritySymbols, onTicksBatch } = options;
  const [directWsConnected, setDirectWsConnected] = useState(false);
  const [lastDirectTickAt, setLastDirectTickAt] = useState<number | null>(null);

  const onTicksRef = useRef(onTicksBatch);
  onTicksRef.current = onTicksBatch;

  const normalizedKey = Array.from(
    new Set(
      ['BTCUSDT', ...prioritySymbols]
        .map((s) => (s || '').trim().toUpperCase())
        .filter((s) => /^[A-Z0-9]{2,20}USDT$/.test(s))
    )
  )
    .slice(0, 12)
    .sort()
    .join(',');

  useEffect(() => {
    if (!enabled || typeof WebSocket === 'undefined') {
      setDirectWsConnected(false);
      return;
    }

    let closed = false;
    let hostIdx = 0;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let flushTimer: number | null = null;
    const pendingTicks = new Map<string, LiveStreamTickUpdate>();

    const flushPending = () => {
      flushTimer = null;
      if (closed || pendingTicks.size === 0) return;
      const batch = Array.from(pendingTicks.values());
      pendingTicks.clear();
      setLastDirectTickAt(Date.now());
      onTicksRef.current(batch);
    };

    const scheduleFlush = () => {
      if (flushTimer !== null || closed) return;
      flushTimer = window.setTimeout(flushPending, 120);
    };

    const priorityList = normalizedKey ? normalizedKey.split(',') : ['BTCUSDT'];
    const streamNames = [
      '!miniTicker@arr',
      ...priorityList.flatMap((s) => {
        const lower = s.toLowerCase();
        return [`${lower}@aggTrade`, `${lower}@bookTicker`];
      }),
    ].join('/');

    const connect = () => {
      if (closed) return;
      const host = BINANCE_WS_HOSTS[hostIdx % BINANCE_WS_HOSTS.length];
      try {
        const socket = new WebSocket(`${host}${streamNames}`);
        ws = socket;

        socket.onopen = () => {
          if (closed) {
            socket.close();
            return;
          }
          setDirectWsConnected(true);
        };

        socket.onmessage = (event) => {
          if (closed) return;
          try {
            const payload = JSON.parse(String(event.data)) as {
              stream?: string;
              data?: unknown;
            };
            const stream = payload?.stream || '';
            const rawData = payload?.data;
            const now = Date.now();

            if (stream === '!miniTicker@arr' && Array.isArray(rawData)) {
              for (const item of rawData as Array<Record<string, unknown>>) {
                const sym = typeof item.s === 'string' ? item.s.toUpperCase() : '';
                if (!sym.endsWith('USDT')) continue;
                const price = Number(item.c);
                if (!Number.isFinite(price) || price <= 0) continue;
                const open = Number(item.o);
                const pct =
                  Number.isFinite(open) && open > 0 ? ((price - open) / open) * 100 : undefined;
                const qVol = Number(item.q);
                const existing = pendingTicks.get(sym);
                pendingTicks.set(sym, {
                  ...existing,
                  symbol: sym,
                  price,
                  priceChangePercent: pct ?? existing?.priceChangePercent,
                  quoteVolume: Number.isFinite(qVol) && qVol > 0 ? qVol : existing?.quoteVolume,
                  updatedAt: now,
                });
              }
              if (pendingTicks.size > 0) scheduleFlush();
              return;
            }

            if (rawData && typeof rawData === 'object' && !Array.isArray(rawData)) {
              const d = rawData as Record<string, unknown>;
              const sym = typeof d.s === 'string' ? d.s.toUpperCase() : '';
              if (!sym) return;

              if (d.e === 'aggTrade' && d.p !== undefined) {
                const price = Number(d.p);
                if (!Number.isFinite(price) || price <= 0) return;
                const existing = pendingTicks.get(sym);
                pendingTicks.set(sym, {
                  ...existing,
                  symbol: sym,
                  price,
                  updatedAt: now,
                });
                scheduleFlush();
              } else if (d.b !== undefined && d.a !== undefined) {
                const bestBid = Number(d.b);
                const bestAsk = Number(d.a);
                const bidQty = Number(d.B) || 0;
                const askQty = Number(d.A) || 0;
                if (Number.isFinite(bestBid) && bestBid > 0 && Number.isFinite(bestAsk) && bestAsk > 0) {
                  const spreadPct = Number((((bestAsk - bestBid) / bestBid) * 100).toFixed(3));
                  const totalQty = bidQty + askQty;
                  const orderbookBuyPct =
                    totalQty > 0 ? Number(((bidQty / totalQty) * 100).toFixed(1)) : undefined;
                  const existing = pendingTicks.get(sym);
                  pendingTicks.set(sym, {
                    ...existing,
                    symbol: sym,
                    price: existing?.price ?? bestBid,
                    bestBid,
                    bestAsk,
                    spreadPct,
                    orderbookBuyPct: orderbookBuyPct ?? existing?.orderbookBuyPct,
                    updatedAt: now,
                  });
                  scheduleFlush();
                }
              }
            }
          } catch {
            // Ignore malformed WS frame
          }
        };

        socket.onerror = () => {
          setDirectWsConnected(false);
        };

        socket.onclose = () => {
          if (ws === socket) ws = null;
          setDirectWsConnected(false);
          if (!closed) {
            hostIdx += 1;
            reconnectTimer = window.setTimeout(connect, 3000);
          }
        };
      } catch {
        setDirectWsConnected(false);
        if (!closed) {
          hostIdx += 1;
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      }
    };

    connect();

    return () => {
      closed = true;
      setDirectWsConnected(false);
      if (flushTimer !== null) window.clearTimeout(flushTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          ws.close();
        } catch {
          // Ignore close errors
        }
        ws = null;
      }
    };
  }, [enabled, normalizedKey]);

  return {
    directWsConnected,
    lastDirectTickAt,
  };
}
