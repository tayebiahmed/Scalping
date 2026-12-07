# Binance Public Data — Source Assessment for Historical Research

> Status: candidate source assessment, not an acquisition or validation report.
> Scope: historical market-data research only. No trading recommendation, signal generation, or execution workflow is described.

## 1. Source reviewed

The official `binance/binance-public-data` repository documents Binance's public archive at `data.binance.vision`. Its README describes daily and monthly archives for Spot and Futures, including klines, trades, and aggregate trades. Kline intervals include 1m, 3m, 5m, 15m and higher intervals. Each archive ZIP has a companion `.CHECKSUM` file intended for download-integrity verification.

Primary references:
- [Official Binance public-data repository](https://github.com/binance/binance-public-data)
- [Official archive](https://data.binance.vision/)
- [Dataset terms](https://github.com/binance/binance-public-data/blob/master/TERMS_AND_CONDITIONS.md)

## 2. Fit for ScalpingDZ research

| Requirement | Assessment |
|---|---|
| Spot OHLCV history | Documented |
| 3m / 5m / 15m klines | Documented |
| Trade and aggregate-trade history | Documented |
| Download integrity checksum | Companion CHECKSUM documented |
| Point-in-time historical universe membership | Not established by the reviewed README |
| Ed25519 signed manifests | Not supplied by the reviewed archive documentation |
| Immutable, never-changing archive objects | Not guaranteed; the repository documents historical archive corrections/updates |
| Complete synchronized historical L2 order book | Not established by the reviewed kline/trade archive documentation |

The repository's helper scripts describe obtaining currently running symbols. That is useful for current symbol discovery but must not be treated as proof of which symbols were listed at a historical decision time. A separate point-in-time listing/delisting source is required before making broad-universe claims.

## 3. Timestamp compatibility hazard

The official README states that Spot data timestamps from 2025-01-01 onward are in microseconds. Earlier Spot archive data uses milliseconds. An importer must detect and normalize the unit explicitly, preserve the original timestamp, and reject ambiguous or mixed-unit files. It must not infer timestamp units from a single row without validating the file's period and schema.

## 4. Archive correction and reproducibility

The official repository lists historical archive corrections. Therefore, a URL and month name alone are not a reproducible dataset identity.

For every acquired file, retain:
- Original archive path and retrieval date.
- The downloaded ZIP bytes and the published CHECKSUM file.
- The result of verifying the published checksum.
- A local SHA-256 hash of the exact downloaded bytes.
- A hash of the normalized dataset after parsing.
- Parser version, timestamp-unit decision, schema version, and validation report.

If a source archive is later corrected, preserve the previously acquired bytes and create a new dataset version and run ID. Never overwrite a prior research artifact.

## 5. Provenance limitations

Kline archives can support OHLCV-based strategy research. They do not automatically provide synchronized historical order-book depth, full event-level order flow, or a point-in-time universe history. Do not label estimated values as exchange-measured values. Do not treat a kline-derived order-flow proxy as measured order-book or tape data.

The official dataset terms may change and should be reviewed and retained with each acquisition. The official repository notes that archive data may be updated and includes terms governing use.

## 6. Recommended role in the architecture

If adopted after review, this source should be treated as an upstream raw-data provider only:

1. Acquire a narrowly scoped historical sample for validation, not an unbounded full-market download.
2. Verify the published archive checksum.
3. Freeze the downloaded bytes and compute a local SHA-256 hash.
4. Parse with explicit schema and timestamp-unit handling.
5. Run OHLC, monotonic timestamp, interval continuity, duplicate, missing-row, and provenance checks.
6. Attach a separately sourced point-in-time universe snapshot.
7. Have the external producer create the signed manifest using the canonical contract in [document 27](./27-upstream-signed-dataset-producer-contract.md).
8. Keep the resulting dataset and manifest immutable and reference them from a reproducible experiment run manifest.

This source assessment does not implement an importer, download any market data, or certify the archive's accuracy.

## 7. Decision

**Candidate for historical Spot kline input: YES, subject to checksum, schema, timestamp, and quality validation.**

**Sufficient by itself for the compatibility lab's full trust contract: NO.** The reviewed documentation does not establish a historical point-in-time universe snapshot or the project's required signed-manifest pipeline. Historical order-book coverage is also not established by the kline archive.

The empirical compatibility lab remains blocked until the data artifact, point-in-time universe source, signed manifest, and reproducible run record are all available and independently verified.
