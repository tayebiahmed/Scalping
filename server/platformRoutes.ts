import express from 'express';
import { runBacktest } from '../src/engine/backtest.ts';
import { computePaperPortfolioStats } from '../src/engine/paperTrading.ts';
import type { BacktestStrategyId, Timeframe } from '../src/engine/types.ts';
import { ALL_TIMEFRAMES } from '../src/engine/types.ts';
import type { SignalLifecycleStatus } from '../src/engine/platformTypes.ts';
import {
  createAuthMiddlewares,
  type AuthenticatedRequest,
} from './authMiddleware.ts';
import { binanceService } from './binanceService.ts';
import { PlatformStore, platformStore } from './platformStore.ts';
import { storage } from './storage.ts';

function isValidSymbol(symbol: string): boolean {
  return /^[A-Z0-9]{2,20}USDT$/.test(symbol.trim().toUpperCase());
}

function isValidTimeframe(tf: string): tf is Timeframe {
  return (ALL_TIMEFRAMES as readonly string[]).includes(tf);
}

function actorFromReq(req: AuthenticatedRequest) {
  return {
    id: req.authUser?.id || 'unknown',
    username: req.authUser?.username || 'unknown',
    ipHash: req.actorIpHash || 'unknown',
  };
}

export function createMemberRouter(store: PlatformStore = platformStore) {
  const router = express.Router();
  const mw = createAuthMiddlewares(store);

  router.use(mw.requireAuth, mw.requireActiveAccount, mw.requireMember);

  // Published UI configuration + safe strategy metadata only
  router.get('/config', (req: AuthenticatedRequest, res) => {
    const config = store.getPublishedMemberPageConfig();
    const isDemo = req.authUser?.role === 'demo';
    const demoCfg = store.getDemoConfig();
    const strategies = store.listStrategies().map((s) => ({
      strategyKey: s.strategyKey,
      nameAr: s.nameAr,
      nameEn: s.nameEn,
      isEnabled: s.isEnabled,
    }));

    res.json({
      ok: true,
      config,
      strategies,
      isDemo,
      demoBanner: isDemo
        ? {
            bannerTextAr: demoCfg.bannerTextAr,
            bannerTextEn: demoCfg.bannerTextEn,
            lastResetAt: demoCfg.lastResetAt,
          }
        : null,
    });
  });

  // Safe Member Markets DTO
  router.get('/markets', (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'demo') {
      const demoSignals = store.listSignalsForUser(user, { includePast: true });
      const seen = new Set<string>();
      const demoMarkets = demoSignals
        .filter((s) => {
          if (seen.has(s.symbol)) return false;
          seen.add(s.symbol);
          return true;
        })
        .map((s, idx) => ({
          id: `demo-mkt-${s.symbol}`,
          symbol: s.symbol,
          baseAsset: s.baseAsset,
          quoteAsset: 'USDT',
          displayOrder: idx + 1,
          allowedTimeframes: [s.timeframe],
          categoryTags: ['DEMO'],
          lastPrice: s.currentPrice,
          priceChangePercent: s.priceChangePercent,
          quoteVolume: s.snapshot.quoteVolume ?? null,
          lastUpdatedAt: s.updatedAt,
        }));
      res.json({ ok: true, isDemo: true, markets: demoMarkets });
      return;
    }

    const markets = store.listMemberMarkets(user);
    res.json({ ok: true, isDemo: false, markets });
  });

  // Safe Member Signals List DTO (filtered by group, visibility, markets, and Demo isolation)
  router.get('/signals', (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const includePast = req.query.includePast === 'true';
    const strategyFilter = typeof req.query.strategy === 'string' ? req.query.strategy.trim() : '';
    const tfFilter = typeof req.query.timeframe === 'string' ? req.query.timeframe.trim() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toUpperCase() : '';
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    let list = store.listSignalsForUser(user, { includePast });
    if (strategyFilter) {
      list = list.filter((s) => s.strategyId === strategyFilter);
    }
    if (tfFilter) {
      list = list.filter((s) => s.timeframe === tfFilter);
    }
    if (statusFilter) {
      list = list.filter((s) => s.status === statusFilter);
    }
    if (search) {
      list = list.filter((s) => s.symbol.includes(search));
    }

    const total = list.length;
    const paged = list.slice(offset, offset + limit);

    res.json({
      ok: true,
      isDemo: user.role === 'demo',
      total,
      offset,
      limit,
      signals: paged,
    });
  });

  // Safe Single Member Signal DTO
  router.get('/signals/:id', (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const sig = store.getMemberSignalById(user, String(req.params.id || ''));
    if (!sig) {
      res.status(404).json({ ok: false, error: 'Signal not found or not available for your account' });
      return;
    }
    res.json({ ok: true, isDemo: user.role === 'demo', signal: sig });
  });

  // Protected Member SSE stream: consumes server's shared Binance stream & pushes ONLY safe published price deltas
  router.get('/stream', (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const isDemo = user.role === 'demo';
    const refreshMs = Math.max(500, Math.min(10_000, store.getPlatformSettings().streamRefreshRateMs || 1200));

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, payload: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    const buildSafeTicks = () => {
      const visibleSignals = store.listSignalsForUser(user, { includePast: false });
      if (isDemo) {
        return visibleSignals.map((s) => ({
          id: s.id,
          symbol: s.symbol,
          currentPrice: s.currentPrice,
          updatedAt: Date.now(),
          isDemo: true,
        }));
      }

      const liveTickers = new Map(
        binanceService.getLiveTickersSnapshot().map((t) => [t.symbol, t])
      );
      return visibleSignals.map((s) => {
        const live = liveTickers.get(s.symbol);
        return {
          id: s.id,
          symbol: s.symbol,
          currentPrice: live && live.lastPrice > 0 ? live.lastPrice : s.currentPrice,
          priceChangePercent: live ? live.priceChangePercent : s.priceChangePercent,
          updatedAt: live ? live.updatedAt : s.updatedAt,
          isDemo: false,
        };
      });
    };

    sendEvent('member_ticks', {
      ts: Date.now(),
      isDemo,
      ticks: buildSafeTicks(),
    });

    let pendingTimer: NodeJS.Timeout | null = null;
    const unsubTicker = isDemo
      ? () => {}
      : binanceService.onTickerPulse(() => {
          if (pendingTimer) return;
          pendingTimer = setTimeout(() => {
            pendingTimer = null;
            sendEvent('member_ticks', {
              ts: Date.now(),
              isDemo: false,
              ticks: buildSafeTicks(),
            });
          }, refreshMs);
        });

    const heartbeat = setInterval(() => {
      if (res.writableEnded) return;
      res.write(': keepalive\n\n');
    }, 15_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      if (pendingTimer) clearTimeout(pendingTimer);
      unsubTicker();
    });
  });

  return router;
}

export function createAdminPlatformRouter(store: PlatformStore = platformStore) {
  const router = express.Router();
  const mw = createAuthMiddlewares(store);

  router.use(
    mw.requireAuth,
    mw.requireActiveAccount,
    mw.requireAdmin,
    mw.requireNonDemo
  );

  // ---- Users & Groups ----
  router.get('/users', (_req, res) => {
    res.json({
      ok: true,
      users: store.listUsers(),
      groups: store.listGroups(),
    });
  });

  router.post('/users', (req: AuthenticatedRequest, res) => {
    const result = store.createUser(
      {
        displayName: req.body?.displayName,
        username: req.body?.username,
        email: req.body?.email,
        password: req.body?.password,
        role: req.body?.role,
        status: req.body?.status,
        groupId: req.body?.groupId,
        startsAt: req.body?.startsAt,
        expiresAt: req.body?.expiresAt,
        adminNotes: req.body?.adminNotes,
      },
      actorFromReq(req)
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.status(201).json(result);
  });

  router.patch('/users/:id', (req: AuthenticatedRequest, res) => {
    const result = store.updateUser(
      String(req.params.id),
      req.body || {},
      actorFromReq(req)
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  router.delete('/users/:id', (req: AuthenticatedRequest, res) => {
    const result = store.deleteUser(String(req.params.id), actorFromReq(req));
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  router.post('/users/:id/activate', (req: AuthenticatedRequest, res) => {
    const result = store.updateUser(
      String(req.params.id),
      { status: 'active' },
      actorFromReq(req)
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  router.post('/users/:id/suspend', (req: AuthenticatedRequest, res) => {
    const result = store.updateUser(
      String(req.params.id),
      { status: 'suspended' },
      actorFromReq(req)
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  router.post('/users/:id/reset-password', (req: AuthenticatedRequest, res) => {
    const newPassword = String(req.body?.password || '');
    const result = store.resetUserPassword(
      String(req.params.id),
      newPassword,
      actorFromReq(req)
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json({ ok: true });
  });

  router.post('/users/:id/revoke-sessions', (req: AuthenticatedRequest, res) => {
    const userId = String(req.params.id);
    const target = store.getUserById(userId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'User not found' });
      return;
    }
    const revokedCount = store.revokeUserSessions(userId);
    store.addAuditLog({
      actorUserId: req.authUser!.id,
      actorUsername: req.authUser!.username,
      action: 'user.revoke_sessions',
      targetType: 'user',
      targetId: userId,
      summary: `Revoked ${revokedCount} active session(s) for ${target.username}`,
      details: { revokedCount },
      ipHash: req.actorIpHash || 'unknown',
    });
    res.json({ ok: true, revokedCount });
  });

  router.get('/groups', (_req, res) => {
    res.json({ ok: true, groups: store.listGroups() });
  });

  router.post('/groups', (req: AuthenticatedRequest, res) => {
    const name = String(req.body?.name || '').trim();
    if (!name) {
      res.status(400).json({ ok: false, error: 'Group name is required' });
      return;
    }
    const group = store.upsertGroup(
      {
        id: req.body?.id,
        name,
        description: req.body?.description,
        settings: req.body?.settings,
      },
      actorFromReq(req)
    );
    res.json({ ok: true, group, groups: store.listGroups() });
  });

  // ---- Markets & Pairs ----
  router.get('/markets', (_req, res) => {
    res.json({ ok: true, markets: store.listMarkets() });
  });

  router.post('/markets', (req: AuthenticatedRequest, res) => {
    const symbol = String(req.body?.symbol || '').trim().toUpperCase();
    if (!isValidSymbol(symbol)) {
      res.status(400).json({ ok: false, error: 'Valid USDT spot symbol is required (e.g. BTCUSDT)' });
      return;
    }
    const market = store.upsertMarket(
      {
        ...(req.body || {}),
        symbol,
      },
      actorFromReq(req)
    );
    res.status(201).json({ ok: true, market });
  });

  router.patch('/markets/:id', (req: AuthenticatedRequest, res) => {
    const market = store.updateMarketById(
      String(req.params.id),
      req.body || {},
      actorFromReq(req)
    );
    if (!market) {
      res.status(404).json({ ok: false, error: 'Market not found' });
      return;
    }
    res.json({ ok: true, market });
  });

  // Soft-disable rather than deleting historical scanner/signal provenance
  router.delete('/markets/:id', (req: AuthenticatedRequest, res) => {
    const market = store.updateMarketById(
      String(req.params.id),
      { isEnabled: false, isVisibleToMembers: false },
      actorFromReq(req)
    );
    if (!market) {
      res.status(404).json({ ok: false, error: 'Market not found' });
      return;
    }
    res.json({ ok: true, market, note: 'Market disabled while preserving historical records' });
  });

  // ---- Signals & Lifecycle ----
  router.get('/signals', (req, res) => {
    const includeDemo = req.query.isDemo === 'true';
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const signals = store.listSignals({ isDemo: includeDemo, status });
    res.json({ ok: true, signals });
  });

  router.get('/signals/:id', (req, res) => {
    const found = store.getSignalById(String(req.params.id));
    if (!found) {
      res.status(404).json({ ok: false, error: 'Signal not found' });
      return;
    }
    res.json({ ok: true, ...found });
  });

  router.post('/signals/:id/publish', (req: AuthenticatedRequest, res) => {
    const result = store.transitionSignalStatus(
      String(req.params.id),
      'published',
      actorFromReq(req),
      {
        customTitle: req.body?.customTitle,
        adminNote: req.body?.adminNote,
        visibleGroupIds: req.body?.visibleGroupIds,
        showFullDetails: req.body?.showFullDetails,
        eventType: 'published',
      }
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  router.post('/signals/:id/hide', (req: AuthenticatedRequest, res) => {
    const result = store.transitionSignalStatus(
      String(req.params.id),
      'review',
      actorFromReq(req),
      { eventType: 'hidden' }
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  router.post('/signals/:id/archive', (req: AuthenticatedRequest, res) => {
    const result = store.transitionSignalStatus(
      String(req.params.id),
      'archived',
      actorFromReq(req),
      { eventType: 'archived' }
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  router.patch('/signals/:id', (req: AuthenticatedRequest, res) => {
    const validStatuses: SignalLifecycleStatus[] = [
      'detected',
      'review',
      'published',
      'active',
      'weakened',
      'expired',
      'invalidated',
      'archived',
    ];
    const current = store.getSignalById(String(req.params.id));
    if (!current) {
      res.status(404).json({ ok: false, error: 'Signal not found' });
      return;
    }
    const targetStatus: SignalLifecycleStatus = validStatuses.includes(req.body?.status)
      ? req.body.status
      : current.signal.status;

    const result = store.transitionSignalStatus(
      String(req.params.id),
      targetStatus,
      actorFromReq(req),
      {
        customTitle: req.body?.customTitle,
        adminNote: req.body?.adminNote,
        visibleGroupIds: req.body?.visibleGroupIds,
        showFullDetails: req.body?.showFullDetails,
        eventType: targetStatus === current.signal.status ? 'edited' : 'status_changed',
      }
    );
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  // ---- Flexible Member Page Editor ----
  router.get('/member-page/config', (_req, res) => {
    res.json({ ok: true, record: store.getMemberPageConfigRecord() });
  });

  router.put('/member-page/draft', (req: AuthenticatedRequest, res) => {
    const cfg = req.body?.config || req.body;
    if (!cfg || typeof cfg !== 'object') {
      res.status(400).json({ ok: false, error: 'Invalid layout configuration payload' });
      return;
    }
    const record = store.saveMemberPageDraft(cfg, actorFromReq(req));
    res.json({ ok: true, record });
  });

  router.post('/member-page/publish', (req: AuthenticatedRequest, res) => {
    const note = String(req.body?.note || 'Published member layout');
    const record = store.publishMemberPageConfig(note, actorFromReq(req));
    res.json({ ok: true, record });
  });

  router.post('/member-page/restore', (req: AuthenticatedRequest, res) => {
    const versionId =
      typeof req.body?.versionId === 'string' ? req.body.versionId : undefined;
    const result = store.restoreMemberPageConfig(versionId, actorFromReq(req));
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json(result);
  });

  // ---- Strategy Intelligence Center ----
  router.get('/strategy-intelligence/summary', (_req, res) => {
    res.json({ ok: true, summary: store.getStrategyIntelligenceSummary() });
  });

  router.get('/strategy-intelligence/strategies', (_req, res) => {
    const summary = store.getStrategyIntelligenceSummary();
    res.json({ ok: true, strategies: summary.strategies });
  });

  router.get('/strategy-intelligence/strategies/:id', (req, res) => {
    const id = String(req.params.id);
    const summary = store.getStrategyIntelligenceSummary();
    const row = summary.strategies.find((s) => s.strategyId === id);
    if (!row) {
      res.status(404).json({ ok: false, error: 'Strategy not found' });
      return;
    }
    const outcomes = store.listRealOutcomes(id);
    res.json({ ok: true, strategy: row, outcomes });
  });

  router.get('/pro/strategies', (_req, res) => {
    res.json({ ok: true, strategies: store.listStrategies() });
  });

  router.get('/pro/overview', (_req, res) => {
    const summary = store.getStrategyIntelligenceSummary();
    const paperPortfolio = store.getPaperPortfolio();
    const paperStats = computePaperPortfolioStats(paperPortfolio);
    const alerts = storage.getAlertLogs();
    res.json({
      ok: true,
      strategies: store.listStrategies(),
      strategySummary: summary,
      paperStats: {
        startingBalanceUsd: paperPortfolio.config.startingBalanceUsd,
        cashBalanceUsd: paperPortfolio.cashBalanceUsd,
        realizedPnlUsd: paperStats.realizedPnlUsd,
        positionsCount: paperPortfolio.positions.length,
        autoEnabled: Boolean(paperPortfolio.config.autoTradingEnabled),
      },
      telegramStats: {
        totalAlerts: alerts.length,
        sentCount: alerts.filter((a) => a.telegramSent).length,
        failedCount: alerts.filter((a) => !a.telegramSent && Boolean(a.errorMessage)).length,
      },
    });
  });

  router.patch('/strategy-intelligence/strategies/:id', (req: AuthenticatedRequest, res) => {
    const rawStatus = typeof req.body?.status === 'string' ? req.body.status : undefined;
    const validStatuses = new Set(['ACTIVE', 'PAUSED', 'TESTING', 'DISABLED']);
    const status = rawStatus && validStatuses.has(rawStatus)
      ? (rawStatus as 'ACTIVE' | 'PAUSED' | 'TESTING' | 'DISABLED')
      : undefined;
    const updated = store.updateStrategy(
      String(req.params.id),
      {
        isEnabled: typeof req.body?.isEnabled === 'boolean' ? req.body.isEnabled : undefined,
        status,
        config: req.body?.config,
        version: req.body?.version,
        note: typeof req.body?.note === 'string' ? req.body.note : undefined,
      },
      actorFromReq(req)
    );
    if (!updated) {
      res.status(404).json({ ok: false, error: 'Strategy not found' });
      return;
    }
    res.json({ ok: true, strategy: updated });
  });

  router.get('/strategy-intelligence/outcomes', (req, res) => {
    const strategyId =
      typeof req.query.strategyId === 'string' ? req.query.strategyId : undefined;
    res.json({ ok: true, outcomes: store.listRealOutcomes(strategyId) });
  });

  router.post('/strategy-intelligence/backtests', async (req: AuthenticatedRequest, res) => {
    const symbol = String(req.body?.symbol || 'BTCUSDT').trim().toUpperCase();
    const timeframe = String(req.body?.timeframe || '1h').trim();
    const strategy = String(req.body?.strategy || 'earlyDetection').trim() as BacktestStrategyId;
    const lookbackBars = Math.min(1000, Math.max(120, Number(req.body?.lookbackBars) || 400));
    const holdingBars = Math.min(48, Math.max(1, Number(req.body?.holdingBars) || 8));
    const feePct = Math.min(1, Math.max(0, Number(req.body?.feePct) ?? 0.1));
    const slippagePct = Math.min(1, Math.max(0, Number(req.body?.slippagePct) ?? 0.05));
    const minScore = Math.min(100, Math.max(20, Number(req.body?.minScore) || 65));

    if (!isValidSymbol(symbol) || !isValidTimeframe(timeframe)) {
      res.status(400).json({ ok: false, error: 'Invalid symbol or timeframe' });
      return;
    }

    try {
      const candles = await binanceService.getClosedKlines(symbol, timeframe, lookbackBars);
      if (candles.length < 90) {
        res.status(400).json({ ok: false, error: 'Insufficient historical closed candles from Binance' });
        return;
      }

      const summary = runBacktest(
        candles,
        {
          symbol,
          strategy,
          timeframe,
          lookbackBars: candles.length,
          holdingBars,
          feePct,
          slippagePct,
          minScore,
        },
        storage.getSettings().explosionConfig
      );

      const stratMeta = store.listStrategies().find((s) => s.strategyKey === strategy);
      const runRecord = store.recordBacktestRun({
        symbol,
        strategyId: strategy,
        timeframe,
        lookbackBars: candles.length,
        feePct,
        slippagePct,
        strategyVersion: stratMeta?.version || '1.0.0',
        note: String(req.body?.note || 'Historical zero-lookahead evaluation').slice(0, 140),
        createdBy: req.authUser!.username,
        summary: {
          signalCount: summary.signalCount,
          winRateAfterFeesPct: summary.winRateAfterFeesPct,
          netProfitPct: summary.netProfitPct ?? summary.avgNetMovePct,
          profitFactor: summary.profitFactor ?? 0,
          expectancyPct: summary.expectancyPct ?? summary.avgNetMovePct,
          maxDrawdownPct: summary.maxDrawdownPct,
          outOfSampleWinRatePct: summary.outOfSample?.winRatePct ?? null,
        },
      });

      store.addAuditLog({
        actorUserId: req.authUser!.id,
        actorUsername: req.authUser!.username,
        action: 'strategy.backtest',
        targetType: 'strategy',
        targetId: strategy,
        summary: `Ran zero-lookahead backtest (${symbol} ${timeframe}, n=${summary.signalCount})`,
        details: { symbol, timeframe, strategy, signalCount: summary.signalCount },
        ipHash: req.actorIpHash || 'unknown',
      });

      res.json({ ok: true, run: runRecord, fullSummary: summary });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Backtest failed',
      });
    }
  });


  // ---- Strategy Lab: isolated, read-only multi-timeframe historical simulations ----
  router.post('/strategy-lab/run', async (req: AuthenticatedRequest, res) => {
    const symbol = String(req.body?.symbol || 'BTCUSDT').trim().toUpperCase();
    const timeframeRaw = String(req.body?.timeframe || 'all').trim().toLowerCase();
    const lookbackBars = Math.min(1000, Math.max(120, Number(req.body?.lookbackBars) || 1000));
    const allowedPaperTimeframes = ['3m', '5m', '15m'] as const;

    if (!isValidSymbol(symbol) || (timeframeRaw !== 'all' && !allowedPaperTimeframes.includes(timeframeRaw as typeof allowedPaperTimeframes[number]))) {
      res.status(400).json({ ok: false, error: 'أدخل زوج USDT صحيحاً واختر all أو 3m أو 5m أو 15m' });
      return;
    }

    try {
      const selectedTimeframes = timeframeRaw === 'all'
        ? [...allowedPaperTimeframes]
        : [timeframeRaw as typeof allowedPaperTimeframes[number]];
      const candleResults = await Promise.all(selectedTimeframes.map(async (tf) => {
        try {
          const candles = await binanceService.getClosedKlines(symbol, tf, lookbackBars);
          return { timeframe: tf, candles, error: candles.length < 120 ? 'بيانات تاريخية غير كافية (أقل من 120 شمعة مغلقة)' : null };
        } catch (error) {
          return { timeframe: tf, candles: [], error: error instanceof Error ? error.message : 'تعذر جلب الشموع' };
        }
      }));
      const usable = candleResults.filter((item) => item.candles.length >= 120);
      if (!usable.length) {
        res.status(502).json({
          ok: false,
          error: 'لم تصل بيانات تاريخية كافية لأي فريم. تحقق من اتصال Binance ثم أعد المحاولة.',
          dataIssues: candleResults.map(({ timeframe, error }) => ({ timeframe, error })),
        });
        return;
      }

      // Compare seven existing, distinct strategy engines. The early-detection engine is intentionally
      // excluded until this lab has a genuinely separate higher-timeframe confirmation series.
      const plans = [
        { id: 'scalping', labelAr: 'سكالبينغ أساسي', labelEn: 'Core Scalping', categoryAr: 'قصير جداً', strategy: 'scalping' as BacktestStrategyId, holdingBars: 6, minScore: 70 },
        { id: 'scalping_explosion', labelAr: 'سكالبينغ انفجاري', labelEn: 'Scalping Explosion', categoryAr: 'قصير جداً', strategy: 'scalpingExplosion' as BacktestStrategyId, holdingBars: 6, minScore: 72 },
        { id: 'pre_explosion', labelAr: 'ما قبل الانفجار', labelEn: 'Pre-Explosion', categoryAr: 'قصير جداً', strategy: 'preExplosion' as BacktestStrategyId, holdingBars: 6, minScore: 78 },
        { id: 'breakout', labelAr: 'اختراق مؤكد', labelEn: 'Breakout Confirmation', categoryAr: 'زخم / اختراق', strategy: 'breakout' as BacktestStrategyId, holdingBars: 12, minScore: 70 },
        { id: 'pre_breakout', labelAr: 'ما قبل الاختراق', labelEn: 'Pre-Breakout', categoryAr: 'زخم / اختراق', strategy: 'preBreakout' as BacktestStrategyId, holdingBars: 12, minScore: 70 },
        { id: 'momentum', labelAr: 'استمرار الزخم', labelEn: 'Momentum Continuation', categoryAr: 'اتجاه / زخم', strategy: 'momentum' as BacktestStrategyId, holdingBars: 12, minScore: 68 },
        { id: 'explosion', labelAr: 'اندفاع سعري', labelEn: 'Volatility Expansion', categoryAr: 'اتجاه / زخم', strategy: 'explosion' as BacktestStrategyId, holdingBars: 12, minScore: 72 },
      ];
      const runs = usable.flatMap(({ timeframe, candles }) => plans.map((plan) => {
        const base = { symbol, timeframe, lookbackBars: candles.length, feePct: 0.1, slippagePct: 0.05 };
        const summary = runBacktest(candles, {
          ...base,
          strategy: plan.strategy,
          holdingBars: plan.holdingBars,
          minScore: plan.minScore,
        }, storage.getSettings().explosionConfig);
        const record = store.recordBacktestRun({
          symbol,
          strategyId: plan.strategy,
          timeframe,
          lookbackBars: candles.length,
          feePct: base.feePct,
          slippagePct: base.slippagePct,
          strategyVersion: 'strategy-lab-audited-v3',
          note: `Audited Strategy Lab ${plan.id} ${timeframe}; non-overlapping positions; closed candles only`,
          createdBy: req.authUser!.username,
          summary: {
            signalCount: summary.signalCount,
            winRateAfterFeesPct: summary.winRateAfterFeesPct,
            netProfitPct: summary.netProfitPct ?? summary.avgNetMovePct,
            profitFactor: summary.profitFactor ?? 0,
            expectancyPct: summary.expectancyPct ?? summary.avgNetMovePct,
            maxDrawdownPct: summary.maxDrawdownPct,
            outOfSampleWinRatePct: summary.outOfSample?.winRatePct ?? null,
          },
        });
        return {
          id: `${plan.id}_${timeframe}`,
          labelAr: plan.labelAr,
          labelEn: plan.labelEn,
          strategy: plan.strategy,
          timeframe,
          minScore: plan.minScore,
          holdingBars: plan.holdingBars,
          categoryAr: plan.categoryAr,
          summary,
          record,
          sampleSufficient: summary.signalCount >= 30,
          winningTrades: summary.trades.filter((trade) => trade.netReturnPct > 0).sort((a, b) => b.netReturnPct - a.netReturnPct).slice(0, 5),
          winningTradesCount: summary.trades.filter((trade) => trade.netReturnPct > 0).length,
          losingTrades: summary.trades.filter((trade) => trade.netReturnPct <= 0).sort((a, b) => a.netReturnPct - b.netReturnPct).slice(0, 5),
          losingTradesCount: summary.trades.filter((trade) => trade.netReturnPct <= 0).length,
        };
      }));

      store.addAuditLog({
        actorUserId: req.authUser!.id,
        actorUsername: req.authUser!.username,
        action: 'strategy.lab_run',
        targetType: 'strategy_lab',
        targetId: symbol,
        summary: `Ran multi-timeframe Strategy Lab for ${symbol} (${usable.map((item) => item.timeframe).join(', ')})`,
        details: {
          symbol,
          timeframes: usable.map((item) => item.timeframe),
          barsByTimeframe: Object.fromEntries(usable.map((item) => [item.timeframe, item.candles.length])),
          strategies: plans.map((plan) => plan.id),
        },
        ipHash: req.actorIpHash || 'unknown',
      });

      res.json({
        ok: true,
        mode: 'historical_paper_simulation',
        liveOrdersEnabled: false,
        symbol,
        timeframe: timeframeRaw,
        timeframes: usable.map((item) => item.timeframe),
        barsAnalyzed: usable.reduce((sum, item) => sum + item.candles.length, 0),
        barsAnalyzedByTimeframe: Object.fromEntries(usable.map((item) => [item.timeframe, item.candles.length])),
        dataIssues: candleResults.filter((item) => item.error).map(({ timeframe, error }) => ({ timeframe, error })),
        assumptions: { feePct: 0.1, slippagePct: 0.05, closedCandlesOnly: true, minimumSampleSize: 30 },
        runs,
        methodology: {
          entry: 'Signal is evaluated at the close of a candle; entry is the next candle open.',
          exits: 'Fixed six-candle horizon for all three engines; no hidden target/stop optimization.',
          overlap: 'Only one open virtual position per strategy/timeframe; a new entry is allowed after the previous exit candle.',
          preExplosionLiquidity: 'Uses a rolling historical 24-hour quote-volume window. No synthetic fallback is used; signals are skipped until the full window is available.',
          multiTimeframe: 'Each strategy is evaluated only on its selected timeframe. Early Detection is excluded until independent higher-timeframe candles are supplied.',
          successDefinition: 'A win means realized net return is positive after round-trip fees and slippage. MFE alone is not a win.'
        },
        warningAr: 'هذه نتائج اختبار تاريخي وليست ضماناً للنتائج المستقبلية. الدخول يكون عند افتتاح الشمعة التالية، ولا تتداخل الصفقات داخل الاستراتيجية والفريم. الفوز يُحسب فقط إذا كان العائد المحقق موجباً بعد الرسوم والانزلاق. لا نستخدم تأكيداً متعدد الفريمات ما لم تتوفر بيانات مستقلة له.',
      });
    } catch (err) {
      res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'Strategy Lab simulation failed' });
    }
  });

  // ---- Demo Management ----
  router.get('/demo', (_req, res) => {
    res.json({
      ok: true,
      config: store.getDemoConfig(),
      demoSignals: store.listSignals({ isDemo: true }),
    });
  });

  router.put('/demo', (req: AuthenticatedRequest, res) => {
    const cfg = store.updateDemoConfig(req.body || {}, actorFromReq(req));
    res.json({ ok: true, config: cfg });
  });

  router.post('/demo/reset', (req: AuthenticatedRequest, res) => {
    const result = store.resetDemoData(actorFromReq(req));
    res.json({
      ok: true,
      ...result,
      config: store.getDemoConfig(),
      demoSignals: store.listSignals({ isDemo: true }),
    });
  });

  // ---- Audit, Data/Archive & Platform Settings ----
  router.get('/audit', (req, res) => {
    const limit = Number(req.query.limit) || 200;
    res.json({ ok: true, logs: store.listAuditLogs(limit) });
  });

  router.get('/data/summary', (_req, res) => {
    res.json({ ok: true, summary: store.getDataArchiveSummary() });
  });

  router.get('/data/export', (req: AuthenticatedRequest, res) => {
    store.addAuditLog({
      actorUserId: req.authUser!.id,
      actorUsername: req.authUser!.username,
      action: 'data.backup_export',
      targetType: 'platform_data',
      targetId: 'export',
      summary: 'Exported sanitized platform backup JSON',
      details: {},
      ipHash: req.actorIpHash || 'unknown',
    });
    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="cryptoscanner-backup-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.send(JSON.stringify(store.exportSanitizedBackup(), null, 2));
  });

  router.get('/settings', (_req, res) => {
    res.json({ ok: true, settings: store.getPlatformSettings() });
  });

  router.put('/settings', (req: AuthenticatedRequest, res) => {
    const updated = store.updatePlatformSettings(req.body || {}, actorFromReq(req));
    res.json({ ok: true, settings: updated });
  });

  return router;
}
