# ScalpingDZ Pro — Phase 1 Audit

- Repository: `tayebiahmed/Scalping`
- Base: `main` at `ebef237fb9d1091141481fa0c76d0530b0a8691e`
- Working branch: `feature/scalpingdz-pro` (created directly from main)
- Scope: inventory and read-only Command Center only. No merge or deployment.

## PageId inventory (20 pages)

All PageIds are declared in `src/App.tsx`. The current scanner owns the shared state and polling; the Pro page receives only the already-populated `results` and `btcRegime` props. It does not import the scanner client, open a socket, invoke fetch, or start a scan.

| PageId | Existing component / render | Existing data source | Write capability / overlap | Pro destination |
|---|---|---|---|---|
| dashboard | Inline dashboard in App.tsx | App state: scan results, progress, BTC regime, outcomes, diagnostics, alerts, watchlist | Contains scan/navigation actions; duplicates cards/radar/early/pre-pump summaries | Command Center |
| cards | CoinCard list in App.tsx | Same `results` array, watchlist and derived filters | Watchlist toggle and inspect/chart navigation; same coin records as dashboard/ranking | Command Center |
| ranking | RankingTable | Same `results`; local sort/filter | Navigation callbacks only from table; duplicate ranking of same symbols | Command Center |
| explodingScalps | ExplodingScalpsView | Same `results` + `settings` | Timeframe update callback can write scanner settings; duplicate ignition subset | Command Center |
| early | EarlyDetectionView | Same `results` | Local filter/sort; chart/inspect navigation | Command Center |
| preExplosionRadar | PreExplosionRadarView | Same `results`, `settings`, `btcRegime` | Has settings update and run-scan callbacks; paper-buy callback | Command Center |
| pumpInvest | PumpAndInvestView | Same `results` and watchlist | Watchlist toggle; overlaps pumpCandidate/investmentOutlook on same symbol | Command Center |
| chart | CandlestickWorkspace | selected symbol + optional result; direct closed-kline fetches from public Binance | Fetches chart candles independently; no scanner mutation | Trade Intelligence (later) |
| whales | WhaleWallsView | Read APIs for whale overview and symbol inspection | Inspection is read-only; repeats same symbols as scan results | Trade Intelligence (later) |
| analyst | AnalystModeView | Selected symbol and existing settings; analyst report API | Has POST-backed analysis actions | Trade Intelligence (later) |
| quantIntel | QuantIntelligenceView | results, tracked signals, paper portfolio, BTC regime + intelligence overview API | POST-backed experiment/actions; must not be embedded in Pro as-is | Trade Intelligence / Strategy Center (later) |
| opportunityIntel | OpportunityIntelligenceView | Existing intelligence state and props | Read-oriented view; keep original component isolated until its full data contract is adapted | Command Center / Trade Intelligence (later) |
| outcomes | OutcomesView | App state from `/api/outcomes` | Clear-history callback can DELETE; signal outcomes distinct from paper/backtest | Results & Performance (later, read-only adapter) |
| paperPortfolio | PaperPortfolioView | App state from `/api/paper-portfolio` | Controls paper portfolio, may include execution mode controls; read-only report only in Pro | Results & Performance (later) |
| backtest | BacktestView | Client backtest engine and historical candle data; API-backed test path | User-triggered test requests; no automatic run in Pro | Results & Performance (later) |
| strategyTraining | StrategyTrainingView | `/api/training/summary`, recommendations, records | POST simulation/applied-log actions; do not reuse directly in Pro | Results & Performance / Strategy Center (later) |
| strategyIntel | StrategyIntelligenceStandalonePage / StrategyIntelligenceCenterView | Existing strategy-intelligence API/adapter | Existing separate intelligence area; keep intact | Strategy Center (later) |
| alerts | AlertsAndTelegramView | App alerts/history plus Telegram bot and preview APIs | Telegram/configuration POST/DELETE actions; link to classic UI only | Alerts & System (later) |
| guide | HowToTradeGuideView | Static guide content | Navigation only | Alerts & System (later) |
| settings | SettingsAndHealthView | App settings/diagnostics and platform APIs | Writes scanner settings, scheduler, paper config and credentials | Remains in classic UI; Pro link only |
| — | (20th PageId is `analyst`; no separate page beyond listed 20) | — | — | — |

## Shared read sources and no-duplicate-scan rule

The App's existing `fetchAllData` polling (10 seconds, gated by `canReadScanner`) already reads:
- `GET /api/settings`
- `GET /api/scan/results`
- `GET /api/diagnostics`
- `GET /api/alerts`
- `GET /api/outcomes`
- Admin-only `GET /api/paper-portfolio` and `GET /api/binance-spot/status`

The existing App also owns `useBinanceLiveStream` and merges ticks into its `results` state. Pro deliberately does not mount another hook, invoke any API, subscribe to another stream, or call `/api/scan/run`. It renders the current shared snapshot only. No paper portfolio data is passed to Pro in Phase 1.

## Reuse boundaries

Allowed later after review: pure TypeScript domain types such as `UnifiedScanResult`, `BtcRegimeSnapshot`, `Timeframe`; pure formatting/normalization helpers; explicitly read-only data adapters whose source is verified.

Not imported by Pro in Phase 1: `App.tsx` as a module; scanner settings state; components with callbacks that write; `safeFetchJson` / `platformApi`; paper trading helpers; Binance REST or WebSocket hooks; existing Strategy Intelligence components or adapters.

Current Phase 1 Pro imports only the two existing read-model types from `src/engine/types.ts` and receives data via props.

## Repeated entities

A symbol can appear simultaneously in dashboard, cards, ranking, explodingScalps, early detection, pre-explosion radar, pump/invest, and strategy intelligence. These are overlapping projections of one `UnifiedScanResult`, not independent trades. Pro's Command Center renders one row/card per symbol from the shared results array. Strategy vote counts are shown with an overlap warning because evaluators can share indicators and evidence.

## Page organization map

1. Command Center: dashboard, cards, ranking, explodingScalps, early, preExplosionRadar, pumpInvest.
2. Trade Intelligence: chart, whales, analyst, quantIntel, opportunityIntel.
3. Results & Performance: outcomes, paperPortfolio (read-only later), backtest, strategyTraining.
4. Strategy Center: strategyIntel and the reviewed unified strategy catalog (later phase).
5. Alerts & System: alerts, guide; settings remain in classic UI and are linked rather than moved.

Phase 1 implements only Command Center. Other four areas are labelled as later phases, not falsely represented as migrated.

## Phase 1 safety and verification

- Pro view is lazy-loaded at `/pro`, with a classic-UI navigation link.
- No Pro API calls, mutations, settings writes, database changes, or scanner invocations.
- Entry/stop/targets display only finite positive values already present in `referenceLevels`; missing values display “Unavailable”.
- Direction is not invented: the current scan model has no explicit side field, so Pro labels direction as unspecified.
- Existing engine score is labelled as engine output; Pro-calculated field coverage is separately labelled and is not a probability or guarantee.
- Main page's existing scanner components and settings logic are not rewritten. The only existing-file diff is additive lazy import, route, and navigation in `src/App.tsx`.

## Known limitations for Phase 1

- The audit maps all 20 PageIds and identifies obvious write-capable areas from component contracts/API calls. A later read adapter must be designed per page before reusing those components.
- The current Pro card uses existing result snapshot and does not have a separate per-coin BTC regime record; the global BTC regime is displayed in the header summary.
- Sparkline is the existing `sparkline` array. No new candle data is fetched.
- The first version virtualizes the result list by a fixed row window; validate on narrow mobile screens and with 500 records in CI/browser testing.
- No claim of TypeScript, lint, unit, build, visual snapshot, or 500-row browser performance success is made until CI/browser execution completes.
