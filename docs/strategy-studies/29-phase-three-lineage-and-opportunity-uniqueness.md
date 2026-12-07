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

- Wire the Ed25519 universe-manifest verifier to the production trusted-key store and ingestion path. The reusable verifier now recomputes the SHA-256 membership fingerprint, canonicalizes the signed payload, verifies Ed25519 signatures, and binds normalized members, snapshot ID/time, dataset ID, and data hash. The analyzer refuses eligible rows unless the injected verifier returns true. Tests cover valid signatures and tampering with generated ephemeral keys; production key provisioning, rotation/revocation, and caller integration remain required.
- Regime labels are accepted only with an observation timestamp no later than the decision and a source version; the analyzer cannot independently prove that the upstream regime calculation itself was causal.
- Wilson intervals remain descriptive only. A deterministic symbol-cluster bootstrap utility now estimates a cluster-level mean interval (and returns null for fewer than two symbol clusters); it does not model within-symbol dependence beyond clustering. Holm family-wise correction is available for externally computed p-value families; this analyzer does not manufacture p-values or declare statistical significance.
- Overlapping forward outcome windows for the same symbol/venue/timeframe are now rejected. `validateChronologicalFoldWindows` validates explicit fold bounds, ordering, and the required previous-embargo plus next-fold-purge gap; the caller must run it on the full fold schedule before constructing per-fold observations.
- The existing causal runBacktest engine is the native entry/exit evaluator. A projection adapter now maps its trade ledger, candle timestamps, and round-trip fee/slippage costs into the native result contract. A true portfolio-combination evaluator remains a separate work package; the portfolio contract validator does not synthesize combined equity or allocate capital.

No scanner, Telegram, exchange connection, or execution behavior is changed.

## Additional point-in-time gates

Each eligible observation now carries the universe snapshot timestamp, member list, and membership fingerprint. The symbol must be present in the list, the snapshot timestamp must be at or before the decision, and all rows in a run must agree on the snapshot ID, timestamp, fingerprint, and normalized sorted membership list. Duplicate symbols after case normalization are rejected.

A non-empty fingerprint is not proof of authenticity. This analyzer does not recompute a cryptographic digest or verify a signed immutable manifest; that remains an upstream data-ingestion responsibility and a remaining gate.

If a regime label is supplied, it must include observation and feature-cutoff timestamps no later than the decision, a non-empty source version, and a source version consistent across all labeled rows. This guards against explicitly future-dated labels and version drift but does not prove that the upstream regime calculation used only causal inputs.

## Dependence, multiplicity, and overlap safeguards

- The analyzer rejects overlapping forward outcome windows for the same normalized symbol, venue, and timeframe. This is a strict guard, not a substitute for chronological fold construction with a purge and embargo sized to the maximum label horizon.
- `clusterBootstrapMeanInterval` resamples symbol-level cluster means with a deterministic seed. It returns no interval for fewer than two clusters. It assumes symbols are independent clusters and does not remove serial dependence inside a symbol; cross-symbol market-wide dependence can still remain.
- `adjustPValuesHolm` applies Holm step-down family-wise error correction to a supplied family of p-values. The compatibility analyzer itself does not calculate p-values, so callers must define the full tested family before interpreting corrected values.
- Native strategy entry/exit P&L and portfolio combination results must be produced by distinct evaluators. This analyzer deliberately reports only shared forward-outcome association and overlap. A passing compatibility report cannot be re-labeled as strategy profitability or portfolio performance.

## Fold, native evaluation, and portfolio boundaries

When observations carry fold labels, the analyzer now requires the complete fold schedule, validates unique IDs and indices, chronological bounds, and a gap of at least the preceding fold's embargo plus the next fold's purge. Each decision must fall inside its declared fold and its forward outcome must end before that fold closes. The caller must supply the full schedule; a partial schedule cannot prove global chronology. Fold-labeled observations cannot be analyzed without that schedule.

The new evaluation contract validators enforce distinct discriminated result types:
- Native strategy results carry strategy lineage and per-trade entry/exit timestamps with gross return, fees, slippage, and net return; the runBacktest projection adapter uses the signal bar's next candle open as entry and the exit candle close timestamp as the exit-time boundary, reconstructs gross return from round-trip costs, and the validator reconciles net return to gross return less both cost components.
- Portfolio combination results carry distinct component run IDs, allocation/rebalance policy IDs, cost model, and a strictly chronological positive equity curve; headline net return and maximum drawdown must reconcile to that curve.

These are contract guards, not backtest engines. They intentionally do not calculate or assert profitability.

The symbol-cluster bootstrap interval is calculated per cohort and per fold/regime subgroup, using one cluster mean per symbol in each resample. This is a descriptive between-symbol uncertainty estimate; it does not prove independence across symbols during market-wide shocks.

The verifier's test suite generates an ephemeral Ed25519 key pair and checks signature success, member/fingerprint tampering, dataset-hash tampering, snapshot-time tampering, unknown key IDs, duplicate normalized members, and unsupported key types. No production public key or private signing key is stored in the repository.

## Server integration

The lab UI now submits analysis to the authenticated admin-only `POST /api/admin/strategy-compatibility/analyze` route. The server reads `UNIVERSE_MANIFEST_TRUSTED_PUBLIC_KEYS_JSON` as a JSON object mapping key IDs to Ed25519 public-key PEMs. The route fails closed with HTTP 503 when this key ring is absent or malformed, and the analyzer rejects any observation whose signed manifest fails verification. No private signing key belongs in this application.

The repository currently has no production trusted public key configured in code, and no upstream manifest issuer was identified during this change. Therefore the route is secure-by-default but will remain unavailable until the deployment operator provisions the trusted public-key ring and the data producer signs manifests with the corresponding private key.
