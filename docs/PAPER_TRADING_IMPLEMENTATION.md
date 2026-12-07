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

## Automatic paper-selection and lifecycle contract (ScalpingDZ)

### Automatic candidate selection
- The simulator may continuously rank eligible, fresh market observations from the existing strategy engines; it must not treat a raw score as a probability of profit.
- Candidate ranking must use a documented, versioned score composed of: data freshness/completeness, independent strategy-family agreement, multi-timeframe consistency, market-regime compatibility, liquidity/spread quality, and out-of-sample strategy evidence.
- Correlated indicators/strategies must be grouped so duplicate evidence does not inflate agreement.
- The selector chooses at most the highest-ranked candidate that passes every hard gate. If no candidate passes, it records “no eligible opportunity” and does not open a position.
- Candidate selection must be deterministic for a given market snapshot and configuration; persist the snapshot, rule version, score components, rejected candidates, and rejection reasons.
- Only configured supported timeframes (initially 3m, 5m, 15m) are eligible. The timeframe is selected by the selector, not manually guessed from a display label.
- Entry, stop, and target levels must come from the selected strategy's validated output. Missing, stale, crossed, or structurally invalid levels cause rejection; no synthetic levels are allowed.

### Automatic virtual entry and management
- When the Admin enables paper auto mode, the scheduler may open a virtual position for the selected candidate only after all eligibility, balance, duplicate, cooldown, market-data freshness, and risk gates pass.
- Entry price is a simulated fill derived from the observed read-only market price plus configured conservative slippage; record observed price, fill price, timestamp, fees, and source snapshot separately.
- Position management runs automatically against read-only price updates and applies the configured stop, staged exits, trailing logic, time stop, and invalidation rules. Every transition is append-only and auditable.
- Exit evaluation must be conservative when intrabar ordering is ambiguous; do not assume the favorable threshold was reached first.
- The engine must never switch an open position to a different strategy or rewrite its original entry rationale. Any later analysis is stored as a new event.
- After exit, persist gross/net outcome, fees, slippage, holding time, max favorable/adverse excursion when measurable, exit reason, strategy/version, timeframe, and the full decision lineage.
- Re-entry on the same symbol/event is blocked by idempotency and cooldown rules unless a separately versioned policy explicitly permits it.

### Hard safety gates
- This automatic mode is simulation-only. Enforce `executionMode: "paper"` at the API boundary and in persisted state; reject `live_binance` or any other execution mode for this feature.
- No exchange trading credentials, signed order endpoints, live order routes, or real-money order permissions may be used by the simulator. Market data access remains read-only.
- Stop/pause, daily virtual loss cap, max concurrent positions, max per-position virtual notional, stale-data guard, and consecutive-loss cooldown are mandatory.
- A failed data feed, persistence write, risk check, or reconciliation pauses new virtual entries and records the reason. Existing virtual positions continue to be marked only when valid data is available.
- Auto mode is opt-in, Admin-only, visibly labelled “محاكاة آلية”، and must never be described as live trading.

### Dashboard presentation contract
- Remove the large candlestick chart from the main dashboard; retain full charting only in the dedicated Market Live workspace.
- Replace the chart area with compact selectable opportunity tiles: early activity, scalping, momentum, breakout, rebound/recovery, unusual volume, and multi-engine agreement.
- The automated simulator panel shows mode, scheduler health, selected candidate, selected timeframe, simulated entry/exit status, open virtual positions, daily virtual PnL, risk guard status, and the latest skip/pause reason.
- A candidate detail drawer shows the evidence and strategy lineage, the observed reference price, simulated fill assumptions, and why the candidate was selected or rejected.
- Use the established dark graphite/navy surface with emerald neon as the primary accent, and blue, violet, cyan, and gold as secondary accents. Keep text contrast high and avoid large continuously animated elements.

### Activation and verification
- Documentation or a UI toggle alone does not mean auto mode is active.
- Activation is complete only after implementation, schema/API validation, persistence/restart tests, deterministic selector tests, simulator lifecycle tests, admin authorization tests, and a full build/test run on the exact commit.
- The default remains paused until an Admin explicitly enables simulation mode in the application. No deployment or production activation is implied by a code commit or pull request.


## Environment separation: Local Paper vs Binance Spot Testnet vs Real

### Product naming and navigation
- Rename the existing simulator navigation label to **Local Paper Trading** / **المحاكاة المحلية**. Keep its portfolio and fills fully internal to ScalpingDZ.
- Add a separate **Binance Spot Testnet** workspace with a permanent TESTNET badge and a distinct purple visual identity. It is a test-data/connection-observation workspace only; it must not submit exchange orders or request account-trading permissions.
- Keep **Real Trading** as a separate informational, read-only workspace with a persistent REAL / غير مفعّل label. Do not add API-key forms, order controls, enablement switches, or live execution routes.
- Never use a shared balance, position table, PnL aggregate, credential store, or execution service across these three workspaces.

### Testnet workspace contract (read-only)
- Use only public, unsigned Testnet market-data endpoints for connectivity and market-data diagnostics. Do not implement signed/private account endpoints, order placement, order cancellation, or order modification.
- Display environment name, configured public base URL, connection state, last successful fetch time, data age, symbol availability, and sanitized error details.
- If the Testnet feed is unavailable or stale, show DISCONNECTED / STALE and do not silently fall back to production market data.
- Tag every stored observation with `environment: "binance_spot_testnet"`; local simulator records must use `environment: "local_paper"`. Reject cross-environment joins and portfolio aggregation.
- Do not store API secrets in frontend state, logs, analytics, database snapshots, or documentation. This read-only workspace should not require API credentials.
- Provide a manual connection check and a read-only market-data refresh. Do not add continuous polling unless explicitly bounded, rate-limited, and visible to the Admin.
- The Testnet workspace is for validating UI states, data freshness, symbol mapping, and error handling. It is not an exchange-order simulator.

### Environment isolation and acceptance checks
- Add a visible environment label to every card, position, event, export, and history row.
- Enforce environment separation in server-side schemas and query filters, not only by frontend tabs.
- Verify that local paper positions never appear in Testnet history and Testnet observations never affect local paper balances or PnL.
- Verify that no production Binance base URL, signed request, API secret, or order endpoint is reachable from the Testnet workspace.
- Verify stale-feed, timeout, rate-limit, malformed-response, and unavailable-symbol UI states.
- Verify the Real Trading workspace is read-only and contains no credential input or order action.
- Keep all three workspaces visibly distinct on desktop and mobile, including RTL layouts.
- Do not mark Testnet as connected or enabled until a real connectivity check succeeds. Do not claim implementation or activation based on this document alone.
