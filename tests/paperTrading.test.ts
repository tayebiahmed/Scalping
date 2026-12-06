import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closePaperPositionManually,
  computePaperPortfolioStats,
  computeTrailingStopRatchet,
  createInitialPaperPortfolio,
  evaluatePaperPortfolioTick,
  openPaperPosition,
} from '../src/engine/paperTrading.ts';
import {
  binanceSpotTrader,
  floorToStep,
  generateClientOrderId,
  roundToTickSize,
} from '../server/binanceSpotTrader.ts';
import { storage } from '../server/storage.ts';

describe('paper trading safety validation', () => {
  it('rejects incomplete or invalid price levels instead of inventing replacements', () => {
    const portfolio = createInitialPaperPortfolio();
    const result = openPaperPosition(portfolio, {
      symbol: 'BTCUSDT',
      timeframe: '1h',
      stageAtEntry: 'confirmed',
      scoreAtEntry: 85,
      entryPrice: 100,
      stopLoss: 0,
      tp1: 103,
      tp2: 0,
      tp3: 110,
    });

    expect(result.ok).toBe(false);
    expect(result.reason).toContain('valid entry');
    expect(result.portfolio).toEqual(portfolio);
  });

  it('opens a virtual position only when stop-loss and all targets are valid', () => {
    const portfolio = createInitialPaperPortfolio();
    const result = openPaperPosition(portfolio, {
      symbol: 'BTCUSDT',
      timeframe: '1h',
      stageAtEntry: 'confirmed',
      scoreAtEntry: 85,
      entryPrice: 100,
      stopLoss: 96,
      tp1: 103,
      tp2: 106,
      tp3: 110,
      nowMs: 1_710_000_000_000,
    });

    expect(result.ok).toBe(true);
    expect(result.position?.stopLoss).toBe(96);
    expect(result.position?.tp1).toBe(103);
    expect(result.position?.tp2).toBe(106);
    expect(result.position?.tp3).toBe(110);
  });

  it('rejects a stop-loss at or above entry and targets that are not ascending', () => {
    const portfolio = createInitialPaperPortfolio();
    const result = openPaperPosition(portfolio, {
      symbol: 'ETHUSDT',
      timeframe: '15m',
      stageAtEntry: 'confirmed',
      scoreAtEntry: 72,
      entryPrice: 100,
      stopLoss: 101,
      tp1: 105,
      tp2: 104,
      tp3: 110,
    });

    expect(result.ok).toBe(false);
  });
});


describe('paper simulator sizing and conservative stop execution', () => {
  const openInput = {
    symbol: 'BTCUSDT',
    timeframe: '3m' as const,
    stageAtEntry: 'AUTO:scalping',
    scoreAtEntry: 88,
    entryPrice: 100,
    stopLoss: 96,
    tp1: 103,
    tp2: 106,
    tp3: 110,
    nowMs: 1_710_000_000_000,
  };

  it('uses the configured entry amount when auto simulation is enabled', () => {
    const portfolio = createInitialPaperPortfolio({
      startingBalanceUsd: 1000,
      positionSizeUsd: 250,
      autoTradingEnabled: true,
    });
    const result = openPaperPosition(portfolio, openInput);
    expect(result.ok).toBe(true);
    expect(result.position?.initialNotionalUsd).toBe(250);
  });

  it('fills a stop below its trigger when the market gaps through it', () => {
    const opened = openPaperPosition(createInitialPaperPortfolio(), openInput);
    expect(opened.ok).toBe(true);
    const position = opened.position!;
    const tick = evaluatePaperPortfolioTick(
      opened.portfolio,
      new Map([[position.symbol, 90]]),
      openInput.nowMs + 60_000,
    );
    const closed = tick.portfolio.positions.find((item) => item.id === position.id);
    expect(closed?.status).toBe('closed_sl');
    expect(closed?.currentPrice).toBe(90);
    expect(closed?.netPnlUsd).toBeCloseTo(-10.28, 2);
  });

  it('never virtually closes a live_binance position without a real Spot MARKET SELL', () => {
    const basePortfolio = createInitialPaperPortfolio({ executionMode: 'live_binance' });
    const portfolioWithLive = {
      ...basePortfolio,
      positions: [
        {
          id: 'live-BTCUSDT-1710000000000',
          symbol: 'BTCUSDT',
          baseAsset: 'BTC',
          timeframe: '5m' as const,
          stageAtEntry: 'LIVE:SMART',
          scoreAtEntry: 90,
          entryPrice: 100,
          initialQty: 1,
          remainingQty: 1,
          initialNotionalUsd: 100,
          stopLoss: 96,
          currentStopLoss: 96,
          tp1: 103,
          tp2: 106,
          tp3: 110,
          tp1Hit: false,
          tp2Hit: false,
          tp3Hit: false,
          currentPrice: 100,
          realizedPnlUsd: -0.1,
          unrealizedPnlUsd: 0,
          netPnlUsd: -0.1,
          netPnlPct: -0.1,
          feesPaidUsd: 0.1,
          status: 'open' as const,
          executionMode: 'live_binance' as const,
          orderType: 'MARKET' as const,
          binanceOrderId: '99887766',
          openedAt: 1_710_000_000_000,
          updatedAt: 1_710_000_000_000,
        },
      ],
    };

    const tick = evaluatePaperPortfolioTick(
      portfolioWithLive,
      new Map([['BTCUSDT', 90]]),
      1_710_000_060_000,
    );
    const livePos = tick.portfolio.positions[0];
    expect(livePos.status).toBe('open');
    expect(livePos.currentPrice).toBe(90);
    expect(livePos.unrealizedPnlUsd).toBe(-10);
    expect(tick.changed).toBe(true);
  });
});

describe('binance spot market trader safety', () => {
  const origKey = process.env.BINANCE_API_KEY;
  const origSecret = process.env.BINANCE_API_SECRET;
  const origTestnet = process.env.BINANCE_USE_TESTNET;

  afterEach(() => {
    vi.restoreAllMocks();
    if (origKey === undefined) delete process.env.BINANCE_API_KEY;
    else process.env.BINANCE_API_KEY = origKey;
    if (origSecret === undefined) delete process.env.BINANCE_API_SECRET;
    else process.env.BINANCE_API_SECRET = origSecret;
    if (origTestnet === undefined) delete process.env.BINANCE_USE_TESTNET;
    else process.env.BINANCE_USE_TESTNET = origTestnet;
  });

  it('floors sell quantities strictly to exchange LOT_SIZE stepSize', () => {
    expect(floorToStep(1.23456789, '0.00100000')).toBe('1.234');
    expect(floorToStep(19.9999, '1.00000000')).toBe('19');
    expect(floorToStep(0.00499, '0.00100000')).toBe('0.004');
    expect(floorToStep(-5, '0.00100000')).toBe('0');
  });

  it('rejects leveraged tokens and missing credentials safely', async () => {
    vi.spyOn(storage, 'getBinanceCredentials').mockReturnValue(undefined);
    delete process.env.BINANCE_API_KEY;
    delete process.env.BINANCE_API_SECRET;

    const badSym = await binanceSpotTrader.placeSpotMarketBuy('BTCUPUSDT', 100);
    expect(badSym.ok).toBe(false);
    expect(badSym.error).toContain('Invalid Spot USDT symbol');

    const status = await binanceSpotTrader.getStatus(true);
    expect(status.configured).toBe(false);
    expect(status.canTrade).toBe(false);
  });

  it('verifies order fill via GET /api/v3/order when initial buy response is pending and rejects insufficient USDT', async () => {
    vi.spyOn(storage, 'getBinanceCredentials').mockReturnValue(undefined);
    process.env.BINANCE_API_KEY = 'test_api_key_value_123456';
    process.env.BINANCE_API_SECRET = 'test_api_secret_value_123456';
    process.env.BINANCE_USE_TESTNET = 'true';

    let freeUsdt = '25.00';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v3/exchangeInfo')) {
        return new Response(
          JSON.stringify({
            symbols: [
              {
                symbol: 'SOLUSDT',
                filters: [
                  { filterType: 'LOT_SIZE', stepSize: '0.01000000', minQty: '0.01' },
                  { filterType: 'NOTIONAL', minNotional: '5' },
                ],
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/v3/account')) {
        return new Response(
          JSON.stringify({
            canTrade: true,
            balances: [
              { asset: 'USDT', free: freeUsdt },
              { asset: 'SOL', free: '0.00' },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/v3/order') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            orderId: 55443322,
            symbol: 'SOLUSDT',
            status: 'NEW',
            executedQty: '0',
            cummulativeQuoteQty: '0',
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/v3/order') && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            orderId: 55443322,
            status: 'FILLED',
            executedQty: '0.50000000',
            cummulativeQuoteQty: '100.00',
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ msg: 'Not mocked' }), { status: 404 });
    });

    const lowBal = await binanceSpotTrader.placeSpotMarketBuy('SOLUSDT', 100);
    expect(lowBal.ok).toBe(false);
    expect(lowBal.error).toContain('Insufficient free USDT balance');

    freeUsdt = '500.00';
    const buyRes = await binanceSpotTrader.placeSpotMarketBuy('SOLUSDT', 100);
    expect(buyRes.ok).toBe(true);
    expect(buyRes.status).toBe('FILLED');
    expect(buyRes.orderId).toBe('55443322');
    expect(buyRes.executedQty).toBe(0.5);
    expect(buyRes.avgPrice).toBe(200);

    const zeroSell = await binanceSpotTrader.placeSpotMarketSell('SOLUSDT', 'SOL', 0.5);
    expect(zeroSell.ok).toBe(false);
    expect(zeroSell.error).toContain('No free SOL balance available');
  });

  it('stores and validates custom credentials via testAndSetCredentials and supports clearing them', async () => {
    const globalFetch = global.fetch;
    let savedCustom: { apiKey: string; apiSecret: string; testnet: boolean } | undefined;
    vi.spyOn(storage, 'getBinanceCredentials').mockImplementation(() => savedCustom);
    vi.spyOn(storage, 'setBinanceCredentials').mockImplementation((creds) => {
      savedCustom = creds
        ? { apiKey: creds.apiKey, apiSecret: creds.apiSecret, testnet: Boolean(creds.testnet) }
        : undefined;
    });
    try {
      global.fetch = vi.fn().mockImplementation(async (url: any) => {
        const u = String(url);
        if (u.includes('/api/v3/account')) {
          return new Response(
            JSON.stringify({
              canTrade: true,
              balances: [{ asset: 'USDT', free: '1250.00', locked: '0.00' }],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ msg: 'Not mocked' }), { status: 404 });
      });

      const res = await binanceSpotTrader.testAndSetCredentials({
        apiKey: 'TEST_CUSTOM_KEY_ABCDEF1234567890',
        apiSecret: 'TEST_SECRET_1234567890',
        testnet: false,
      });
      expect(res.ok).toBe(true);
      expect(res.status?.configured).toBe(true);
      expect(res.status?.source).toBe('custom');
      expect(res.status?.maskedKey).toBe('****7890');
      expect(res.status?.usdtFreeBalance).toBe(1250);

      binanceSpotTrader.clearCredentials();
      const afterClear = await binanceSpotTrader.getStatus(true);
      expect(afterClear.source).not.toBe('custom');
    } finally {
      global.fetch = globalFetch;
      binanceSpotTrader.clearCredentials();
    }
  });
});

describe('per-strategy net breakdown and 200-trade validation tracking', () => {
  it('computes per-strategy win rate, profit factor, and net PnL after fees and retains 210 closed trades', () => {
    let portfolio = createInitialPaperPortfolio({
      startingBalanceUsd: 10000,
      positionSizeUsd: 100,
      feePct: 0.1,
      maxOpenPositions: 10,
    });

    // Open and close 2 breakout wins (+5%) and 1 momentum loss (-4%)
    const trades = [
      { symbol: 'SOLUSDT', stage: 'AUTO:BREAKOUT 15m', exitPrice: 105 },
      { symbol: 'ETHUSDT', stage: 'AUTO:BREAKOUT 15m', exitPrice: 106 },
      { symbol: 'DOGEUSDT', stage: 'AUTO:MOMENTUM 1h', exitPrice: 96 },
    ];

    let ts = 1_710_000_000_000;
    for (const t of trades) {
      ts += 10_000;
      const opened = openPaperPosition(portfolio, {
        symbol: t.symbol,
        timeframe: '15m',
        stageAtEntry: t.stage,
        scoreAtEntry: 85,
        entryPrice: 100,
        stopLoss: 95,
        tp1: 104,
        tp2: 107,
        tp3: 110,
        nowMs: ts,
      });
      expect(opened.ok).toBe(true);
      const closed = closePaperPositionManually(opened.portfolio, opened.position!.id, t.exitPrice, ts + 5000);
      expect(closed.ok).toBe(true);
      portfolio = closed.portfolio;
    }

    const stats = computePaperPortfolioStats(portfolio);
    expect(stats.validationProgress?.targetTradesCount).toBe(200);
    expect(stats.validationProgress?.targetWinRatePct).toBe(60);
    expect(stats.validationProgress?.targetProfitFactor).toBe(1.5);
    expect(stats.validationProgress?.closedTradesCount).toBe(3);
    expect(stats.validationProgress?.sampleReady).toBe(false);
    expect(stats.validationProgress?.winRateTargetMet).toBe(true); // 2/3 = 66.7% >= 60%

    const breakoutStats = stats.strategyBreakdown?.find((s) => s.strategyKey === 'breakout');
    const momentumStats = stats.strategyBreakdown?.find((s) => s.strategyKey === 'momentum');
    expect(breakoutStats?.tradesCount).toBe(2);
    expect(breakoutStats?.winsCount).toBe(2);
    expect(breakoutStats?.winRatePct).toBe(100);
    expect(breakoutStats?.meetsTargets).toBe(true);
    expect(momentumStats?.tradesCount).toBe(1);
    expect(momentumStats?.lossesCount).toBe(1);
    expect(momentumStats?.netPnlUsd).toBeLessThan(0);

    // Ensure portfolio retains >= 200 closed trades without premature truncation
    for (let i = 0; i < 207; i++) {
      ts += 2_000;
      const sym = `PAIR${i}USDT`;
      const opened = openPaperPosition(portfolio, {
        symbol: sym,
        timeframe: '5m',
        stageAtEntry: 'AUTO:SCALPING 5m',
        scoreAtEntry: 86,
        entryPrice: 100,
        stopLoss: 96,
        tp1: 103,
        tp2: 106,
        tp3: 110,
        nowMs: ts,
      });
      if (!opened.ok || !opened.position) break;
      const closed = closePaperPositionManually(opened.portfolio, opened.position.id, 102, ts + 1000);
      portfolio = closed.portfolio;
    }

    const fullStats = computePaperPortfolioStats(portfolio);
    expect(fullStats.closedTradesCount).toBe(210);
    expect(fullStats.validationProgress?.sampleReady).toBe(true);
  });
});

describe('trailing stop and breakeven ratchet protection', () => {
  it('ratchets currentStopLoss to breakeven at 55% progress and profit trail at 85% for live_binance without closing prematurely', () => {
    const basePortfolio = createInitialPaperPortfolio({
      executionMode: 'live_binance',
      feePct: 0.1,
      trailingStopEnabled: true,
    });
    const portfolioWithLive = {
      ...basePortfolio,
      positions: [
        {
          id: 'live-ETHUSDT-1710000000000',
          symbol: 'ETHUSDT',
          baseAsset: 'ETH',
          timeframe: '15m' as const,
          stageAtEntry: 'LIVE:SMART 15m',
          scoreAtEntry: 88,
          entryPrice: 100,
          initialQty: 1,
          remainingQty: 1,
          initialNotionalUsd: 100,
          stopLoss: 98,
          currentStopLoss: 98,
          tp1: 104,
          tp2: 106,
          tp3: 108,
          tp1Hit: false,
          tp2Hit: false,
          tp3Hit: false,
          currentPrice: 100,
          realizedPnlUsd: -0.1,
          unrealizedPnlUsd: 0,
          netPnlUsd: -0.1,
          netPnlPct: -0.1,
          feesPaidUsd: 0.1,
          status: 'open' as const,
          executionMode: 'live_binance' as const,
          orderType: 'MARKET' as const,
          binanceOrderId: '123456',
          openedAt: 1_710_000_000_000,
          updatedAt: 1_710_000_000_000,
        },
      ],
    };

    // Direct helper check at 60% progress (102.4 on 100 -> 104)
    const r55 = computeTrailingStopRatchet(portfolioWithLive.positions[0], 102.4, 0.1);
    expect(r55.stepped).toBe(true);
    expect(r55.tier).toBe('breakeven');
    expect(r55.nextStopLoss).toBeGreaterThan(100);

    // Tick at 90% progress (103.6 on 100 -> 104) ratchets SL above entry+1.5 to lock gain while keeping live trade open
    const tick = evaluatePaperPortfolioTick(
      portfolioWithLive,
      new Map([['ETHUSDT', 103.6]]),
      1_710_000_030_000
    );
    expect(tick.changed).toBe(true);
    const updatedPos = tick.portfolio.positions[0];
    expect(updatedPos.status).toBe('open');
    expect(updatedPos.currentStopLoss).toBeGreaterThanOrEqual(101.7);
  });

  it('defaults stopLossEnabled to false for Spot and holds through deep drawdowns until target hit', () => {
    const spotPortfolio = createInitialPaperPortfolio({ autoTradingEnabled: true });
    expect(spotPortfolio.config.stopLossEnabled).toBe(false);

    const opened = openPaperPosition(spotPortfolio, {
      symbol: 'SOLUSDT',
      timeframe: '5m',
      stageAtEntry: 'AUTO:SMART 5m',
      scoreAtEntry: 88,
      entryPrice: 100,
      stopLoss: 0,
      tp1: 102,
      tp2: 104,
      tp3: 106,
      nowMs: 1_710_000_000_000,
    });
    expect(opened.ok).toBe(true);
    expect(opened.position?.stopLoss).toBe(0);

    // Drawdown -20% on Spot never triggers stop-loss or trailing ratchet
    const dipped = evaluatePaperPortfolioTick(
      opened.portfolio,
      new Map([['SOLUSDT', 80]]),
      1_710_000_060_000
    );
    const held = dipped.portfolio.positions[0];
    expect(held.status).toBe('open');
    expect(held.currentStopLoss).toBe(0);

    // Recovers to target -> closes 100% profitably
    const recovered = evaluatePaperPortfolioTick(
      dipped.portfolio,
      new Map([['SOLUSDT', 102.2]]),
      1_710_000_120_000
    );
    expect(recovered.portfolio.positions[0].status).toBe('closed_tp3');
  });
});

describe('6-upgrade live Spot execution: tick rounding, Maker Limit Sell, reconciliation, and Trailing TP', () => {
  const origKey = process.env.BINANCE_API_KEY;
  const origSecret = process.env.BINANCE_API_SECRET;
  const origTestnet = process.env.BINANCE_USE_TESTNET;

  afterEach(() => {
    vi.restoreAllMocks();
    if (origKey === undefined) delete process.env.BINANCE_API_KEY;
    else process.env.BINANCE_API_KEY = origKey;
    if (origSecret === undefined) delete process.env.BINANCE_API_SECRET;
    else process.env.BINANCE_API_SECRET = origSecret;
    if (origTestnet === undefined) delete process.env.BINANCE_USE_TESTNET;
    else process.env.BINANCE_USE_TESTNET = origTestnet;
  });

  it('rounds limit prices cleanly to PRICE_FILTER tickSize and generates safe clientOrderIds', () => {
    expect(roundToTickSize(142.3489, '0.01000000')).toBe('142.35');
    expect(roundToTickSize(0.0012349, '0.00001000')).toBe('0.00123');
    const cid = generateClientOrderId('sdz_tp');
    expect(cid.startsWith('sdz_tp_')).toBe(true);
    expect(cid.length).toBeLessThanOrEqual(36);
  });

  it('places GTC LIMIT SELL on Binance with floored LOT_SIZE qty & tick-rounded price, and reconciles FILLED limit exit', async () => {
    vi.spyOn(storage, 'getBinanceCredentials').mockReturnValue(undefined);
    process.env.BINANCE_API_KEY = 'test_api_key_value_123456';
    process.env.BINANCE_API_SECRET = 'test_api_secret_value_123456';
    process.env.BINANCE_USE_TESTNET = 'true';

    let postedLimitParams = '';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v3/exchangeInfo')) {
        return new Response(
          JSON.stringify({
            symbols: [
              {
                symbol: 'SOLUSDT',
                filters: [
                  { filterType: 'LOT_SIZE', stepSize: '0.01000000', minQty: '0.01' },
                  { filterType: 'PRICE_FILTER', tickSize: '0.01000000' },
                  { filterType: 'NOTIONAL', minNotional: '5' },
                ],
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v3/account')) {
        return new Response(
          JSON.stringify({
            canTrade: true,
            balances: [
              { asset: 'USDT', free: '200.00', locked: '0.00' },
              { asset: 'SOL', free: '1.2580', locked: '0.00' },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v3/order') && init?.method === 'POST') {
        postedLimitParams = `${url} ${typeof init?.body === 'string' ? init.body : ''}`;
        return new Response(
          JSON.stringify({
            orderId: 77889900,
            clientOrderId: 'sdz_tp_test1',
            symbol: 'SOLUSDT',
            status: 'NEW',
            price: '152.50',
            origQty: '1.25',
            executedQty: '0',
            cummulativeQuoteQty: '0',
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v3/order') && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            orderId: 77889900,
            status: 'FILLED',
            price: '152.50',
            executedQty: '1.25',
            cummulativeQuoteQty: '190.625',
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v3/myTrades')) {
        return new Response(
          JSON.stringify([
            {
              id: 1,
              orderId: 77889900,
              price: '152.50',
              qty: '1.25',
              quoteQty: '190.625',
              commission: '0.1906',
              commissionAsset: 'USDT',
              time: Date.now(),
              isBuyer: false,
            },
          ]),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ msg: 'Not mocked' }), { status: 404 });
    });

    const limitRes = await binanceSpotTrader.placeSpotLimitSell('SOLUSDT', 'SOL', 1.258, 152.504);
    expect(limitRes.ok).toBe(true);
    expect(limitRes.orderId).toBe('77889900');
    expect(limitRes.limitPrice).toBe(152.5);
    expect(limitRes.quantity).toBe(1.25);
    expect(postedLimitParams).toContain('type=LIMIT');
    expect(postedLimitParams).toContain('timeInForce=GTC');

    const recon = await binanceSpotTrader.reconcileSpotPosition({
      symbol: 'SOLUSDT',
      baseAsset: 'SOL',
      expectedQty: 1.25,
      binanceExitOrderId: '77889900',
      openedAt: Date.now() - 60_000,
    });
    expect(recon.state).toBe('exit_order_filled');
    expect(recon.exitPrice).toBeCloseTo(152.5, 4);
    expect(recon.proceedsUsd).toBeCloseTo(190.625, 3);
    expect(recon.commissionUsd).toBeCloseTo(0.1906, 4);
  });

  it('arms Trailing Take-Profit at TP1, tracks peak price, and exits on pullback from peak', () => {
    const portfolio = createInitialPaperPortfolio({
      autoTradingEnabled: true,
      trailingTakeProfitEnabled: true,
      trailingTakeProfitPullbackPct: 0.5,
      stopLossEnabled: false,
    });
    const opened = openPaperPosition(portfolio, {
      symbol: 'ETHUSDT',
      timeframe: '5m',
      stageAtEntry: 'AUTO:SMART 5m',
      scoreAtEntry: 88,
      entryPrice: 100,
      stopLoss: 0,
      tp1: 102,
      tp2: 104,
      tp3: 106,
      nowMs: 1_710_000_000_000,
    });
    expect(opened.ok).toBe(true);

    // Price reaches 103 (above TP1=102) -> arms trailing TP without closing yet
    const armedTick = evaluatePaperPortfolioTick(
      opened.portfolio,
      new Map([['ETHUSDT', 103]]),
      1_710_000_010_000
    );
    expect(armedTick.portfolio.positions[0].status).toBe('open');
    expect(armedTick.portfolio.positions[0].trailingTpArmed).toBe(true);
    expect(armedTick.portfolio.positions[0].peakProfitPrice).toBe(103);

    // Price surges to 105 -> updates peakProfitPrice
    const peakTick = evaluatePaperPortfolioTick(
      armedTick.portfolio,
      new Map([['ETHUSDT', 105]]),
      1_710_000_020_000
    );
    expect(peakTick.portfolio.positions[0].status).toBe('open');
    expect(peakTick.portfolio.positions[0].peakProfitPrice).toBe(105);

    // Price pulls back 0.6% from 105 -> 104.37 (>= 0.5% pullback) -> locks extended profit cleanly
    const exitTick = evaluatePaperPortfolioTick(
      peakTick.portfolio,
      new Map([['ETHUSDT', 104.37]]),
      1_710_000_030_000
    );
    expect(exitTick.portfolio.positions[0].status).toBe('closed_tp3');
    expect(exitTick.portfolio.positions[0].netPnlUsd).toBeGreaterThan(3.5);
  });

  it('honors dynamic orderSizeUsdOverride when opening paper positions', () => {
    const portfolio = createInitialPaperPortfolio({
      startingBalanceUsd: 1000,
      positionSizeUsd: 100,
      maxSingleOrderUsd: 250,
    });
    const res = openPaperPosition(portfolio, {
      symbol: 'SOLUSDT',
      timeframe: '5m',
      stageAtEntry: 'AUTO:TG_SCALP 5m',
      scoreAtEntry: 92,
      entryPrice: 100,
      stopLoss: 0,
      tp1: 102,
      tp2: 104,
      tp3: 106,
      orderSizeUsdOverride: 125,
      nowMs: 1_710_000_000_000,
    });
    expect(res.ok).toBe(true);
    expect(res.position?.initialNotionalUsd).toBe(125);
    expect(res.portfolio.cashBalanceUsd).toBeCloseTo(874.88, 2);
  });

  it('attempts Maker-First LIMIT BUY at best bid, cancels unfilled remainder, and merges Market fallback fills', async () => {
    vi.spyOn(storage, 'getBinanceCredentials').mockReturnValue(undefined);
    process.env.BINANCE_API_KEY = 'test_api_key_value_123456';
    process.env.BINANCE_API_SECRET = 'test_api_secret_value_123456';
    process.env.BINANCE_USE_TESTNET = 'true';

    let limitPosted = false;
    let cancelled = false;
    let marketPosted = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method || 'GET';
      const bodyStr = typeof init?.body === 'string' ? init.body : '';

      if (url.includes('/api/v3/exchangeInfo')) {
        return new Response(
          JSON.stringify({
            symbols: [
              {
                symbol: 'SOLUSDT',
                filters: [
                  { filterType: 'LOT_SIZE', stepSize: '0.01000000', minQty: '0.01' },
                  { filterType: 'PRICE_FILTER', tickSize: '0.01000000' },
                  { filterType: 'NOTIONAL', minNotional: '5' },
                ],
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v3/account')) {
        return new Response(
          JSON.stringify({
            canTrade: true,
            balances: [
              { asset: 'USDT', free: '400.00', locked: '0.00' },
              { asset: 'SOL', free: '0.00', locked: '0.00' },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v3/depth')) {
        return new Response(
          JSON.stringify({
            bids: [['100.00', '10.0']],
            asks: [['100.05', '10.0']],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v3/order') && method === 'POST') {
        const params = `${url} ${bodyStr}`;
        if (params.includes('type=LIMIT')) {
          limitPosted = true;
          return new Response(
            JSON.stringify({
              orderId: 91001,
              clientOrderId: 'sdz_mb_1',
              symbol: 'SOLUSDT',
              status: 'PARTIALLY_FILLED',
              executedQty: '0.40',
              cummulativeQuoteQty: '40.00',
              fills: [
                { price: '100.00', qty: '0.40', commission: '0.0004', commissionAsset: 'SOL' },
              ],
            }),
            { status: 200 }
          );
        }
        if (params.includes('type=MARKET')) {
          marketPosted = true;
          return new Response(
            JSON.stringify({
              orderId: 91002,
              clientOrderId: 'sdz_mf_1',
              symbol: 'SOLUSDT',
              status: 'FILLED',
              executedQty: '0.599',
              cummulativeQuoteQty: '60.00',
              fills: [
                { price: '100.10', qty: '0.599', commission: '0.0005', commissionAsset: 'SOL' },
              ],
            }),
            { status: 200 }
          );
        }
      }
      if (url.includes('/api/v3/order') && method === 'DELETE') {
        cancelled = true;
        return new Response(
          JSON.stringify({
            orderId: 91001,
            status: 'CANCELED',
            executedQty: '0.40',
            cummulativeQuoteQty: '40.00',
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ msg: 'Not mocked' }), { status: 404 });
    });

    const res = await binanceSpotTrader.placeSpotMakerLimitBuyWithFallback('SOLUSDT', 100, {
      maxWaitMs: 0,
    });
    expect(limitPosted).toBe(true);
    expect(cancelled).toBe(true);
    expect(marketPosted).toBe(true);
    expect(res.ok).toBe(true);
    expect(res.status).toBe('FILLED');
    expect(res.cummulativeQuoteQty).toBeCloseTo(100, 2);
    expect(res.executedQty).toBeGreaterThan(0.99);
    expect(res.commissionUsd).toBeGreaterThan(0);
  });

  it('enforces 45-minute time-stop when TREND_PULLBACK position fails to reach half target, and locks breakeven SL via Profit Ladder', () => {
    const startMs = 1_710_000_000_000;
    const portfolio = createInitialPaperPortfolio({
      autoTradingEnabled: true,
      stopLossEnabled: true,
      ladderEnabled: true,
      feePct: 0.1,
    });
    const opened = openPaperPosition(portfolio, {
      symbol: 'ETHUSDT',
      timeframe: '5m',
      stageAtEntry: 'AUTO:TREND_PULLBACK_5M',
      scoreAtEntry: 90,
      entryPrice: 100,
      stopLoss: 99.4,
      tp1: 101.2,
      tp2: 101.8,
      tp3: 102.4,
      nowMs: startMs,
    });
    expect(opened.ok).toBe(true);
    expect(opened.position?.ladderEnabled).toBe(true);
    expect(opened.position?.timeStopMinutes).toBe(45);

    // Reaching >= 50% of TP1 span (entry ~100.04, halfTarget ~100.62) moves SL >= entry + fees
    const halfStep = evaluatePaperPortfolioTick(
      opened.portfolio,
      new Map([['ETHUSDT', 100.7]]),
      startMs + 20 * 60_000
    );
    expect(halfStep.portfolio.positions[0].currentStopLoss).toBeGreaterThan(100.1);
    expect(halfStep.portfolio.positions[0].status).toBe('open');

    // Separate stagnant Trend Pullback position closes unconditionally after 45m if < halfTarget
    const openedSlow = openPaperPosition(portfolio, {
      symbol: 'BTCUSDT',
      timeframe: '5m',
      stageAtEntry: 'AUTO:TREND_PULLBACK_5M',
      scoreAtEntry: 88,
      entryPrice: 100,
      stopLoss: 99.4,
      tp1: 101.2,
      tp2: 101.8,
      tp3: 102.4,
      nowMs: startMs,
    });
    const stagnant45m = evaluatePaperPortfolioTick(
      openedSlow.portfolio,
      new Map([['BTCUSDT', 100.1]]),
      startMs + 46 * 60_000
    );
    expect(stagnant45m.portfolio.positions[0].status).toBe('closed_manual');
  });

  it('submits Binance Spot OCO Sell combining LIMIT_MAKER TP and STOP_LOSS_LIMIT SL without asset lock conflicts', async () => {
    vi.spyOn(storage, 'getBinanceCredentials').mockReturnValue(undefined);
    process.env.BINANCE_API_KEY = 'test_api_key_value_123456';
    process.env.BINANCE_API_SECRET = 'test_api_secret_value_123456';
    process.env.BINANCE_USE_TESTNET = 'true';

    let ocoPostedBody = '';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method || 'GET';
      if (url.includes('/api/v3/exchangeInfo')) {
        return new Response(
          JSON.stringify({
            symbols: [
              {
                symbol: 'SOLUSDT',
                filters: [
                  { filterType: 'LOT_SIZE', stepSize: '0.01000000', minQty: '0.01' },
                  { filterType: 'PRICE_FILTER', tickSize: '0.01000000' },
                  { filterType: 'NOTIONAL', minNotional: '5' },
                ],
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v3/account')) {
        return new Response(
          JSON.stringify({
            canTrade: true,
            balances: [{ asset: 'SOL', free: '2.00', locked: '0.00' }],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/api/v3/orderList/oco') && method === 'POST') {
        ocoPostedBody = typeof init?.body === 'string' ? init.body : '';
        return new Response(
          JSON.stringify({
            orderListId: 556677,
            listOrderStatus: 'EXECUTING',
            orderReports: [
              { orderId: 111222, type: 'STOP_LOSS_LIMIT' },
              { orderId: 333444, type: 'LIMIT_MAKER' },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ msg: 'Not mocked' }), { status: 404 });
    });

    const oco = await binanceSpotTrader.placeSpotOcoSell('SOLUSDT', 'SOL', 1.5, 102.0, 99.3);
    expect(oco.ok).toBe(true);
    expect(oco.orderListId).toBe('556677');
    expect(oco.slOrderId).toBe('111222');
    expect(oco.tpOrderId).toBe('333444');
    expect(ocoPostedBody).toContain('aboveType=LIMIT_MAKER');
    expect(ocoPostedBody).toContain('belowType=STOP_LOSS_LIMIT');
  });
});
