# Strategy Lab — Paper Trading Test Matrix

## Purpose
Run independent, isolated virtual portfolios to compare strategies using the same market-data window and execution assumptions. This is research and simulation only; no strategy or setup is guaranteed to profit.

## Strategy tracks
- `scalping_fast`: short-horizon setups evaluated on supported 1m/3m/5m candles. Require closed-candle confirmation, liquidity/volume checks, spread ceiling, and explicit stop/targets. Reject stale quotes and excessive spread.
- `confirmed_setup`: lower-frequency setups requiring a higher confluence threshold, closed-candle confirmation, and higher-timeframe alignment. Label these "high-confirmation", never "guaranteed".
- `hybrid`: evaluate both tracks independently and route each eligible source signal to its matching virtual portfolio. Do not combine their PnL or risk limits.

## Isolation and reproducibility
- Each track owns a separate virtual balance, positions, equity curve, and event log.
- Use the same starting balance and fee/slippage assumptions for fair comparison.
- Persist strategy ID, strategy version, parameters, signal ID, symbol, timeframe, source candle close time, entry/exit assumptions, and rejection reason.
- Idempotency key: strategy ID + source signal ID + source candle close time.
- Never count a signal before its source eligibility and Telegram delivery success are verified by the server's existing persisted signal record.
- Demo, preview, stale, incomplete, or unverified signals are ineligible.

## Execution assumptions
- Read-only exchange market data only.
- Apply configurable fee and adverse slippage on both entry and exit.
- Prefer closed-candle data. If a candle crosses both stop and target and tick ordering is unavailable, use the conservative stop-first assumption and mark the fill as ambiguous.
- Do not synthesize missing entry, stop-loss, or target levels.
- Include spread and liquidity filters for short-horizon tests.
- Enforce per-track max positions, exposure, and daily-loss circuit breakers in virtual accounting.

## Evaluation
Report per strategy and per timeframe:
- sample count and date range;
- net PnL after fees/slippage, win rate, expectancy, profit factor;
- max drawdown, average win/loss, exposure, and consecutive losses;
- rejected-signal count and rejection reasons;
- in-sample and out-of-sample / walk-forward results.

Do not rank a strategy as viable from a small sample. Show "insufficient sample" until the configured minimum number of closed trades is reached. Preserve all runs and their assumptions so results can be reproduced.

## Controls and safety boundary
- Admin-only start, pause, configuration, virtual close, and reset.
- Reset requires explicit confirmation and writes an audit event.
- No member-facing controls.
- No trading credentials, trading permissions, exchange order endpoints, or live order execution code.
- UI labels must say "virtual", "simulated", or "paper". Never use "guaranteed trades".
- Paper performance is not a promise or forecast of real-world performance.
