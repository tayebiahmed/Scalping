# Historical Kline Importer — v1

> Status: initial offline importer implementation. It does not download archives, write to the database, invoke strategies, publish Telegram messages, or change the first-page scanner.

## Scope

The importer accepts an already-extracted Binance Spot kline CSV together with the exact downloaded archive bytes and the companion CHECKSUM text. It verifies the archive SHA-256 before parsing. Network acquisition, ZIP extraction, persistence, signed universe manifests, and Telegram publishing are deliberately separate follow-up boundaries.

Supported intervals: 3m, 5m, and 15m.

## Integrity and normalization

- Requires the Binance 12-column kline row shape; an optional header is accepted.
- Verifies the supplied archive checksum against the exact archive bytes.
- Detects milliseconds versus microseconds across every open/close timestamp; mixed units are rejected.
- Enforces the documented Spot timestamp epoch convention: milliseconds before 2025-01-01 UTC and microseconds from that cutoff onward.
- Preserves source timestamps and records normalized millisecond timestamps.
- Validates positive OHLC, high/low bounds, non-negative volume fields, integer trade count, and close time within the declared interval.
- Rejects non-chronological or duplicate candles.
- Reports missing intervals; it never fabricates candles or silently fills gaps.
- Produces SHA-256 hashes for the exact archive bytes and canonical normalized candle payload, plus a deterministic dataset ID.

## Important limitations

1. This is an import/validation core for extracted CSV content, not a downloader or ZIP extractor.
2. The caller must retain the original ZIP and companion CHECKSUM; a hash supplied by an unrelated source is not proof of authenticity.
3. A successful checksum proves byte integrity relative to the supplied checksum file, not that the upstream publisher or archive content is authoritative.
4. It does not provide point-in-time listing/delisting membership, signed Ed25519 manifests, or historical order-book data.
5. It is research data only. It does not create buy/sell instructions or trading signals.

## Acceptance tests

- Valid millisecond archive and checksum.
- Post-cutoff microsecond timestamp normalization.
- Checksum mismatch rejection.
- Invalid OHLC and duplicate/out-of-order row rejection.
- Gap reporting without synthetic candles.
- Mixed timestamp-unit rejection.

## Next integration boundary

A separate acquisition adapter may download a narrowly scoped official archive and its CHECKSUM, verify the ZIP before extraction, then pass the extracted CSV and original ZIP bytes to this pure importer. Persistence should store immutable dataset versions and never overwrite a prior acquisition. Only after the point-in-time universe source and trusted manifest signer are available may a dataset be admitted to the signed compatibility lab.
