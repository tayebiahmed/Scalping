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

## 3. Additional research candidates added (36)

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

The count of 57 is a catalog-record count, **not** a count of 57 independent trading strategies. Several records are overlapping variants, filters, model families, or contextual research inputs.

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
