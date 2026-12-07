# Order-flow data provenance review: CVD zero-volume and missing-field integrity

## Finding

The CVD helper accepts exchange-provided `takerBuyVol` when finite and >=0. Explicit zero is valid exchange data, not a missing value. It must remain zero and must not fall through to the candle-body estimate.

A separate parser issue also existed: both server and browser kline paths used `Number(k[9]) || 0`. That converted a missing or invalid taker-buy field into numeric zero, falsely labeling an estimated/missing observation as exchange-measured.

## Fixes

- PR #82 accepts finite `takerBuyVol >= 0`, preserving explicit zero.
- PR #88 adds CVD provenance classification: `exchange_measured`, `ohlcv_estimated`, or `mixed`, plus measured/estimated bar counts and volume-weighted measured coverage.
- PR #94 centralizes kline parsing for server and browser. Explicit zero remains zero; absent, non-finite or negative taker-buy volume remains undefined so CVD uses the OHLCV fallback and reports estimated provenance.
- The parser also validates timestamps and OHLCV consistency and applies the conservative final-row policy consistently.

## Regression coverage

- `tests/cvdZeroTakerVolume.test.ts`: explicit zero remains measured; missing taker volume uses candle-body estimation.
- `tests/candleData.test.ts`: exact close-time boundaries, open latest row, all-closed newest-row removal, malformed OHLC rejection, explicit zero versus missing taker volume, and cache reuse.
- `tests/cvdZeroTakerVolume.test.ts` also verifies measured and mixed coverage summaries.

## Interpretation limit

Exchange taker-buy volume is measured kline aggregate data, not a full synchronized trade tape or order-book reconstruction. OHLCV-estimated CVD is a proxy, not direct observation of institutional flow. Provenance labels do not create missing historical microstructure data.
