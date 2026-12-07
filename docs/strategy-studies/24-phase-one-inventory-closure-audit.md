# Phase 1 — Full Strategy Inventory Closure Audit

> Snapshot: audited against `src/engine/strategyCatalog.ts` on main after PR #88. This closes the current inventory pass, not the permanently open library. Future discoveries must be appended with source and lineage.
> This is a source-level inventory, not a performance or profitability claim.

## Verified inventory totals

| Class | Count | Meaning |
|---|---:|---|
| Implemented entry evaluators | 8 | Independent entry evaluators |
| Implemented composite engines | 1 | Pre-Explosion Radar |
| Supporting capabilities | 9 | Confirmation evaluators, features and filters |
| Research candidates | 64 | Research records, not implemented strategies |
| Execution / management methods | 3 | Time-Based Exit, DCA, Grid |
| Research models | 5 | GARCH, Logistic Regression, LSTM, GRU, DQN |
| **Typed catalog total** | **90** | Six mutually exclusive catalog classes |

The Pro UI registry's 32 records are a separate presentation projection and must not be added to the 90 typed records as additional strategies.

## Eight implemented entry evaluators

| # | Canonical ID | Name | Runtime ID |
|---:|---|---|---|
| 1 | `scalping-explosion` | Scalping Explosion | `scalpingExplosion` |
| 2 | `early-detection` | Advanced Early Detection | `earlyDetection` |
| 3 | `explosion` | Explosion / Oversold Rebound | `explosion` |
| 4 | `pre-breakout` | Pre-Breakout | `preBreakout` |
| 5 | `momentum` | Momentum | `momentum` |
| 6 | `scalping` | Scalping | `scalping` |
| 7 | `breakout` | Breakout | `breakout` |
| 8 | `trend-pullback-scalper` | Trend Pullback Scalper | `trendPullbackScalper` |

Seven use the standard backtest path; Trend Pullback has a dedicated path. A backtest path is not proof of profitability. The previously documented negative Trend Pullback result applies only to its tested specification.

## Composite engine and seven pillars

Pre-Explosion Radar is one composite engine, not seven independent strategies. Current weights:
- Accumulation 20
- Squeeze 15
- Order Flow 20
- Structure 15
- Momentum 10
- Multi-Timeframe 10
- Liquidity 10

Weights sum to 100 but are not empirically optimized or validated. Evidence overlap/double-counting remains a research question. PR #84 supplies a baseline plus seven leave-one-pillar-out runs; it is a harness, not empirical evidence until run on eligible historical data.

## Nine supporting capabilities

1. Multi-Timeframe Alignment — confirmation/context.
2. Pump Candidate Classifier — candidate/stage classification.
3. Ignition Confluence — aggregates strategy/evidence votes.
4. Investment Outlook — longer-horizon assessment.
5. Accumulation Detection — Pre-Explosion evidence.
6. Volatility Squeeze Detection — compression evidence.
7. Liquidity Sweep Detection — liquidity event component.
8. Order Flow / CVD / Order Book — microstructure features.
9. Entry Timing / Anti-Chop / Liquidity / BTC Guards — eligibility and risk filters.

None is counted as a standalone entry evaluator. A component can become a separate candidate only after independent entry, invalidation, timing and exit rules are specified.

## Sixty-four research candidates

The catalog contains 21 initial records plus 43 additional records. They span:
- Indicator and price-action candidates: EMA retest, SuperTrend, Bollinger/Stochastic bounce, Ichimoku, RSI divergence, Donchian/Turtle variants, VWAP, session breakout, support/resistance and chart patterns.
- Trend, momentum, reversal and mean-reversion families: time-series/cross-sectional/intraday momentum, adaptive trend, Z-Score, Keltner and intraday reversal.
- Statistical and relative-value research: pairs, cointegration, statistical arbitrage, basket relative value, lead-lag and market-neutral spread.
- Regime, volatility, microstructure and risk: regime switching, change points, volatility expansion, tail risk, volume profile, spread dynamics and market impact.
- ML/decision candidates: Random Forest, XGBoost, SVM, HMM, Bayesian decision, TCN, Transformer, ensemble learning and Momentum Confirmation.
- Event/on-chain/sentiment candidates: network activity, exchange flows, social sentiment, news events, developer activity and token supply/unlocks.

Exact IDs, descriptions, overlap notes and data prerequisites remain in `src/engine/strategyCatalog.ts` and studies 11–14. This is a heterogeneous list: some records are families, classifiers, features or variants, not fully specified entry systems. Momentum Confirmation remains pending and is not represented as merged runtime code.

## Methods and models

Execution / management: Time-Based Exit, DCA, Grid.

Research models: GARCH(1,1), Logistic Regression, LSTM, GRU, DQN.

These are separate from entry strategies. Their catalog presence does not imply a production implementation or validated decision rule.

## Important implementation distinctions

- MTF is a confirmation layer, not a separate entry generator.
- Current VWAP was identified as rolling 24-bar VWAP, not session-reset VWAP.
- Current Breakout is not formal Donchian 20/55 Turtle logic.
- Liquidity-sweep detection exists as a component; standalone Sweep-Reclaim entry logic is not verified.
- CVD now exposes `exchange_measured`, `ohlcv_estimated`, or `mixed` provenance, measured/estimated bar counts, and volume-weighted measured coverage.
- Provenance metadata does not create missing historical trade-tape or order-book data. Microstructure validation remains blocked without synchronized historical sources.

## Phase 1 closure criteria

The current inventory pass is documented as closed because records are typed, implemented entries are separated from composite/support records, candidates retain research-only status, implementation and evidence are not conflated, and all study documents are indexed in the README.

This does not close the library to future additions, and it does not mean individual strategy studies or empirical validation are complete. No strategy is enabled, combined, or declared profitable by inventory closure.

Primary source: `src/engine/strategyCatalog.ts`.
