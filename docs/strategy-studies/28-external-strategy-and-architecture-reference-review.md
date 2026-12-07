# External Strategy & Architecture Reference Review

> Review date: 2026-12-07  
> Status: reviewed for research reuse; no external code imported.  
> Scope: public source and documentation review only. These repositories are references, not evidence of profitability.

## Decisions at a glance

| Source | Useful material retained | ScalpingDZ mapping | Decision |
|---|---|---|---|
| [benocd/crypto-scalping-binance](https://github.com/benocd/crypto-scalping-binance) | Simple moving-average crossover as a baseline; per-symbol parameterization as an experiment design idea | Existing momentum/trend family; compare MA periods as parameter variants, not a new independent strategy | Research candidate only |
| [memoirezaki/binance](https://github.com/memoirezaki/binance) | EMA/RSI/Bollinger/MACD signal-family reference; separation of scanning and Telegram notification | Existing Scalping/Explosion/Momentum and RSI-Bollinger-MACD candidate families | Research candidate; no copied notifier or exchange client |
| [DerrickML/Binance-Spot-Trading-Bot](https://github.com/DerrickML/Binance-Spot-Trading-Bot) | Modular strategy registry, reproducible backtest workflow, fee/slippage awareness, walk-forward and cross-symbol evaluation concepts, explicit paper broker boundary | Strengthens research governance and test protocol; strategy overlaps mapped below | Architecture reference; no broker/execution code imported |
| [ramz1ss/binance-auto-trading-bot](https://github.com/ramz1ss/binance-auto-trading-bot) | Separation of observation, filtering, analysis, risk assessment, and audit logging; explicit incident/risk documentation | Architecture and observability reference, not a new entry strategy | Architecture reference only |

## Source-specific findings

### 1. benocd/crypto-scalping-binance

Reviewed scalping_bot.py and README. The source describes a moving-average crossover family using MA3/MA9/MA21 and per-symbol configuration. It also contains exchange order-submission and credential-handling code; those parts are intentionally excluded from this project review and are not to be copied, adapted, or enabled.

**Reusable research idea:** register MA crossover parameter sets as controlled variants in the strategy study library. Compare them against existing momentum/trend baselines on the same frozen data, fees, slippage, symbols, and time windows. Do not count each MA-period variation as a separate independent strategy family.

### 2. memoirezaki/binance

Reviewed binance_scalping_bot.py and README. The source combines EMA, RSI, Bollinger Bands and MACD checks, scans a fixed symbol universe, and sends Telegram notifications. Its implementation includes operational exchange-client and credential logging behavior that is not suitable for reuse.

**Reusable research idea:** treat EMA/RSI/BB/MACD as a named confluence hypothesis, then test each component by ablation. A rule such as “two of four indicators agree” is not evidence that the signals are independent or predictive. Require closed-candle inputs, point-in-time symbol eligibility, rate-limit-aware historical data acquisition, and a notification audit trail in the research design. Do not copy the fixed pair list or notifier implementation.

### 3. DerrickML/Binance-Spot-Trading-Bot

Reviewed README, docs/architecture.md, strategy registry, and strategy source search results. The README describes nine strategy families. The architecture document says five implementations, which is stale/inconsistent with the actual strategy source files found. The registry search surfaced nine decorated strategy implementations:

- EMA + ATR (ema_atr.py)
- RSI mean reversion (rsi_mean_reversion.py)
- Bollinger mean reversion (bollinger_mean_reversion.py)
- Breakout (breakout.py)
- Regime-aware (regime_strategy.py)
- Pullback in uptrend (pullback_uptrend.py)
- Volatility breakout (volatility_breakout.py)
- Momentum continuation (momentum_continuation.py)
- Hybrid Grid/DCA (hybrid_grid_dca.py)

The ninth item is a portfolio/position-management style rather than a conventional standalone entry signal and should be categorized separately. This nine-item count is based on registered source files found, not an independent execution of the external project's complete test suite.

**Reusable research ideas:** preserve a clean strategy interface and registry; separate strategy signals from the backtest engine; account for fees and slippage; use chronological out-of-sample and walk-forward evaluation; evaluate across symbol/timeframe matrices; retain experiment metadata and compare against simple baselines. The external README's test-count and performance claims are not accepted as verified results.

**Overlap mapping:** EMA+ATR and momentum continuation overlap ScalpingDZ Momentum/Scalping; RSI and Bollinger mean reversion overlap Explosion/Oversold Rebound; breakout and volatility breakout overlap Breakout/Pre-Breakout; pullback overlaps Trend Pullback Scalper; regime-aware is a regime filter/candidate capability; Hybrid Grid/DCA belongs to management/portfolio research and remains separate from entry-strategy counts.

### 4. ramz1ss/binance-auto-trading-bot

Reviewed docs/architecture.md and docs/risk-management.md. The documented six-part pipeline separates watcher, filter, analyst, executor, risk, and logger responsibilities. This is an architectural decomposition, not six trading strategies. Its documentation also describes both paper and live execution paths; this review retains only the separation-of-concerns, risk observability, reconciliation concepts, and incident logging ideas.

**Reusable research idea:** keep market observation, candidate filtering, strategy evaluation, risk-state reporting, and audit logging as separate responsibilities. Every offline experiment should record exclusions, stale/missing data, and reasons for a blocked result. No live executor, credential handling, or order-routing logic is imported.

## Changes to the ScalpingDZ strategy inventory

These references do **not** justify adding nine or more duplicate strategies. They contribute the following research candidates/variants:

1. **MA crossover family variants:** MA3/9/21 baseline and controlled parameter variants, linked to the existing momentum/trend family.
2. **EMA + ATR trend filter:** candidate variant under the existing trend/momentum family; test incremental value of ATR filter separately.
3. **EMA/RSI/BB/MACD confluence hypothesis:** candidate study with component ablations; not assumed to be a four-indicator strategy until exact rules and thresholds are specified.
4. **RSI mean reversion:** compare with existing Explosion/Oversold Rebound; only retain as distinct if entry/exit logic is materially different.
5. **Bollinger mean reversion with RSI confirmation:** compare with existing Explosion/Oversold Rebound and RSI/BB/MACD candidates.
6. **Volatility breakout:** candidate variant of Breakout/Pre-Breakout; distinguish volatility expansion from simple price-level breakout.
7. **Momentum continuation:** candidate variant of Momentum/Scalping.
8. **Regime-aware filtering:** map to support capabilities, not an independent entry strategy unless a complete standalone entry/exit rule is demonstrated.
9. **Pullback in uptrend:** compare with Trend Pullback Scalper; do not duplicate without rule-level differences.
10. **Hybrid Grid/DCA:** classify as position-management/portfolio method, not an entry strategy; keep isolated from signal scoring.

The open-ended inventory remains open. A candidate is not promoted to an implemented strategy until its exact rule contract, inputs, timeframe, candle-close behavior, exits, costs, and test coverage are documented.

## Research quality gates adopted for future work

- Same immutable dataset/hash, point-in-time universe, venue, timeframe, and cost model for comparisons.
- Closed candles only; no future leakage in indicators, higher-timeframe joins, pivots, or regime labels.
- Chronological train/validation/test separation with purge/embargo where outcome windows overlap.
- Include fees, spread and conservative slippage assumptions; report sensitivity to costs.
- Compare against simple baselines and current ScalpingDZ equivalents.
- Ablate each added indicator/filter to measure incremental contribution and detect redundant evidence.
- Report trade count, net expectancy, profit factor, drawdown, MAE/MFE, regime/fold consistency, and uncertainty; do not treat a score or win rate as a probability.
- Separate strategy-native entry/exit evaluation from pairwise signal association and from portfolio-combination evaluation.
- Preserve failed and inconclusive experiments; no result is promoted solely because of a small sample or in-sample performance.

## Exclusions

No exchange credentials, account integration, order submission, live execution, or external broker code is imported. The review does not establish profitability, suitability, or production readiness for any external strategy. External README claims are treated as claims until independently reproduced from source and data.

## Source review trace

- benocd: [repository](https://github.com/benocd/crypto-scalping-binance), reviewed scalping_bot.py and README.
- memoirezaki: [repository](https://github.com/memoirezaki/binance), reviewed binance_scalping_bot.py and README.
- DerrickML: [repository](https://github.com/DerrickML/Binance-Spot-Trading-Bot), reviewed README, docs/architecture.md, app/strategies/registry.py, and registered strategy files surfaced by source search.
- ramz1ss: [repository](https://github.com/ramz1ss/binance-auto-trading-bot), reviewed architecture and risk-management documentation.
