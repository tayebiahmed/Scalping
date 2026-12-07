# Gemini On-Demand Analysis — Free-First Provider Policy

Status: approved project specification. Documentation only; implementation and deployment are not implied.

## Operating mode
- Automatic periodic analysis is disabled. Remove the five-minute scheduler and do not run background Gemini/OpenRouter analysis jobs.
- Gemini runs only after an authenticated user explicitly presses the “Analyze with Gemini” action.
- A click starts one bounded analysis job using the latest available normalized snapshot from all enabled strategy engines, scanners, opportunity groups, signal feeds and relevant historical evaluation summaries.
- The UI must show the snapshot timestamp and data coverage. Missing, stale or unavailable sources must be disclosed; do not imply every engine contributed when it did not.
- The analysis ranks observed assets by strength/completeness of evidence for descriptive research and comparison only. It must not issue buy/sell/hold instructions, personalized investment recommendations, price targets, guarantees or trade execution commands.
- Each candidate report includes supporting evidence, contradicting evidence, engine agreement/disagreement, timeframe and freshness, missing inputs, uncertainty and limitations.
- Preserve the original engine scores and outputs. Gemini adds a separately stored interpretation and must never overwrite, boost, suppress or alter deterministic engine signals.
- Save each completed report with provider/model, prompt/schema version, input snapshot hash, timestamps, available usage metadata, status and output. Allow later comparison with subsequent observed outcomes using clearly stated evaluation windows; do not present retrospective correlation as proof of predictive ability.
- No order placement, exchange-account control or real-money execution capability is exposed to Gemini.

## User-triggered workflow
1. User presses “Analyze with Gemini”.
2. Server gathers the newest available data from the configured engines and validates timestamps, symbol identity, venue, timeframe and provenance.
3. Server builds a bounded, privacy-minimized snapshot and checks cache, provider quota and per-click limits.
4. The configured free provider analyzes the snapshot and returns structured descriptive findings.
5. Server validates the response schema, stores the report and displays it in the Gemini Suggestions center.
6. If the user has enabled Telegram summaries, the system may send a concise digest of this newly generated report through the existing Telegram configuration. Never send a Telegram message on a timer.

## Daily report and notifications
- Daily report is optional and disabled by default.
- A daily report may be assembled from reports already saved during the day without making an AI-provider request. If fresh AI analysis is desired, the user must press the analysis button.
- Telegram digest is optional and disabled by default. It is sent only after a user-triggered analysis/report and only when explicitly enabled.
- No scheduled or background API requests are permitted, including for daily summaries, health checks, retries or fallback. Provider status checks must be user-triggered or use non-billable local configuration metadata; do not poll provider APIs automatically.

## Free-first provider policy
1. Primary: Gemini API model explicitly available on the configured account free tier.
2. Optional fallback: administrator-configured OpenRouter free model or free-model router, used only within the same user-triggered request when the primary is unavailable or its free quota is exhausted.
3. Never automatically switch to a paid model, purchase credits or use paid top-ups. Paid providers/models remain disabled.
4. If free quotas are unavailable, show a clear quota/deferred message and do not call a paid provider. The user may retry later.
5. Provider/model availability, prices, free-tier limits and terms can change. Verify current provider metadata when an administrator configures or manually tests a provider; display the last verification time.
6. Reuse a valid cached report for an identical input snapshot and prompt/schema version, and clearly label it as cached rather than fresh.

## Request and cost safeguards
- API requests are permitted only as a direct consequence of an explicit user click. Enforce this server-side; hiding a frontend timer is insufficient.
- Require authentication and appropriate admin/member permissions before starting analysis.
- Apply per-click request limits, maximum input/output tokens, request timeout and a small bounded retry policy. Do not run indefinite retries.
- Retry only transient network/429/5xx failures, honor Retry-After when supplied, and never retry permanent authentication, invalid-model or malformed-request errors automatically.
- Use a per-user/per-report idempotency key to prevent double-clicks and duplicate provider calls. Enforce a server-side lock for concurrent requests.
- Keep conservative configurable provider quotas. Suggested initial OpenRouter free-tier safety ceiling: at most 40 requests/day and 10 requests/minute, configurable downward; actual provider limits can vary and may change. The cap is a guardrail, not a target.
- Show estimated/actual usage when available, remaining internal allowance, quota errors and last successful request. Do not imply provider usage metadata is exact if the provider does not return it.
- No periodic polling, scheduled calls, automated retries after quota reset, or automatic paid fallback.

## Data minimization and provider privacy
- Never send API keys, exchange credentials, account identifiers, personal data or private server configuration to an AI provider.
- Send only the minimum normalized, non-identifying market-data snapshot needed for the requested analysis.
- Clearly disclose provider data-handling terms before enabling a provider. Google states that Gemini API content on the free tier may be used to improve products; administrators must review current terms before configuration.
- Store provider keys only in server-side secret storage/environment variables; never return them to the browser or logs.

## Suggested admin settings
- Enable/disable the “Analyze with Gemini” action.
- Primary provider/model and verified free-tier status.
- Optional OpenRouter free fallback and selected free model.
- Optional daily report assembled from saved analyses (no automatic AI call).
- Optional Telegram digest after user-triggered analysis only.
- Per-provider request/token ceilings, maximum output tokens, timeout and bounded retry policy.
- Last user-triggered run, last provider verification, quota status, cached reports, error history and usage ledger.

## Acceptance criteria
- No Gemini or OpenRouter API request occurs without an explicit authenticated user action.
- The five-minute scheduler and all background AI request paths are absent or disabled.
- One user action gathers the latest available data from all configured engines and reports missing/stale sources honestly.
- Candidate ordering is descriptive and evidence-based, with supporting/contradicting evidence and uncertainty; it is not framed as a trading instruction or guarantee.
- Gemini output is stored separately and cannot mutate engine signals or execute transactions.
- Identical snapshots can reuse a clearly labelled cached report without an extra API request.
- Double-clicks and concurrent requests do not duplicate provider calls.
- If free quotas are exhausted, the request stops or offers the configured free fallback; no paid provider is called.
- Daily report and Telegram digest do not generate autonomous provider calls; Telegram sends only after a user-triggered report and explicit opt-in.
- Tests cover authorization, no-background-call enforcement, idempotency, caching, quota exhaustion, free fallback, bounded retries, schema validation and no-paid-fallback behavior.


## Telegram visual presentation contract
- Telegram messages use one compact, mobile-first Arabic card format with a consistent ScalpingDZ identity, RTL layout, clear section hierarchy and restrained status colors.
- The header shows the asset symbol, market/venue, timeframe, report timestamp and data freshness. Never label delayed or cached data as live.
- The summary area shows an evidence grade (A/B/C/REJECT), not a probability of profit. Explain that the grade measures evidence quality/completeness only.
- The guidance line is descriptive and non-personalized: examples include “مراقبة بحثية”، “الأدلة غير مكتملة”، “تعارض بين المحركات”، “الحركة متأخرة”، and “البيانات قديمة”. Do not use “ادخل”، “اشترِ”، “بع”، “انتظر للدخول”، or time-to-pump claims.
- Show supporting and contradicting engine evidence separately, including how many independent sources contributed and which sources are missing. Do not count duplicate strategies or correlated signals as independent confirmation.
- Show the observed current/reference price and its timestamp only as market context. Do not render actionable entry prices, take-profit targets, stop-loss instructions, leverage, or personalized trade plans.
- If hypothetical levels are displayed in a paper-simulation research view, label every level “افتراضي — للمحاكاة فقط”, keep it out of the default Telegram digest, and never present it as an instruction.
- The mini chart/price progress strip is observational: it marks discovery time, current observed value and subsequent historical checkpoints. It must not animate toward a target or imply a forecast.
- Footer states: “محتوى تحليلي/تعليمي للمعلومات فقط، وليس توصية مالية أو ضماناً للنتائج.”
- Telegram delivery occurs only after a user-triggered report and explicit opt-in. No periodic sends.

## Unified evidence and strategy lineage contract
- Every strategy observation carries a stable strategy ID, version, rule fingerprint, source commit, venue, symbol, timeframe, decision timestamp, data snapshot reference and evidence payload.
- The aggregation layer preserves each engine's original output and creates a separate normalized observation; it never overwrites or recalculates the source strategy's native result.
- Deduplicate identical opportunity events by normalized symbol, venue, timeframe and decision timestamp while preserving all contributing strategy IDs and their lineage.
- Keep evidence quality separate from lifecycle state. Evidence grades A/B/C/REJECT must not be conflated with states such as detected, confirming, active observation, stale, late move, invalidated or closed.
- Track agreement and disagreement by independent evidence family; correlated strategies are grouped so repeated variants do not inflate agreement counts.
- Every event retains a complete append-only lifecycle: discovered, updated, confirmed, weakened, invalidated and outcome-observed, each with source timestamp and snapshot reference.
- Strategy performance is evaluated only on clearly defined historical/simulation datasets with fees, slippage, sample size, uncertainty intervals and out-of-sample separation. No profit guarantees or automatic parameter tuning based on a single outcome.
- Gemini reads the normalized snapshot and lineage records but cannot mutate signals, strategy configuration, paper ledgers or execution state.
- The same normalized event model feeds the opportunity center, signal center, strategy tracker, simulation reports and on-demand Gemini reports.


## Opportunity visual taxonomy and status colors
- Every opportunity card and Telegram visual uses two independent visual dimensions: (1) movement/event type and (2) evidence quality/lifecycle status. Never let one color encode multiple meanings.
- Event-type identity:
  - Pre-pump / early unusual activity: violet accent, radar icon, label “نشاط مبكر”.
  - Momentum: cyan accent, gauge/trend icon, label “زخم”.
  - Breakout: orange accent, chart-up icon, label “اختراق”.
  - Rebound / recovery: teal accent, rotate/turn-up icon, label “ارتداد”.
  - Volume anomaly: indigo accent, bars icon, label “حجم غير اعتيادي”.
  - Cross-engine agreement: emerald accent, network/check icon, label “توافق محركات”.
  - Conflict / mixed evidence: amber accent, alert-triangle icon, label “تعارض”.
  - Late move / stale observation: slate accent, clock icon, label “حركة متأخرة” or “بيانات قديمة”.
  - Invalidated / rejected: neutral slate with red warning marker, label “أُبطلت الفرضية” or “مرفوض”.
- Evidence grade is a separate badge: A = emerald (stronger/more complete evidence); B = blue (moderate/early evidence); C = amber (weak/incomplete evidence); REJECT = neutral slate/red warning. These grades describe evidence quality only, never probability of profit or a trading instruction.
- Lifecycle state is shown as explicit text and a small icon (detected, confirming, monitoring, weakened, stale, invalidated, outcome observed). Lifecycle must not be inferred from evidence grade or event-type color.
- Use accessible contrast, do not rely on color alone, and keep labels/icons visible in RTL and Telegram compact layouts.
- The visual prominence of a card reflects evidence completeness, freshness and source agreement, not expected return, urgency, or an instruction to act.
- Telegram text messages cannot depend on colored text rendering. Use consistent emoji/icon-like markers, labels and section order; when a rendered image card is sent, use the same palette and include textual labels for accessibility.
- Avoid countdowns or claims such as “pump in X minutes”. Time estimates are omitted unless a validated, calibrated research model and uncertainty range exist; even then they are descriptive research outputs, not promises.


## Approved Telegram card layout — reference image adaptation
- Preserve the supplied ScalpingDZ reference composition: compact brand/date header; asset and observed market snapshot; two-column analysis summary and important context; observational price-history strip; strategy contribution and market-context panels; compact timeframe/data-freshness/risk-quality footer; final educational disclaimer.
- Header rule: only the narrow top identity strip receives the event-type accent color. The entire body below remains one consistent dark graphite/navy surface. Do not tint the whole card by grade.
- The top strip displays the event name (for example “نشاط مبكر”, “فرص السكالبينغ”, “زخم”, “اختراق”, “ارتداد”, “حجم غير اعتيادي”, “توافق محركات”) and a separate A/B/C/REJECT evidence badge. Event color and evidence grade remain independent.
- Under the main asset summary, include three mandatory explanatory blocks in this exact order:
  1. “الشرح المفصل”: plain Arabic explanation of what was observed, which independent engines contributed, what evidence supports the observation, and what evidence is missing or contradictory.
  2. “حالة المتابعة”: one descriptive state such as “مراقبة”، “انتظار تأكيد البيانات”، “تعارض بين المحركات”، “حركة متأخرة”، or “أُبطلت الفرضية”. Do not use commands such as “ادخل الآن”، “اشترِ”، “بع”، or time-to-pump predictions.
  3. “ماذا نراقب تالياً؟”: non-actionable research note naming the next observable confirmation or invalidation condition, without personalized trading advice or an instruction to transact.
- The price-history strip is strictly observational: discovery value/time, latest observed value/time and historical checkpoints. Do not show suggested entry bands, TP1/TP2/TP3, stop-loss levels, target arrows, profit percentages, or a forecast trajectory in Telegram cards.
- Strategy contribution panel lists actual contributing strategy names and evidence snippets. Do not display unvalidated “95% strategy accuracy” bars or success probabilities. If historical performance is shown, it must include sample size, evaluation period, fees/slippage assumptions and uncertainty; otherwise omit percentages.
- Market context panel may show BTC market direction, observed volume change, spread/data freshness and timeframe as descriptive telemetry, with timestamps and source labels.
- The body remains visually consistent across event types. Use semantic labels and icons in addition to color; maintain Arabic RTL alignment and legible mobile typography.
- Footer: “هذه معلومات تحليلية/تعليمية للمراقبة فقط، وليست توصية مالية أو ضماناً للنتائج.”
- This layout is a visual/product contract. It does not claim that the Telegram renderer or production delivery has been changed until the corresponding implementation and tests are completed.
