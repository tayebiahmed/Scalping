# ScalpingDZ — Unified Strategy Inventory

**Scope:** read-only inventory and canonical naming.  
**Branch:** `feature/pro-canonical-strategy-library`  
**Baseline reviewed:** `main` at the time this branch was created.  
**Important:** This work does not alter scanner scoring, strategy activation, paper execution, or any live order path.

## 1. Counting policy

There is no fixed number of strategy families and no target count. We keep every distinct method found, while separating:

1. Independent entry strategies.
2. Composite strategy engines.
3. Supporting evaluators and evidence components.
4. Filters and risk guards.
5. Research candidates not implemented in this repository.
6. Execution/position-management methods.
7. Statistical or machine-learning models.

A component is not promoted to a standalone strategy merely because it has a name or a score. A standalone strategy must eventually have its own hypothesis, entry trigger, invalidation, exit logic, eligible market regimes, and independent test coverage.

## 2. Verified implementation count

The inspected source contains **9 distinct strategy/engine implementations** under the counting policy below:

- **8 entry-oriented strategies:** seven evaluators in `src/engine/strategies.ts`, plus Trend Pullback Scalper.
- **1 composite engine:** Pre-Explosion Radar.
- **MTF alignment is not counted as an entry strategy.** It is a registered legacy `StrategyId` and a confirmation layer.

The eight entry strategies are:
1. Scalping Explosion — `evaluateScalpingExplosion`
2. Advanced Early Detection — `evaluateEarlyDetection`
3. Explosion — `evaluateExplosion`
4. Pre-Breakout — `evaluatePreBreakout`
5. Momentum — `evaluateMomentum`
6. Scalping — `evaluateScalping`
7. Breakout — `evaluateBreakout`
8. Trend Pullback Scalper — `evaluateTrendPullback`

The composite engine is:
9. Pre-Explosion Radar — `evaluatePreExplosionEngine`

### Backtest status

- The standard `runBacktest` includes Pre-Explosion and the seven evaluators above except Trend Pullback.
- Trend Pullback has dedicated walk-forward and portfolio backtest functions.
- MTF alignment is not a standalone backtest strategy.

### Legacy identifiers

The legacy `StrategyId` type contains nine values: `scalpingExplosion`, `earlyDetection`, `explosion`, `preBreakout`, `momentum`, `scalping`, `breakout`, `mtf`, and `trendPullbackScalper`. This is not the same as nine standalone entry strategies: MTF is a confirmation layer, while Pre-Explosion is a separate engine outside that union.

Default settings enable eight of the nine legacy IDs; Trend Pullback is disabled by default. This inventory does not change those settings.

## 3. Supporting capabilities — not extra standalone strategies

The following are present as components or supporting evaluators:

- `evaluatePumpCandidate`: pump-candidate classification.
- `evaluateIgnitionConfluence`: combines strategy votes and evidence.
- `evaluateInvestmentOutlook`: investment-horizon assessment.
- `evaluateMultiTimeframe` / `buildTimeframeBiasRow`: timeframe alignment.
- `analyzeAccumulation`: accumulation evidence inside Pre-Explosion.
- `analyzeVolatilitySqueeze`: volatility-compression evidence.
- `detectLiquiditySweep`: liquidity-sweep detection; not yet a separately tested Sweep-Reclaim strategy.
- `computeOrderFlowIntelligence`, CVD and order-book depth/walls: microstructure evidence.
- Anti-chop, entry-timing, order-flow trap, pre-execution liquidity, BTC-regime and target-feasibility guards: filters and protection layers.

EMA, RSI, Bollinger Bands, MACD, Stochastic RSI, ATR, VWAP, volume ratios, OBV, CCI, SuperTrend, Ichimoku and divergence calculations are features/indicators unless assembled into a complete independent rule set.

## 4. Research candidates collected from the supplied research notes

These are **not verified as implemented** in the inspected source. They are preserved as candidates for later specification and testing:

1. EMA 9/21 Cross and Retest
2. MultiMA TSL
3. SuperTrend Dynamic Volatility
4. Bollinger + Stochastic Bounce
5. BinHV45
6. ClucMay72018
7. CombinedBinHAndCluc
8. Order Book Imbalance and Tape Reading as an independent entry method
9. VWAP Intraday Confluence / VWAP Reclaim
10. Session Breakout / ICT Killzones
11. Pure Impulse Momentum Continuation
12. MACD + RSI + CCI
13. SuperTrend Trend Following
14. Extended Turtle System
15. Ichimoku Cloud
16. RSI Divergence as a standalone rule set
17. Trend-Momentum Stack
18. Mean Reversion
19. Liquidity Sweep Reclaim
20. Turtle Soup Pattern
21. On-Chain / News Momentum

Some have partial building blocks in the current platform. Partial feature presence does not count as a complete strategy implementation.

## 5. Execution methods — separate from entry strategies

- Time-Based Exit: exit rule that can be attached to another strategy.
- DCA: position-sizing/averaging method, not a standalone directional signal.
- Grid: order-placement/position-management method, not a standalone directional signal.

## 6. Quantitative and ML research models — separate from strategies

- GARCH(1,1) volatility forecasting
- Logistic Regression classification
- LSTM
- GRU
- Deep Q-Network (DQN)

These models require a fully specified data pipeline, chronological validation, leakage controls, and a separate decision policy before they can be considered strategy candidates.

## 7. Overlap and conflict notes

- Scalping, Momentum, Breakout and Scalping Explosion reuse EMA, RSI, MACD, volume and trend evidence.
- Pre-Explosion also consumes momentum, structure, order-flow, liquidity and MTF evidence.
- MTF is confirmation evidence, not another independent vote.
- Liquidity Sweep detection is already present as a component; do not add a duplicate detector under a new name.
- VWAP is already used in current logic; VWAP Reclaim remains a candidate until its trigger and invalidation are independently specified.
- Trend Pullback already exists; do not create a second implementation with the same hypothesis.

A later conflict matrix must distinguish: (a) truly opposing directional votes, (b) different time horizons, (c) different market regimes, and (d) correlated evidence that only appears to be multiple confirmations.

## 8. Canonical source file

`src/engine/strategyCatalog.ts` is a read-only metadata catalog. It deliberately does not replace `StrategyId`, change evaluator calls, change default settings, or route orders. It separates verified implementations, supporting components, research candidates, execution methods, and research models.

## 9. Next stages — not performed by this inventory commit

1. Inspect each evaluator line-by-line and write precise entry, confirmation, invalidation, stop and exit specifications.
2. Map pairwise complementarity and conflicts without counting correlated indicators multiple times.
3. Design a regime-aware evaluation protocol with fees, slippage, closed candles, chronological out-of-sample tests, walk-forward folds and drawdown controls.
4. Compare strategies on consistent datasets and comparable horizons.
5. Only after review, decide which strategies deserve dedicated implementations or further tests.

No profitability claim in the supplied research notes is treated as verified performance. All reported win rates, returns, Sharpe ratios and drawdowns remain unverified until independently reproduced with the platform's test protocol.
