# Reproducible Historical Experiment Run Manifest

> Status: specification for research and paper-only historical experiments. This document does not claim that a dataset has been acquired or that any strategy has passed validation.
> Scope: make each experiment reproducible, comparable, auditable, and resistant to accidental look-ahead or selective reporting.

## 1. Required manifest

Every run must have a unique immutable `runId` and store the manifest beside its raw result. A rerun with any changed input is a new run, not an overwrite.

| Field | Required | Meaning |
|---|---:|---|
| `schemaVersion` | yes | Manifest schema version |
| `runId` | yes | Unique run identifier |
| `createdAt` | yes | UTC creation timestamp |
| `code.commitSha` | yes | Exact source commit |
| `code.dirty` | yes | Whether uncommitted changes were present |
| `strategy.id` / `strategy.version` | yes | Canonical strategy identity and rule version |
| `strategy.parentIds` | yes for variants | Lineage for ablations/composites |
| `data.source` | yes | Venue/provider and endpoint or archive identifier |
| `data.datasetId` | yes | Stable dataset identifier |
| `data.contentHash` | yes | SHA-256 of the exact immutable input artifact |
| `data.symbol` / `timeframe` | yes | Instrument and candle interval |
| `data.startMs` / `endMs` | yes | Inclusive historical observation range |
| `data.rowCount` | yes | Number of source rows before filtering |
| `data.closedCandlePolicy` | yes | How incomplete candles are excluded |
| `data.universeSnapshotId` | yes | Point-in-time universe membership source |
| `data.provenance` | yes | Measured, estimated, or mixed fields and coverage |
| `config` | yes | Full frozen backtest configuration |
| `costs` | yes | Fees, spread, slippage, delay and impact assumptions |
| `validation` | yes | Chronological split/fold boundaries and holdout designation |
| `environment` | yes | Runtime, dependency lock hash and platform |
| `outputs.resultHash` | yes | SHA-256 of the serialized result artifact |

Never store API keys, account credentials, personal identifiers, or other secrets in a run manifest.

## 2. Data integrity contract

Before a run is eligible:

1. Verify timestamps are monotonic and candle intervals are consistent.
2. Count and report missing intervals, duplicate timestamps, malformed OHLC values, zero-volume rows, and stale observations.
3. Ensure each candle satisfies `low <= min(open, close) <= max(open, close) <= high`.
4. Record whether quote volume and taker-buy volume are exchange-measured or estimated. Do not silently mix provenance.
5. Confirm the universe membership is point-in-time; current listings must not be projected backward.
6. Exclude the still-forming candle using a fixed `asOfMs` cutoff.
7. Hash the exact canonical input file after normalization; record both the raw-source hash and normalized-dataset hash when both exist.

A dataset without a reliable point-in-time universe, or with unresolved timestamp/coverage defects, must be marked **BLOCKED** for broad multi-asset claims.

## 3. Frozen experiment definition

The manifest must preserve the full configuration, not only changed parameters:

- strategy and evaluator version;
- symbol, timeframe, lookback and cutoff;
- warmup and minimum score;
- accepted lifecycle phases;
- holding horizon, entry timing and fill convention;
- stop, target, time-stop and same-bar ambiguity policy;
- cooldown and overlapping-position policy;
- fee, spread, slippage and delay assumptions;
- any pillar weights or variant parameters.

For a baseline/variant comparison, both runs must share identical data hashes, symbol, timeframe, time range, cutoff, costs, exits, and validation folds. Only the pre-declared experimental variable may differ.

## 4. Validation and selection-bias controls

- Define chronological in-sample, validation, out-of-sample and final holdout ranges before examining results.
- Use walk-forward folds with explicit start/end timestamps.
- Purge overlapping labels/trades where the target horizon can leak across a split; add an embargo when required by the label construction.
- Keep a trial registry containing every tested variant and parameter set, including rejected runs.
- Do not tune on the final holdout. If the holdout is used to revise a hypothesis, it is no longer untouched; create a new holdout.
- When many variants are compared, report the number of trials and apply an appropriate multiple-testing/selection-bias correction.
- Keep per-fold and per-regime results; pooled averages alone are insufficient.

## 5. Result artifact contract

The result artifact must include:

- the complete manifest and its schema version;
- raw trade/event records and the exact accepted/rejected signal counts;
- net and gross returns with the capital/exposure denominator stated;
- expectancy and uncertainty interval, hit rate with Wilson interval, Profit Factor, average win/loss and payoff;
- drawdown magnitude/duration/recovery, worst loss, MAE/MFE and exposure/turnover;
- Sharpe/Sortino/Calmar only when return frequency and annualization convention are explicitly defined; per-trade Sharpe-like statistics must be labeled unannualized;
- fees/slippage sensitivity and the break-even cost level;
- IS/OOS/fold/regime metrics, sample sizes, confidence intervals and OOS degradation;
- overlap and conditional return/error correlation against relevant baselines;
- warnings, data-quality exclusions, and the final decision state.

## 6. Decision states

- **BLOCKED:** required data, causal timing, cost assumptions, or reproducibility is invalid or unavailable.
- **RESEARCH-ONLY:** the candidate is specified but no qualifying independent experiment is complete.
- **INCONCLUSIVE:** sample size or uncertainty does not support a decision.
- **REJECTED FOR THIS SPECIFICATION:** the pre-registered criterion fails; preserve the run and candidate lineage.
- **ELIGIBLE FOR FURTHER PAPER VALIDATION:** evidence justifies a separate frozen paper-only observation. This is not a profitability guarantee or authorization for live execution.

## 7. Pre-Explosion P1 readiness checklist

The existing leave-one-pillar-out runner can be used only after the following are fixed and recorded:

- [ ] immutable closed-candle OHLCV dataset and SHA-256;
- [ ] symbol/timeframe/date range and point-in-time universe;
- [ ] source provenance and coverage report for taker-buy/order-flow inputs;
- [ ] frozen seven-pillar baseline weights;
- [ ] fixed score/phase gates, lookback, warmup and historical cutoff;
- [ ] identical fee/slippage and exit assumptions across all eight runs;
- [ ] chronological OOS and walk-forward boundaries;
- [ ] trial registry and manifest/result hashes.

If any item is missing, record the experiment as **BLOCKED** or **INCONCLUSIVE**; do not substitute current live data or invent historical observations.

## 8. Relationship to existing studies

This specification complements:

- [Global validation and experiment standard](./17-global-validation-and-experiment-standard.md)
- [CVD data provenance review](./19-orderflow-data-provenance.md)
- [Backtest window and indicator readiness](./20-backtest-window-and-indicator-readiness.md)
- [Pre-Explosion pillar ablation protocol](./21-pre-explosion-pillar-ablation-protocol.md)
- [Phase 2 controlled experiment queue](./22-phase-two-experiment-queue.md)

The manifest records what was actually tested; it does not itself validate a strategy or make missing historical data available.
