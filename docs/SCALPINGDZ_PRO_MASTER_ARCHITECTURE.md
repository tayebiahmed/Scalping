# ScalpingDZ Pro — Master Architecture

**Status:** Approved architecture baseline; implementation must follow this document.  
**Repository:** `tayebiahmed/Scalping`  
**Base at creation:** `main @ 49a20db5f872b276aa91f3b069cdb7fe9f8e8519`  
**Working branch:** `docs/scalpingdz-pro-master-architecture`  
**Scope of this change:** Documentation only. No application code, settings, database, scanner, Telegram, or execution behavior is changed.

## 1. Product decision

Scalping DZ (the classic page) remains the untouched legacy/source application during the Pro migration. Scalping DZ Pro becomes the new, reorganized application surface that ultimately exposes the complete useful functional scope of the classic application, including scanner, strategy research, signal views, analytics, paper portfolio, backtesting, training, alerts/Telegram, administration, settings, and the automated-trading control/status experience.

"Move everything" means **functional parity and a redesigned Pro experience**, not copying components blindly and not running two copies of the same service. Pro must consolidate duplicated presentations and workflows while preserving every distinct capability.

The classic page remains available and unchanged throughout the migration. No classic route, component, evaluator, API contract, setting default, Telegram behavior, scheduler, database schema, or existing execution path may be removed or rewritten as part of the Pro UI migration. Any later change to shared backend behavior requires a separately scoped review and regression evidence.

## 2. Non-negotiable architecture invariants

1. **Classic isolation:** no destructive edits to classic pages or their behavior during migration. Pro additions are additive and independently routed.
2. **One owner per capability:** every domain operation has one canonical service/API owner. Multiple Pro pages may present the same data, but may not duplicate polling, scans, WebSocket subscriptions, calculations, or writes.
3. **One canonical record:** a symbol/opportunity/signal/position/event has a stable identity and lifecycle. Different screens are projections, not separate entities.
4. **Explicit boundaries:** UI components do not call unrelated services directly. All reads and commands pass through typed domain adapters/API clients with documented permissions.
5. **No silent behavior changes:** preserve existing IDs, defaults, evaluator behavior, persisted records, and user-visible semantics unless a separately reviewed migration explicitly changes them.
6. **No false completeness:** a feature is not considered migrated because a navigation item or placeholder exists. It must pass the functional acceptance criteria in §10.
7. **No secret exposure:** API credentials, bot tokens, and session secrets remain server-side and are never copied into Pro client state, logs, or documentation.
8. **Safe automation boundary:** automated-trading controls, configuration, status, audit history, and paper/simulation workflows may be represented in Pro. Real-money order execution is outside this migration scope and must remain disabled; no new live-order pathway, credential collection, or live-execution activation is to be introduced.
9. **No deployment by implication:** a merged PR is not proof of a production deployment. Deployment is a separate release decision.

## 3. Current baseline and existing Pro work

The current `main` already contains a standalone lazy-loaded Pro page at `/pro`. Phase 1 reads the existing scanner result snapshot and BTC regime passed from App state; it does not start a second scan, fetch its own scanner results, or open a second live stream.

The existing audit in `docs/pro/audit.md` maps 20 classic PageIds and identifies write-capable areas. Its current Pro destination map is a starting point, not a final statement that all functions have migrated.

Related work that must be reconciled before implementation:
- PR #50 and PR #51 are merged and form the current Pro Phase 1 foundation.
- PR #48 is an open draft containing a canonical strategy inventory/catalog on its branch only.
- PR #49 is an open draft containing an isolated strategy research registry/page on its branch only.
- Do not assume draft PR content exists on `main`, and do not merge either draft blindly. Compare their catalog data and UI boundaries with this architecture, deduplicate, then select or port reviewed parts.

## 4. Pro information architecture

The Pro shell should use a consistent responsive navigation, shared page header, global search, notification center, language/direction support, contextual filters, and role-aware actions. The visual system should be high-quality and data-dense without sacrificing mobile usability, keyboard access, or clear status hierarchy.

### 4.1 Main workspaces

| Pro workspace | Functional scope to consolidate |
|---|---|
| Command Center | Dashboard, scanner overview, coin cards, ranking, early detection, exploding scalps, pre-explosion radar, pump/invest views, opportunity intelligence summaries |
| Market Intelligence | Candlestick/chart workspace, BTC regime, whale/order-flow views, analyst reports, quant intelligence, market context |
| Strategy Library | Complete registry of strategies and supporting components from classic and Pro; evidence/source links, classification, status, parameters, timeframes, dependencies, overlap and conflicts |
| Strategy Intelligence | Strategy-by-strategy study, provenance, signal agreement/disagreement, correlation/redundancy analysis, regime compatibility and candidate combinations |
| Signals & Alerts | Signal lifecycle, signal details, history/outcomes, alert rules, Telegram previews and delivery status |
| Research Lab | Backtesting, walk-forward validation, historical evaluation, parameter experiments, training/recommendations and reproducible reports |
| Portfolio & Simulation | Paper portfolio, simulated positions, simulated automated strategies, risk controls, simulation logs and outcome analytics |
| Automation Center | Consolidated automated-trading configuration/status/audit interface and safe simulation controls; live-money execution remains disabled and out of scope |
| Administration | Users/members, approval, member page/editor, markets, signal visibility, demo configuration, platform operations, audit, data and platform settings |
| System & Integrations | Telegram bot/channel configuration, Gemini connection status, Binance data connectivity, scheduler, diagnostics, health and integration audit |

The final navigation may combine or split these workspaces after a screen inventory, but every distinct existing capability must have a destination and acceptance test.

### 4.2 Complete classic functional coverage

The 20 PageIds in `src/App.tsx` must be mapped one-to-one to one or more Pro capabilities. Overlapping pages may become tabs, filters, or views of the same canonical data rather than duplicated screens.

| Existing PageId | Pro destination |
|---|---|
| `dashboard` | Command Center |
| `cards` | Command Center — asset cards |
| `ranking` | Command Center — ranking |
| `explodingScalps` | Command Center — ignition view |
| `early` | Command Center — early detection |
| `preExplosionRadar` | Command Center / Strategy Intelligence |
| `pumpInvest` | Command Center / Market Intelligence |
| `chart` | Market Intelligence — chart workspace |
| `whales` | Market Intelligence — order flow |
| `analyst` | Market Intelligence — analyst |
| `quantIntel` | Market Intelligence / Strategy Intelligence |
| `opportunityIntel` | Command Center / Strategy Intelligence |
| `outcomes` | Signals & Alerts / Research Lab — separate signal outcomes from test outcomes |
| `paperPortfolio` | Portfolio & Simulation |
| `backtest` | Research Lab |
| `strategyTraining` | Research Lab / Strategy Intelligence |
| `strategyIntel` | Strategy Intelligence |
| `alerts` | Signals & Alerts / System & Integrations |
| `guide` | System & Integrations — help and education |
| `settings` | Settings within the owning Pro workspace |

The audit also identifies the separate admin console routes: users, markets/signals, member page, strategy intelligence, paper-trading configuration, demo, audit, data, and platform settings. These are part of functional parity and must be mapped into Administration or the appropriate owning workspace.

## 5. Canonical domain and service ownership

Create or document explicit service boundaries before moving write-capable workflows.

| Domain | Canonical owner | Pro access pattern |
|---|---|---|
| Market data and scanner lifecycle | Existing scanner service/runner | Shared read model; one polling owner and one live-stream subscription |
| Strategy evaluation | Existing strategy evaluators | Read-only registry metadata; evaluator execution remains in its existing engine |
| Signal lifecycle | Signal domain/service | Stable signal IDs, provenance and lifecycle events |
| Strategy catalog | Canonical strategy registry | Read-only metadata initially; no runtime evaluator dispatch from UI |
| Backtesting and research | Research/backtest service | Explicit user-triggered jobs and immutable run records |
| Paper portfolio | Paper portfolio service | Typed commands and read models; isolated from historical/live signal outcomes |
| Telegram | Telegram service | Server-side commands, delivery receipts and audit events |
| Authentication and authorization | Existing auth/session services | Role/permission checked server-side on every protected operation |
| Admin and member management | Platform services | Explicit command endpoints with audit trail |
| Settings and scheduler | Settings/scheduler services | One canonical persisted setting per behavior; no shadow copies |
| External integrations | Server integration adapters | Server-side secrets; health/status exposed without credentials |
| Automated execution legacy boundary | Existing execution-related code, isolated behind a disabled boundary | Inventory/config/status and paper simulation only; no real-money execution enablement |

Pro must not import `App.tsx` as a module or reuse write-capable classic components directly. Extract pure domain types/helpers only after review. For each write-capable classic component, create a typed Pro adapter that calls the existing canonical service, validates permissions, and records an audit event. Reuse backend services rather than creating duplicate endpoints.

## 6. Unified strategy library

Every discovered item from both pages must be registered once, with source evidence and a canonical classification.

Required classifications:
- Implemented entry strategy.
- Composite strategy/selection engine.
- Supporting evaluator or confirmation layer.
- Filter, risk guard, or market-regime detector.
- Indicator/feature/tool.
- Execution or position-management method (metadata only in this migration).
- Quantitative/ML research model.
- Research candidate not yet implemented.

Required registry fields:
- Stable catalog ID, display names and aliases.
- Source application/module and exact source file/symbol references.
- Classification and implementation status.
- Runtime IDs, if any, without renaming legacy IDs.
- Entry hypothesis, conditions, invalidation, exit/management rules when actually evidenced.
- Indicators/features and timeframes.
- Market-regime applicability and known limitations.
- Dependencies, evidence lineage, and related/overlapping/conflicting items.
- Backtest coverage and reproducible test references.
- Documentation completeness and review status.

A named detector, indicator, filter, score, or strategy vote is not automatically a standalone entry strategy. Research candidates must remain explicitly unimplemented until separately specified and tested. Never fabricate rules or performance data to fill blank registry fields.

## 7. Unified signal and event contract

Pro should consume a canonical event/read model rather than scrape or duplicate UI state. A signal record should, at minimum, carry:

- `signalId` (stable unique ID)
- `symbol`, market type and quote asset
- `sourcePage`, `sourceModule`, `sourceStrategyIds[]`
- `createdAt`, `updatedAt`, `timeframe`
- `direction` only when explicitly supplied by source logic
- source score/state/reasons, preserving original meaning
- observed price and reference levels only when present and valid
- market/BTC regime context and evidence references
- `status` and lifecycle timestamps
- data-quality/provenance metadata and schema version

Idempotency key: same source event must not create duplicate Pro records. Grouping must distinguish repeated updates to one signal from genuinely new signals. Multiple strategies observing one symbol are evidence attached to one opportunity, not separate trades. Conflicts must preserve all source votes and their timestamps.

Historical outcomes, paper-simulation outcomes, current scanner observations, and any legacy execution records must remain separate datasets/types. Never mix them into one performance number.

## 8. De-duplication and compatibility rules

1. Build a capability inventory before consolidating screens.
2. Assign one canonical owner to each data fetch, calculation, mutation, scheduler, and integration.
3. Reuse shared snapshots; do not mount another scanner, WebSocket, or polling loop inside Pro.
4. Normalize duplicate UI projections to one entity with multiple views.
5. Normalize duplicate indicators/features to shared calculation utilities only after confirming identical definitions and candle boundaries.
6. Keep strategy-specific hypotheses/evaluators independent; do not merge strategies just because they share indicators.
7. Detect correlated evidence before calculating confluence. Five correlated votes are not five independent confirmations.
8. Keep conflicting signals visible with source attribution; do not silently choose one.
9. Make settings single-source-of-truth with explicit ownership, defaults, validation and migration rules.
10. Keep Telegram delivery, member visibility, scanner detection, and strategy research as distinct states.

## 9. Visual and interaction standards

- Arabic-first RTL and English LTR must both be supported.
- Responsive layout: mobile, tablet, desktop; avoid fixed-width data grids on phones.
- Reusable card, table, chart, status, filter, detail drawer, empty/error/loading, and confirmation patterns.
- Use visual hierarchy for operational status, not decorative metrics.
- Every chart shows its timeframe, data freshness, source and unavailable-data state.
- Every signal card shows source provenance and avoids implying certainty or guaranteed performance.
- Avoid duplicate symbol cards across workspaces when they represent the same underlying record.
- Destructive actions require permission checks, clear confirmation and audit logging.
- Keyboard focus, accessible labels, contrast and reduced-motion behavior are required.

## 10. Migration workflow and acceptance gates

Migration is additive and incremental. Each stage is a separate reviewable PR.

### Stage A — Audit and freeze
- Reconcile the current main tree, PRs #48/#49, existing Pro audit and all admin routes.
- Produce a capability matrix including UI, API, server service, database table/state, permissions, settings, scheduler, integrations, and side effects.
- Record duplicates, gaps, owners and migration destinations.
- Capture baseline tests for classic behavior.
- No runtime changes.

### Stage B — Canonical foundation
- Review and consolidate the strategy catalog.
- Define typed signal/event/read models and provenance rules.
- Define service ownership and adapter contracts.
- Add contract, idempotency, permission, and classic-isolation tests.
- No behavior changes to classic.

### Stage C — Pro UI and read parity
- Complete the Pro shell and workspace navigation.
- Migrate read-only views using shared data adapters.
- Reconcile all 20 PageIds and admin read surfaces.
- Verify no duplicate polling, scanner invocation, WebSocket, or data calculation.

### Stage D — Controlled functional parity
- Migrate settings, Telegram/admin workflows, paper portfolio and research controls through explicit adapters.
- Preserve permissions and audit history.
- Separate paper simulation from historical backtests and signal outcomes.
- Automated-trading configuration/status and paper simulation may be presented; real-money execution remains disabled and is not implemented or activated.

### Stage E — Strategy intelligence
- Study each strategy individually before comparing it.
- Compare overlap, correlation, complementary evidence, opposing direction, time-horizon mismatch and regime compatibility.
- Evaluate combinations only on common data windows and explicitly versioned rules.
- No automatic promotion based solely on agreement counts.

### Stage F — Validation and release
A capability is "migrated" only when all are true:
- Functional parity test passes.
- Source data and provenance are correct.
- Role/permission tests pass.
- Duplicate operation/side-effect tests pass.
- Error, empty, stale and unavailable states are handled.
- Mobile and RTL/LTR layout checks pass.
- Classic isolation/regression tests pass.
- TypeScript, unit tests and production build pass.
- No secret is exposed and no unapproved execution path is reachable.

Pro must not be declared complete until every row in the capability matrix has a verified disposition: migrated, intentionally consolidated into another view, retained as classic-only with a documented reason, or retired by explicit approval. No capability may simply disappear.

## 11. Required test groups

- Classic route and behavior isolation.
- Pro route/authentication/role gating.
- One-owner polling and WebSocket subscription.
- Signal schema validation, provenance, idempotency and lifecycle.
- Strategy registry completeness and source evidence existence.
- No duplicate catalog entries and no duplicate signal entities.
- Read/write adapter contract tests.
- Settings round-trip and defaults-preservation tests.
- Telegram send/preview/delivery-state tests using safe test fixtures.
- Admin/member authorization and audit tests.
- Paper portfolio and backtest data isolation.
- Automated-trading boundary tests proving live execution is unavailable.
- Responsive UI, RTL/LTR, empty/loading/error/stale states.
- Full TypeScript, unit and production build checks.

## 12. Decision log

- Pro is the new comprehensive user interface; classic remains unchanged during migration.
- All distinct classic functions are in scope for Pro functional parity, including automated-trading management surfaces, but live-money execution is excluded and remains disabled.
- Duplicate screens and duplicate data operations should be consolidated; unique capabilities must be preserved.
- The strategy library includes both classic and Pro discoveries, with evidence-based classification.
- Strategy agreement is not treated as independent confirmation without correlation analysis.
- No strategy profitability claim is accepted without reproducible testing.
- No PR is merged and no production deployment is triggered merely by this architecture approval.
