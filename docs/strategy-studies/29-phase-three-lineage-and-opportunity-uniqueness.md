# Phase 3 — Reproducible Lineage and Opportunity Uniqueness

> Status: merged into main after successful TypeScript, test, and production-build checks (CI run 351). Remaining external integration and portfolio-evaluation gates are listed below.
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

- Provision the production Ed25519 trusted public-key ring and connect the historical data producer to sign its immutable manifests. The authenticated analysis route and verifier are integrated, and the endpoint fails closed until UNIVERSE_MANIFEST_TRUSTED_PUBLIC_KEYS_JSON is configured. Tests use generated ephemeral keys; production key provisioning, rotation/revocation, and the upstream signer remain external deployment/data-source tasks.
- Regime labels are accepted only with an observation timestamp no later than the decision and a source version; the analyzer cannot independently prove that the upstream regime calculation itself was causal.
- Wilson intervals remain descriptive only. A deterministic symbol-cluster bootstrap utility now estimates a cluster-level mean interval (and returns null for fewer than two symbol clusters); it does not model within-symbol dependence beyond clustering. Holm family-wise correction is available for externally computed p-value families; this analyzer does not manufacture p-values or declare statistical significance.
- Overlapping forward outcome windows for the same symbol/venue/timeframe are rejected. Whenever fold labels are supplied, the analyzer requires the complete fold schedule and validates bounds, ordering, outcome containment, and the previous-embargo plus next-fold-purge gap. The upstream split builder must still supply the true chronological schedule and horizon-sized purge values.
- The existing causal runBacktest engine is the native entry/exit evaluator. A projection adapter now maps its trade ledger, candle timestamps, and round-trip fee/slippage costs into the native result contract. A true portfolio-combination evaluator remains a separate work package; the portfolio contract validator does not synthesize combined equity or allocate capital.

No scanner, Telegram, exchange connection, or execution behavior is changed.

## Additional point-in-time gates

Each eligible observation now carries the universe snapshot timestamp, member list, and membership fingerprint. The symbol must be present in the list, the snapshot timestamp must be at or before the decision, and all rows in a run must agree on the snapshot ID, timestamp, fingerprint, and normalized sorted membership list. Duplicate symbols after case normalization are rejected.

A non-empty fingerprint alone is not proof of authenticity. The integrated Ed25519 verifier recomputes the SHA-256 fingerprint over canonical normalized membership and verifies a signature binding the snapshot ID/time, member list, dataset ID, and data hash. The trusted key ring and upstream signed manifest issuer must still be provisioned in the deployment/data pipeline.

If a regime label is supplied, it must include observation and feature-cutoff timestamps no later than the decision, a non-empty source version, and a source version consistent across all labeled rows. This guards against explicitly future-dated labels and version drift but does not prove that the upstream regime calculation used only causal inputs.

## Dependence, multiplicity, and overlap safeguards

- The analyzer rejects overlapping forward outcome windows for the same normalized symbol, venue, and timeframe. This is a strict guard, not a substitute for chronological fold construction with a purge and embargo sized to the maximum label horizon.
- `clusterBootstrapMeanInterval` resamples symbol-level cluster means with a deterministic seed and reports an equal-symbol-weighted interval per cohort. It returns no interval for fewer than two clusters. It assumes symbols are independent clusters and does not remove serial dependence inside a symbol; cross-symbol market-wide dependence can still remain.
- `adjustPValuesHolm` applies Holm step-down family-wise error correction to a supplied family of p-values. The compatibility analyzer itself does not calculate p-values, so callers must define the full tested family before interpreting corrected values.
- Native entry/exit P&L is produced by the existing causal runBacktest engine and mapped through a cost-reconciled projection adapter. Portfolio combination still requires a distinct evaluator. This analyzer reports only shared forward-outcome association and overlap; a passing compatibility report cannot be re-labeled as strategy profitability or portfolio performance.

## Fold, native evaluation, and portfolio boundaries

When observations carry fold labels, the analyzer now requires the complete fold schedule, validates unique IDs and indices, chronological bounds, and a gap of at least the preceding fold's embargo plus the next fold's purge. Each decision must fall inside its declared fold and its forward outcome must end before that fold closes. The caller must supply the full schedule; a partial schedule cannot prove global chronology. Fold-labeled observations cannot be analyzed without that schedule.

The evaluation contract validators enforce distinct discriminated result types:
- Native strategy results carry strategy lineage and per-trade entry/exit timestamps with gross return, fees, slippage, and net return; the runBacktest projection adapter uses the signal bar's next candle open as entry and the exit candle close timestamp as the exit-time boundary, reconstructs gross return from round-trip costs, and the validator reconciles net return to gross return less both cost components.
- Portfolio combination results carry distinct component run IDs, allocation/rebalance policy IDs, cost model, and a strictly chronological positive equity curve; headline net return and maximum drawdown must reconcile to that curve.

These are contract guards, not backtest engines. They intentionally do not calculate or assert profitability.

The symbol-cluster bootstrap interval is calculated per cohort and per fold/regime subgroup, using one cluster mean per symbol in each resample. This is a descriptive between-symbol uncertainty estimate; it does not prove independence across symbols during market-wide shocks.

The verifier's test suite generates an ephemeral Ed25519 key pair and checks signature success, member/fingerprint tampering, dataset-hash tampering, snapshot-time tampering, unknown key IDs, duplicate normalized members, and unsupported key types. No production public key or private signing key is stored in the repository.

## Server integration

The lab UI now submits analysis to the authenticated admin-only `POST /api/admin/strategy-compatibility/analyze` route. The server reads `UNIVERSE_MANIFEST_TRUSTED_PUBLIC_KEYS_JSON` as a JSON object mapping key IDs to Ed25519 public-key PEMs. The route fails closed with HTTP 503 when this key ring is absent or malformed, and the analyzer rejects any observation whose signed manifest fails verification. No private signing key belongs in this application.

The repository currently has no production trusted public key configured in code, and no upstream manifest issuer was identified during this change. Therefore the route is secure-by-default but will remain unavailable until the deployment operator provisions the trusted public-key ring and the data producer signs manifests with the corresponding private key.

## Merge and CI record

PR #110 was squash-merged as commit `f23d7670872acc359237a26f123f245d6f8e5380`. The final pre-merge CI run 351 passed:
- TypeScript check
- Full Vitest suite (248 tests)
- Production build

No production deployment was performed.
