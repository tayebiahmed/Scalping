# Phase 3 — Strategy Compatibility Lab Blueprint

> **Mode:** historical research and paper simulation only. This document does not authorize live signals, exchange account connections, or live execution.
> **Prerequisite:** individual studies for the 8 implemented entry evaluators, the separate Pre-Explosion composite, and all 64 research candidates are complete and reconciled. Empirical combination decisions remain blocked until immutable, point-in-time datasets and reproducible run manifests exist.

## 1. Objective

The Lab asks whether a second strategy or evidence component adds information beyond a baseline on the same observations and under identical evaluation assumptions. It must not count correlated indicators as independent votes, reward a combination merely for reducing signal count, optimize weights on the final holdout, interpret scores as probabilities, or infer strategy quality from scanner output or paper-ledger P/L.

The output is a compatibility report, not a trade recommendation.

## 2. Analysis layers

1. **Identity and lineage:** canonical ID, version, source commit, rule fingerprint, parent/variant relationship.
2. **Evidence family:** trend, momentum, volatility, price structure, volume, order flow, liquidity, cross-asset, event/fundamental, or model output.
3. **Signal alignment:** same symbol, venue, decision timestamp, timeframe and data-availability cutoff.
4. **Outcome alignment:** same horizon, entry convention, exit policy, fees, spread, slippage and missing-data treatment.
5. **Dependence:** signal overlap and conditional outcome distributions.
6. **Incremental value:** baseline-only, candidate-only, both-active and neither-active cohorts.
7. **Robustness:** chronological folds, walk-forward, regimes, uncertainty, cost sensitivity and multiple-testing control.
8. **Decision record:** state, rationale, reviewer notes and reproducible manifest.

## 3. Required observation contract

Each row is one decision opportunity and must contain:

| Field | Required meaning |
|---|---|
| `observationId` | Stable unique ID for symbol/time/decision |
| `symbol`, `venue` | Point-in-time instrument and venue |
| `primaryTimeframe`, `decisionAt` | Decision timeframe and timestamp when all inputs were available |
| `featureCutoffAt` | Latest timestamp among all features; must be no later than `decisionAt` |
| `strategyId`, `strategyVersion`, `sourceCommit` | Exact evaluator identity and code version |
| `signalState` | Explicit active/inactive/invalid; missing is not false |
| `score`, `evidenceGroups` | Raw score and contributing evidence families |
| `dataHash` | Immutable source dataset content hash |
| `universeSnapshotId` | Point-in-time universe membership reference |
| `outcomeStartAt`, `outcomeEndAt`, `outcomeHorizonMs` | Future evaluation window and exact shared horizon, never a feature source |
| `costModelId` | Frozen fee/spread/slippage convention used for every row |
| `datasetId` | Immutable source dataset identity |
| `netOutcomePct`, `maePct`, `mfePct` | Outcome after frozen costs and declared excursion convention |
| `foldId`, `regimeId` | Chronological fold and causal regime label |

Reject a row if `featureCutoffAt > decisionAt`, the outcome window is not strictly forward, or its duration differs from `outcomeHorizonMs`. All eligible rows in one analysis must share timeframe, horizon, cost model, dataset ID/hash and point-in-time universe ID; mismatches block the run. The symbol must belong to that historical universe at `decisionAt`.

## 4. Pairwise compatibility metrics

For strategies A and B on the same eligible observations:
- Coverage of A and B; intersection count; Jaccard overlap.
- Counts for A-only, B-only, both-active and neither-active.
- Net conditional expectancy and positive-outcome rate for each cohort, with sample sizes and uncertainty.
- Phi coefficient for binary active/inactive signal dependence.
- Repeat the analysis by chronological fold and pre-defined market regime.

Correlation is descriptive, not causal proof. Small or highly overlapping samples are inconclusive.

## 5. Incremental-value test

A candidate B is not complementary merely because it agrees with A. Compare A alone, B alone, both active, A-only and B-only cohorts. Pre-register one primary endpoint and risk guardrails before opening the final holdout. Report coverage and tail behavior alongside precision/expectancy.

A filter can improve precision while reducing coverage; both effects must be visible.

## 6. Composite experiment ladder

1. Freeze single-strategy baselines and versions.
2. Run evidence-group ablations within one evaluator.
3. Run pairwise conditional analysis.
4. Only where evidence supports it, define a frozen two-component candidate with explicit AND/OR/conditional logic.
5. Choose any weights on training folds only; validate on later chronological folds.
6. Open an untouched holdout once, after all rules are frozen.
7. If eligible, begin a separate paper-only observation stage.

Simple majority voting is not an approved default. Every component must show incremental information not already present in the others.

## 7. Multiple testing and uncertainty

- Register every tested pair, threshold, weight, timeframe, regime filter and exit variant.
- Use chronological folds and purge/embargo where outcome windows overlap.
- Apply a declared multiple-testing correction to each experiment family.
- Use block/bootstrap uncertainty methods that respect serial dependence.
- Report fold-level results and OOS degradation, not only pooled averages.
- Never tune on the final holdout.
- Sparse samples or wide intervals are **INCONCLUSIVE**, not a pass.

## 8. Decision states

| State | Meaning |
|---|---|
| `BLOCKED` | Invalid/missing data, timestamps, costs, universe or reproducibility |
| `RESEARCH_ONLY` | Hypothesis described but not independently validated |
| `INCONCLUSIVE` | Sample size or uncertainty cannot support a decision |
| `REDUNDANT_FOR_THIS_SPEC` | No defensible incremental contribution under the frozen test |
| `COMPLEMENTARY_CANDIDATE` | Incremental value appears in validation folds; untouched holdout still required |
| `PAPER_OBSERVATION_ELIGIBLE` | Untouched holdout supports separate paper observation; not a profitability guarantee |

## 9. Proposed Lab UI

- **Evidence Map:** strategies connected to the evidence families they consume.
- **Pairwise Matrix:** overlap, cohort outcomes and sample sizes.
- **Ablation Panel:** baseline vs leave-one-component-out variants.
- **Regime Matrix:** fold and market-regime results.
- **Experiment Registry:** immutable config, run ID, code/data hashes and all attempts.
- **Decision Ledger:** state, rationale, review notes and source-study links.

The UI must distinguish source-verified, test-verified, performance-assessed and OOS-assessed evidence. It must not display a “win probability” unless a separate calibration study supports it.

## 10. Implementation sequence

1. Define typed observation/result schemas and validate timestamps/identity.
2. Build a pure offline pairwise analyzer with deterministic tests for overlap and cohort counts.
3. Add dependence and conditional-outcome summaries with minimum-sample handling.
4. Add fold/regime grouping and reproducible run manifests.
5. Build UI only after analyzer schemas stabilize.
6. Connect only to immutable historical datasets and paper-simulation artifacts; never to order placement.

## 11. Current blockers and first experiments

- **Historical data:** no immutable full OHLCV archive and point-in-time universe snapshot is evidenced in the repository.
- **Microstructure:** current order-book/CVD features do not imply synchronized historical L2/trade-tape coverage.
- **ML:** no point-in-time feature/label archive, purged walk-forward training set or calibration evidence is established.
- **First experiments after data readiness:** Pre-Explosion seven-pillar ablation, Explosion evidence-group ablation, then Breakout vs an explicit Donchian variant.
- No composite may be marked complementary or paper-observation eligible until its required data and untouched holdout exist.

## 12. Governance

The 8 implemented entry evaluators, Pre-Explosion composite and 64 research candidates retain separate identities. The Lab may compare them but must not silently rewrite their rules, merge their IDs, change scanner settings or activate execution. Every proposed composite receives a new ID and records parent lineage.


## 13. Implementation status — 2026-12-07

The first research-only implementation is merged:

- **PR #100:** pure offline pairwise analyzer, four cohorts, coverage, Jaccard overlap, phi coefficient, Wilson hit-rate interval, and mean/median outcome summaries.
- **PR #102:** chronological-fold and market-regime cohort breakdowns.
- **PR #103:** local JSON input tab in the Strategy Intelligence Center; no network request is made by this tab.
- **PR #104:** strict input contract: causal feature cutoff, forward outcome window, one shared timeframe/horizon/cost model/dataset ID/data hash/universe snapshot, and validated metadata displayed with the report.

### Current operational boundary

- The lab accepts historical observations pasted locally by the user; it does not fetch exchange data.
- It does not generate signals, connect accounts, send Telegram alerts, place orders, or execute trades.
- `ANALYZABLE` means only that the supplied cohort counts meet the chosen minimum. It is not evidence of profitability or a promotion decision.
- The Wilson interval is for hit rate only and is not adjusted for serial dependence.
- The analyzer uses a common forward-outcome horizon; it does not model each strategy's native exit or portfolio accounting.

### Remaining data blocker

No immutable historical dataset, verified content hash, point-in-time universe archive, or completed experiment manifest has been supplied to the Lab. Therefore **no empirical pairwise compatibility result or strategy-combination conclusion is currently available**. The first valid run must use a reproducible historical dataset and a frozen cost model; until then the Lab remains a research tool with no performance verdict.
