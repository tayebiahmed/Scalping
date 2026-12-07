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

## Phase 1 inventory closure

- [Phase 1 — full inventory closure audit](./24-phase-one-inventory-closure-audit.md)
- [Quality and evaluation addendum](./00-quality-and-evaluation-addendum.md)
- [Pro registry 32-record audit](./10-pro-registry-32-record-audit.md)
- [Repository implementation matrix](./15-repository-implementation-matrix.md)
- [Source review findings and test plan](./16-source-review-findings-and-test-plan.md)

## Implemented strategy studies

- [01 — Scalping Explosion](./01-scalping-explosion.md)
- [02 — Advanced Early Detection](./02-advanced-early-detection.md)
- [03 — Explosion / Oversold Rebound](./03-explosion-oversold-rebound.md)
- [04 — Pre-Breakout](./04-pre-breakout.md)
- [05 — Momentum](./05-momentum.md)
- [06 — Scalping](./06-scalping.md)
- [07 — Breakout](./07-breakout.md)
- [08 — Trend Pullback Scalper](./08-trend-pullback-scalper.md)
- [09 — Pre-Explosion Composite](./09-pre-explosion-composite.md)

## Research candidate studies

- [Research candidates — batch 1](./11-research-candidates-batch-1.md)
- [Research candidates — batch 2](./12-research-candidates-batch-2.md)
- [Batch 1 deep dive](./13-batch-1-deep-dive.md)
- [Batch 2 deep dive](./14-batch-2-deep-dive.md)

**Reconciliation status (2026-12-07):** all 64 canonical candidate IDs match the two 32-item batches and the deep-dive documents; no catalog candidate is missing. This is documentation coverage, not performance validation. See the reconciliation section in [Phase 2 source audit](./25-phase-two-individual-strategy-source-audit.md).

## Phase 3 — compatibility and combination research

- [Phase 3 — Strategy Compatibility Lab blueprint](./26-phase-three-compatibility-lab-blueprint.md)
- [Upstream signed historical dataset producer contract](./27-upstream-signed-dataset-producer-contract.md)
- [Binance Public Data source assessment](./28-binance-public-data-source-assessment.md)
- [Historical Kline Importer v1](./30-historical-kline-importer-v1.md)
- [Binance Spot Historical Archive Acquirer v1](./31-binance-archive-acquirer-v1.md)
- [Safe ZIP Extraction and Immutable Dataset Persistence v1](./32-safe-zip-dataset-persistence-v1.md)

## Research standards and experiment queue

- [Global validation and experiment standard](./17-global-validation-and-experiment-standard.md)
- [Comparative strategy and ablation review](./18-comparative-strategy-and-ablation-review.md)
- [CVD data provenance review](./19-orderflow-data-provenance.md)
- [Backtest window and indicator readiness](./20-backtest-window-and-indicator-readiness.md)
- [Pre-Explosion pillar ablation protocol](./21-pre-explosion-pillar-ablation-protocol.md)
- [Phase 2 controlled experiment queue](./22-phase-two-experiment-queue.md)
- [Reproducible experiment run manifest](./23-reproducible-experiment-run-manifest.md)

## Phase 1 inventory closure

- [Phase 1 — full inventory closure audit](./24-phase-one-inventory-closure-audit.md)
- [Canonical source catalog](../../src/engine/strategyCatalog.ts)

## Phase 2 — individual strategy study

- [Phase 2 — individual strategy source audit and issue register](./25-phase-two-individual-strategy-source-audit.md)
- [Global validation and experiment standard](./17-global-validation-and-experiment-standard.md)
- [Reproducible experiment run manifest](./23-reproducible-experiment-run-manifest.md)

## Governance

- The library remains open; add strategies, variants, indicators and research models with source, type and lineage.
- Preserve original records; do not delete candidates merely because they overlap.
- Do not combine candidates during individual review.
- Do not infer independent confirmation from multiple indicators measuring the same underlying price/volume event.
- Do not change scanner behavior or enable execution as part of research documentation.
