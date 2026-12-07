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
