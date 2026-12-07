# Binance Spot Historical Archive Acquirer — v1

> Status: isolated acquisition adapter. It downloads one monthly archive and its companion checksum; it does not extract, persist, evaluate strategies, publish Telegram messages, or change the first-page scanner.

## Scope

The adapter constructs the official Binance Public Data URL internally for one symbol, one interval, and one month. Supported intervals are 3m, 5m, and 15m. It fetches the ZIP and companion `.CHECKSUM`, verifies the SHA-256 digest against the exact downloaded bytes, and returns the untouched archive bytes plus provenance metadata.

The adapter permits only `https://data.binance.vision`, disables redirects, applies a 30-second request timeout, and streams the archive under a configurable byte limit capped at 256 MiB. Symbol, interval, year, and month are validated before network access. Future months are rejected.

## Trust and integrity

- The companion checksum detects transfer corruption relative to the downloaded CHECKSUM response.
- A matching checksum does not independently prove publisher authenticity; transport is HTTPS and the source is the official Binance public-data host.
- The exact archive SHA-256, archive path, retrieval time, byte length, and checksum text are returned for immutable downstream storage.
- A later corrected archive must be retained as a new acquisition; never overwrite an earlier artifact.

## Deliberate boundaries

- No arbitrary URL input or user-controlled host.
- No ZIP extraction in this adapter.
- No database persistence or signed universe-manifest generation.
- No strategy evaluation, signal generation, Telegram publishing, exchange account access, or order execution.
- One monthly symbol/interval archive per call; no broad-market bulk downloader.

## Acceptance coverage

- Successful official-host archive + checksum acquisition.
- Checksum mismatch rejection.
- Cross-origin response rejection.
- Streaming byte-limit enforcement.
- Invalid symbol and future-month rejection before network access.

## Next integration boundary

A separate ZIP inspection/extraction step must validate archive structure, reject path traversal and oversized expanded content, and extract exactly the expected CSV member. The extracted CSV and original ZIP bytes can then be passed to the pure Historical Kline Importer v1. Persistence must store immutable raw and normalized artifacts with hashes and parser versions. The signed point-in-time universe manifest remains a separate external producer requirement.
