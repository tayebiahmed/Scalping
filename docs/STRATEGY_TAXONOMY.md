# Unified Strategy Taxonomy

## Decision

The seven strategy families below are the shared taxonomy for both the existing Scalping experience and the new Scalping Pro experience.

The taxonomy is a classification layer, not a claim that every named method is already implemented or enabled in the codebase. Existing StrategyId values and engine behavior remain backward-compatible until the inventory and dependency review is complete.

## Shared strategy families

1. **Directional Scalping** — EMA 9/21 alignment and pullback/retest concepts, including the existing Scalping and Trend Pullback Scalper identities.
2. **Price Explosion** — volatility expansion and reversal/bounce concepts, including the existing Scalping Explosion and Explosion identities.
3. **Early Reversal Detection** — early reversal and divergence concepts, associated with Early Detection where the implementation supports them.
4. **Breakout and Pre-Breakout** — compression, breakout confirmation, and retest concepts, associated with Pre-Breakout and Breakout.
5. **Momentum** — trend/momentum continuation and volume-confirmation concepts, associated with Momentum.
6. **Multi-Timeframe Trend** — trend alignment across timeframes, associated with MTF.
7. **Liquidity and Order Flow Intelligence** — order-book imbalance, absorption, liquidity sweep, VWAP and whale/order-flow analysis. This is initially classified as a shared intelligence capability; it must not be represented as a standalone executable strategy unless the code inventory confirms a dedicated strategy implementation.

## Legacy identifiers retained

The current StrategyId identifiers remain unchanged:

- `scalpingExplosion`
- `earlyDetection`
- `explosion`
- `preBreakout`
- `momentum`
- `scalping`
- `breakout`
- `mtf`
- `trendPullbackScalper`

## Implementation status rules

Every method discovered in the repository or supplied research material must be marked as one of:

- **Implemented** — an executable implementation and call path are confirmed in source.
- **Partial / unverified** — an identifier or related code exists, but complete execution or activation is not confirmed.
- **Research candidate** — found in supplied reference material, with no confirmed implementation yet.
- **Capability / filter** — supporting analysis, data, risk control, or a filter rather than an independent strategy.

Do not infer implementation from a name, UI label, strategy identifier, test fixture, or research document alone.

## Architecture direction

- The existing Scalping page and Scalping Pro will consume the same canonical taxonomy.
- The existing page's visual design and current behavior are not to be redesigned as part of taxonomy registration.
- Scalping Pro remains a separate page and may provide its own presentation and configuration.
- Keep current strategy identifiers and engine contracts stable; use explicit mapping metadata rather than renaming or duplicating engines.
- Any future automated-execution integration must remain disabled until separately reviewed and explicitly enabled. This taxonomy does not activate execution.
- Do not mix live, automated, or paper-trading outcomes into the Strategy Training knowledge base; training content is derived from documented strategy definitions and approved strategy research only.

## Work sequence

1. Complete the repository-wide inventory of strategies, engines, routes, pages, settings, tests, and dependencies.
2. Verify each proposed mapping against actual implementation and call sites.
3. Add the shared taxonomy metadata in a backward-compatible way.
4. Make both Scalping and Scalping Pro read the same taxonomy while retaining their separate page experiences.
5. Add tests proving existing strategy IDs, scanner behavior, and the original page remain compatible.
