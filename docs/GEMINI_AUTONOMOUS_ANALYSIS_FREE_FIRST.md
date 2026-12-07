# Gemini Autonomous Analysis — Free-First Provider Policy

Status: approved project specification; implementation and deployment are not implied.

## Product behavior
- The Gemini analysis center is enabled by default only when an administrator has configured a valid provider credential and the provider free-tier quota is available.
- The server scheduler wakes every 5 minutes. A scheduler tick is not a promise to call an AI provider: it first checks for new or materially changed analysis inputs, cached results, daily budgets, provider quota and in-flight jobs.
- Produce a daily summary when there is sufficient new data. Telegram delivery is an optional summary notification and must use the existing Telegram configuration; do not send a message for every scheduler tick.
- Keep an audit record: provider, model, prompt/schema version, input snapshot hash, timestamps, usage metadata when available, status, retry count and output.
- AI output is explanatory analysis of supplied public/derived market data. It must not place orders, control exchange accounts, or override deterministic engine outputs.

## Free-first provider policy
1. Primary: configured Gemini API model explicitly available on the account free tier.
2. Fallback: administrator-configured OpenRouter free model or free-model router, only when the primary is temporarily unavailable or its free quota is exhausted.
3. No automatic paid-model fallback, credit purchase or paid top-up. Paid providers/models remain disabled unless a separate future administrator decision explicitly changes this policy.
4. If both free providers are unavailable or their limits are reached, defer the job, preserve its input snapshot and show quota/deferred status. Never silently switch to a paid model.
5. Provider/model availability, prices, free-tier limits and terms can change. Verify current provider metadata at configuration time and expose last-checked time in the admin UI.

## Scheduler and quota safeguards
- Server-side scheduler only; it must continue when browsers are closed.
- Use a database lease or equivalent atomic lock so only one worker processes a scheduled job across instances.
- Idempotency key: analysis type + normalized input snapshot hash + prompt/schema version. Do not reprocess unchanged snapshots.
- Coalesce changes during a running job; process the newest snapshot after completion rather than spawning parallel calls.
- Use exponential backoff with jitter for transient network, 429 and 5xx errors; honor Retry-After when supplied. Do not retry permanent authentication, invalid-model or malformed-request errors indefinitely.
- Enforce per-provider requests/minute, requests/day and tokens/day budgets from configured limits. Keep an internal safety ceiling below provider limits; reserve daily capacity for the daily report and Telegram digest.
- Initial OpenRouter free-tier safety ceiling: at most 40 requests/day and 10 requests/minute, configurable downward. Public free-model limits may be 50/day and 20/minute for free variants, but limits can vary and failed attempts may count. Never assume these values are guaranteed.
- A five-minute scheduler tick is 288 ticks/day. Therefore use change detection, batching, caching and priority queueing; do not issue 288 AI requests/day by default.
- Set request timeouts, maximum input/output tokens, maximum retries and a circuit breaker. On quota exhaustion, pause that provider until its reset window rather than hot-looping.
- Track estimated/actual usage and alert the administrator before any configured budget is reached.

## Data minimization and provider privacy
- Never send API keys, exchange credentials, account identifiers, personal data or private server configuration to an AI provider.
- Send only the minimum normalized, non-identifying analysis snapshot required for the task.
- Clearly disclose that free-tier provider data handling may differ from paid tiers. Google states that content on its Gemini API free tier may be used to improve products; the administrator must review current terms before enabling it.
- Store provider keys only in server-side secret storage/environment variables; never return them to the browser or logs.

## Suggested admin settings
- Enable/disable automatic analysis.
- Scheduler interval (default 5 minutes).
- Primary provider/model and free-tier status.
- Optional OpenRouter free fallback and selected free model.
- Daily report toggle and Telegram digest toggle.
- Per-provider request/token budgets, max retries, timeout and defer behavior.
- Last successful run, next scheduled check, quota status, deferred jobs, error history and usage ledger.

## Acceptance criteria
- With both providers configured and free quota available, a changed input can be analyzed using Gemini.
- When Gemini returns a transient availability/quota error, the job can be retried through the configured free OpenRouter fallback without duplicate output.
- When all free quotas are exhausted, no paid provider is called; the job is deferred and visible.
- Repeated scheduler ticks with no changed inputs do not generate duplicate provider requests.
- Concurrent workers cannot process the same idempotency key twice.
- Daily report and Telegram digest are generated at most once per configured reporting window.
- Tests cover lock contention, idempotency, quota exhaustion, fallback, backoff, permanent errors and no-paid-fallback behavior.
