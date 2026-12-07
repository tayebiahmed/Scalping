# Phase 3 — Compatibility Analyzer Review and Guardrails

> Review date: 2026-12-07
> Scope: source and test review of the offline pairwise analyzer introduced in PR #100.
> This is a research-quality review, not a strategy-performance assessment.

## Verified behavior

The current analyzer validates unique observation IDs, feature cutoffs, forward outcome windows, finite outcomes, explicit active/inactive states, and a shared timeframe, horizon, cost model, dataset/hash and universe snapshot. It reports A-only, B-only, both-active and neither-active cohorts; Jaccard overlap; phi coefficient; Wilson hit-rate intervals; and optional fold/regime summaries. Missing/invalid signal states are excluded rather than coerced to inactive.

The existing tests cover the four cohorts, invalid states and outcomes, empty/underpowered samples, fold/regime grouping, mixed run metadata, non-forward windows, future feature cutoffs, duplicate IDs and invalid arguments.

## Correction in this review

The blueprint requires the outcome window to be strictly after the decision. The implementation previously allowed `outcomeStartAt === decisionAt`. The validator now requires `outcomeStartAt > decisionAt`, with a regression test. This prevents an outcome interval from beginning at the decision boundary and being mistaken for a strictly future observation.

## Important limitations — not a promotion gate

1. **Observation lineage is incomplete:** the current row schema does not yet require venue, strategy versions, source commit, rule fingerprint, or evidence-family lineage. These are needed to reproduce exactly which strategy implementations were compared.
2. **Shared outcome is not strategy-specific P/L:** `netOutcomePct` is a common forward outcome assigned to signal cohorts. It is useful for conditional association, but it does not model each strategy's native entry, exit, stop, target, exposure, or portfolio path. The report must not be interpreted as a backtest of either strategy or a combined portfolio.
3. **Dependence-aware uncertainty is absent:** Wilson intervals quantify hit-rate uncertainty under a simple binomial interpretation and do not correct for serial dependence, overlapping outcome windows, symbol clustering, or multiple testing. Fold/regime grouping is descriptive, not a substitute for block bootstrap or corrected inference.
4. **Causal regime labels are not enforced:** `regimeId` is accepted as supplied. The upstream dataset builder must prove each label was available at decision time and freeze its definition.
5. **Cohort thresholds are caller supplied:** `ANALYZABLE` only means each cohort meets the requested minimum count. It is not a statistical significance test, quality score, complementary verdict, or profitability pass.
6. **Historical universe membership is referenced, not verified:** a non-empty `universeSnapshotId` is checked, but the analyzer cannot verify symbol membership or survivorship-free construction.

## Required next implementation gates

- Extend the observation contract with venue, per-strategy version/source commit/rule fingerprint and evidence-family lineage.
- Add stable uniqueness validation for the decision opportunity (at minimum symbol + venue + timeframe + decision timestamp) so duplicated opportunities cannot silently overweight a cohort.
- Preserve the current common-forward-outcome analysis but label it explicitly as conditional outcome association.
- Build a separate evaluator for strategy-native entries/exits and a separate portfolio-combination evaluator; never conflate their outputs.
- Add dependence-aware uncertainty, overlapping-label purge/embargo checks, pre-registered experiment families and multiple-testing correction before any complementary-candidate decision.
- Verify point-in-time universe membership and causal regime provenance in the dataset builder, not by trusting non-empty IDs.
- Add tests for duplicated decision opportunities, mismatched strategy lineage, symbol/venue mixing, serially dependent fixtures, and underpowered/degenerate phi/Jaccard cases.

## Current decision

**RESEARCH-ONLY / analyzer foundation.** The analyzer is useful for descriptive pairwise cohort research after its input dataset is trustworthy. It is not yet sufficient to declare strategies redundant, complementary, profitable, or eligible for paper observation. No scanner behavior, strategy rules, exchange connection, or execution behavior is changed by this review.
