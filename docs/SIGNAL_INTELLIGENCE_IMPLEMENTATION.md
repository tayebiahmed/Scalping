# Signal Intelligence — implementation contract

## Purpose
Signal Intelligence learns from every emitted signal and its subsequent market context. It does not learn a trading strategy by mutating strategy rules, and it does not place, simulate, cancel, or manage orders. It is an independent measurement and explanation layer.

## Record lifecycle
- Persist an immutable signal-issued event with symbol, source engine, strategy ID/family, timeframe, direction, baseline observed price, timestamp, environment, and a context snapshot.
- Store later market observations as append-only events, tagged with source environment and observation time.
- Keep lifecycle (active/cancelled/expired/closed) independent from observed outcome (favorable/adverse/flat/unresolved).
- Manual cancellation never deletes a signal and never implies failure. If market observations continue after cancellation, score the observed movement separately; if no follow-up data exists, retain as cancelled_unobserved and exclude it from outcome-rate denominators.
- Preserve original context and append later analyses rather than rewriting history.

## Context and multi-timeframe analysis
Capture timeframe trend, momentum, volume ratio, volatility, market regime, data timestamp, and source environment at issuance. Compare direction alignment across available timeframes; expose missing/stale frames as unknown rather than silently treating them as agreement. Keep environment boundaries strict: live public market observations and Testnet observations must not be joined into one sample.

## Learning and evaluation
- Report observed favorable/adverse/flat counts and empirical favorable rate by strategy family, symbol, timeframe, and market regime.
- Show sample size and 95% Wilson interval; warn below 20 samples.
- Do not call empirical historical frequency a probability or guarantee.
- Use chronological train/validation/out-of-sample partitions. Do not use future observations in features captured at issuance.
- Monitor drift and report when recent cohorts diverge from older cohorts.
- Explain evidence supporting and contradicting each signal, including timeframe conflicts and data freshness.
- Do not automatically change strategy weights, scanner thresholds, paper configuration, or execution behavior.

## Integration requirements before UI activation
1. Add a durable PostgreSQL append-only signal event store and migration.
2. Subscribe to signal creation and market observation events; avoid duplicate IDs and enforce idempotent ingestion.
3. Add Admin-only read endpoints for reports and per-signal evidence.
4. Add a Signal Intelligence center showing cohort metrics, sample size, confidence interval, cancelled/unobserved counts, timeframe agreement, and data freshness.
5. Add tests for cancellation semantics, chronology, environment isolation, missing data, duplicate ingestion, and out-of-sample partitioning.
6. Keep Gemini optional and read-only: it may explain a computed report but cannot mutate source records or strategy configuration.
7. Do not enable automatic strategy adaptation or any exchange order execution.

## Current delivery boundary
The pure evaluation module is deterministic and side-effect free. It is not connected to PostgreSQL, scanner events, routes, scheduler, or UI until those integrations are separately implemented and tested. No production deployment is implied.
