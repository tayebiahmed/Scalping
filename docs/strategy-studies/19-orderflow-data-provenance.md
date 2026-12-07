# Order-flow data provenance review: CVD zero-volume edge case

## Finding

The CVD helper uses the exchange-provided `takerBuyVol` when it is present and valid. However, the prior validity check required `takerBuyVol > 0`. An explicit value of zero is valid data (no taker-buy volume in that candle), not missing data. It therefore incorrectly fell through to the candle-body approximation and could convert a fully sell-side candle into a synthetic buy/sell split.

## Fix

The condition now accepts finite values `>= 0`; the value is still clamped to the candle's total volume. The candle-body approximation remains the fallback only when the exchange field is absent or invalid.

## Regression coverage

`tests/cvdZeroTakerVolume.test.ts` verifies:
- Explicit zero taker-buy volume yields 0% taker buys, negative CVD and distribution bias.
- Missing taker-buy volume continues to use the existing candle-body approximation.

## Interpretation limit

CVD built from exchange taker-buy volume is not the same evidence quality as CVD estimated from candle OHLCV. The current output model does not expose a per-window provenance flag. Future work should add a provenance/coverage summary (e.g. exchange-taker volume coverage percentage) so consumers can distinguish measured flow from estimated flow. Do not describe estimated CVD as direct institutional order-flow observation.
