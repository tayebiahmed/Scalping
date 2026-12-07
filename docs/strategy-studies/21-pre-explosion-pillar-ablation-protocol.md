# Pre-Explosion Leave-One-Pillar-Out Ablation Protocol

## Purpose

Measure the incremental contribution of each of the seven Pre-Explosion score pillars without changing the underlying market data, entry timing, exit policy, or simulated costs.

This is a diagnostic research experiment. It does not optimize weights, prove profitability, or authorize activation.

## Baseline and variants

The runner creates eight runs:

1. Baseline using the configured default pillar weights.
2. Without Accumulation.
3. Without Squeeze.
4. Without Order Flow.
5. Without Structure.
6. Without Momentum.
7. Without MTF.
8. Without Liquidity.

For each variant, the selected pillar is set to zero and the remaining six weights are proportionally normalized back to 100. The evaluator and all other backtest settings remain unchanged.

## Controlled inputs

All eight runs use the same:
- symbol and timeframe
- final closed-candle lookback window and historical cutoff
- minimum score and allowed phase rules
- holding horizon and stop/target policy
- fee and slippage assumptions
- next-bar-open entry and conservative same-bar stop/target tie-break

No current ticker, order book, or live exchange data is injected into the historical run.

## Reported deltas

Each variant is compared with the baseline for:
- trade-count change
- net return change
- Profit Factor change
- net expectancy change
- maximum drawdown change
- out-of-sample expectancy change

The report also returns the effective normalized weights so the experiment is auditable.

## Interpretation rules

- A higher score or fewer trades is not automatically better.
- A pillar may add value by reducing bad trades even if it reduces total trade count.
- Compare the out-of-sample results, regime breakdown and fee/slippage sensitivity, not only aggregate results.
- Require enough independent trades and stable chronological folds before drawing conclusions.
- The seven pillars are not guaranteed to be statistically independent. The source audit identified potential shared evidence across volume, momentum, EMA/VWAP, liquidity sweeps and lifecycle features. Leave-one-pillar-out results therefore measure marginal contribution under the current engine, not causal independence.
- Do not tune weights on the same out-of-sample segment used for final evaluation. Any follow-up tuning requires a fresh holdout or walk-forward process.

## Scope

The runner is research-only and does not change live scanning, strategy activation, paper auto-execution, Telegram delivery, or production deployment. It is limited to the existing Pre-Explosion pillar weights; other candidate comparisons (Session VWAP, Donchian/Turtle, breakout retest, and Explosion sub-condition ablations) require their own explicit evaluator variants before they can be compared fairly.
