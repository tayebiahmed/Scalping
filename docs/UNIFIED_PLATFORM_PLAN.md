# CryptoScanner Unified Platform

## Confirmed product decisions

- One React + Express application and one scanner runtime.
- Existing scanner, Binance market-data connection, Telegram delivery and signal outcome tracking remain the source of truth.
- Public entry point is login only. There is no public sign-up button or public account-creation endpoint.
- Member access is granted only after administrator approval.
- Roles: `admin` and `member`.
- Members can read published Telegram-delivered signals and their available live status only.
- Members cannot access scanner controls, settings, Telegram controls, diagnostics, raw alert logs, user administration or internal errors.
- The existing administrative scanner UI remains available only to authenticated administrators.

## Repository findings

- `server.ts` contains the Express API and starts the scanner, scheduler and Binance ticker stream.
- `server/storage.ts` persists scanner state in `data/scanner-state.json`.
- `server/telegramService.ts` records alert log entries, including failed and test sends; member feeds must filter to successful Telegram deliveries and exclude test/system entries.
- `src/App.tsx` is currently the scanner/admin UI and polls data every 10 seconds. Its current API calls must not remain available to unauthenticated visitors.
- `/api/stream` currently broadcasts scanner ticks, scan results and internal alert data. It must be replaced for members with a narrowly scoped, authenticated member stream.
- Existing alert log records do not contain a complete indicator/entry/TP/SL snapshot. Member cards must only show fields backed by stored signal or tracked-outcome data; the signal snapshot should be persisted at dispatch time before showing richer details.

## Security and data architecture

1. Add server-side authentication with password hashing, secure HttpOnly session cookies, CSRF protection, login rate limiting and role checks.
2. Protect every existing administrative API route on the Express server. Hiding buttons in React is not access control.
3. Add a dedicated member API that returns a safe DTO, never raw storage objects. Filter to `telegramSent === true`, exclude `SYSTEM` and `test-*`, and omit internal Telegram IDs, delivery errors, tokens and diagnostics.
4. Add a member-only SSE stream that emits only price/status updates for published signals.
5. Add administrator workflows to create/invite accounts, approve or suspend members, reset access and review audit events. No public sign-up UI or endpoint.
6. Persist accounts, sessions, published signal snapshots and audit events in a durable database. Keep scanner JSON state separate during the first migration to avoid disrupting the running scanner.

## Database decision

The current repository has no relational database dependency or migration framework; scanner state is stored in a local JSON file. A multi-user authentication system should not store passwords or sessions in that scanner-state file. Use PostgreSQL with a durable `DATABASE_URL` supplied by the hosting provider (or an explicitly approved managed PostgreSQL service). Do not deploy authentication until the hosting database and persistent-storage availability are confirmed.

## Planned routes

- `/login`: login only.
- `/admin`: existing scanner/control experience, admin role only.
- `/members`: signal-only member dashboard.
- `GET /api/auth/session`, `POST /api/auth/login`, `POST /api/auth/logout`.
- `GET /api/member/signals`: sanitized, approved-member feed.
- `GET /api/member/stream`: sanitized approved-member SSE feed.
- Admin-only account management endpoints under `/api/admin/users`.

## Delivery sequence

1. Confirm durable PostgreSQL availability on the current host and provision credentials as server-side environment variables.
2. Implement schema/migrations, password hashing, sessions, CSRF and rate limiting.
3. Add route-level authorization to all existing APIs and separate admin/member DTOs and SSE streams.
4. Add the login gate and member signal dashboard while preserving the existing admin UI.
5. Add user approval and account administration screens.
6. Run typecheck, unit tests, production build and authorization tests before deploying.
