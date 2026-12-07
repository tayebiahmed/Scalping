# Upstream Signed Historical Dataset Producer Contract

> Status: integration contract for the offline Strategy Compatibility Lab.
> Scope: historical research data only. This document does not authorize live signals, exchange account access, or order execution.
> Implementation boundary: the application verifies Ed25519 signatures; the upstream data producer owns dataset publication and signing.

## 1. Purpose and trust boundary

The compatibility endpoint accepts observations only when their point-in-time universe manifest is verified against the deployment's trusted Ed25519 public-key ring. The application must not generate or hold the producer's private signing key.

The trusted chain is:

1. An upstream producer obtains and validates historical market data and a point-in-time universe snapshot.
2. The producer freezes the dataset and computes its content hash.
3. The producer constructs the canonical universe-manifest payload defined below.
4. The producer signs the exact UTF-8 canonical payload with its Ed25519 private key.
5. The producer publishes the immutable dataset, manifest fields, signature, and key ID together.
6. The application verifies the signature using the configured public key before analysis.

A signature proves that a trusted key signed the bound metadata. It does not prove that the source exchange data is accurate, complete, correctly timestamped, or free from survivorship bias. Those properties require independent dataset validation.

## 2. Canonical payload — exact contract

The signed payload is a compact JSON object with these properties in this exact insertion order:

| Property | Type | Requirement |
|---|---|---|
| `schemaVersion` | integer | Must be `1` |
| `snapshotId` | string | Stable immutable ID for this universe snapshot |
| `asOfAt` | number | UTC Unix epoch milliseconds at which membership was valid |
| `members` | string[] | Non-empty, unique symbols, trimmed, uppercased, lexicographically sorted |
| `membershipFingerprint` | string | `sha256:` plus lowercase hex SHA-256 of normalized members joined by a single LF byte |
| `manifestKeyId` | string | Exact ID of the signing key; must match a trusted key-ring entry |
| `datasetId` | string | Stable immutable dataset identifier |
| `dataHash` | string | Content hash identifying the exact dataset artifact bound to this universe snapshot |

Canonicalization must match `canonicalizeUniverseManifestPayload` in `src/engine/universeManifestVerifier.ts`:

- Normalize each member with trim + uppercase, then sort using JavaScript's default string sort.
- Reject empty members and duplicates after normalization.
- Compute the membership fingerprint from the normalized sorted members joined by `\n`, encoded as UTF-8, and SHA-256 hashed.
- Serialize the object with compact `JSON.stringify` semantics, no indentation or trailing newline, preserving the property order shown above.
- Encode that exact JSON string as UTF-8 bytes.
- Sign those bytes using Ed25519. The signature supplied to the application is standard Base64 of the raw signature bytes.

Do not sign pretty-printed JSON, a JSON object with a different property order, a URL-encoded string, or a payload that omits the dataset binding.

## 3. Observation-to-manifest mapping

Every compatibility observation must carry values consistent with the signed payload:

| Observation field | Signed payload field |
|---|---|
| `universeSnapshotId` | `snapshotId` |
| `universeSnapshotAsOfAt` | `asOfAt` |
| `universeMembers` | `members` |
| `universeMembershipFingerprint` | `membershipFingerprint` |
| `universeManifestKeyId` | `manifestKeyId` |
| `datasetId` | `datasetId` |
| `dataHash` | `dataHash` |
| `universeManifestSignature` | Base64 Ed25519 signature |

The symbol in each observation must be a member of the signed universe after normalization. The snapshot time must be no later than the observation's decision time. All eligible rows in one analysis run must refer to the same snapshot identity, timestamp, membership, dataset and data hash.

The producer must not reuse a signature after changing any signed field. A changed dataset, universe, membership, snapshot time, or signing key ID requires a new manifest and signature.

## 4. Dataset artifact and quality report

Publish the dataset artifact immutably beside its manifest. The artifact format may be CSV, Parquet, or another explicitly versioned format, but each run must record the exact format and schema version.

The producer's dataset report must include:

- Venue/provider and exact source/archive identifier.
- Dataset ID, artifact URI or immutable object identifier, byte size, and SHA-256 content hash.
- Symbols, timeframe(s), inclusive start/end timestamps, row counts, and timezone convention.
- Raw-source hash and normalized-dataset hash separately when both artifacts exist.
- Closed-candle policy and the fixed `asOfMs` cutoff used to exclude forming candles.
- Duplicate timestamps, missing intervals, malformed OHLC rows, zero-volume rows, and stale-data counts.
- Quote-volume and taker-buy-volume provenance per field: exchange-measured, estimated, unavailable, or mixed.
- Point-in-time universe construction method, membership effective time, delisted/renamed asset handling, and known coverage limitations.
- Normalization code version and exact configuration.

A current list of symbols must not be represented as a historical point-in-time universe. If historical membership cannot be established, the producer must mark the dataset ineligible for broad-universe claims.

## 5. Key management

- Generate and retain private signing keys only in the upstream producer's protected secret-management environment.
- Configure the application with public keys only through `UNIVERSE_MANIFEST_TRUSTED_PUBLIC_KEYS_JSON`, mapping key IDs to Ed25519 public-key PEM values.
- Never commit private keys, seed phrases, API credentials, or production signatures into source control.
- Use a new key ID for each key rotation. During a planned rotation, the trusted ring may temporarily contain both old and new public keys.
- Define a revocation procedure for compromised or retired keys and reject manifests signed by revoked IDs.
- Record key ownership, creation time, activation time, retirement time, and incident/revocation history outside the application.
- Test key rotation and revocation in a non-production environment before changing production configuration.

A sample key pair used in automated tests is not a production trust anchor. The repository must not invent or self-trust a key merely to make the endpoint return success.

## 6. Failure behavior

The producer or consumer must fail closed when any of the following occurs:

- Missing or unknown key ID, missing signature, malformed Base64, or invalid Ed25519 signature.
- Membership fingerprint mismatch, duplicate normalized members, or empty membership.
- Dataset ID or content hash differs from the signed payload.
- Observation symbol is absent from the signed membership.
- Snapshot timestamp is later than the decision timestamp.
- Dataset artifact is missing, mutable, or its downloaded bytes do not match the declared hash.
- Dataset quality report identifies unresolved timestamp, OHLC, coverage, or provenance defects that invalidate the declared experiment.

Do not silently substitute an unsigned current universe, a different dataset version, or a different timeframe.

## 7. Acceptance tests for the integration

Before enabling the production analysis route, the data owner and application owner must jointly demonstrate:

1. A producer-generated manifest verifies with the corresponding configured public key.
2. Changing each signed field independently invalidates the signature.
3. Changing the dataset bytes invalidates the dataset hash check.
4. Reordering, case-changing, duplicating, or removing members is handled according to the canonicalization rules.
5. Unknown, expired, and revoked key IDs are rejected.
6. A historical symbol absent from the signed snapshot is rejected.
7. A snapshot later than the decision time is rejected.
8. The exact dataset artifact and experiment run can be retrieved and reproduced from immutable identifiers.
9. A second independent reviewer can reproduce the membership fingerprint, dataset hash, and signature verification.

## 8. Current repository status and release gate

The repository contains the Ed25519 verifier and the admin-only analysis route. The route intentionally returns HTTP 503 until a trusted public-key ring is configured. The repository does not currently evidence an upstream manifest issuer, a production key owner, or an immutable historical OHLCV archive with point-in-time universe snapshots.

Therefore:

- **Verifier implementation:** present and covered by automated tests.
- **Upstream signing service:** not integrated.
- **Production public-key ring:** not provisioned.
- **Immutable historical dataset and point-in-time universe:** not evidenced as available.
- **End-to-end signed dataset ingestion:** not yet demonstrated.
- **Compatibility results eligible for empirical conclusions:** blocked until the above gates pass.

This document defines the integration contract; it does not claim that the external producer or dataset already exists. No scanner, Telegram, exchange, paper-simulation, or execution behavior is changed by this specification.
