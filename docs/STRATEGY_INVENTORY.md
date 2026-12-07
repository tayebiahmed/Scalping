# Strategy Inventory — ScalpingDZ

Audit target: `feature/platform-full-inventory-reorganization`
Repository: `tayebiahmed/Scalping`
Audit date: 2026-12-07

## Executive result

There are **9 registered legacy `StrategyId` values**, but that number is not the same as the number of independent signal-generating systems:

- **7 legacy evaluators** are implemented in `src/engine/strategies.ts`.
- **Trend Pullback Scalper** is a separate implemented evaluator in `src/engine/strategies/trendPullbackScalper.ts`.
- **Pre-Explosion Radar** is a separate implemented multi-component engine in `src/engine/preExplosion.ts`; it is not a member of `StrategyId`, but it is included in the standard backtest strategy union.
- **MTF** is registered as a `StrategyId`, but its implementation is an alignment/confirmation evaluator, not an independent entry strategy.

Therefore, the code contains **9 distinct signal/strategy engines if Pre-Explosion is counted and MTF is treated as a filter**, plus the MTF confirmation capability. This is a code-structure count, not a claim that all nine are equally independent or profitable.

## Registered StrategyId inventory

| ID | Display name | Implementation | Default setting | Backtest |
|---|---|---|---|---|
| `scalpingExplosion` | Scalping Explosion | `evaluateScalpingExplosion` in `strategies.ts` | Enabled | Standard `runBacktest` |
| `earlyDetection` | Early Detection | `evaluateEarlyDetection` in `strategies.ts` | Enabled | Standard `runBacktest` |
| `explosion` | Explosion | `evaluateExplosion` in `strategies.ts` | Enabled | Standard `runBacktest` |
| `preBreakout` | Pre-Breakout | `evaluatePreBreakout` in `strategies.ts` | Enabled | Standard `runBacktest` |
| `momentum` | Momentum | `evaluateMomentum` in `strategies.ts` | Enabled | Standard `runBacktest` |
| `scalping` | Scalping | `evaluateScalping` in `strategies.ts` | Enabled | Standard `runBacktest` |
| `breakout` | Breakout | `evaluateBreakout` in `strategies.ts` | Enabled | Standard `runBacktest` |
| `mtf` | Multi-Timeframe Alignment | `evaluateMultiTimeframe` in `strategies.ts` | Enabled | Not a standalone backtest strategy |
| `trendPullbackScalper` | Trend Pullback Scalper | `evaluateTrendPullback` in `strategies/trendPullbackScalper.ts` | **Disabled** | Dedicated `runTrendPullbackBacktest` and portfolio backtest |

The defaults are defined in `src/engine/defaultSettings.ts`: eight of the nine registered IDs are set to true; `trendPullbackScalper` is false. MTF being enabled means the alignment check is enabled, not that it is a separate trade-entry strategy.

## Additional implemented strategy engine

### Pre-Explosion Radar

- Main implementation: `src/engine/preExplosion.ts`, `evaluatePreExplosionEngine`.
- It calculates seven weighted evidence components: accumulation, volatility squeeze, order flow, market structure, momentum, MTF, and liquidity.
- Supporting functions include `analyzeAccumulation`, `analyzeVolatilitySqueeze`, `detectLiquiditySweep`, `evaluateMtfRoleMatrix`, and the breakout lifecycle evaluation.
- It is invoked by `server/scannerRunner.ts` and included as `preExplosion` in `BacktestStrategyId`.
- Its seven components are **not seven separate strategies**; they are evidence pillars inside one engine.

## Supporting evaluators and filters — do not count as standalone strategies

The scanner also uses:
- `evaluateIgnitionConfluence` — combines strategy votes and timing/market evidence.
- `evaluatePumpCandidate` — classifies a pump candidate/stage.
- `evaluateInvestmentOutlook` — investment-horizon outlook, not a scalp-entry strategy.
- `evaluateMultiTimeframe` — timeframe alignment/confirmation.
- `computeOrderFlowIntelligence`, order-book depth/wall analysis, CVD, and liquidity-sweep detection — market microstructure evidence.
- `evaluateAntiChopGuard`, `evaluateEntryTimingPullback`, `evaluateOrderFlowTrapGuard`, `evaluatePreExecutionLiquidity`, and BTC guard — eligibility/risk filters.
- EMA, RSI, Bollinger, MACD, Stoch RSI, ATR, VWAP, volume ratios, and divergence calculations — indicators/features, not separate strategies.

## Backtest coverage

The standard `runBacktest` in `src/engine/backtest.ts` handles:
`preExplosion`, `earlyDetection`, `explosion`, `preBreakout`, `momentum`, `scalpingExplosion`, `scalping`, and `breakout`.

Trend Pullback has a separate zero-lookahead 70/30 walk-forward backtest in `trendPullbackScalper.ts`, including a portfolio-level variant. MTF is not exposed as a standalone backtest strategy because it is an alignment layer.

## Confirmed overlap / independence issue

The evaluators reuse evidence such as EMA alignment, RSI, MACD, Bollinger position/width, relative volume, VWAP, and prior highs/resistance. For example:
- Scalping uses EMA 9/21, VWAP, RSI, relative volume, MACD, EMA 200, and ATR.
- Momentum uses an EMA stack, RSI, MACD, and breakout/volume-related evidence.
- Breakout uses resistance, volume, Bollinger expansion, MACD, and trend alignment.
- Explosion uses oversold/volatility/volume/momentum evidence.

Consequently, a raw count of agreeing strategy IDs can overstate independent confirmation. Counting distinct IDs is not enough by itself: the future conviction layer should count independent evidence families/pillars and record which raw inputs support each vote.

## User-supplied research candidates — not confirmed as implemented

The two uploaded text references describe additional methods. They are research candidates only unless a dedicated evaluator, call path, and test are verified in code.

### Candidates described in “نص ملصق(3).txt”
- EMA 9/21 cross and retest.
- MultiMA TSL.
- Supertrend Dynamic Volatility.
- Bollinger Bands + Stochastic Bounce.
- BinHV45.
- ClucMay72018 and CombinedBinHAndCluc.
- Order Book Imbalance & Tape Reading.
- VWAP Intraday Confluence.
- Session Breakout / ICT Killzones.
- Pure Impulse Momentum Continuation.
- MACD + RSI + CCI.

### Candidates described in “نص ملصق (2).txt”
- Breakout Trading.
- Trend Following / SuperTrend.
- Extended Turtle System.
- Ichimoku Cloud.
- RSI Divergence.
- Trend-Momentum Stack.
- BinHV45 and ClucMay72018.
- Mean Reversion / Bollinger methods.
- Liquidity Sweep Reclaim.
- Time-Based Exit (an exit rule, not a standalone entry strategy).
- Dollar-Cost Averaging (DCA).
- Grid Trading.
- On-Chain / News Momentum.

Several items overlap with existing components. Examples:
- Trend Pullback already exists in code; it should not be re-added as a duplicate.
- Liquidity Sweep detection already exists inside Pre-Explosion, but this is not yet a separate, independently backtested strategy.
- VWAP is already used as a feature/filter; a dedicated VWAP Reclaim strategy is not confirmed.
- SuperTrend, Ichimoku, MultiMA TSL, BinHV45, ClucMay72018, Extended Turtle, DCA, and Grid are not confirmed as dedicated executable strategy modules in the inspected source files.

Performance percentages stated in the research references are not independently validated by this repository audit and must not be copied into live strategy settings as proven results.

## Unification decisions and missing ZIP patch

- The existing shared taxonomy document defines **seven conceptual families** and is retained as the current agreed classification layer.
- The described five-family `strategyRegistry.ts` / `unifiedConviction.ts` / `extraStrategies.ts` patch is **not present** in this audit branch; those paths returned 404.
- The current conversation file listing contained the two research text files above, not a `strategy-unification.zip` archive. The inventory therefore does not claim to have reviewed or applied that ZIP.
- Do not silently replace the seven-family taxonomy with five families. First map each implemented strategy and each evidence component to a family, then decide whether five operational evidence families sit underneath the seven user-facing categories.

## Recommended next work

1. Preserve all existing IDs and scanner behavior while adding a canonical metadata registry.
2. Define independent evidence families and a vote/evidence ledger to prevent duplicate indicator evidence from counting multiple times.
3. Make Liquidity Sweep and VWAP Reclaim explicit candidates only after defining their unique entry/exit rules and dedicated tests.
4. Add missing research candidates one at a time; require standard backtest coverage (or a documented dedicated backtest) before enabling them.
5. Add a test proving every strategy ID has a metadata record, implementation status, family mapping, and backtest status.
6. Keep the original Scalping page unchanged during this inventory and taxonomy phase.
