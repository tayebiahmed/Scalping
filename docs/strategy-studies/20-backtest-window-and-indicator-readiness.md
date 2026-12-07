# Backtest Window and Indicator Readiness Contract

## Purpose

This note defines the historical data window used by `runBacktest` and the minimum number of closed candles required before each supported evaluator is called. It is a data-correctness contract, not evidence of strategy profitability.

## Window semantics

- Open or invalid candles are removed first, using `asOfMs` when supplied.
- A positive `lookbackBars` selects exactly the final N closed candles. The count includes both warmup history and the period eligible for signal evaluation.
- A non-positive or invalid `lookbackBars` retains the legacy behavior of using all supplied closed candles.
- The first evaluation index is `requiredWarmupBars - 1`, so a requirement of 200 means the evaluator receives 200 candles on its first eligible bar.
- Entry remains at the next candle open. The historical signal and its indicators only use candles through the signal candle.
- If the selected window is shorter than the warmup plus the required holding horizon, the run naturally produces no eligible evaluations.

This definition makes the same trailing window reproducible when callers supply different amounts of older history. For example, a 1m Scalping run needs 200 closed bars inside the selected window; the evaluator first runs on the 200th bar, and the following bar is used for the simulated entry. If the requested window cannot contain the warmup plus the configured holding horizon, no evaluation is performed.

## Current minimum history

| Evaluator | Minimum closed bars | Reason |
|---|---:|---|
| Scalping | 200 | Its score explicitly checks whether price is above EMA200; do not award that condition while EMA200 is unavailable |
| Early Detection | 120 | 20-bar Bollinger calculation with up to 100 width observations |
| Pre-Breakout | 120 | 20-bar Bollinger calculation with up to 100 width observations |
| Scalping Explosion | 120 | Uses the same Bollinger width-history context and recent structure |
| Pre-Explosion | max(120, full 24-hour bar count) | Requires a complete rolling 24-hour quote-volume window as well as indicator history |
| Momentum | 60 | Current evaluator treats EMA200 as optional; its other lookbacks fit within the 60-bar baseline |
| Breakout | 60 | Current evaluator treats EMA200 as optional; resistance and other current lookbacks fit within the 60-bar baseline |
| Explosion | 60 | Current indicator dependencies fit within the 60-bar baseline |

The 24-hour count is derived from the selected timeframe (for example, 1,440 bars at 1m, 288 at 5m, and 96 at 15m). The engine does not fill missing history with live ticker data.

## Important boundaries

- These values describe the current source implementation and must be revisited whenever an evaluator adds a longer dependency.
- EMA200 being optional in Momentum and Breakout is existing evaluator behavior; this change does not silently turn it into a mandatory filter.
- The warmup count is not a claim that the underlying EMA or strategy is statistically mature.
- `lookbackBars` limits the complete input window; it does not mean “N evaluation bars plus extra hidden history.”
- This work changes only historical research calculations. It does not activate strategies, change weights, submit orders, or deploy production.

## Regression coverage

The test suite verifies that the same final N candles produce the same backtest result regardless of older prefix candles, and checks the warmup contract for each strategy family.
