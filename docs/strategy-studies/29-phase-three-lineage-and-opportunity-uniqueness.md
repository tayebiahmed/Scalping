# Phase 3 — Reproducible Lineage and Opportunity Uniqueness

> Status: lineage and point-in-time validation implemented; awaiting CI validation.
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

- Cryptographically verify the upstream universe membership fingerprint against an immutable snapshot manifest. The analyzer currently checks snapshot as-of time, symbol membership, consistent sorted member lists, and fingerprint consistency, but does not independently recompute or authenticate the fingerprint.
- Regime labels are accepted only with an observation timestamp no later than the decision and a source version; the analyzer cannot independently prove that the upstream regime calculation itself was causal.
- Replace naive Wilson-only uncertainty with dependence-aware block/cluster resampling and add multiple-testing correction.
- Build separate native-entry/exit and portfolio-level evaluators.
- Add symbol-cluster and overlapping-outcome purge/embargo validation.

No scanner, Telegram, exchange connection, or execution behavior is changed.

## Additional point-in-time gates

Each eligible observation now carries the universe snapshot timestamp, member list, and membership fingerprint. The symbol must be present in the list, the snapshot timestamp must be at or before the decision, and all rows in a run must agree on the snapshot ID, timestamp, fingerprint, and normalized sorted membership list.

A non-empty fingerprint is not proof of authenticity. This analyzer does not recompute a cryptographic digest or verify a signed immutable manifest; that remains an upstream data-ingestion responsibility and a remaining gate.

If a regime label is supplied, it must include an observation timestamp no later than the decision and a non-empty source version. This guards against explicitly future-dated labels but does not prove that the upstream regime calculation used only causal inputs.
