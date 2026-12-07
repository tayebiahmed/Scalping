# Phase 2 — Individual Strategy Source Audit (Pass 1)

> Source audit against main commit `813da1541bedf8b8fd996d6a8bb71ef5b0c3ba31`. Eight implemented entry evaluators and the separate Pre-Explosion composite are reviewed. This is not a performance certification. No strategy rules, scanner settings, paper ledger, or execution behavior are changed.

## 1. Method and evidence labels

Each evaluator is reviewed as an independent hypothesis: exact rules, outputs, market assumptions, dependencies, overlap, tests, data requirements and unresolved questions.

- **SOURCE-VERIFIED:** confirmed in current source.
- **TEST-COVERED:** repository test exercises code behavior; not proof of market performance.
- **RESEARCH-BLOCKED:** required causal alignment, data, or experiment controls are not demonstrated.
- **NOT ESTABLISHED:** no defensible performance conclusion exists.

A score is a rule-point total, not a probability. An evaluator phase is not an order instruction. This phase is historical/paper research only.

## 2. Cross-cutting findings

### 2.1 Closed-candle handling

The scanner obtains candles through `binanceService.getClosedKlines`, which filters future close times and conservatively drops the newest row if all returned rows appear closed. Generic backtests independently call `filterClosedCandles(candles, asOfMs)`. Evaluators trust supplied candles/snapshots; the upstream service and every caller are part of the causal contract. Add service-level tests for exact close-time boundaries, cache behavior and final-row policy.

### 2.2 Generic backtest is not each evaluator's native trade system

`runBacktest` calculates signals using bars through index `i`, enters at the next bar open, then applies the configured generic holding horizon and optional generic stop/target/ATR exits. It does not reproduce a unique native exit policy for the seven point/phase evaluators. Label these results **signal evaluation under a common exit protocol**, not native strategy P&L. Trend Pullback has a separate backtest and must be assessed independently.

### 2.3 Advanced Early Detection MTF backtest — corrected in PR #92

The generic backtest now accepts a separate `confirmTimeframe` and confirmation candle series. The API and client fallback fetch that series separately; for each primary decision bar, only confirmation candles with `closeTime <= primary.closeTime` are admitted. If higher-timeframe data is missing or has not completed its 120-bar warmup, that primary evaluation is skipped rather than silently falling back to the same timeframe. The summary records the confirmation timeframe and number of evaluations with a valid higher-timeframe snapshot.

This corrects the implementation mismatch, but **does not establish that MTF improves outcomes**. The incremental contribution remains **NOT ESTABLISHED** until same-timeframe and higher-timeframe variants are compared on identical immutable data, costs, exits and OOS folds.

### 2.4 Shared indicator definitions — source-level verification

The defaults and calculations in `src/engine/indicators.ts` are:

| Indicator | Current implementation | Interpretation / caveat |
|---|---|---|
| RSI | 14 periods; Wilder recursive smoothing after the initial arithmetic average | 0–100 momentum oscillator. If average loss is zero, current code returns 100, including a completely flat window where average gain and loss are both zero; define and test the flat-series convention before relying on this edge case. |
| Bollinger Bands | 20 closes, SMA centre, population standard deviation (`variance / 20`), default ±2σ | Width percentile is calculated from up to the last 100 width observations, with ties counted using `<=`; it is a rolling empirical rank, not a probability. |
| MACD | EMA(12) − EMA(26), signal EMA(9), histogram = line − signal | EMA seeding uses a running mean during its initial warmup; this is an implementation detail to preserve in reproducibility. |
| Stochastic RSI | Last 14 finite RSI values, min-max normalized to 0–100 | A constant RSI window returns 50 by explicit convention. |
| EMA | 9, 21, 50 and 200 periods | EMA200 is NaN before 200 candles; evaluator behavior differs when it is unavailable. |
| ATR | 14-period ATR; ATR% = ATR / last close × 100 | Fallback exists when the final ATR is non-finite; test short histories separately. |
| VWAP | Rolling 24-bar typical-price × volume / volume | This is not session-reset VWAP. Its meaning changes with the selected candle timeframe. |
| Relative volume | Current candle volume / mean of preceding 20 or 50 candles | Current bar is excluded from the denominator; the current candle must itself be closed for a finalized reading. |

Additional source observations:
- Support, resistance and prior-high references use `priorCandles = candles.slice(0, -1)`; the current evaluation candle is excluded.
- `volumeAccumulating` compares the mean of the most recent five bars with the preceding ten-bar mean, with a 1.12 multiplier.
- `convergingStructure` compares the range of the most recent ten candles with the preceding ten-candle range and requires the recent range to be below 85% of the earlier range.
- These are exact code definitions, not universally standardized indicator conventions. Any alternate seed, VWAP reset, period, or percentile definition is a different experiment and must receive a distinct configuration/version.



### 2.6 Additional source-level defects and caveats identified in the final pass

**Scalping Explosion — tautological base points condition (PR #97 closed without merge):**
- The runtime expression compared the previous candle high with `microResistance`, while that resistance window included the previous candle itself. For finite OHLC values, the comparison was therefore always true.
- The condition could award 10 points even when the previous candle had expanded above the earlier base.
- A proposed correction and regression test were prepared in PR #97, then deliberately left unmerged because the evaluator is shared with the scanner/signal path. No production scoring behavior was changed.
- Treat the current 10-point base component as unreliable in any interpretation of existing scores. A future correction must be isolated, reviewed, and tested before any runtime change.

**Advanced Early Detection — scanner fallback caveat:**
- The historical backtest now has causal higher-timeframe data through PR #92.
- The scanner source still falls back to the primary indicator snapshot when the configured higher-timeframe snapshot is missing. In that situation the displayed confirmation timeframe can differ from the actual indicator source.
- This is a source-audit limitation, not a validated MTF confirmation. Do not count such cases as true higher-timeframe observations in research summaries.

**RSI flat-window convention:**
- The RSI helper returns 100 whenever average loss is zero, even if average gain is also zero. A perfectly flat input can therefore appear maximally strong rather than neutral.
- This requires a deterministic unit test and an explicit convention decision. No shared indicator runtime change was made in this research pass.

### 2.5 Comparability contract

Comparisons require identical point-in-time universe, dataset hash, symbol/timeframe/range, warmup, entry timing, exit policy, fees, spread, slippage and folds. Record all attempts. Do not substitute current ticker data, live scanner output, or paper-ledger outcomes for historical evidence.

## 3. Individual evaluator studies

### 3.1 Scalping Explosion

**Hypothesis:** bullish impulse/volume expansion/local breakout.

**Exact score (100):** relative volume20 >=1.8x (25); bullish body >=0.85 ATR and upper-wick ratio <=0.38 (20); close above prior-15-bar micro-resistance or upper Bollinger (20); EMA9>EMA21, EMA9 slope >0.03%, close>rolling VWAP (15); positive MACD histogram improving >5% versus previous, RSI 52–78 (10); converging structure or previous high <= micro-resistance (10).

Deductions: RSI>79 (-12); upper-wick ratio>0.45 (-15). Impulse>2.8 ATR and volume<1.2x are warnings only. Phase precedence: exhaustion, exploding-now, ignition-starting, consolidating.

**Strength:** multi-input ignition hypothesis with ATR-normalized candle size and local breakout.

**Risks:** correlated evidence can inflate score; volume+breakout may be late; MACD percentage comparison is sign/near-zero sensitive; extreme impulse is warning-only; no explicit empty-array guard.

**Tests:** scanner test exercises a sharp volume/ATR breakout. Add boundary tests for all thresholds, phase precedence, negative/near-zero prior MACD histogram, insufficient history, and incremental value versus Momentum/Breakout.

**Verdict:** retain as an independent implemented hypothesis; profitability NOT ESTABLISHED.

### 3.2 Advanced Early Detection

**Hypothesis:** volatility compression and volume accumulation evolve into momentum near resistance, contextualized by a higher timeframe.

**Exact score (100):** BB width percentile<=30 (20); volume accumulation or volume20>=1.2x and volume50>=1.15x (20); MACD histogram rising, RSI 46–68, EMA9 slope positive (20); converging structure or near resistance without close above (15); higher-timeframe bullish bias or EMA9>=EMA21 and RSI>=48 (15); clean close above resistance by 0.1% or near resistance without failure (10).

Deductions: MTF conflict -15; failed/low-volume breakout -20; high volatility (BB percentile>=90 or ATR%>=4.5) -15. Classification prioritizes failed breakout, high-volatility risk, confirmed breakout, near breakout, building momentum, early watch.

**Strength:** separates preparation, approach, confirmation and failure.

**Risks:** compression is direction-neutral; MTF alignment is permissive; one score mixes pre- and post-breakout evidence; failure logic relies on a short candle window; volume/momentum inputs overlap.

**Critical blocker:** generic backtest uses the same timeframe for primary and confirmation; it does not validate the higher-timeframe contribution.

**Tests:** scanner tests cover confirmed/failed states. Add true MTF historical alignment, timestamp tests, precedence boundaries and per-phase outcome reporting.

**Verdict:** retain independently; MTF edge NOT ESTABLISHED.

### 3.3 Explosion / Oversold Rebound

**Hypothesis:** oversold state plus lower Bollinger interaction, improving momentum, reversal candle and support may precede a short rebound.

**Exact score (100):** RSI below configured threshold (25); close<=lower Bollinger or low touches it (20); Stoch RSI<15 (10); volume20>=configured threshold (15); MACD improving (10); bull candle/hammer/engulfing (10); near support (10). Generic backtest defaults RSI threshold 20 and relative volume 1.5x unless overridden; do not assume these match every scanner configuration.

Bearish trend, missing reversal candle and volume<average are informational warnings only; they do not deduct points. Phase: rebound watch at >=70 with reversal candle; oversold watch >=50; otherwise weak.

**Risks:** oversold can persist in a strong downtrend; warnings do not reduce score; lower-band touch may be intrabar; scanner/backtest configuration drift is possible.

**Tests:** scanner test covers oversold hammer with volume. Add config-parity tests, touch-vs-close distinction, regime splits and forward-return distribution.

**Verdict:** retain as a distinct mean-reversion hypothesis; performance NOT ESTABLISHED.

### 3.4 Pre-Breakout

**Hypothesis:** compression and bullish positioning may precede a breakout; it is a setup detector, not directional confirmation.

**Exact score (100):** BB width<0.88x average or percentile<=35 (25); upper-half price within 1.6% of upper band and below it (15); price in upper half (5); EMA9/21 gap<=1.2% (15); EMA9>=EMA21x0.998 (5); RSI 45–62 (10); MACD histogram rising (10); volume20>=1.15x or accumulation (10); ATR% 0.12–3.2 (5).

State order: failed breakout; confirmed breakout (close>resistance x1.001, volume>=1.35x, near/above upper band); near breakout; compression with momentum; compression only.

**Risks:** compression has no direction; score mixes setup and confirmation; fixed ATR bounds may not transfer across pairs/timeframes; weak-volume and non-compression are warnings; overlap with Early Detection is high.

**Tests:** add phase-specific outcomes, resistance sensitivity, false-breakdown as well as false-breakout measures, and closed-bar causal tests.

**Verdict:** retain as a pre-breakout setup hypothesis; direction and profitability NOT ESTABLISHED.

### 3.5 Momentum

**Hypothesis:** bullish trend/momentum continuation.

**Exact score (100):** EMA9>EMA21>EMA50 and EMA50>EMA200 when valid (20); RSI 52–74 (15); MACD line>signal and histogram>0 (15); volume20>=1.4x (20); close>rolling VWAP (15); close>prior-50-bar high x0.998 (15).

Warnings: RSI>76, one-bar return>6.5%, or close>upper Bollinger x1.035; ATR%>4.5 adds warning. Warnings do not deduct points. Overextended classification precedes healthy momentum at score>=55; healthy>=70; building>=45.

**Risks:** 0.998 allows a close slightly below prior high; unavailable EMA200 removes the final trend constraint; overextension does not lower score; 6.5% is not volatility-normalized; evaluator has no exit management.

**Tests:** add EMA200-present/absent, prior-high boundary, overextension precedence and volatility-regime tests.

**Verdict:** retain as continuation hypothesis; separate it from breakout and impulse in comparisons.

### 3.6 Scalping

**Hypothesis:** general short-horizon market-alignment score, not a complete entry/exit system.

**Exact score (100):** EMA9>EMA21 (20); close>rolling VWAP (15); RSI 45–68 (15); volume20>=1.3x (20); MACD line>signal (10); valid EMA200 and close>EMA200 (10); ATR% 0.08–1.5 (10). Ready>=70, watch>=45, else inactive. ATR outside range removes its points and adds a warning.

**Risks:** no precise price trigger, stop, target or exit; correlated EMA/MACD/VWAP signals; fixed ATR band; EMA200 availability affects score.

**Tests:** general output is exercised. Still required: incremental value versus a simple EMA/VWAP baseline, boundary tests, and a separately specified paper-only entry/exit contract before treating it as a complete trading system.

**Verdict:** treat as an alignment score/filter pending a complete independent trigger and exit hypothesis; preserve current catalog identity.

### 3.7 Breakout

**Hypothesis:** resistance crossing supported by volume, volatility expansion, momentum and trend.

**Exact score (100):** close>resistance (30); volume20>=1.4x (20); BB width>1.05x average (15); MACD improving and line>signal (15); close>EMA50 and, if valid, EMA50>=0.99x EMA200 (10); close above resistance with no false-break heuristic (10).

False-break warnings: intrabar high above resistance but close<=resistance; close above with volume<1.25x; upper-wick ratio>0.45. Generic backtest requires `breakout_confirmed` by default.

**Risks:** no acceptance margin or retest; warning threshold 1.25x differs from score threshold 1.4x; volume/BB/MACD may measure the same impulse; evaluator relies on caller-supplied lastClose/lastHigh; not formal Donchian 20/55 Turtle logic.

**Tests:** add marginal-vs-buffered close, retest as separately versioned variant, post-break failure horizon and regime breakdown.

**Verdict:** retain as resistance-breakout hypothesis; “confirmed” means coded conditions met, not guaranteed continuation.

### 3.8 Trend Pullback Scalper

**Hypothesis:** 15m bullish trend + 5m low-volume pullback + 5m bullish confirmation.

**Rules:** >=200 closed 15m bars and >=30 closed 5m bars; optional spread<0.05%; EMA50>EMA200 on 15m, positive EMA50 slope and close>rolling VWAP; BTC risk-off/large hourly-drop guard; one of prior two 5m bars touches EMA21 within ±0.15%, RSI 38–52, and volume below its preceding 20-bar average; latest 5m bar closes above previous high, is bullish, volume>=1.4x preceding 20-bar average and upper wick<35%.

**Risk/exit specification:** swing-low anchor with 0.05% buffer; stop distance at least 1.2x ATR and capped at 0.7% for 1% target or 1.0% for 2% target; net R:R>=1.2 after configured fees; 45-minute time stop and optional profit ladder; vetoes include recent loss, ask wall, Anti-Chop, OrderFlowTrap and target feasibility.

**Strength:** most complete native entry/exit path; isolated tests cover trend, pullback, confirmation, vetoes, R:R, resampling and activation gates.

**Audit blockers:**
1. 70/30 split labels by signal index `i`; a pre-split trade may exit after the split and still count as IS. Purge/embargo boundary-crossing trades.
2. Portfolio aggregator sorts symbols' trades by exit time and compounds each sequentially. It does not allocate capital across simultaneous positions; aggregate portfolio return/drawdown are not valid portfolio-capital metrics.
3. Evaluator R:R uses confirmation close and fees but omits backtest slippage; next-open fill may differ.
4. 15m resampling accepts buckets with >=3 rows; require exactly three unique, contiguous, aligned 5m bars.
5. Historical BTC/order-book/veto inputs are not all available equivalently; report which guards were supplied.
6. Checked-in 90-day report lacks immutable dataset hash and complete run manifest.

**Recorded report:** 90 days, 25 pairs. Target 1%: OOS 75 trades, 20% win rate, avg win +0.46%, avg loss -0.546%, expectancy -0.345%, PF 0.21, max DD 22.91%; activation BLOCKED. Target 2%: OOS expectancy -0.337%, PF 0.31, max DD 45.25%; BLOCKED. Applies only to that recorded configuration/window.

**Verdict:** retain separately, but block further validation until split, portfolio accounting, slippage parity, resampling integrity and dataset manifest are corrected.

## 4. Pre-Explosion Radar — separate composite study

Pre-Explosion is one composite engine, not a ninth independent entry evaluator or seven independent strategies. Current weights: Accumulation 20, Squeeze 15, Order Flow 20, Structure 15, Momentum 10, MTF 10, Liquidity 10. The leave-one-pillar-out harness is not empirical evidence until run on immutable, provenance-qualified history. CVD provenance must distinguish exchange-measured, OHLCV-estimated and mixed inputs; a proxy is not measured tape.

## 5. Test coverage and remaining gaps

| Area | Existing evidence | Required next step |
|---|---|---|
| Shared indicators | RSI/EMA/MACD/Bollinger/ATR/VWAP test | boundary, warmup, session-VWAP distinction, missing data |
| Eight evaluators | scanner tests exercise the main evaluators | table-driven exact threshold and phase-precedence tests for each |
| Closed candles | scanner uses `getClosedKlines`; backtest filters by `asOfMs` | service tests for close-time boundary, cache and final-row policy |
| Generic backtest | zero-lookahead, next-open entry, conservative SL/TP tie-break, phase gates, lookback/warmup | true MTF support; label common exits as signal protocol |
| Trend Pullback | isolated evaluator/backtest tests | purge boundary-crossing trades, concurrent capital model, slippage-aware R:R, exact bucket integrity |
| Reproducibility | manifest specification exists | immutable dataset, raw/normalized hashes, point-in-time universe, per-run manifest |
| Comparisons | experiment and ablation protocol docs | common protocol, trial registry, overlap/error correlation, uncertainty |

## 6. Phase 2 issue register — updated after PR #91

**Completed — PR #91: Trend Pullback backtest integrity** ([merged](https://github.com/tayebiahmed/Scalping/pull/91)):
- 70/30 split now applies to evaluable bars after the 600-bar warmup.
- A 60-bar pre-OOS embargo prevents an in-sample trade from using OOS candles to determine its exit.
- 5m-to-15m resampling now requires exactly three distinct, contiguous, correctly aligned bars.
- Multi-symbol aggregation now uses equal-weight per-symbol subaccounts rather than sequentially compounding each symbol's trades as 100% of capital.
- The report exposes allocation and drawdown assumptions. Drawdown is realized-at-trade-close only, not mark-to-market.
- The previous 90-day report is retained but explicitly marked as a historical artifact whose aggregate return/drawdown are superseded; no new result is claimed without immutable data and a run manifest.

**Completed — PR #92: causal higher-timeframe Early Detection backtest** ([merged](https://github.com/tayebiahmed/Scalping/pull/92)):
- The backtest accepts a separately fetched higher timeframe.
- Each higher-timeframe candle is available only after its own close time is no later than the primary decision candle close.
- Missing/insufficient higher-timeframe history fails closed; no silent same-timeframe substitution.
- The UI exposes the confirmation timeframe and the result records how many evaluations had valid higher-timeframe context.
- This is an implementation correction only; the MTF performance edge still requires controlled OOS comparison.

**Completed — PR #93: Trend Pullback cost parity** ([merged](https://github.com/tayebiahmed/Scalping/pull/93)):
- The evaluator's R:R estimate now models adverse per-side slippage on entry, target exit and stop exit.
- The historical backtest passes its configured slippage into the evaluator. Non-backtest callers retain zero slippage unless explicitly supplied.
- The next-open gap is still realized separately by the backtest; this change does not claim the signal-close estimate equals the eventual fill.

**Completed — PR #94: closed-kline and CVD provenance integrity** ([merged](https://github.com/tayebiahmed/Scalping/pull/94)):
- Server and browser now share one validated OHLCV parser and the same conservative latest-row policy.
- Missing/invalid taker-buy base volume remains undefined; explicit zero is preserved. This prevents missing exchange data from being mislabeled as measured zero and counted as measured CVD coverage.
- Tests cover close-time boundaries, future rows, invalid OHLC, zero-vs-missing taker volume, and same-key cache reuse.

**Completed — PR #95: evaluator threshold boundary tests** ([merged](https://github.com/tayebiahmed/Scalping/pull/95)):
- Exact threshold tests now cover the seven generic evaluators: Explosion RSI boundary, Scalping EMA9/EMA21, Breakout resistance close, Momentum prior-high buffer, Pre-Breakout Bollinger width, Early Detection compression percentile, and Scalping Explosion volume surge.
- Trend Pullback retains its separate detailed entry/exit, slippage, resampling, and activation-gate tests.
- These tests establish that the code follows its documented thresholds; they do not establish market performance.

**Remaining research prerequisites (not code defects):**
- **P2 — Immutable historical datasets and run manifests:** obtain point-in-time universe snapshots and raw/normalized hashes. The repository currently has no immutable OHLCV archive suitable for a reproducible full-universe comparison.
- **P2 — Comparative experiments:** after data readiness, run each evaluator under a common signal protocol and a separate native-exit protocol, with trial registry and OOS uncertainty.

## 7. Current phase decision

- Eight individual source reviews: **SOURCE-VERIFIED**.
- Exact threshold boundary coverage: **TEST-COVERED** for all seven generic evaluators; Trend Pullback remains separately covered.
- Immutable historical data: **NOT AVAILABLE IN REPOSITORY**; reproducible performance comparison remains blocked.
- Performance for seven generic evaluators: **NOT ESTABLISHED** under native strategy exits.
- Trend Pullback tested specification: **BLOCKED** by its recorded activation gates; the corrected harness does not create a new performance result.
- Advanced Early Detection MTF path: **IMPLEMENTED AND CAUSALITY-TESTED**; incremental performance contribution **NOT ESTABLISHED** pending controlled OOS comparison.
- Trend Pullback split, cross-symbol equal-weight capital accounting, 5m→15m aggregation, and slippage-aware R:R: **CORRECTED IN CODE**; realized-only drawdown limitation remains explicit.
- Pre-Explosion ablation: **RESEARCH-BLOCKED** pending immutable, provenance-qualified history.
- No strategy is combined, promoted, or connected to live execution.

## 8. Reviewed source files

`src/engine/candleData.ts`; `src/engine/strategies.ts`; `src/engine/strategies/trendPullbackScalper.ts`; `src/engine/indicators.ts`; `src/engine/backtest.ts`; `server/scannerRunner.ts`; `server/binanceService.ts`; `src/engine/strategyCatalog.ts`; `tests/scanner.test.ts`; `tests/trendPullbackScalper.test.ts`; `tests/causalBacktestGates.test.ts`; `tests/candleData.test.ts`; `tests/strategyEvaluatorBoundaries.test.ts`; `tests/backtestAccuracy.test.ts`; `reports/trend-pullback-backtest-report.md`; studies 17 and 23.

This is the first source-audit pass of Phase 2. The issue register is the next implementation queue; the library remains open and each strategy retains its own identity and lineage.


## 9. External literature cross-check

The literature supports treating these rules as testable hypotheses, not universal trading laws. Results differ by market, period, holding horizon, transaction costs and data-mining controls.

- **Brock, Lakonishok & LeBaron (1992), “Simple Technical Trading Rules and the Stochastic Properties of Stock Returns.”** Moving-average and trading-range-break rules were tested on the Dow Jones Index using bootstrap methods. This is historical equity evidence, not validation of this project's crypto scalping thresholds. [Journal of Finance / DOI](https://doi.org/10.1111/j.1540-6261.1992.tb04681.x).
- **Lo, Mamaysky & Wang (2000), “Foundations of Technical Analysis.”** A systematic pattern-recognition approach found that some technical patterns contained incremental information in U.S. equities, while emphasizing the need to formalize subjective chart patterns. [Journal of Finance / DOI](https://doi.org/10.1111/0022-1082.00265).
- **Hudson & Urquhart (2021), “Technical Trading and Cryptocurrencies.”** A broad study of nearly 15,000 rules reported predictability across several crypto markets with multiple-testing controls, but found no Bitcoin predictability in its out-of-sample period. This directly warns against generalizing across coins and periods. [Annals of Operations Research / DOI](https://doi.org/10.1007/s10479-019-03357-1).
- **Grobys & Sapkota (2019), “Cryptocurrencies and Momentum.”** Their 143-coin 2014–2018 sample did not show significant momentum payoffs. This contrasts with later studies and makes regime/time-window dependence central. [Economics Letters / DOI](https://doi.org/10.1016/j.econlet.2019.03.028).
- **Fieberg et al. (2023), “Cryptocurrency Factor Momentum.”** A 3,900+ coin cross-sectional study over 2014–2022 found factor-momentum effects. This is factor-level/cross-sectional evidence, not proof of an intraday single-pair Momentum evaluator. [Quantitative Finance / DOI](https://doi.org/10.1080/14697688.2023.2269999).
- **Deprez & Frömmel (2024), “Are Simple Technical Trading Rules Profitable in Bitcoin Markets?”** The study evaluated 75,360 rules with realistic costs and multiple-hypothesis procedures, then assessed OOS portfolios. Its design supports recording all trials and controlling selection bias; its results do not certify this repository's rules. [International Review of Economics & Finance / DOI](https://doi.org/10.1016/j.iref.2024.05.003).
- **“Technical Analysis in Cryptocurrency Markets: Do Transaction Costs and Bubbles Matter?” (2022).** The study evaluated 69 moving-average and breakout rules at daily and one-minute horizons, highlighting that transaction-cost effects vary by coin and bubble regime. [Journal of International Financial Markets, Institutions & Money / DOI](https://doi.org/10.1016/j.intfin.2022.101601).

**Application to this repository:** the strongest shared lesson is methodological: freeze the exact rule set, include realistic costs, log every attempted variant, correct for multiple testing, and require chronological out-of-sample validation. None of these papers establishes that the current 5m/15m thresholds, score weights, or exit rules are profitable.


## 10. Phase 2 closure — individual study complete

The individual source-study pass is complete for the eight implemented entry evaluators and the separate Pre-Explosion composite. The closure package includes:
- exact code-level conditions and thresholds;
- phase precedence, warnings, and known indicator semantics;
- implementation-vs-research classification;
- overlap and double-counting risks;
- test coverage and threshold boundary checks;
- historical backtest integrity corrections;
- literature cross-check with explicit limits on transferring results across assets and horizons;
- a prioritized remaining-data and experiment queue.

**Important boundary:** Phase 2 closes the individual study and source-verification work. It does not certify profitability, optimize parameters, or replace historical OOS experiments. The repository contains no immutable historical OHLCV archive and complete run artifacts for a valid cross-strategy comparison. Until those exist, performance remains **NOT ESTABLISHED**. The next phase may design composites from the independently studied components, but empirical promotion remains blocked until the data and validation prerequisites are satisfied.


## 11. Research-candidate reconciliation — 2026-12-07

A programmatic reconciliation was performed against `src/engine/strategyCatalog.ts`:
- Canonical research candidates in the catalog: **64**.
- Batch 1 study records: **32**.
- Batch 2 study records: **32**.
- Unique candidate IDs found across the two deep-dive documents: **64**.
- Catalog candidate IDs missing from the deep-dive documents: **0**.

This verifies inventory/document coverage, not that every candidate has a verified canonical implementation or historical performance result. Many records are research families, filters, statistical models, or data-source ideas rather than standalone entry strategies. The batch studies preserve that distinction and list the additional data and specification work required.

**Momentum Confirmation / PR #70:**
- PR #70 remains open and unmerged.
- Its pull-request validation workflow completed successfully.
- The branch describes the evaluator as research-only and not wired to the production scanner, Telegram alerts, paper portfolio, or order execution.
- It remains a candidate, not a main-branch implementation, and has no established historical or out-of-sample performance.

**Phase 2 completion boundary:**
- Eight implemented entry evaluators and the separate Pre-Explosion composite have individual source studies.
- All 64 research-candidate IDs have individual deep-dive entries and a reconciled catalog mapping.
- Source verification, candidate classification and test planning are complete.
- Profitability, OOS robustness, and the value of future combinations remain unestablished until immutable historical datasets and reproducible run manifests are available.
- No strategy has been combined, promoted, or enabled for live-money execution as part of this phase.
