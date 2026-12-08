# Safe ZIP Extraction and Immutable Historical Dataset Persistence v1

Status: implementation and read-back verification are merged into `main`. GitHub Actions Validate run #375 passed TypeScript, tests and production build. A controlled public archive import against the configured PostgreSQL environment and a subsequent hosted read-back verification are still required before Phase 3 can be declared fully closed.

## Scope
Connects the Binance Spot monthly archive acquirer (PR #115) to the checksum-verifying CSV importer (PR #114), then persists the original archive and normalized candles in PostgreSQL. Research-data workflow only. Supports 3m, 5m and 15m, one symbol and one month per request.

## ZIP safety controls
- Exactly one archive member; filename must exactly match the expected Binance monthly CSV basename.
- Rejects multi-disk and ZIP64 archives, encrypted/patched entries, directories, symlinks, unsafe basenames, path separators, traversal patterns and unexpected member names.
- Supports only ZIP Store and Deflate.
- Enforces 256 MiB archive and 128 MiB expanded-member defaults, plus a compression-ratio ceiling.
- Validates central/local filename, flags, compression method, offsets and bounds; verifies CRC-32.
- UTF-8 decoding is fatal; malformed text is rejected.
- Decompression uses Node bounded inflateRawSync output limit.

## Import and persistence
- Exact downloaded archive bytes and companion SHA-256 CHECKSUM are passed to the importer.
- The importer validates timestamp conventions, OHLCV, chronological ordering, duplicates and gaps.
- PostgreSQL stores untouched ZIP bytes, normalized candle JSON, quality report, hashes, parser version, retrieval time and source metadata.
- Dataset IDs are immutable. Re-import is idempotent only when existing archive and normalized hashes match; mismatched content is rejected.
- Normalized candle hashes use canonical key ordering so PostgreSQL JSONB serialization does not change the digest.
- Admin read-back verification re-reads the stored BYTEA archive and JSONB candles, recomputes both SHA-256 hashes, and checks the stored quality row count against the actual candle count.
- Table creation is idempotent. Persistence fails closed when PostgreSQL is not configured; no silent local-file fallback is used for research evidence.

## Admin API
- GET /api/admin/historical-datasets lists recent metadata without raw archive bytes or candles.
- GET /api/admin/historical-datasets/:datasetId/verify re-reads the stored dataset and reports archive hash, normalized-data hash and candle-count checks.
- POST /api/admin/historical-datasets/import-month downloads, verifies, extracts, imports and persists one monthly archive.
- Routes require an authenticated, active, non-demo administrator.
- Request body: symbol, interval, year, month.
- Persistence failures return HTTP 503; source/archive validation failures return HTTP 422.

## Validation record
- PR #114: historical CSV importer merged; fixture tests passed.
- PR #115: official public archive acquisition adapter merged; fixture tests passed.
- PR #116: safe ZIP extraction and immutable PostgreSQL persistence merged; CI passed.
- PR #117: canonical read-back integrity verification merged; Validate run #375 passed.
- No live archive import or hosted PostgreSQL read-back has yet been recorded. This remains an operational acceptance test, not a code/CI failure.

## Explicit non-goals
No exchange account credentials, orders, live trading, Telegram publishing, strategy evaluation, or first-page scanner changes. Importing a dataset does not mean a strategy has been tested or validated. No real archive is claimed as imported until a successful admin API run and a subsequent successful read-back verification are recorded.