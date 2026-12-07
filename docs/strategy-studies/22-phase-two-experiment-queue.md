# Phase 2 — Individual Study Closure and Controlled Experiment Queue

> Status: research plan and prioritization only. This document does not claim that any candidate is profitable, validated, or suitable for activation.
> Scope: the 8 implemented entry evaluators, the Pre-Explosion composite, and the 64 open research-catalog records.
> Operating boundary: historical research and paper-only simulation. No live-order execution, account connection, or production activation is part of this phase.

## 1. What is complete, and what is not

### Completed source/research work

- The repository inventory distinguishes implemented entry evaluators, composite engines, phase/state classifiers, support components, filters, research models, and execution/management methods.
- The 64 research records have individual hypothesis, classification, likely overlap, data prerequisites, and proposed validation notes in studies 11–14.
- The source audit and global evaluation standard are recorded in studies 15–18.
- Causal backtest safeguards and lookback/indicator-readiness corrections were merged in PRs #80 and #83.
- CVD explicit-zero handling was merged in PR #82.
- A controlled Pre-Explosion leave-one-pillar-out runner was merged in PR #84.

### Still open

- A source-backed candidate description is not the same as a dedicated, independently testable evaluator.
- No complete historical dataset, point-in-time universe archive, or synchronized order-book/trade history is supplied by this repository document set. Data-dependent experiments remain blocked until their required data is available and quality-checked.
- The Pre-Explosion ablation runner provides an experiment harness, not empirical results. It must be run on a reproducible dataset before any conclusion is made.
- The 64-candidate library remains open; future candidates must be added with provenance and lineage.

## 2. Priority order for controlled experiments

The order below is based on closeness to existing code, ability to define a fair comparison, and data availability—not expected profitability.

| Priority | Experiment family | Baseline | Variant | Required prerequisite |
|---|---|---|---|---|
| P1 | Pre-Explosion pillar contribution | Current seven-pillar weights | Seven leave-one-pillar-out variants | Closed-candle OHLCV, audited weights, identical costs and exits |
| P2 | Explosion condition ablation | Current Explosion evaluator | RSI+BB; +Stoch RSI; +volume; +MACD; +reversal candle; +support | Same signal timestamp and exit policy |
| P3 | Breakout vs Donchian/Turtle | Current Breakout evaluator | Explicit Donchian 20/55 close-break; optional retest as a separate variant | Causal rolling channel and fixed next-bar entry |
| P4 | VWAP variants | Current rolling 24-bar VWAP confluence | Session-reset VWAP reclaim; reclaim-and-retest | Correct session boundaries and volume history |
| P5 | Liquidity-sweep variants | Existing sweep detector as a component | Fully specified sweep/reclaim entry hypothesis | Causal levels, explicit invalidation/exit, closed-candle event time |
| P6 | Momentum confirmation | Existing Momentum/Scalping baselines | RSI, MACD, Bollinger, EMA21, volume individually and as a frozen bundle | Prevent correlated evidence double-counting; define exact timing |
| P7 | Trend/mean-reversion/regime candidates | Simplest matching existing baseline | One precisely specified candidate at a time | Candidate-specific data, rule definition, and independent test |
| P8 | Multi-asset/statistical strategies | Simple market/asset benchmark | Pairs, cointegration, basket, lead-lag, market-neutral | Synchronized point-in-time universe, delisted assets, all-leg costs |
| P9 | Microstructure strategies | OHLCV-only baseline | Order-book imbalance, spread, tape/CVD, market impact | Historical synchronized L2/trade data with timestamps and provenance |
| P10 | ML and event-data candidates | Non-ML baseline | RF/XGBoost/SVM/HMM/TCN/Transformer or event model | Point-in-time labels/features, purged splits, calibration and drift checks |

## 3. Experiment contracts

Every experiment must declare these items before it is run:

1. **Hypothesis:** what observable market behavior should exist, and what result would falsify it.
2. **Identity:** candidate ID, version, original source, license/usage obligations, code commit, and parent strategy if it is a variant.
3. **Decision timestamp:** exact time at which all inputs became available; no later candle close, pivot confirmation, revised news, or future universe membership may leak backward.
4. **Entry and exit:** signal time, simulated entry time, order/fill assumptions, stop/target/time-stop, same-bar ambiguity rule, and overlapping-position policy.
5. **Data contract:** venue, symbol universe as-of each date, timeframe, missing bars, duplicates, stale observations, and source provenance.
6. **Costs:** fees, spread, slippage, delay, partial-fill assumptions, and liquidity/impact stress cases where relevant.
7. **Comparison contract:** same symbols, dates, timestamps, costs, exits, and folds for baseline and variant.
8. **Pre-registered primary metric:** select one primary decision metric and risk guardrails before inspecting the holdout. Report all secondary metrics without cherry-picking.
9. **Validation:** chronological IS/OOS, walk-forward, regime breakdown, uncertainty intervals, and a final untouched holdout.
10. **Trial log:** include every tested variant and parameter set, not only the best result.

## 4. Required report for every run

### Signal and return statistics

- Candidate count, eligible signal count, filled/assumed-filled count, completed observations, and rejected/unfilled count.
- Net expectancy per trade with uncertainty interval.
- Gross and net profit/loss, Profit Factor, hit rate with a Wilson interval, average win/loss, and payoff ratio.
- Net cumulative return and exposure/turnover, with the return denominator explicitly stated.

### Risk and distribution

- Maximum drawdown, drawdown duration, recovery time, and worst loss.
- Sharpe, Sortino, and Calmar only with explicit return frequency and annualization assumptions.
- MAE/MFE, volatility, skewness, kurtosis, and tail-loss summaries.
- Cost and slippage sensitivity; report the point where the result ceases to meet the pre-registered criterion.

### Robustness and uncertainty

- Per-fold and per-regime results, not only pooled averages.
- Confidence intervals and sample sizes.
- Performance degradation from in-sample to out-of-sample.
- Signal overlap and return/error correlation against existing strategies.
- Multiple-testing correction where a family of variants is compared.
- Reproducibility manifest: dataset version/hash, code SHA, configuration, run ID, and environment.

No universal trade-count, Sharpe, or Profit-Factor threshold is declared here. Required sample size must be justified by the uncertainty and power needed for the stated hypothesis; a small sample is marked inconclusive rather than passed by an arbitrary threshold.

## 5. Decision states

- **BLOCKED:** causal timing, data integrity, reproducibility, or cost assumptions are invalid or unavailable.
- **RESEARCH-ONLY:** a hypothesis is described but has not passed independent empirical validation.
- **INCONCLUSIVE:** evidence is too sparse or uncertainty too wide to support a decision.
- **REJECTED FOR THIS SPECIFICATION:** the pre-registered test fails or the candidate adds no defensible value under the tested conditions. Preserve the record and its lineage.
- **ELIGIBLE FOR FURTHER PAPER VALIDATION:** the specified test is robust enough to justify a separate frozen paper-only observation phase. This is not a claim of future profitability or authorization for live execution.

## 6. Composite-strategy admission rules

Do not combine candidates simply because they agree on direction.

A component may enter a composite research trial only if:
- its input is causally available and its own definition is stable;
- its incremental value is measured against the existing baseline;
- shared evidence with existing components is documented;
- signal overlap and conditional error correlation are measured;
- the composite is compared with each constituent and a simple baseline;
- weights and gates are frozen before the final holdout;
- the number of tried combinations is logged and corrected for selection bias.

Prefer distinct evidence families over repeated transformations of the same price event. A filter may improve drawdown or precision while reducing coverage; report that trade-off rather than calling it automatically better.

## 7. Data-readiness gates by candidate family

| Candidate family | Minimum research data | If unavailable |
|---|---|---|
| OHLCV trend, momentum, breakout, reversal | Complete closed candles and historical universe membership | Keep source/specification-only |
| Session VWAP | OHLCV with reliable session/time-zone definition | Do not substitute rolling VWAP silently |
| Order flow / CVD / imbalance | Timestamped trades or exchange taker fields; provenance and coverage | Mark OHLCV proxy as estimated; do not call it tape/order-flow truth |
| Order book / market impact | Synchronized historical bid/ask/depth snapshots and trades | Block empirical validation |
| News/social/on-chain | Point-in-time publication/observation timestamps and revision history | Do not backfill current revised values into past dates |
| Pairs/cointegration/baskets | Synchronized prices, historical universe, all-leg costs and corporate/token events | Keep as model research |
| ML classifiers | Causal features, non-overlapping labels, purged chronological splits, calibration data | Do not train or report predictive performance |

## 8. Research references

These sources inform validation methodology, not the profitability of any particular crypto strategy:

- Bailey, Borwein, López de Prado & Zhu, *The Probability of Backtest Overfitting* — PBO and combinatorially symmetric cross-validation: https://doi.org/10.21314/jcf.2016.322
- Bailey & López de Prado, *The Deflated Sharpe Ratio* — selection bias, multiple testing, and non-normal returns: https://doi.org/10.3905/jpm.2014.40.5.094
- Sullivan, Timmermann & White, *Data-Snooping, Technical Trading Rule Performance, and the Bootstrap* — Reality Check and rule-universe data snooping: https://doi.org/10.1111/0022-1082.00163
- White, *A Reality Check for Data Snooping*: https://doi.org/10.1111/1468-0262.00152
- CFA Institute, *Backtesting and Simulation*: https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/backtesting-and-simulation

## 9. Immediate next work items

1. Run PR #84's Pre-Explosion ablation harness only after the dataset manifest and costs are fixed.
2. Add dedicated research-only evaluators for Explosion condition ablations and Donchian/Turtle only after their exact rules and causal timing are specified.
3. Audit CVD provenance and coverage end-to-end; explicit zero handling alone does not solve measured-vs-estimated data mixing.
4. Audit all strategy callers for closed-candle contracts and pivot/divergence availability timestamps.
5. Build a point-in-time historical universe and data-quality report before broad multi-symbol performance claims.
6. Add a run manifest and report schema so experiments can be independently reproduced.
7. Keep all strategy combinations and activation decisions outside the individual-study phase.
