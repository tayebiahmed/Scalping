import type {
  PaperPortfolioConfig,
  PaperPortfolioState,
  PaperPortfolioStats,
  PaperStrategyBreakdownItem,
  PaperTradePosition,
  Timeframe,
} from './types.ts';

// Conservative virtual execution cost, aligned with Strategy Lab assumptions.
export const PAPER_SIMULATED_SLIPPAGE_PCT = 0.05;
const PAPER_SLIPPAGE_RATE = PAPER_SIMULATED_SLIPPAGE_PCT / 100;

export const DEFAULT_PAPER_CONFIG: PaperPortfolioConfig = {
  startingBalanceUsd: 1000,
  positionSizePct: 10,
  positionSizeUsd: 100,
  targetProfitPct: 2,
  stopLossEnabled: false,
  stopLossPct: 1.5,
  autoTradingEnabled: false,
  executionMode: 'paper',
  maxSingleOrderUsd: 250,
  dailyLossLimitUsd: 50,
  dailyProfitTargetUsd: 0,
  maxConsecutiveLosses: 2,
  stagnantExitMinutes: 45,
  makerEntryChaseEnabled: false,
  dynamicSizingEnabled: false,
  prioritizeVerifiedSignals: true,
  enforceTargetProfitForSignals: true,
  earlyMomentumEntryEnabled: true,
  autoStrategyMode: 'smart_confluence',
  minEntryScore: 64,
  feePct: 0.1,
  maxOpenPositions: 1,
  autoEnterPreBreakout: false,
  trailingStopEnabled: false,
  respectBtcGuard: true,
  useAdaptiveTargets: true,
  lossCooldownMinutes: 15,
  pinnedScalpEnabled: false,
  pinnedScalpSymbol: '',
  pinnedScalpProfitPct: 1.2,
  pinnedScalpAutoRotate: true,
  intelligentRotationEnabled: false,
  targetMode: 'technical',
  useMakerLimitExit: true,
  trailingTakeProfitEnabled: false,
  trailingTakeProfitPullbackPct: 0.45,
  smartDcaEnabled: true,
  smartDcaTriggerPct: 5,
  smartDcaMaxAdds: 1,
  preExecOrderbookGuardEnabled: true,
  trendPullbackScalperEnabled: false,
  trendPullbackTargetPct: 1,
  ladderEnabled: true,
};

export function createInitialPaperPortfolio(
  config?: Partial<PaperPortfolioConfig>,
  nowMs = Date.now()
): PaperPortfolioState {
  const mergedConfig: PaperPortfolioConfig = {
    ...DEFAULT_PAPER_CONFIG,
    ...config,
  };
  return {
    config: mergedConfig,
    cashBalanceUsd: mergedConfig.startingBalanceUsd,
    positions: [],
    equityHistory: [{ ts: nowMs, equityUsd: mergedConfig.startingBalanceUsd }],
    updatedAt: nowMs,
    rotationLogs: [],
  };
}

export function normalizePaperPortfolioState(
  raw?: Partial<PaperPortfolioState> | null
): PaperPortfolioState {
  const defaults = createInitialPaperPortfolio();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }
  const mergedConfig: PaperPortfolioConfig = {
    ...DEFAULT_PAPER_CONFIG,
    ...(raw.config || {}),
  };
  return {
    ...defaults,
    ...raw,
    config: mergedConfig,
    cashBalanceUsd:
      typeof raw.cashBalanceUsd === 'number' && Number.isFinite(raw.cashBalanceUsd)
        ? raw.cashBalanceUsd
        : mergedConfig.startingBalanceUsd,
    positions: Array.isArray(raw.positions) ? raw.positions : [],
    equityHistory:
      Array.isArray(raw.equityHistory) && raw.equityHistory.length > 0
        ? raw.equityHistory
        : [{ ts: Date.now(), equityUsd: mergedConfig.startingBalanceUsd }],
    updatedAt:
      typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
        ? raw.updatedAt
        : Date.now(),
    rotationLogs: Array.isArray(raw.rotationLogs) ? raw.rotationLogs : [],
  };
}

export function isPaperPositionOpen(status: PaperTradePosition['status']): boolean {
  return status === 'open' || status === 'tp1_partial' || status === 'tp2_partial';
}

export interface OpenPaperTradeInput {
  symbol: string;
  baseAsset?: string;
  timeframe: Timeframe;
  stageAtEntry: string;
  scoreAtEntry: number;
  entryPrice: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
  orderSizeUsdOverride?: number;
  nowMs?: number;
}

/**
 * Opens a simulated virtual paper position using portfolio sizing & spot fee deduction.
 * Strictly analytical & virtual — never submits live exchange orders.
 */
export function openPaperPosition(
  portfolio: PaperPortfolioState,
  input: OpenPaperTradeInput
): { ok: boolean; reason?: string; portfolio: PaperPortfolioState; position?: PaperTradePosition } {
  const sym = input.symbol.trim().toUpperCase();
  const nowMs = input.nowMs ?? Date.now();

  const allowNoStopLoss =
    portfolio.config.stopLossEnabled === false ||
    portfolio.config.executionMode === 'live_binance' ||
    !input.stopLoss ||
    input.stopLoss <= 0;
  const hasValidStopLoss =
    allowNoStopLoss ||
    (Number.isFinite(input.stopLoss) && input.stopLoss > 0 && input.stopLoss < input.entryPrice);

  if (
    !sym ||
    !Number.isFinite(input.entryPrice) ||
    input.entryPrice <= 0 ||
    !hasValidStopLoss ||
    !Number.isFinite(input.tp1) ||
    input.tp1 <= input.entryPrice ||
    !Number.isFinite(input.tp2) ||
    input.tp2 <= input.tp1 ||
    !Number.isFinite(input.tp3) ||
    input.tp3 <= input.tp2
  ) {
    return {
      ok: false,
      reason: 'A valid entry, stop-loss, and ascending TP1/TP2/TP3 levels are required',
      portfolio,
    };
  }

  const openPositions = portfolio.positions.filter((p) => isPaperPositionOpen(p.status));
  if (openPositions.some((p) => p.symbol === sym)) {
    return { ok: false, reason: `Position already open for ${sym}`, portfolio };
  }
  if (openPositions.length >= portfolio.config.maxOpenPositions) {
    return { ok: false, reason: 'Max open paper positions reached', portfolio };
  }

  const configuredNotional = Number(portfolio.config.positionSizeUsd);
  const overrideNotional = Number(input.orderSizeUsdOverride);
  const targetNotional =
    Number.isFinite(overrideNotional) && overrideNotional >= 10
      ? overrideNotional
      : portfolio.config.autoTradingEnabled &&
          Number.isFinite(configuredNotional) &&
          configuredNotional >= 10
        ? configuredNotional
        : (portfolio.config.startingBalanceUsd * portfolio.config.positionSizePct) / 100;
  const feeRate = portfolio.config.feePct / 100;
  const affordableNotional = portfolio.cashBalanceUsd / (1 + feeRate);
  const notionalUsd = Number(Math.min(targetNotional, affordableNotional).toFixed(2));

  if (notionalUsd < 10) {
    return { ok: false, reason: 'Insufficient virtual USDT balance', portfolio };
  }

  const entryFeeUsd = Number((notionalUsd * feeRate).toFixed(4));
  const entryFillPrice = input.entryPrice * (1 + PAPER_SLIPPAGE_RATE);
  const initialQty = notionalUsd / entryFillPrice;

  const position: PaperTradePosition = {
    id: `paper-${sym}-${nowMs}`,
    symbol: sym,
    baseAsset: input.baseAsset || sym.replace(/USDT$/, ''),
    timeframe: input.timeframe,
    stageAtEntry: input.stageAtEntry,
    scoreAtEntry: input.scoreAtEntry,
    entryPrice: entryFillPrice,
    initialQty,
    remainingQty: initialQty,
    initialNotionalUsd: notionalUsd,
    stopLoss: input.stopLoss,
    currentStopLoss: input.stopLoss,
    tp1: input.tp1,
    tp2: input.tp2,
    tp3: input.tp3,
    tp1Hit: false,
    tp2Hit: false,
    tp3Hit: false,
    currentPrice: input.entryPrice,
    realizedPnlUsd: -entryFeeUsd,
    unrealizedPnlUsd: Number(((input.entryPrice - entryFillPrice) * initialQty).toFixed(4)),
    netPnlUsd: Number((-entryFeeUsd + (input.entryPrice - entryFillPrice) * initialQty).toFixed(4)),
    netPnlPct: Number(((-entryFeeUsd + (input.entryPrice - entryFillPrice) * initialQty) / notionalUsd * 100).toFixed(2)),
    feesPaidUsd: entryFeeUsd,
    status: 'open',
    ladderEnabled:
      input.stageAtEntry.toUpperCase().includes('TREND_PULLBACK')
        ? portfolio.config.ladderEnabled !== false
        : undefined,
    timeStopMinutes:
      input.stageAtEntry.toUpperCase().includes('TREND_PULLBACK') ? 45 : undefined,
    openedAt: nowMs,
    updatedAt: nowMs,
  };

  const nextCash = Number((portfolio.cashBalanceUsd - notionalUsd - entryFeeUsd).toFixed(2));
  const nextState: PaperPortfolioState = {
    ...portfolio,
    cashBalanceUsd: nextCash,
    positions: [position, ...portfolio.positions].slice(0, 300),
    updatedAt: nowMs,
  };

  return { ok: true, portfolio: nextState, position };
}

/**
 * Ratchets currentStopLoss upward (never downward) as price progresses toward TP1:
 * - >= 55% of TP1 distance: lock Breakeven + estimated round-trip fees
 * - >= 85% of TP1 distance: lock +45% of TP1 gain as profit trail
 */
export function computeTrailingStopRatchet(
  pos: Pick<PaperTradePosition, 'entryPrice' | 'tp1' | 'currentStopLoss'>,
  livePrice: number,
  feePct = 0.1
): { nextStopLoss: number; stepped: boolean; tier: 'breakeven' | 'profit_trail' | null } {
  const span = pos.tp1 - pos.entryPrice;
  if (!Number.isFinite(span) || span <= 0 || livePrice <= pos.entryPrice) {
    return { nextStopLoss: pos.currentStopLoss, stepped: false, tier: null };
  }

  const progress = (livePrice - pos.entryPrice) / span;
  const feeCushionRate = Math.max(0.0025, ((Number.isFinite(feePct) ? feePct : 0.1) * 2 + 0.08) / 100);
  const safeCap = livePrice * 0.9965;

  let candidate = pos.currentStopLoss;
  let tier: 'breakeven' | 'profit_trail' | null = null;

  if (progress >= 0.85) {
    const trailTarget = pos.entryPrice + span * 0.45;
    candidate = Math.min(safeCap, Math.max(pos.entryPrice * (1 + feeCushionRate), trailTarget));
    tier = 'profit_trail';
  } else if (progress >= 0.55) {
    const beTarget = pos.entryPrice * (1 + feeCushionRate);
    candidate = Math.min(safeCap, beTarget);
    tier = 'breakeven';
  }

  if (candidate > pos.currentStopLoss * 1.0002) {
    return {
      nextStopLoss: Number(candidate.toFixed(8)),
      stepped: true,
      tier,
    };
  }
  return { nextStopLoss: pos.currentStopLoss, stepped: false, tier: null };
}

/**
 * Evaluates live price updates across all open virtual positions:
 * - Trailing / Breakeven ratchet protects profits as price advances toward TP1
 * - SL hit -> closes remaining qty cleanly (or breakeven exit after TP1 / BE lock)
 * - TP1 -> sells 40%, moves Stop Loss to entry breakeven (+0.1%)
 * - TP2 -> sells 30% of initial qty
 * - TP3 -> sells final remaining qty & closes trade
 */
export function evaluatePaperPortfolioTick(
  portfolio: PaperPortfolioState,
  livePrices: Map<string, number>,
  nowMs = Date.now()
): { changed: boolean; portfolio: PaperPortfolioState } {
  let cash = portfolio.cashBalanceUsd;
  let changed = false;
  const feeRate = portfolio.config.feePct / 100;
  const trailingEnabled = portfolio.config.trailingStopEnabled !== false;

  const updatedPositions = portfolio.positions.map((pos) => {
    if (!isPaperPositionOpen(pos.status)) return pos;
    const live = livePrices.get(pos.symbol);
    if (!live || !Number.isFinite(live) || live <= 0) return pos;

    let next = { ...pos, currentPrice: live };
    let localChanged = Math.abs(live - pos.currentPrice) / pos.currentPrice >= 0.0005;

    // Live Binance Spot positions are only closed via signed Binance execution or reconciliation.
    if (pos.executionMode === 'live_binance') {
      if (trailingEnabled && next.currentStopLoss > 0) {
        const ratchet = computeTrailingStopRatchet(next, live, portfolio.config.feePct);
        if (ratchet.stepped) {
          next.currentStopLoss = ratchet.nextStopLoss;
          localChanged = true;
        }
      }
      if (live > (next.peakProfitPrice || 0)) {
        next.peakProfitPrice = live;
        localChanged = true;
      }
      if (portfolio.config.trailingTakeProfitEnabled) {
        if (live >= next.tp1 && !next.trailingTpArmed) {
          next.trailingTpArmed = true;
          next.peakProfitPrice = Math.max(next.peakProfitPrice || 0, live);
          localChanged = true;
        }
      }
      next.unrealizedPnlUsd = Number(((live - next.entryPrice) * next.remainingQty).toFixed(4));
      next.netPnlUsd = Number((next.realizedPnlUsd + next.unrealizedPnlUsd).toFixed(4));
      next.netPnlPct = Number(((next.netPnlUsd / Math.max(1, next.initialNotionalUsd)) * 100).toFixed(2));
      next.updatedAt = nowMs;
      if (localChanged) changed = true;
      return next;
    }

    // Check Stop Loss / Breakeven first (conservative order) only when Stop-Loss is active (> 0)
    if (next.currentStopLoss > 0 && live <= next.currentStopLoss) {
      // A stop can gap through its trigger. Use the observed market price, not the
      // stop level, so the simulator does not overstate protection or returns.
      const stopFillPrice = live * (1 - PAPER_SLIPPAGE_RATE);
      const proceeds = next.remainingQty * stopFillPrice;
      const exitFee = proceeds * feeRate;
      const netDelta = (stopFillPrice - next.entryPrice) * next.remainingQty - exitFee;

      cash += proceeds - exitFee;
      next.realizedPnlUsd = Number((next.realizedPnlUsd + netDelta).toFixed(4));
      next.feesPaidUsd = Number((next.feesPaidUsd + exitFee).toFixed(4));
      next.remainingQty = 0;
      next.unrealizedPnlUsd = 0;
      next.netPnlUsd = next.realizedPnlUsd;
      next.netPnlPct = Number(((next.netPnlUsd / next.initialNotionalUsd) * 100).toFixed(2));
      next.status = next.tp1Hit || next.currentStopLoss >= next.entryPrice ? 'closed_breakeven' : 'closed_sl';
      next.closedAt = nowMs;
      next.updatedAt = nowMs;
      changed = true;
      return next;
    }

    if (trailingEnabled && !next.tp1Hit && next.currentStopLoss > 0) {
      const ratchet = computeTrailingStopRatchet(next, live, portfolio.config.feePct);
      if (ratchet.stepped) {
        next.currentStopLoss = ratchet.nextStopLoss;
        localChanged = true;
      }
    }

    if (live > (next.peakProfitPrice || 0)) {
      next.peakProfitPrice = live;
      localChanged = true;
    }

    const isTrendPullback = next.stageAtEntry.toUpperCase().includes('TREND_PULLBACK');
    const ladderActiveForPos = isTrendPullback && (next.ladderEnabled ?? portfolio.config.ladderEnabled !== false);
    const timeStopMins = isTrendPullback ? next.timeStopMinutes ?? 45 : 0;

    // 45-minute time-stop for Trend Pullback Scalper if < half target reached
    if (timeStopMins > 0 && nowMs - next.openedAt >= timeStopMins * 60_000 && next.remainingQty > 0) {
      const halfTarget = next.entryPrice + (next.tp1 - next.entryPrice) * 0.5;
      const peakSeen = Math.max(live, next.peakProfitPrice || 0);
      if (peakSeen < halfTarget && !next.tp1Hit) {
        const tsFillPrice = live * (1 - PAPER_SLIPPAGE_RATE);
        const proceeds = next.remainingQty * tsFillPrice;
        const exitFee = proceeds * feeRate;
        const netDelta = (tsFillPrice - next.entryPrice) * next.remainingQty - exitFee;
        cash += proceeds - exitFee;
        next.realizedPnlUsd = Number((next.realizedPnlUsd + netDelta).toFixed(4));
        next.feesPaidUsd = Number((next.feesPaidUsd + exitFee).toFixed(4));
        next.remainingQty = 0;
        next.unrealizedPnlUsd = 0;
        next.netPnlUsd = next.realizedPnlUsd;
        next.netPnlPct = Number(((next.netPnlUsd / next.initialNotionalUsd) * 100).toFixed(2));
        next.status = next.netPnlUsd >= 0 ? 'closed_breakeven' : 'closed_manual';
        next.closedAt = nowMs;
        next.updatedAt = nowMs;
        changed = true;
        return next;
      }
    }

    // Profit ladder ratchet at >= 50% of TP1 for Trend Pullback Scalper
    if (ladderActiveForPos && !next.tp1Hit && next.currentStopLoss > 0) {
      const halfTarget = next.entryPrice + (next.tp1 - next.entryPrice) * 0.5;
      if (live >= halfTarget) {
        const beStop = Number(
          ((next.entryPrice * (1 + feeRate + 0.0005)) / Math.max(1e-9, 1 - feeRate)).toFixed(8)
        );
        if (beStop > next.currentStopLoss) {
          next.currentStopLoss = beStop;
          localChanged = true;
        }
      }
    }

    // Optional Trailing Take-Profit for auto-managed paper trades: let winners run above TP1 until pullback
    const isFullTargetClose =
      !ladderActiveForPos &&
      (next.stageAtEntry.startsWith('AUTO:') ||
        next.stageAtEntry.startsWith('INTEL_ROTATION') ||
        Boolean(portfolio.config.pinnedScalpEnabled) ||
        Boolean(portfolio.config.intelligentRotationEnabled));
    if (isFullTargetClose && portfolio.config.trailingTakeProfitEnabled && next.remainingQty > 0) {
      const pullbackPct = Math.max(0.2, Math.min(3, Number(portfolio.config.trailingTakeProfitPullbackPct) || 0.45));
      if (live >= next.tp1 && !next.trailingTpArmed) {
        next.trailingTpArmed = true;
        next.peakProfitPrice = live;
        localChanged = true;
      } else if (next.trailingTpArmed) {
        if (live > (next.peakProfitPrice || live)) {
          next.peakProfitPrice = live;
          localChanged = true;
        }
        const peak = next.peakProfitPrice || live;
        const dropFromPeakPct = peak > 0 ? ((peak - live) / peak) * 100 : 0;
        if (dropFromPeakPct >= pullbackPct && live >= next.tp1 * 0.996) {
          const targetFillPrice = live * (1 - PAPER_SLIPPAGE_RATE);
          const proceeds = next.remainingQty * targetFillPrice;
          const exitFee = proceeds * feeRate;
          const realizedDelta = (targetFillPrice - next.entryPrice) * next.remainingQty - exitFee;
          cash += proceeds - exitFee;
          next.realizedPnlUsd = Number((next.realizedPnlUsd + realizedDelta).toFixed(4));
          next.feesPaidUsd = Number((next.feesPaidUsd + exitFee).toFixed(4));
          next.remainingQty = 0;
          next.unrealizedPnlUsd = 0;
          next.netPnlUsd = next.realizedPnlUsd;
          next.netPnlPct = Number(((next.netPnlUsd / next.initialNotionalUsd) * 100).toFixed(2));
          next.tp1Hit = true;
          next.tp2Hit = true;
          next.tp3Hit = true;
          next.status = 'closed_tp3';
          next.closedAt = nowMs;
          next.updatedAt = nowMs;
          changed = true;
          return next;
        }
      }
      if (next.trailingTpArmed || live >= next.tp1) {
        next.unrealizedPnlUsd = Number(((live - next.entryPrice) * next.remainingQty).toFixed(4));
        next.netPnlUsd = Number((next.realizedPnlUsd + next.unrealizedPnlUsd).toFixed(4));
        next.netPnlPct = Number(((next.netPnlUsd / next.initialNotionalUsd) * 100).toFixed(2));
        next.updatedAt = nowMs;
        if (localChanged) changed = true;
        return next;
      }
    } else if (isFullTargetClose && live >= next.tp1 && next.remainingQty > 0) {
      const targetFillPrice = live * (1 - PAPER_SLIPPAGE_RATE);
      const proceeds = next.remainingQty * targetFillPrice;
      const exitFee = proceeds * feeRate;
      const realizedDelta = (targetFillPrice - next.entryPrice) * next.remainingQty - exitFee;
      cash += proceeds - exitFee;
      next.realizedPnlUsd = Number((next.realizedPnlUsd + realizedDelta).toFixed(4));
      next.feesPaidUsd = Number((next.feesPaidUsd + exitFee).toFixed(4));
      next.remainingQty = 0;
      next.unrealizedPnlUsd = 0;
      next.netPnlUsd = next.realizedPnlUsd;
      next.netPnlPct = Number(((next.netPnlUsd / next.initialNotionalUsd) * 100).toFixed(2));
      next.tp1Hit = true;
      next.tp2Hit = true;
      next.tp3Hit = true;
      next.status = 'closed_tp3';
      next.closedAt = nowMs;
      next.updatedAt = nowMs;
      changed = true;
      return next;
    }

    // Check TP1 (close 40% + trail stop to breakeven)
    if (!next.tp1Hit && live >= next.tp1 && next.remainingQty > 0) {
      const sellQty = Math.min(next.remainingQty, next.initialQty * 0.4);
      const tp1FillPrice = live * (1 - PAPER_SLIPPAGE_RATE);
      const proceeds = sellQty * tp1FillPrice;
      const exitFee = proceeds * feeRate;
      const realizedDelta = (tp1FillPrice - next.entryPrice) * sellQty - exitFee;

      cash += proceeds - exitFee;
      next.remainingQty = Math.max(0, next.remainingQty - sellQty);
      next.realizedPnlUsd = Number((next.realizedPnlUsd + realizedDelta).toFixed(4));
      next.feesPaidUsd = Number((next.feesPaidUsd + exitFee).toFixed(4));
      next.tp1Hit = true;
      next.status = 'tp1_partial';
      next.currentStopLoss = Math.max(next.currentStopLoss, next.entryPrice * 1.001);
      localChanged = true;
    }

    // Check TP2 (close 30% of initial qty + trail stop near TP1)
    if (!next.tp2Hit && live >= next.tp2 && next.remainingQty > 0) {
      const sellQty = Math.min(next.remainingQty, next.initialQty * 0.3);
      const tp2FillPrice = live * (1 - PAPER_SLIPPAGE_RATE);
      const proceeds = sellQty * tp2FillPrice;
      const exitFee = proceeds * feeRate;
      const realizedDelta = (tp2FillPrice - next.entryPrice) * sellQty - exitFee;

      cash += proceeds - exitFee;
      next.remainingQty = Math.max(0, next.remainingQty - sellQty);
      next.realizedPnlUsd = Number((next.realizedPnlUsd + realizedDelta).toFixed(4));
      next.feesPaidUsd = Number((next.feesPaidUsd + exitFee).toFixed(4));
      next.tp2Hit = true;
      next.status = 'tp2_partial';
      next.currentStopLoss = Math.max(next.currentStopLoss, next.tp1 * 0.998);
      localChanged = true;
    }

    // Check TP3 (close final 30% cleanly)
    if (!next.tp3Hit && live >= next.tp3 && next.remainingQty > 0) {
      const sellQty = next.remainingQty;
      const tp3FillPrice = live * (1 - PAPER_SLIPPAGE_RATE);
      const proceeds = sellQty * tp3FillPrice;
      const exitFee = proceeds * feeRate;
      const realizedDelta = (tp3FillPrice - next.entryPrice) * sellQty - exitFee;

      cash += proceeds - exitFee;
      next.remainingQty = 0;
      next.realizedPnlUsd = Number((next.realizedPnlUsd + realizedDelta).toFixed(4));
      next.feesPaidUsd = Number((next.feesPaidUsd + exitFee).toFixed(4));
      next.tp3Hit = true;
      next.unrealizedPnlUsd = 0;
      next.status = 'closed_tp3';
      next.closedAt = nowMs;
      localChanged = true;
    }

    // Recompute live unrealized PnL for remaining qty
    if (isPaperPositionOpen(next.status) && next.remainingQty > 0) {
      next.unrealizedPnlUsd = Number(
        ((live - next.entryPrice) * next.remainingQty).toFixed(4)
      );
    } else {
      next.unrealizedPnlUsd = 0;
    }
    next.netPnlUsd = Number((next.realizedPnlUsd + next.unrealizedPnlUsd).toFixed(4));
    next.netPnlPct = Number(((next.netPnlUsd / next.initialNotionalUsd) * 100).toFixed(2));
    next.updatedAt = nowMs;

    if (localChanged) changed = true;
    return next;
  });

  const nextState: PaperPortfolioState = {
    ...portfolio,
    cashBalanceUsd: Number(cash.toFixed(2)),
    positions: updatedPositions,
    updatedAt: changed ? nowMs : portfolio.updatedAt,
  };

  if (changed) {
    const stats = computePaperPortfolioStats(nextState);
    const lastEq = portfolio.equityHistory[portfolio.equityHistory.length - 1];
    if (!lastEq || nowMs - lastEq.ts >= 15_000 || Math.abs(stats.totalEquityUsd - lastEq.equityUsd) >= 1) {
      nextState.equityHistory = [
        ...portfolio.equityHistory,
        { ts: nowMs, equityUsd: stats.totalEquityUsd },
      ].slice(-300);
    }
  }

  return { changed, portfolio: nextState };
}

export function closePaperPositionManually(
  portfolio: PaperPortfolioState,
  positionId: string,
  exitPriceOverride?: number,
  nowMs = Date.now()
): { ok: boolean; portfolio: PaperPortfolioState } {
  const idx = portfolio.positions.findIndex((p) => p.id === positionId);
  if (idx < 0) return { ok: false, portfolio };
  const target = portfolio.positions[idx];
  if (!isPaperPositionOpen(target.status)) return { ok: false, portfolio };

  const exitPrice =
    exitPriceOverride && exitPriceOverride > 0 ? exitPriceOverride : target.currentPrice;
  const feeRate = portfolio.config.feePct / 100;
  const exitFillPrice = exitPrice * (1 - PAPER_SLIPPAGE_RATE);
  const proceeds = target.remainingQty * exitFillPrice;
  const exitFee = proceeds * feeRate;
  const delta = (exitFillPrice - target.entryPrice) * target.remainingQty - exitFee;
  const realized = Number((target.realizedPnlUsd + delta).toFixed(4));

  const closedPos: PaperTradePosition = {
    ...target,
    currentPrice: exitFillPrice,
    remainingQty: 0,
    realizedPnlUsd: realized,
    unrealizedPnlUsd: 0,
    netPnlUsd: realized,
    netPnlPct: Number(((realized / target.initialNotionalUsd) * 100).toFixed(2)),
    feesPaidUsd: Number((target.feesPaidUsd + exitFee).toFixed(4)),
    status: 'closed_manual',
    closedAt: nowMs,
    updatedAt: nowMs,
  };

  const positions = [...portfolio.positions];
  positions[idx] = closedPos;

  const nextCash = Number((portfolio.cashBalanceUsd + proceeds - exitFee).toFixed(2));
  const nextState: PaperPortfolioState = {
    ...portfolio,
    cashBalanceUsd: nextCash,
    positions,
    updatedAt: nowMs,
  };
  const stats = computePaperPortfolioStats(nextState);
  nextState.equityHistory = [
    ...portfolio.equityHistory,
    { ts: nowMs, equityUsd: stats.totalEquityUsd },
  ].slice(-300);

  return { ok: true, portfolio: nextState };
}

function classifyStrategyFromStage(stageAtEntry: string): {
  strategyKey: string;
  labelAr: string;
  labelEn: string;
} {
  const upper = (stageAtEntry || '').toUpperCase();
  if (upper.includes('TREND_PULLBACK') || upper.includes('TRENDPULLBACK')) {
    return {
      strategyKey: 'trendPullbackScalper',
      labelAr: 'سكالبينغ التراجع مع الاتجاه',
      labelEn: 'Trend Pullback Scalper',
    };
  }
  if (upper.includes('PREEXPLOSION') || upper.includes('PRE_EXPLOSION') || upper.includes('PREBREAKOUT')) {
    return {
      strategyKey: 'preExplosion',
      labelAr: 'رادار ما قبل الانفجار',
      labelEn: 'Pre-Explosion Radar',
    };
  }
  if (upper.includes('SCALP')) {
    return {
      strategyKey: 'scalpingExplosion',
      labelAr: 'سكالبينغ فوري',
      labelEn: 'Spot Scalping',
    };
  }
  if (upper.includes('BREAKOUT')) {
    return {
      strategyKey: 'breakout',
      labelAr: 'اختراق مؤكد',
      labelEn: 'Confirmed Breakout',
    };
  }
  if (upper.includes('MOMENTUM')) {
    return {
      strategyKey: 'momentum',
      labelAr: 'الزخم الصاعد',
      labelEn: 'Momentum Surge',
    };
  }
  if (upper.includes('EARLY')) {
    return {
      strategyKey: 'earlyDetection',
      labelAr: 'الكشف المبكر',
      labelEn: 'Early Detection',
    };
  }
  return {
    strategyKey: 'manual_or_other',
    labelAr: 'دخول يدوي / مخصص',
    labelEn: 'Manual / Custom Spot',
  };
}

export function computePaperPortfolioStats(
  portfolio: PaperPortfolioState
): PaperPortfolioStats {
  const openPositions = portfolio.positions.filter((p) => isPaperPositionOpen(p.status));
  const closedPositions = portfolio.positions.filter((p) => !isPaperPositionOpen(p.status));

  const openExposureUsd = openPositions.reduce(
    (s, p) => s + p.remainingQty * p.currentPrice,
    0
  );
  const totalEquityUsd = Number((portfolio.cashBalanceUsd + openExposureUsd).toFixed(2));
  const realizedPnlUsd = Number(
    portfolio.positions.reduce((s, p) => s + p.realizedPnlUsd, 0).toFixed(2)
  );
  const unrealizedPnlUsd = Number(
    openPositions.reduce((s, p) => s + p.unrealizedPnlUsd, 0).toFixed(2)
  );
  const totalPnlUsd = Number((totalEquityUsd - portfolio.config.startingBalanceUsd).toFixed(2));
  const totalPnlPct =
    portfolio.config.startingBalanceUsd > 0
      ? Number(((totalPnlUsd / portfolio.config.startingBalanceUsd) * 100).toFixed(2))
      : 0;

  const wins = closedPositions.filter((p) => p.netPnlUsd > 0);
  const losses = closedPositions.filter((p) => p.netPnlUsd <= 0);
  const grossWin = wins.reduce((s, p) => s + p.netPnlUsd, 0);
  const grossLoss = Math.abs(losses.reduce((s, p) => s + p.netPnlUsd, 0));

  const profitFactor =
    grossLoss > 0 ? Number((grossWin / grossLoss).toFixed(2)) : grossWin > 0 ? 99 : 0;

  let peak = portfolio.config.startingBalanceUsd;
  let maxDrawdownPct = 0;
  for (const pt of portfolio.equityHistory) {
    if (pt.equityUsd > peak) peak = pt.equityUsd;
    const dd = peak > 0 ? ((peak - pt.equityUsd) / peak) * 100 : 0;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;
  }

  const totalFeesPaidUsd = Number(
    portfolio.positions.reduce((s, p) => s + p.feesPaidUsd, 0).toFixed(2)
  );

  // Per-strategy individual net-after-fee breakdown
  const bucketMap = new Map<
    string,
    {
      strategyKey: string;
      labelAr: string;
      labelEn: string;
      trades: PaperTradePosition[];
    }
  >();
  for (const pos of closedPositions) {
    const meta = classifyStrategyFromStage(pos.stageAtEntry);
    const existing = bucketMap.get(meta.strategyKey);
    if (existing) {
      existing.trades.push(pos);
    } else {
      bucketMap.set(meta.strategyKey, { ...meta, trades: [pos] });
    }
  }

  const strategyBreakdown: PaperStrategyBreakdownItem[] = Array.from(bucketMap.values())
    .map((bucket) => {
      const tradesCount = bucket.trades.length;
      const stratWins = bucket.trades.filter((p) => p.netPnlUsd > 0);
      const stratLosses = bucket.trades.filter((p) => p.netPnlUsd <= 0);
      const gWin = stratWins.reduce((s, p) => s + p.netPnlUsd, 0);
      const gLoss = Math.abs(stratLosses.reduce((s, p) => s + p.netPnlUsd, 0));
      const net = bucket.trades.reduce((s, p) => s + p.netPnlUsd, 0);
      const fees = bucket.trades.reduce((s, p) => s + p.feesPaidUsd, 0);
      const wr = tradesCount > 0 ? Number(((stratWins.length / tradesCount) * 100).toFixed(1)) : 0;
      const pf = gLoss > 0 ? Number((gWin / gLoss).toFixed(2)) : gWin > 0 ? 99 : 0;
      return {
        strategyKey: bucket.strategyKey,
        labelAr: bucket.labelAr,
        labelEn: bucket.labelEn,
        tradesCount,
        winsCount: stratWins.length,
        lossesCount: stratLosses.length,
        winRatePct: wr,
        grossProfitUsd: Number(gWin.toFixed(2)),
        grossLossUsd: Number(gLoss.toFixed(2)),
        netPnlUsd: Number(net.toFixed(2)),
        profitFactor: pf,
        totalFeesUsd: Number(fees.toFixed(2)),
        meetsTargets: wr >= 60 && pf > 1.5,
      };
    })
    .sort((a, b) => b.netPnlUsd - a.netPnlUsd || b.profitFactor - a.profitFactor);

  const winRatePct = closedPositions.length
    ? Number(((wins.length / closedPositions.length) * 100).toFixed(1))
    : 0;

  return {
    startingBalanceUsd: portfolio.config.startingBalanceUsd,
    cashBalanceUsd: Number(portfolio.cashBalanceUsd.toFixed(2)),
    openExposureUsd: Number(openExposureUsd.toFixed(2)),
    totalEquityUsd,
    realizedPnlUsd,
    unrealizedPnlUsd,
    totalPnlUsd,
    totalPnlPct,
    openPositionsCount: openPositions.length,
    closedTradesCount: closedPositions.length,
    winsCount: wins.length,
    lossesCount: losses.length,
    winRatePct,
    profitFactor,
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    totalFeesPaidUsd,
    strategyBreakdown,
    validationProgress: {
      closedTradesCount: closedPositions.length,
      targetTradesCount: 200,
      winRatePct,
      targetWinRatePct: 60,
      profitFactor,
      targetProfitFactor: 1.5,
      sampleReady: closedPositions.length >= 200,
      winRateTargetMet: winRatePct >= 60,
      profitFactorTargetMet: profitFactor > 1.5,
    },
  };
}
