# Individual Strategy Studies

> Status: ongoing research. This register is intentionally open to additions and corrections.
> Scope: source-level study first; no strategy is enabled, combined, or declared profitable by this document.

## Study protocol

Each strategy is reviewed independently before any combination is considered.

1. **Identity and implementation** — canonical catalog ID, runtime symbol, source files, call sites, and whether it is an entry strategy, composite, filter, or model.
2. **Hypothesis** — the market behavior the strategy attempts to detect.
3. **Exact rules** — indicators, thresholds, score weights, state transitions, penalties, and required candle/market data.
4. **Timing and data integrity** — closed-candle assumptions, look-ahead risk, missing-data behavior, timeframe alignment, and refresh behavior.
5. **Market regimes** — conditions in which the hypothesis may be plausible or fragile.
6. **Failure modes** — false signals, late entries, overextension, liquidity/spread sensitivity, and regime changes.
7. **Overlap** — shared inputs and correlated evidence with other catalog entries; overlap is not proof of equivalence.
8. **Evidence status** — source verified, tests verified, historical performance verified, and out-of-sample evidence are recorded separately.
9. **Open questions** — issues requiring code inspection, tests, or data.
10. **Research verdict** — descriptive classification only; never a profitability claim.

## Evidence labels

- **Source verified:** the implementation and its rules were inspected in the repository.
- **Test harness found:** a test/backtest path exists; this does not establish profitability.
- **Historical performance assessed:** results were calculated with stated assumptions and costs.
- **Out-of-sample assessed:** performance was evaluated on data not used to design/tune the rules.
- **Unverified:** evidence is not yet available.

## Review queue

The first review group is the eight implemented entry evaluators in the canonical catalog. The composite engine is reviewed separately after the entry evaluators. Research candidates follow after the implemented strategies. Supporting filters, market features, execution methods, and research models remain separately classified.

## Study 01 — Scalping Explosion

See [01-scalping-explosion.md](./01-scalping-explosion.md).

## Research standards and experiment queue

- [Global validation and experiment standard](./17-global-validation-and-experiment-standard.md)
- [Comparative strategy and ablation review](./18-comparative-strategy-and-ablation-review.md)
- [CVD data provenance review](./19-orderflow-data-provenance.md)
- [Backtest window and indicator readiness](./20-backtest-window-and-indicator-readiness.md)
- [Pre-Explosion pillar ablation protocol](./21-pre-explosion-pillar-ablation-protocol.md)
- [Phase 2 controlled experiment queue](./22-phase-two-experiment-queue.md)
- [Reproducible experiment run manifest](./23-reproducible-experiment-run-manifest.md)

## Governance

- The strategy library remains open; new strategies, variants, indicators, and research models may be added at any time.
- Preserve original strategy records and lineage. Do not delete a candidate merely because it overlaps another.
- Do not combine strategies during individual review.
- Do not infer independent confirmation from multiple indicators that measure the same underlying price/volume event.
- Do not change scanner behavior or enable execution as part of research documentation.
