import { mergeUnifiedStrategyRegistry } from '../src/engine/proInsights.ts';
import type { PlatformPersistedState } from './platformStore.ts';
import { computePaperPortfolioStats, isPaperPositionOpen } from '../src/engine/paperTrading.ts';

export interface PgQueryable {
  query<R = Record<string, unknown>>(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: R[] }>;
}

/**
 * Idempotent normalized PostgreSQL DDL for ScalpingDZ PRO.
 * Uses only CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS
 * so existing data and deployments never suffer breaking drops or resets.
 */
export const PRO_DATABASE_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS strategies (
    id TEXT PRIMARY KEY,
    strategy_key TEXT UNIQUE NOT NULL,
    name_ar TEXT NOT NULL,
    name_en TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    active_version TEXT NOT NULL DEFAULT '1.0.0',
    config JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS strategy_versions (
    id TEXT PRIMARY KEY,
    strategy_id TEXT NOT NULL,
    version TEXT NOT NULL,
    status TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    updated_by TEXT NOT NULL DEFAULT 'system',
    config_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS pro_strategy_versions_strat_idx ON strategy_versions (strategy_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS strategy_evaluations (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    strategy_id TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    score NUMERIC NOT NULL DEFAULT 0,
    aligned BOOLEAN NOT NULL DEFAULT FALSE,
    conflicting BOOLEAN NOT NULL DEFAULT FALSE,
    insufficient_data BOOLEAN NOT NULL DEFAULT FALSE,
    evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb
  )`,
  `CREATE INDEX IF NOT EXISTS pro_strategy_eval_sym_idx ON strategy_evaluations (symbol, evaluated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS unified_signals (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    grade TEXT NOT NULL,
    composite_score NUMERIC NOT NULL DEFAULT 0,
    reliability_score NUMERIC NOT NULL DEFAULT 0,
    timeframe TEXT NOT NULL,
    entry_price NUMERIC NOT NULL DEFAULT 0,
    stop_loss NUMERIC NOT NULL DEFAULT 0,
    tp1 NUMERIC NOT NULL DEFAULT 0,
    tp2 NUMERIC NOT NULL DEFAULT 0,
    tp3 NUMERIC NOT NULL DEFAULT 0,
    btc_regime TEXT NOT NULL DEFAULT 'unavailable',
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb
  )`,
  `CREATE INDEX IF NOT EXISTS pro_unified_signals_idx ON unified_signals (symbol, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS paper_wallets (
    wallet_id TEXT PRIMARY KEY,
    starting_balance_usd NUMERIC NOT NULL DEFAULT 1000,
    cash_balance_usd NUMERIC NOT NULL DEFAULT 1000,
    realized_pnl_usd NUMERIC NOT NULL DEFAULT 0,
    auto_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    config JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS paper_positions (
    id TEXT PRIMARY KEY,
    wallet_id TEXT NOT NULL DEFAULT 'default',
    symbol TEXT NOT NULL,
    strategy_id TEXT NOT NULL DEFAULT 'scalpingExplosion',
    timeframe TEXT NOT NULL DEFAULT '5m',
    status TEXT NOT NULL,
    entry_price NUMERIC NOT NULL,
    current_price NUMERIC NOT NULL,
    qty NUMERIC NOT NULL,
    notional_usd NUMERIC NOT NULL,
    opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb
  )`,
  `CREATE TABLE IF NOT EXISTS paper_trades (
    id TEXT PRIMARY KEY,
    wallet_id TEXT NOT NULL DEFAULT 'default',
    symbol TEXT NOT NULL,
    strategy_id TEXT NOT NULL DEFAULT 'scalpingExplosion',
    timeframe TEXT NOT NULL DEFAULT '5m',
    execution_mode TEXT NOT NULL DEFAULT 'paper',
    entry_price NUMERIC NOT NULL,
    exit_price NUMERIC,
    net_pnl_usd NUMERIC NOT NULL DEFAULT 0,
    net_pnl_pct NUMERIC NOT NULL DEFAULT 0,
    fees_paid_usd NUMERIC NOT NULL DEFAULT 0,
    close_reason TEXT NOT NULL DEFAULT 'open',
    opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb
  )`,
  `CREATE INDEX IF NOT EXISTS pro_paper_trades_closed_idx ON paper_trades (closed_at DESC NULLS LAST, symbol)`,
  `CREATE TABLE IF NOT EXISTS paper_trade_events (
    id TEXT PRIMARY KEY,
    trade_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS performance_snapshots (
    id TEXT PRIMARY KEY,
    snapshot_scope TEXT NOT NULL,
    dimension_key TEXT NOT NULL,
    total_count INTEGER NOT NULL DEFAULT 0,
    wins_count INTEGER NOT NULL DEFAULT 0,
    losses_count INTEGER NOT NULL DEFAULT 0,
    win_rate_pct NUMERIC,
    avg_pnl_pct NUMERIC,
    captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb
  )`,
  `CREATE TABLE IF NOT EXISTS telegram_delivery_logs (
    id TEXT PRIMARY KEY,
    symbol TEXT NOT NULL,
    strategy_id TEXT NOT NULL,
    grade TEXT,
    chat_id TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    message_id TEXT,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb
  )`,
  `CREATE INDEX IF NOT EXISTS pro_tg_logs_created_idx ON telegram_delivery_logs (created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS system_health_logs (
    id TEXT PRIMARY KEY,
    component TEXT NOT NULL,
    status TEXT NOT NULL,
    latency_ms INTEGER,
    rate_limit_weight INTEGER,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
];

export async function ensureProDatabaseSchema(db: PgQueryable | null): Promise<{ ok: boolean; error?: string }> {
  if (!db) return { ok: false, error: 'Database pool is not configured' };
  try {
    for (const ddl of PRO_DATABASE_DDL) {
      await db.query(ddl);
    }
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[pro-db] Schema initialization skipped/warned: ${msg}`);
    return { ok: false, error: msg };
  }
}

export async function syncProStateToDatabase(
  db: PgQueryable | null,
  state: PlatformPersistedState
): Promise<void> {
  if (!db) return;
  try {
    const unified = mergeUnifiedStrategyRegistry(state.strategies, null);
    for (const strat of unified) {
      const ps = state.strategies.find((s) => s.strategyKey === strat.id);
      await db.query(
        `INSERT INTO strategies (id, strategy_key, name_ar, name_en, status, is_enabled, active_version, config, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, NOW())
         ON CONFLICT (strategy_key) DO UPDATE SET
           name_ar = EXCLUDED.name_ar,
           name_en = EXCLUDED.name_en,
           status = EXCLUDED.status,
           is_enabled = EXCLUDED.is_enabled,
           active_version = EXCLUDED.active_version,
           config = EXCLUDED.config,
           updated_at = NOW()`,
        [
          ps?.id || `strat-${strat.id}`,
          strat.id,
          strat.nameAr,
          strat.nameEn,
          strat.status,
          strat.status === 'ACTIVE' || strat.status === 'TESTING',
          strat.version,
          JSON.stringify(strat.config || {}),
        ]
      );

      for (const ver of strat.versionHistory) {
        const verId = `${strat.id}@${ver.version}`;
        await db.query(
          `INSERT INTO strategy_versions (id, strategy_id, version, status, note, updated_by, config_snapshot)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
           ON CONFLICT (id) DO NOTHING`,
          [
            verId,
            strat.id,
            ver.version,
            ver.status,
            ver.note || '',
            ver.updatedBy || 'system',
            JSON.stringify(ver.configSnapshot || {}),
          ]
        );
      }
    }

    const paper = state.paperPortfolio;
    if (paper) {
      const stats = computePaperPortfolioStats(paper);
      await db.query(
        `INSERT INTO paper_wallets (wallet_id, starting_balance_usd, cash_balance_usd, realized_pnl_usd, auto_enabled, config, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
         ON CONFLICT (wallet_id) DO UPDATE SET
           starting_balance_usd = EXCLUDED.starting_balance_usd,
           cash_balance_usd = EXCLUDED.cash_balance_usd,
           realized_pnl_usd = EXCLUDED.realized_pnl_usd,
           auto_enabled = EXCLUDED.auto_enabled,
           config = EXCLUDED.config,
           updated_at = NOW()`,
        [
          'default',
          paper.config?.startingBalanceUsd ?? 1000,
          paper.cashBalanceUsd ?? 1000,
          stats.realizedPnlUsd ?? 0,
          Boolean(paper.config?.autoTradingEnabled),
          JSON.stringify(paper.config || {}),
        ]
      );

      for (const pos of paper.positions.slice(0, 200)) {
        if (isPaperPositionOpen(pos.status)) {
          await db.query(
            `INSERT INTO paper_positions (id, wallet_id, symbol, strategy_id, timeframe, status, entry_price, current_price, qty, notional_usd, payload, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, NOW())
             ON CONFLICT (id) DO UPDATE SET
               status = EXCLUDED.status,
               current_price = EXCLUDED.current_price,
               qty = EXCLUDED.qty,
               payload = EXCLUDED.payload,
               updated_at = NOW()`,
            [
              pos.id,
              'default',
              pos.symbol,
              pos.stageAtEntry || 'scalpingExplosion',
              pos.timeframe || '5m',
              pos.status,
              pos.entryPrice,
              pos.currentPrice,
              pos.remainingQty,
              pos.initialNotionalUsd,
              JSON.stringify(pos),
            ]
          );
        } else {
          await db.query(
            `INSERT INTO paper_trades (id, wallet_id, symbol, strategy_id, timeframe, execution_mode, entry_price, exit_price, net_pnl_usd, net_pnl_pct, fees_paid_usd, close_reason, opened_at, closed_at, payload)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, to_timestamp($13 / 1000.0), to_timestamp($14 / 1000.0), $15::jsonb)
             ON CONFLICT (id) DO UPDATE SET
               net_pnl_usd = EXCLUDED.net_pnl_usd,
               net_pnl_pct = EXCLUDED.net_pnl_pct,
               close_reason = EXCLUDED.close_reason,
               closed_at = EXCLUDED.closed_at,
               payload = EXCLUDED.payload`,
            [
              pos.id,
              'default',
              pos.symbol,
              pos.stageAtEntry || 'scalpingExplosion',
              pos.timeframe || '5m',
              pos.executionMode || 'paper',
              pos.entryPrice,
              pos.currentPrice,
              pos.netPnlUsd,
              pos.netPnlPct,
              pos.feesPaidUsd,
              pos.status,
              pos.openedAt || Date.now(),
              pos.closedAt || Date.now(),
              JSON.stringify(pos),
            ]
          );
        }
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[pro-db] Sync warning: ${msg}`);
  }
}

export async function recordTelegramDeliveryLog(
  db: PgQueryable | null,
  entry: {
    id: string;
    symbol: string;
    strategyId: string;
    grade?: string;
    chatId?: string;
    status: 'sent' | 'failed';
    messageId?: string;
    errorMessage?: string;
    payload?: Record<string, unknown>;
  }
): Promise<void> {
  if (!db) return;
  try {
    await db.query(
      `INSERT INTO telegram_delivery_logs (id, symbol, strategy_id, grade, chat_id, status, message_id, error_message, payload)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
       ON CONFLICT (id) DO NOTHING`,
      [
        entry.id,
        entry.symbol,
        entry.strategyId,
        entry.grade || null,
        entry.chatId || '',
        entry.status,
        entry.messageId || null,
        entry.errorMessage || null,
        JSON.stringify(entry.payload || {}),
      ]
    );
  } catch {
    // Non-fatal telemetry write
  }
}

export async function recordSystemHealthLog(
  db: PgQueryable | null,
  entry: {
    id: string;
    component: string;
    status: string;
    latencyMs?: number | null;
    rateLimitWeight?: number | null;
    details?: Record<string, unknown>;
  }
): Promise<void> {
  if (!db) return;
  try {
    await db.query(
      `INSERT INTO system_health_logs (id, component, status, latency_ms, rate_limit_weight, details)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       ON CONFLICT (id) DO NOTHING`,
      [
        entry.id,
        entry.component,
        entry.status,
        entry.latencyMs ?? null,
        entry.rateLimitWeight ?? null,
        JSON.stringify(entry.details || {}),
      ]
    );
  } catch {
    // Non-fatal telemetry write
  }
}
