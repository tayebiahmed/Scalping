# Paper Trading Center — Implementation Contract

## Scope and safety boundary
This feature is a virtual simulation only. It must never submit exchange orders, request trading permissions, store exchange trading credentials, or expose a route capable of placing live orders. Binance integration is read-only market data only.

## Existing foundation
- `src/engine/paperTrading.ts` already contains virtual portfolio primitives.
- `PaperPortfolioConfig`, `PaperPortfolioState`, `PaperTradePosition`, and `PaperPortfolioStats` already exist in `src/engine/types.ts`.
- `PlatformStore` persists a JSONB snapshot in `cryptoscanner_platform_state`; keep using that persistence path.
- `createAdminPlatformRouter` already applies authentication, active-account, admin-role, and non-demo middleware.
- Historical backtesting is exposed through `POST /api/backtest`.
- Binance market data is already available through `binanceService`.

## Required behavior
1. A dedicated Admin-only Paper Trading Center page.
2. A single virtual portfolio with configurable starting balance, position sizing, fee rate, slippage rate, and maximum concurrent positions.
3. Auto-entry is opt-in and may only consume a real, eligible signal after its Telegram delivery success has been recorded. Demo signals and unverified signals are never eligible.
4. Store the source signal ID, strategy, timeframe, score, analysis snapshot, and entry timestamp with every simulated position.
5. Idempotency: never open more than one virtual position for the same source signal.
6. Price updates use read-only Binance ticker data. Execution prices in simulation must include configured slippage and fees.
7. TP1/TP2/TP3 and stop-loss processing must use deterministic, conservative candle/tick ordering. If available data cannot establish which threshold occurred first, mark the event ambiguous rather than inventing a favorable fill.
8. Never fabricate entry, stop-loss, or take-profit levels. Reject incomplete or invalid signals with a visible reason.
9. Portfolio metrics: cash, marked-to-market equity, realized/unrealized PnL, net PnL after fees, win rate, profit factor, maximum drawdown, average win/loss, exposure, and trade count.
10. Full event history and audit trail for start, pause, config changes, manual virtual close, reset, and rejected entries.
11. State survives process restarts using the existing PlatformStore/PostgreSQL snapshot persistence.
12. No member-facing controls. Members must not be able to start, pause, configure, close, or reset the virtual portfolio.

## Admin API (proposed)
- `GET /api/admin/paper-trading`: state, stats, config, recent positions, and audit events.
- `PATCH /api/admin/paper-trading/config`: validated simulation-only configuration.
- `POST /api/admin/paper-trading/start` and `/pause`: enable/disable virtual entry and monitoring.
- `POST /api/admin/paper-trading/positions/:id/close`: virtual close only.
- `POST /api/admin/paper-trading/reset`: explicit confirmation token and audit event required.

All routes remain behind the existing Admin + active account + non-demo middleware.

## Test requirements
- Reject missing/invalid levels; no synthetic fallback levels.
- Reject duplicate source signal IDs and duplicate open symbols where policy requires.
- Fee and slippage calculations on entry and exit.
- TP1/TP2/TP3 partial closes and stop-loss behavior.
- Conservative handling when stop and target may both be crossed within one candle.
- Max-open-position and insufficient-virtual-cash guards.
- Persistence/restart round trip.
- Admin-only authorization and demo isolation.
- Verify that no network path, dependency, environment variable, or route can submit a live order.

## Delivery sequence
1. Add persisted paper portfolio state and validation/migration.
2. Harden the existing paper engine (strict levels, source-signal idempotency, slippage, conservative fills).
3. Add Admin-only routes and audit events.
4. Connect only Telegram-confirmed eligible signals to the virtual engine.
5. Add the dedicated responsive Admin UI.
6. Add automated tests and run typecheck/build/tests.
7. Open a draft PR for review; do not merge or deploy without explicit approval.

## Reporting standard
Backtests and paper results are observations, not guarantees. The UI must show sample size, test period, fees/slippage assumptions, drawdown, and limitations alongside headline performance.