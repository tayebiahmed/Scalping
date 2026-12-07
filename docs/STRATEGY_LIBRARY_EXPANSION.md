# ScalpingDZ Pro — Expanded Strategy Research Inventory

**Purpose:** expand the canonical library without changing scanner behavior, signal generation, paper trading, or any order path.
**Branch:** `feature/expanded-strategy-research-library`
**Baseline:** `main` at `6711c0fa028569780aa8c56c563e395355d0b364`.
**Implementation:** this change adds research-catalog records only. It does not implement or activate any candidate.

## 1. Verified project inventory (existing)

The existing source audit records:
- 8 implemented entry evaluators: Scalping Explosion, Advanced Early Detection, Explosion, Pre-Breakout, Momentum, Scalping, Breakout, Trend Pullback Scalper.
- 1 implemented composite engine: Pre-Explosion Radar.
- MTF alignment is a confirmation layer and legacy runtime ID, not a standalone entry strategy.
- Supporting evaluators and features include Pump Candidate, Ignition Confluence, Investment Outlook, Accumulation Detection, Volatility Squeeze, Liquidity Sweep Detection, Order Flow/CVD/Order Book, and risk/entry guards.

The current catalog's implementation status remains unchanged. "Implemented" is not a profitability claim.

## 2. Existing research candidates retained (21)

1. EMA 9/21 Cross and Retest
2. MultiMA TSL
3. SuperTrend Dynamic Volatility
4. Bollinger + Stochastic Bounce
5. BinHV45
6. ClucMay72018
7. CombinedBinHAndCluc
8. Order Book Imbalance and Tape Reading
9. VWAP Intraday Confluence / VWAP Reclaim
10. Session Breakout / ICT Killzones
11. Pure Impulse Momentum Continuation
12. MACD + RSI + CCI
13. SuperTrend Trend Following
14. Extended Turtle System
15. Ichimoku Cloud
16. RSI Divergence
17. Trend-Momentum Stack
18. Mean Reversion
19. Liquidity Sweep Reclaim
20. Turtle Soup Pattern
21. On-Chain / News Momentum

These remain research-only until independently specified and tested.

## 3. Additional research candidates added (43)

### Trend and momentum
1. Time-Series Momentum — distinguish persistence of one asset's own returns from the existing generic Momentum evaluator.
2. Cross-Sectional Momentum — rank assets against peers; not the same hypothesis as time-series momentum.
3. Adaptive Trend Following — requires a defined adaptation mechanism.
4. Donchian Channel Breakout — a specific breakout formulation; compare with Breakout and Extended Turtle before treating it as distinct.
5. ADX/DMI Trend Model — initially a regime/strength filter unless a complete entry and exit policy is specified.
6. Aroon Trend Model — requires an independent hypothesis and invalidation.

### Mean reversion and statistical relationships
7. Z-Score Mean Reversion — a statistical formulation within the broader mean-reversion family.
8. Keltner Channel Reversion — compare against Bollinger Bounce and Explosion.
9. Pairs Trading — relative-value relationship between two assets.
10. Cointegration Spread Model — statistical method that may underpin a pairs strategy; not automatically a separate strategy from Pairs Trading.
11. Statistical Arbitrage — umbrella research family; requires a specific operational definition.
12. Basket Relative Value — relative-value analysis across an asset basket.
13. Lead-Lag Relationship Model — test temporal leadership without assuming causality.
14. Market-Neutral Spread Research — portfolio construction/research category, not a complete entry signal by itself.

### Volatility and market regimes
15. Volatility Regime Classifier — market-state classification.
16. Volatility Expansion Model — compare with existing squeeze and pre-breakout evidence.
17. Regime-Switching Model — market-state model.
18. Change-Point Detection — detects structural changes; not an entry strategy alone.
19. Tail-Risk / Extreme-Move Model — risk model, not an entry strategy.

### Market microstructure and liquidity
20. Volume Profile Research — price-level volume distribution; distinguish from current order-book evidence.
21. Bid-Ask Spread Dynamics — liquidity/microstructure feature.
22. Market Impact Model — estimates price impact and execution assumptions.

### Machine learning and decision models
23. Random Forest Classifier
24. XGBoost Classifier
25. Support Vector Machine
26. Hidden Markov Model
27. Bayesian Decision Model
28. Temporal Convolutional Network (TCN)
29. Time-Series Transformer
30. Ensemble Learning

These are model families, not turnkey trading strategies. Each requires a documented target, features, chronological validation, leakage controls, calibration, and a separate decision policy.

### Fundamental, on-chain and sentiment research
31. On-Chain Network Activity
32. Exchange Flow Analysis
33. Social Sentiment Analysis
34. News Event Classification
35. Developer Activity Research
36. Token Supply and Unlock Analysis

These are context/data research families, not standalone technical entry signals. They require explicit source-quality, timestamp, latency, and coverage checks.

### Intraday and scalping-specific research variants (6)

37. Variable Moving Average Rules — a short-interval moving-average research family.
38. Intraday Filter Rules — a family of technical filters requiring a distinct hypothesis.
39. Intraday Support / Resistance Rules — overlapping breakout and reversal research.
40. Intraday Momentum — short-horizon variant of the Momentum family.
41. Intraday Reversal — short-horizon variant of Mean Reversion.
42. One-Minute Chart Pattern Research — pattern-family research requiring reproducible definitions.

These six additions are **research records**, not six independent or proven strategies. They are retained to make the scalping/intraday coverage visible in the library while preserving overlap warnings.

43. Momentum Confirmation (pending PR #70) — separate research implementation branch; not present in main and not activated.

This pending branch record is included for inventory completeness, but it is not counted as a verified implementation.

## 4. Deduplication and classification decisions

- Donchian Breakout, Extended Turtle, and generic Breakout share a breakout family. Keep separate records only where the trigger/exit hypothesis differs and can be tested independently.
- Time-Series Momentum and Cross-Sectional Momentum are distinct research hypotheses.
- Mean Reversion, Z-Score Reversion, Bollinger Bounce, Keltner Reversion, and Explosion overlap. Do not count them as independent votes without evidence of independent information.
- Liquidity Sweep Detection already exists as a component. Liquidity Sweep Reclaim is a candidate only if reclaim confirmation and invalidation are separately specified.
- Order Book Imbalance, Tape Reading, CVD, Volume Profile, Spread Dynamics, and Market Impact are microstructure features/research components unless a complete entry strategy is specified.
- ADX/DMI, Aroon, volatility regime, regime switching, and change-point detection are primarily filters or state classifiers until a standalone decision rule is documented.
- Random Forest, XGBoost, SVM, HMM, Bayesian, TCN, Transformer, and Ensemble Learning are model families, not strategies by themselves.
- On-chain, exchange-flow, news, social, developer, and supply data are contextual factors requiring external data provenance.

## 5. Candidate count and status

- Existing candidates retained: 21.
- Additional candidate records added: 36.
- Total research candidate records in the canonical catalog after this change: 57.
- Verified implemented entry strategies: still 8.
- Verified composite engines: still 1.
- Supporting components: unchanged.
- Momentum Confirmation from PR #70 is separate and remains a research-only PR until merged and reviewed.

The count of 64 is a catalog-record count, **not** a count of 64 independent trading strategies. Several records are overlapping variants, filters, model families, or contextual research inputs.

## 6. Admission criteria before implementation

A candidate may become an independent strategy only after documenting:
1. A falsifiable market hypothesis.
2. Exact inputs and data source requirements.
3. Entry trigger and eligible timeframes/regimes.
4. Invalidation and exit logic.
5. Fees, spread, slippage, and liquidity assumptions.
6. Chronological train/validation/test separation and walk-forward checks.
7. Out-of-sample performance and drawdown, with uncertainty and sample size.
8. Correlation and incremental-value comparison against existing strategies.

No candidate is activated by catalog inclusion. No live execution or paper-portfolio behavior is changed by this expansion.

## 7. Research references

The expanded taxonomy is informed by literature reviews and research on cryptocurrency trading, market microstructure, statistical arbitrage/pairs trading, momentum, and machine-learning methods. The catalog should retain source-level references when each individual candidate is formally specified; a broad survey is not evidence that every candidate is profitable or suitable for this platform.


## 8. Scalping and intraday research coverage

This section records evidence-backed research families without turning papers into ready-to-run trade instructions or counting every parameterization as a separate strategy.

### Families mapped to existing catalog records

- **Variable moving-average and short-interval moving-average rules** — map to the moving-average / trend-following family. The one-minute literature is relevant, but parameter variants are not independent strategies.
- **Filter rules and channel-breakout rules** — map to Breakout, Donchian Channel Breakout, and Extended Turtle. Keep a distinct record only when the hypothesis and validation design are genuinely different.
- **Support/resistance rules** — map to Breakout, Pre-Breakout, and reversal research. The family needs separate evidence before being counted independently.
- **Intraday momentum** — map to Momentum and Time-Series Momentum as a short-horizon evidence variant.
- **Intraday reversal / short-horizon mean reversion** — map to Mean Reversion, Z-Score Mean Reversion, Bollinger Bounce, and related records; do not count correlated variants as independent votes.
- **Order-book imbalance and limit-order-book dynamics** — map to Order Book Imbalance, Tape Reading, Spread Dynamics, and the existing Order Flow/CVD component. These are microstructure research inputs unless a complete independently validated method is specified.
- **Volume and trade-flow confirmation** — map to the existing volume, CVD, and order-flow families; avoid creating duplicate records for the same underlying evidence.

### Private / proprietary scalping systems

A private or proprietary label is not evidence of performance. Systems whose rules, data, and independently reviewable results are not publicly disclosed are recorded as **undisclosed / not independently verifiable**, not as verified strategies. We cannot reconstruct confidential rules from marketing claims, and we do not count an unnamed private system as a distinct strategy without a reproducible specification.

## 9. Evidence register

The following publications support the research taxonomy. They do not prove that every rule is profitable now, on every asset, or after realistic costs:

1. Hudson, R. & Urquhart, A. (2019), **Technical trading and cryptocurrencies**, *Annals of Operations Research*. DOI: https://doi.org/10.1007/s10479-019-03357-1. Examines a large family of technical rules and explicitly addresses data-snooping and out-of-sample limits.
2. Svogun & Bazán-Palomino (2022), **Technical analysis in cryptocurrency markets: Do transaction costs and bubbles matter?**, *Journal of International Financial Markets, Institutions and Money*, 79, 101601. DOI: https://doi.org/10.1016/j.intfin.2022.101601. Studies moving-average and breakout rules at one-minute and daily frequencies while accounting for transaction costs.
3. Wen, Z., Bouri, E., Xu, Y. & Zhao, Y. (2022), **Intraday return predictability in the cryptocurrency markets: Momentum, reversal, or both**, *North American Journal of Economics and Finance*, 62, 101733. DOI: https://doi.org/10.1016/j.najef.2022.101733. Documents that intraday momentum and reversal vary with market conditions.
4. Deprez, N. & Frömmel, M. (2024), **Are simple technical trading rules profitable in bitcoin markets?**, *International Review of Economics & Finance*, 93, 858–874. DOI: https://doi.org/10.1016/j.iref.2024.05.003. Evaluates many rule variants with transaction costs, multiple-hypothesis controls, and out-of-sample portfolios.
5. Schnaubelt, M., Rende, J. & Krauss, C. (2019), **Testing Stylized Facts of Bitcoin Limit Order Books**, *Journal of Risk and Financial Management*, 12(1), 25. DOI: https://doi.org/10.3390/jrfm12010025. Provides empirical context on order-book depth and liquidity costs.

### Evidence interpretation

- A published result is a reason to investigate a family, not a profitability guarantee.
- A one-minute result from an older sample may not transfer to current spot-market conditions.
- Costs, spread, slippage, liquidity, latency, and sample selection can reverse apparent gross performance.
- Results must be reproduced chronologically and out of sample before any candidate can be promoted beyond research-only.
- No catalog record is activated by this evidence register.

## 10. Inventory closure boundary

The external research collection is a **curated, evidence-linked inventory**, not a claim to enumerate every strategy ever published online. The internet contains unbounded parameter variants, private systems, renamed variants, and unsupported marketing claims. The catalog therefore closes only when:
1. The source-code audit is reconciled against the canonical catalog.
2. Public research families and their evidence are recorded without duplicate inflation.
3. Private / undisclosed systems are explicitly marked unverifiable.
4. The catalog, tests, and documentation agree on counts and classifications.

The catalog remains open to later additions, even after this audit snapshot is signed off.


## 11. Source-code strategy audit

The strategy-bearing source review confirms the following inventory on the reviewed `main` baseline:

- **8 implemented entry evaluators**: seven in `src/engine/strategies.ts` and Trend Pullback Scalper in `src/engine/strategies/trendPullbackScalper.ts`.
- **1 implemented composite engine**: `evaluatePreExplosionEngine` in `src/engine/preExplosion.ts`.
- **32 canonical Pro registry records** in `src/pro/data/strategyResearchRegistry.ts`. These include implemented strategies, confirmation layers, supporting components, selection methods, and management methods; they are not 32 independent entry strategies.
- **Strategy selectors and workflow methods** in `src/engine/scalpingAuto.ts` include paper-setup selection, strongest-opportunity selection, pinned-coin setup evaluation, Smart Scalp Sniper setup evaluation, candidate rotation, and condition-based scanning. They are classified as selectors/workflows or supporting entry gates, not additional independent StrategyIds.
- **Supporting filters and guards** include MTF alignment, anti-chop, entry timing, order-flow trap checks, pre-execution liquidity, BTC regime guard, spot eligibility, target feasibility, and live-protection checks.
- **Analysis and feature modules** include indicator calculations, divergence, CVD, order-book depth, volume profile, market structure, unified scoring, breakout lifecycle classification, and signal reliability. These are evidence/features or analysis layers, not independent entry strategies.
- **Research/training modules** include backtest orchestration, paper-portfolio evaluation, outcome milestones, loss analysis, performance degradation detection, and strategy-lab experiments. They evaluate or manage results; they do not add new entry strategies.
- **Execution and position-management modules** such as spot-order services, trailing-stop updates, profit ladders, DCA helpers, and exit guards remain separate from the strategy inventory and were not changed by this catalog work.
- The strategy-facing UI components render existing engine/API data; the reviewed views did not reveal a separate hidden entry evaluator.

### Pending branch distinction

PR #70 contains a separate Momentum Confirmation implementation and tests. It is represented as a pending research record in this catalog, but it is not part of `main` and is not counted among the eight verified entry evaluators until that PR is reviewed and merged. PR #71 is a performance/paper-ledger change, not a new strategy. PR #72 is the research-catalog expansion.

### Audit conclusion

The reviewed source modules support the current count of **8 implemented entry strategies + 1 composite engine**, alongside supporting components and workflow methods. The **63 research records** remain unimplemented candidates. No candidate was activated, and this audit made no changes to scanner behavior, signals, paper execution, or order execution.
