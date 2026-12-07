# Phase 3 — Reproducible Lineage and Opportunity Uniqueness

> Status: implementation candidate; awaiting CI validation.
> Scope: offline historical compatibility analysis only.

## Changes

The pairwise compatibility observation contract now requires:

- Venue identity.
- A per-strategy lineage record for both compared strategies: version, source commit, rule fingerprint, and evidence family.
- One fixed venue and one fixed strategy lineage pair across all eligible rows in a comparison run.
- Unique decision opportunities, keyed by normalized symbol, venue, timeframe, and decision timestamp. A new observation ID cannot be used to duplicate the same market decision.

Rows missing required lineage or venue metadata are excluded as invalid. Mixed venues or changing strategy lineage within one run are rejected rather than combined.

## Interpretation

The analyzer remains a descriptive conditional-association tool. Its shared forward outcome is not the native P/L of either strategy and does not represent a combined portfolio. This change improves reproducibility and prevents duplicated opportunities from overweighting cohorts; it does not establish causality, profitability, or strategy complementarity.

## Tests added

- Duplicate opportunity with different observation IDs.
- Mixed venue rejection.
- Strategy lineage drift rejection.
- Missing lineage exclusion.

Existing strict-forward-window guard remains in place.

## Remaining gates

- Validate actual point-in-time universe membership rather than trusting a snapshot identifier.
- Verify causal provenance for regime labels.
- Add dependence-aware uncertainty and multiple-testing correction.
- Build separate native-entry/exit and portfolio-level evaluators.
- Add symbol-cluster and overlapping-outcome purge/embargo validation.

No scanner, Telegram, exchange connection, or execution behavior is changed.
