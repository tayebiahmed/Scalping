# Study 01 — Scalping Explosion

- **Catalog ID:** `scalping-explosion`
- **Runtime ID:** `scalpingExplosion`
- **Arabic name:** سكالبينغ الانفجار
- **Classification:** implemented entry strategy
- **Source implementation:** `src/engine/strategies.ts` — `evaluateScalpingExplosion`
- **Call sites verified:** `server/scannerRunner.ts`, `src/engine/backtest.ts`
- **Catalog status:** `implemented_and_backtested` / standard backtest path
- **Research status:** source verified; backtest harness found; profitability and out-of-sample robustness not established by this review.

## 1. Hypothesis

The strategy attempts to identify a short-horizon bullish expansion that is already beginning. It looks for a conjunction of abnormal relative volume, a strong bullish candle relative to ATR, a close through nearby micro-resistance or the upper Bollinger Band, fast EMA/VWAP alignment, improving positive MACD momentum, and a compact prior base.

This is a continuation/ignition hypothesis, not a prediction that a quiet asset will necessarily pump.

## 2. Exact implementation rules

The evaluator reads the final candle in the supplied `candles` array as `last`, and the preceding candle as `prev` (falling back to `last` if absent).

Derived values:

- Bullish body: `max(0, last.c - last.o)`
- Impulse size: bullish body / ATR, when ATR is positive
- Candle price expansion: `(last.c - last.o) / last.o * 100`
- VWAP distance: `(last.c - VWAP) / VWAP * 100`
- Micro-resistance: highest high in `candles.slice(-16, -1)`, or indicator resistance if that slice is empty
- Micro breakout: last close above that micro-resistance
- Upper-band breakout: last close above Bollinger upper band

| Condition | Exact rule | Weight |
|---|---|---:|
| Strong relative volume | `volumeRatio20 >= 1.8` | 25 |
| Bullish impulse candle | `last.c > last.o`, impulse >= `0.85 ATR`, upper-wick ratio <= `0.38` | 20 |
| Breakout | Close above micro-resistance **or** Bollinger upper band | 20 |
| Fast trend ignition | `EMA9 > EMA21`, `EMA9 slope % > 0.03`, close > VWAP | 15 |
| MACD/RSI acceleration | MACD histogram > 0, histogram > previous histogram * 1.05, RSI 52–78 | 10 |
| Prior base / non-expansion context | `convergingStructure` **or** previous candle high <= the maximum high of the 15 candles before it (the previous candle is excluded from that comparison) | 10 |
| **Maximum raw score** | | **100** |

The evaluator sums points for met conditions, then applies deductions:

- RSI > 79: subtract 12 points.
- Upper-wick ratio > 0.45: subtract 15 points.
- Impulse > 2.8 ATR: warning only; no score deduction in the current implementation.
- Relative volume < 1.2: warning only; no score deduction.

The score is clamped at zero after each deduction.

## 3. Phase classification

The evaluator checks states in this order:

1. **Overextended exhaustion:** any of RSI > 79, upper-wick ratio > 0.45, or impulse > 2.8 ATR, and final score >= 50.
2. **Exploding now:** score >= 70, relative volume >= 1.8, bullish impulse condition met, and breakout condition met.
3. **Ignition starting:** score >= 50, relative volume >= 1.35, and either MACD is improving or fast trend ignition is present.
4. Otherwise **Consolidating**.

Because exhaustion is checked first, an overextended setup is not classified as “Exploding now” even if it meets the latter conditions.

## 4. Intended market context

Potentially suitable research contexts:

- Active markets with adequate liquidity and meaningful trading volume.
- Early expansion after a compact base or compression.
- Bullish short-term structure with price above VWAP.
- A clean close beyond a nearby reference level.

Potentially fragile contexts:

- A move that is already extended before the signal.
- Thin books, wide spreads, or abnormal one-off volume.
- Choppy markets where short-term EMA alignment repeatedly flips.
- News-driven spikes where volume and candle shape do not imply sustained follow-through.
- A breakout that immediately returns below the broken level.

These are hypotheses to test, not proven performance characteristics.

## 5. Strengths

- Uses price, volume, volatility-normalized candle strength, trend, and momentum rather than a single oscillator.
- Uses ATR to normalize impulse candle size across different price levels and volatility conditions.
- Requires a close beyond a local reference level, rather than relying only on an intrabar high.
- Explicitly identifies overextension and long upper-wick rejection.
- Returns met/unmet conditions and explanatory factors, which supports auditability.

## 6. Weaknesses and implementation risks

### 6.1 Late-signal risk

The strategy requires a large volume surge and a breakout. These conditions may occur after part of the move has already happened. The research must measure signal-to-next-bar return and remaining favorable excursion, not just whether price moved upward at some point.

### 6.2 Correlated evidence

Volume surge, candle expansion, breakout, MACD acceleration, and EMA/VWAP alignment can all be consequences of the same short-term price impulse. Their weighted sum can overstate the amount of independent evidence. Do not count each as an independent vote in a future ensemble without measuring conditional contribution and error correlation.

### 6.3 Exhaustion penalty asymmetry

RSI and upper-wick conditions reduce the score, but an impulse greater than 2.8 ATR only adds a warning. Test whether this asymmetry is intentional and whether the warning should affect classification or remain informational. Do not change the production rule before a separate review and test.

### 6.4 Prior-base comparison defect — corrected in PR #93

The original expression compared the previous candle high against `microResistance`, whose source slice included that same previous candle. For ordinary finite OHLC data, a value cannot exceed a maximum that includes itself, so the second branch was effectively always true. That awarded the 10-point base condition even when the previous candle had just expanded above the earlier range.

PR #93 changes only the comparison reference: it compares the previous candle high with the maximum high of the 15 candles before it, excluding the previous candle. The independent `convergingStructure` branch remains unchanged. A regression test now verifies that a prior-bar high expansion does not automatically receive the base points.

This fixes a deterministic scoring defect; it does not establish that the revised base criterion predicts future returns. The label/interpretation is deliberately conservative: it is a non-expansion/base-context proxy, not a fully measured volatility-compression model.

### 6.5 Candle closure is not enforced inside the evaluator

The function reads `candles[candles.length - 1]` directly. It does not call a closed-candle filter itself. The scanner call site passes the timeframe candle array directly; this review did not yet prove that the provider always strips the currently forming candle. Audit the upstream candle-fetch/cache path and add a deterministic test for a forming final candle before treating the signal as closed-candle confirmed.

The historical backtest evaluates a historical slice and enters at the next candle open, which is a useful anti-look-ahead design feature. Confirm the exact slice boundary and indicator construction before relying on its results.

### 6.6 Empty/short input handling

The evaluator dereferences the last candle without an explicit minimum-length guard. Confirm that all call sites guarantee a non-empty candle array, and add a defensive test or guard if that guarantee is not explicit.

### 6.7 MACD histogram comparison

The condition `histogram > previousHistogram * 1.05` is scale- and sign-sensitive. It can behave unintuitively when the previous histogram is negative or near zero. Compare it against alternatives such as positive histogram plus positive absolute delta, or normalized delta, using historical tests only. Do not silently replace the current rule.

### 6.8 Breakout reference definition

Micro-resistance is the highest high in the preceding 15 candles (the slice excludes the last candle). Confirm the candle ordering and that the final candle is the intended evaluation bar. Compare this local breakout with the independent resistance indicator and test sensitivity to the lookback length.

## 7. Relationship to other catalog entries

- **Momentum:** shares momentum, volume, EMA, and MACD evidence; Momentum is more continuation-oriented and uses a broader EMA stack/prior high.
- **Breakout:** shares close-above-resistance, volume, and trend confirmation; Breakout focuses more explicitly on breakout validity and false-break risk.
- **Advanced Early Detection:** overlaps on volume accumulation, momentum shift, resistance proximity, and compression; it is more pre-breakout oriented and includes higher-timeframe confirmation.
- **Pre-Breakout:** overlaps on compression, EMA convergence, and resistance proximity; it is designed to identify a setup before the actual expansion.
- **Pre-Explosion Radar:** overlaps on momentum, liquidity, market structure, and volatility expansion, but is a separate composite engine with seven evidence pillars.

These are conceptual/source-level overlaps, not proof that the strategies are duplicates.

## 8. Verification checklist

- [x] Canonical catalog record inspected.
- [x] Evaluator source and exact thresholds inspected.
- [x] Live scanner call site located.
- [x] Historical backtest call site located.
- [ ] Prove whether live candle arrays exclude the forming candle.
- [ ] Verify minimum candle history and empty-array guarantees.
- [ ] Inspect backtest loop boundaries and indicator alignment for look-ahead.
- [ ] Review test coverage for thresholds, phase precedence, exhaustion, and false breakouts.
- [ ] Measure fees, spread, slippage, and next-bar execution assumptions.
- [ ] Evaluate by symbol, timeframe, liquidity, volatility regime, and market direction.
- [ ] Use chronological train/validation/test splits and a final untouched out-of-sample period.
- [ ] Compare with simple baselines and ablations (remove one evidence group at a time).
- [ ] Measure signal overlap and conditional incremental value versus Momentum, Breakout, Early Detection, and Pre-Breakout.

## 9. Preliminary research verdict

**Classification:** short-horizon bullish impulse / breakout-continuation entry evaluator.

**Most distinctive contribution:** combines abnormal volume with ATR-normalized bullish candle expansion and a local breakout.

**Primary concern:** late detection and correlated evidence, with candle-closure integrity still requiring upstream verification.

**Status:** retain as an independent implemented strategy for the individual-study stage. Do not merge it with Momentum or Breakout yet. No profitability conclusion is made.
