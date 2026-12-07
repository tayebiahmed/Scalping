# Comparative Strategy Review and Ablation Plan

> Scope: source-backed technical review of the existing Breakout, Explosion, Pre-Explosion, VWAP, order-flow and liquidity-sweep implementations against the research candidates Donchian/Turtle, Bollinger-Stochastic Bounce, VWAP Reclaim and Liquidity Sweep Reclaim. This is not a profitability claim. No historical performance numbers are reported because this review did not execute a reproducible historical dataset across the variants.

## 1. Executive findings

1. The current Breakout evaluator is a resistance-close confirmation model with volume, Bollinger expansion, MACD, EMA trend and false-breakout heuristics. It is not a Donchian/Turtle implementation: it uses the existing local resistance/prior-high fields, has no configurable 20/55 channel rule, and has no retest entry requirement inside the evaluator.
2. The existing Explosion evaluator already contains most of the Bollinger + Stochastic RSI bounce family: oversold RSI, lower Bollinger test, Stoch RSI oversold, volume, improving MACD, reversal candle and local support. A new "BB + Stoch bounce" record would substantially duplicate it unless the trigger/exit/market-regime hypothesis is materially different.
3. Current VWAP is a rolling 24-candle volume-weighted typical price. It is not session-reset VWAP, anchored VWAP, or a reclaim/cross-and-retest entry model. VWAP is currently used mostly as a directional/confluence feature across several engines.
4. Liquidity Sweep Reclaim is implemented as a component detector, not a standalone entry strategy. It searches a recent three-candle window against the preceding reference range, and its reclaim result feeds Pre-Explosion structure scoring and lifecycle analysis.
5. Pre-Explosion has seven weighted pillars, but the source features are not fully orthogonal. Volume/taker flow, VWAP/EMA structure, squeeze/dead-market status, sweep/failed-breakout state, and MTF trend evidence can contribute in more than one place. The comment "orthogonal" should be treated as an architectural intention, not a demonstrated statistical fact.
6. The current standard backtest can evaluate Breakout and Explosion, but it does not provide dedicated, independently configured implementations for Donchian/Turtle, BB-Stoch Bounce, Session VWAP Reclaim, or standalone Liquidity Sweep Reclaim. These variants must not be compared by pretending their component detector is already a complete strategy.

## 2. Direct comparison: current engine vs research family

| Research family | Existing source overlap | Independent status | Decision |
|---|---|---|---|
| Donchian Channel / Turtle breakout | Local resistance/prior-high and close-above-resistance logic in indicators and Breakout | Not implemented as a dedicated channel strategy | Keep as a distinct candidate until 20/55 channel rules, entry timing and exits are specified |
| Bollinger + Stochastic Bounce | Explosion already scores RSI oversold, lower BB test, Stoch RSI oversold, volume, MACD improvement, reversal candle and support | Mostly overlapping variant, not a new independent strategy by name alone | Treat as an Explosion ablation/variant; only retain separately if it has a distinct entry/exit hypothesis |
| VWAP Reclaim | Rolling VWAP used by Momentum, Scalping, MTF and Pre-Explosion structure | No session VWAP reclaim evaluator | Keep as a distinct candidate; implement session/anchored VWAP and reclaim/retest definition before testing |
| Liquidity Sweep Reclaim | `detectLiquiditySweep` detects low sweep/reclaim and high sweep trap; feeds Pre-Explosion structure/lifecycle | Component, not standalone entry/exit strategy | Keep as a candidate entry strategy, but do not count the detector itself as an independent strategy |
| Turtle Soup | Similar sweep/failure/reclaim concept | Overlaps liquidity-sweep and failed-breakout components | Candidate variant; compare only after precise level, timing, invalidation and exit rules are formalized |

## 3. Existing implementations — strengths, weaknesses and cautions

### 3.1 Breakout evaluator

Source: `src/engine/strategies.ts::evaluateBreakout`.

**What it measures**
- Close above resistance: 30 points.
- Relative volume at/above 1.4x: 20 points.
- Bollinger width expansion: 15 points.
- Improving and positive MACD: 15 points.
- EMA50/EMA200 trend alignment: 10 points.
- Clean close without the implemented false-break heuristics: 10 points.

**Strengths**
- Requires a candle close above resistance for the main breakout condition rather than treating an intrabar high alone as a confirmed breakout.
- Explicitly detects intrabar rejection, weak-volume break and excessive upper wick.
- Mixes price structure, participation and trend context rather than relying on a single threshold.

**Weaknesses / caveats**
- A phase named `Breakout Confirmed` is a rule classification, not proof of follow-through.
- There is no retest/reclaim entry sequence in this evaluator.
- The false-breakout warning is reflected by an unmet 10-point condition and phase classification; do not assume the warning adds a second numeric deduction.
- The resistance source is the existing rolling lookback level; it is not a parameterized Donchian 20/55 channel implementation.
- No independent exit logic exists inside this evaluator.

**Required tests**
- Close above resistance vs wick-only excursion.
- Volume thresholds around 1.25x and 1.4x.
- Upper wick around 0.45.
- Bollinger expansion with/without close confirmation.
- Next-bar-open entry vs close entry (do not mix these in one comparison).
- Retest-confirmed variant vs immediate-close baseline.
- False-breakout and trend-regime breakdown.

### 3.2 Explosion evaluator

Source: `src/engine/strategies.ts::evaluateExplosion`.

**What it measures**
- RSI below configured threshold: 25 points.
- Lower Bollinger test: 20 points.
- Stoch RSI below 15: 10 points.
- Relative volume threshold: 15 points.
- Improving MACD: 10 points.
- Bullish reversal candle: 10 points.
- Near local support: 10 points.

**Strengths**
- Requires more than oversold RSI: it looks for price location, volume, momentum change and a reversal-candle clue.
- The conditions are explainable and can be ablated one at a time.
- It is a natural baseline for the Bollinger-Stochastic Bounce candidate.

**Weaknesses / caveats**
- The lower-band touch and RSI oversold can persist in a strong downtrend; the negative trend note is explanatory and is not automatically an additional score deduction.
- RSI, Stoch RSI and Bollinger location are related transformations of recent price; their points may overstate independent evidence.
- A candle touching the lower band is not itself a confirmed reversal.
- The evaluator does not define its own trade exit.

**Required tests**
- RSI-only vs RSI+BB vs RSI+BB+Stoch.
- Add/remove reversal-candle requirement.
- Add/remove support proximity.
- Compare with trend-regime filter, but report the filter's incremental value separately.
- Compare raw signal rate, net expectancy, drawdown and trade count in downtrend, range and uptrend regimes.

### 3.3 Rolling VWAP vs Session VWAP Reclaim

Source: `src/engine/indicators.ts::calculateVwapSeries`; called by `calcIndicators` with window 24.

Current formula is rolling 24-candle VWAP of typical price `(high + low + close) / 3` weighted by volume. The window advances one bar at a time and does not reset at an exchange session boundary.

**Current use**
- Momentum: price above VWAP is a scored condition.
- Scalping: price above VWAP is a scored condition.
- MTF bias: above VWAP contributes to trend classification/alignment.
- Pre-Explosion structure: price above VWAP contributes to structure score.

**Conclusion**
This is a trend/confluence feature. It is not a VWAP Reclaim strategy. A proper candidate needs a defined session or anchored VWAP, prior close/location below it, reclaim close above it, retest/hold rule, volume confirmation, invalidation and exit policy.

**Required tests**
- Rolling 24-bar baseline vs session-reset VWAP.
- Session boundary and missing-bar behavior.
- Reclaim close vs intrabar cross.
- Retest hold vs immediate entry.
- Relative volume and market-regime stratification.
- Compare incremental value over EMA/MACD/VWAP confluence without counting the same VWAP condition twice.

### 3.4 Liquidity Sweep Reclaim component

Source: `src/engine/preExplosion.ts::detectLiquiditySweep`.

**Current rule**
- Requires at least 25 candles.
- Builds a reference support/resistance range from the preceding 23 candles.
- Searches the most recent three candles for a low below reference support by 0.15%.
- Bullish reclaim requires the latest close above support by 0.1% and not materially below its open.
- A high sweep followed by a close back below resistance can be classified as a bearish false-breakout trap.
- The detector's bullish reclaim result contributes to Pre-Explosion structure score and lifecycle input.

**Strengths**
- It separates a sweep event from a reclaim condition.
- It has both bullish low-sweep and bearish high-sweep/failed-breakout interpretations.
- It can be tested as a discrete component with clear threshold boundaries.

**Weaknesses / caveats**
- It is not a complete strategy: no dedicated entry order, stop placement, target, time stop or portfolio policy is defined by the detector.
- The three-candle event window and 23-candle reference range are fixed in this implementation.
- `bounceStrengthPct` is descriptive; it should not be interpreted as expected future return.
- The detector itself assumes its input candles are already closed. Its current Pre-Explosion caller passes the filtered closed-candle array, but direct callers must preserve that contract.
- Sweep events can overlap with failed breakout, wick and support/resistance features; adding all of them as independent votes risks double-counting one price event.

**Required tests**
- Low sweep without reclaim; low sweep with reclaim; high sweep trap; no sweep.
- Exact boundary tests around 0.15% sweep and 0.1% reclaim.
- Event at first/second/third candle of the recent window.
- Closed-candle-only contract.
- Compare component-on vs component-off within the same Pre-Explosion baseline.
- A standalone candidate must add explicit entry/exit and invalidation rules before backtesting.

## 4. Pre-Explosion: overlap and double-counting audit

Source: `src/engine/preExplosion.ts::evaluatePreExplosionEngine`; default weights in `src/engine/defaultSettings.ts`.

Default weights:
- Accumulation 20
- Squeeze 15
- Order Flow 20
- Structure 15
- Momentum 10
- MTF 10
- Liquidity 10

The weights sum to 100 and are normalized if custom values differ. The engine then subtracts explicit penalties.

### Overlap map

| Evidence family | Where it contributes | Overlap risk |
|---|---|---|
| Taker buy / buy-sell pressure | Accumulation, Order Flow, Momentum volume-divergence, category gates | High |
| Volume expansion / trade count | Accumulation, Squeeze expansion, Order Flow, Liquidity context | High |
| EMA/VWAP price location | Structure, Momentum, MTF and lifecycle | High |
| RSI/MACD momentum | Momentum pillar, MTF bias, lifecycle, categories | High |
| Sweep/reclaim / false breakout | Structure score, lifecycle stage, explicit fake-breakout penalty | High |
| Low liquidity / dead market | Squeeze score, Liquidity pillar, explicit low-liquidity penalty | High |
| MTF conflict | MTF score and explicit MTF-conflict penalty | High |

### Important distinction

Some repeated use is intentional: a feature may be used as a descriptive component, a hard safety gate, or a lifecycle label. The problem is not reuse by itself. The problem is awarding repeated positive score or repeated negative deductions for the same underlying observation without measuring incremental information.

### Recommended audit changes before retuning weights

1. Give every underlying observation a canonical evidence ID (e.g. `volume_expansion`, `taker_buy_imbalance`, `price_above_rolling_vwap`, `failed_resistance_reclaim`).
2. Mark each use as one of: score contribution, hard gate, warning only, lifecycle classification, reporting-only.
3. For each evidence ID, document all score paths and confirm that the same event is not rewarded or penalized twice unintentionally.
4. Run leave-one-pillar-out tests and leave-one-feature-family-out tests before changing weights.
5. Preserve the current weights as the baseline; do not tune against the final holdout.
6. Compare component correlations and conditional incremental value, not only raw pairwise correlation.

## 5. Controlled experiment design

### Baselines and variants

| Experiment ID | Baseline | Variant | Main question |
|---|---|---|---|
| BRK-01 | Current Breakout | Donchian 20 close breakout | Does a formal channel rule add distinct information? |
| BRK-02 | Current Breakout | Donchian 55 / Turtle long-channel rule | Does a slower breakout regime differ materially? |
| BRK-03 | Current Breakout | Breakout + retest/hold | Does retest confirmation improve net expectancy enough to justify fewer signals? |
| EXP-01 | Current Explosion | RSI + lower BB only | How much comes from the core oversold/location pair? |
| EXP-02 | Current Explosion | RSI + BB + Stoch RSI | Does Stoch RSI add value beyond RSI/BB? |
| EXP-03 | Current Explosion | Full conditions minus reversal candle | Does candle confirmation add incremental value? |
| VW-01 | Rolling VWAP confluence | Session VWAP reclaim | Is session reset/reclaim a distinct setup? |
| VW-02 | Session VWAP reclaim | Session VWAP reclaim + retest | Does the hold rule reduce false crosses? |
| LS-01 | Pre-Explosion baseline | Same baseline with sweep component removed | Does sweep information add value to the composite? |
| LS-02 | Pre-Explosion baseline | Sweep reclaim as isolated candidate | Is there a viable standalone entry/exit hypothesis? |
| PE-01 | Full Pre-Explosion | Leave one pillar out, one run per pillar | Which pillars add measurable incremental value? |
| PE-02 | Full Pre-Explosion | Remove correlated evidence family from every score path | Does deduplication improve calibration or reduce false confidence? |

### Fair comparison rules

- Use the same symbol universe, candle source, timestamps, timeframe, data cleaning, fees, slippage and entry/exit simulation for each pair.
- Use next-bar open entry consistently; do not compare close-price fills with next-open fills.
- Use closed candles only; preserve the P0 `asOfMs` contract.
- Use chronological train/validation/test splits and walk-forward folds. Never shuffle time series.
- Freeze candidate definitions and thresholds before the final holdout.
- Include delisted/failed symbols where data is available to reduce survivorship bias.
- Include spread, fees and slippage; run conservative and stressed cost scenarios.
- Keep the same stop/target/time-exit policy for entry-signal comparisons. If a strategy requires a unique exit, run a separate strategy-level experiment and label it as such.
- Resolve same-candle TP/SL ambiguity conservatively and report the ambiguous count.
- Report no result for a configuration with too few trades; do not rank tiny samples as winners.

### Required metrics

- Trade count and signal frequency.
- Net expectancy per trade after fees/slippage.
- Profit factor and net cumulative return.
- Maximum drawdown and drawdown duration.
- Win rate with confidence interval; do not use it alone.
- MAE/MFE and stop/target/horizon exit counts.
- Performance by bullish, bearish and ranging regime.
- Walk-forward fold consistency and untouched out-of-sample result.
- Sensitivity to higher fees, spread and slippage.
- Signal overlap: symbol/time Jaccard similarity and same-direction event overlap.
- Incremental value: delta in out-of-sample expectancy, drawdown and calibration versus baseline.

## 6. Acceptance / rejection criteria

A candidate is not promoted because it has a higher in-sample win rate or a better single backtest window.

**Advance to controlled paper research only if**
- The rule set is fully specified and causally computable.
- There are enough independent trades across multiple symbols and regimes.
- Net out-of-sample expectancy remains positive after realistic costs.
- Profit factor, drawdown and fold consistency meet predeclared project thresholds.
- Performance does not depend on one coin, one month or one volatility regime.
- Ablation demonstrates incremental value over the nearest existing engine.
- The score is calibrated or explicitly labelled a heuristic score, never a probability.

**Reject, revise or keep research-only if**
- Improvement disappears after fees/slippage.
- The signal count collapses to an unusably small sample.
- The improvement exists only in-sample.
- The feature duplicates existing evidence without incremental out-of-sample value.
- It relies on unclosed candles, non-causal pivots, future information or survivorship-biased data.
- Its exits or fill assumptions are not reproducible.

## 7. Current source support and gaps

| Capability | Current status |
|---|---|
| Breakout evaluator | Implemented; standard backtest route exists |
| Explosion evaluator | Implemented; standard backtest route exists |
| Rolling 24-candle VWAP | Implemented as indicator/confluence |
| Session/anchored VWAP | Not found in reviewed source |
| Donchian 20/55 channel strategy | Not found as a dedicated evaluator |
| Bollinger-Stochastic Bounce | Overlapping conditions exist inside Explosion; no separate evaluator |
| Liquidity Sweep detector | Implemented component, integrated into Pre-Explosion |
| Standalone Liquidity Sweep entry/exit | Not found |
| Pre-Explosion weighted composite | Implemented with seven pillars and explicit penalties |
| Ablation harness for all candidate variants | Not found as a complete, reproducible experiment runner |
| Historical comparative results for the variants in this review | Not generated by this review |

The general backtest has a fixed strategy union and evaluator dispatch. Adding a new strategy requires an explicit strategy ID, evaluator, configuration, tests, and backtest route; adding a registry record alone does not make it executable.

## 8. Review decision

- **Breakout vs Donchian/Turtle:** keep separate until the formal channel strategy is implemented and tested.
- **Explosion vs Bollinger-Stoch Bounce:** treat the latter as a controlled variant/ablation of Explosion first, not an independent strategy by default.
- **VWAP Reclaim:** keep as a distinct research candidate because current rolling VWAP is not session-reclaim logic.
- **Liquidity Sweep Reclaim:** keep the current detector as a supporting component; treat standalone strategy status as unproven until entry/exit/invalidation are specified.
- **Pre-Explosion:** preserve baseline weights and run overlap/ablation experiments before any weight optimization or composite expansion.

No strategy is activated, no weights are changed, and no live execution path is modified by this review.


## 9. Additional backtest and data-quality findings from the comparative review

### 9.1 `lookbackBars` is currently not applied by `runBacktest`

The public `BacktestConfig` includes `lookbackBars`, but the reviewed `runBacktest` function does not read it. The full filtered candle array is used. This means the same config can produce different results depending on how much history the caller passes, even if `lookbackBars` is unchanged.

**Required follow-up**
- Define whether `lookbackBars` means the exact trailing evaluation window or the full input-history limit.
- Apply it consistently before warmup and before IS/OOS/walk-forward splitting.
- Preserve any required indicator warmup history separately from the scored/evaluated window.
- Add a regression test: append older candles while keeping the same `lookbackBars`; results over the configured window must remain unchanged.
- Add a second test proving the selected bar count and split boundaries are deterministic.

This is a backtest contract issue and should be fixed before comparing candidate variants.

### 9.2 EMA200 readiness vs the fixed 60-bar warmup

The reviewed backtest starts evaluating after a fixed 60-bar warmup. However, `calcIndicators` only calculates EMA200 when at least 200 candles are available. Before that point EMA200 is `NaN`.

This creates strategy-dependent behavior in the early part of a backtest:
- Momentum explicitly treats EMA200 as optional when unavailable, so its long-trend alignment requirement is temporarily bypassed.
- Breakout treats an unavailable EMA200 as non-blocking in its trend alignment.
- Scalping's EMA200 condition is unmet while the indicator is unavailable.

**Required follow-up**
- Define minimum indicator readiness per strategy.
- Either delay evaluation until required indicators are valid, or mark the strategy as not-ready; do not silently compare periods with different indicator availability.
- Test the first eligible bar and the prior bar for Momentum, Scalping and Breakout.
- Record effective warmup bars in the backtest report.

Do not simply increase every strategy's warmup to 200 without considering its actual indicator dependencies.

### 9.3 CVD evidence provenance

Source: `src/engine/whales.ts::estimateCandleBuySellVolumes`.

When exchange `takerBuyVol` is absent, buy/sell volume is approximated from candle body dominance. This is a useful OHLCV proxy but is not actual aggressor-side trade data. The same CVD score can therefore mix exchange-provided and estimated observations across a window.

A separate correctness issue was identified: explicit `takerBuyVol: 0` previously fell through to the approximation because the validity condition required `> 0`. A regression fix is being handled separately in PR #82.

**Required follow-up**
- Add a coverage metric for the percentage of bars using exchange-provided taker volume.
- Surface provenance as `exchange_measured`, `ohlcv_estimated`, or `mixed`.
- Avoid presenting estimated CVD as direct institutional flow.
- Ablate CVD using exchange-only bars versus estimated/mixed bars where data permits.

### 9.4 24-hour quote-volume reconstruction in historical Pre-Explosion tests

The historical Pre-Explosion backtest reconstructs 24-hour quote volume from candle history and rejects insufficient history. It uses `quoteVol` when present and otherwise approximates with `volume × close`. This is preferable to leaking a current live ticker into past bars, but it remains an approximation when quote-volume data is absent.

**Required follow-up**
- Record the fraction of 24-hour volume derived from exchange quote-volume fields versus estimated values.
- Reject or separately label windows with incomplete candle coverage.
- Test missing bars, duplicate timestamps and discontinuous windows; a simple bar-count threshold is not sufficient proof of a continuous 24-hour history.
- Keep the same volume provenance policy across baseline and candidate variants.
