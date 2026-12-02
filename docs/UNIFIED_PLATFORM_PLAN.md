# CryptoScanner Unified Platform

## Product decisions

- One React + Express application and one shared scanner runtime.
- Binance market data, scanner, Telegram delivery and signal outcome tracking remain the existing source of truth.
- The public entry point is login only; there is no public sign-up flow.
- The administrator creates or approves member accounts.
- Roles are administrator and member. Members receive only the published signal feed and its safe live status.
- Scanner controls, Telegram settings, diagnostics, internal logs and user administration remain administrator-only.
- The existing scanner/admin experience must be preserved while the member portal evolves.

## Current repository baseline (main)

- server.ts hosts the Express API and starts the scanner, scheduler and Binance ticker stream.
- server/authMiddleware.ts and server/authRoutes.ts implement session authentication, CSRF-origin checks and login/bootstrap flows.
- server/platformRoutes.ts separates member endpoints from administrator endpoints and applies role middleware.
- server/platformStore.ts currently persists platform users, sessions, markets, strategies, signals, outcomes, layouts and audit events in data/platform-state.json.
- server/storage.ts separately persists scanner state in data/scanner-state.json.
- Legacy scanner APIs are protected by administrator authentication in server.ts.
- The member API has a dedicated safe DTO and member-only SSE stream; it must not be replaced with the broad internal scanner stream.

## Database integration

- PostgreSQL is the durable target for platform state. The hosting provider supplies DATABASE_URL as a server-side secret; never commit credentials.
- The first migration stores the existing platform state as one JSONB snapshot row. This minimizes risk because the current PlatformStore API is synchronous and is used throughout the application.
- On first database startup, if the PostgreSQL state row is empty, import the existing data/platform-state.json state when present; otherwise seed the current defaults. Do not overwrite an existing database row with a local file.
- After initialization, platform state writes go to PostgreSQL. Scanner state in data/scanner-state.json remains unchanged in this phase.
- If DATABASE_URL is configured but PostgreSQL cannot be reached or initialized, application startup must fail rather than silently falling back to ephemeral local storage.
- If DATABASE_URL is absent, local JSON persistence remains available for development.
- A later migration can normalize high-volume entities into relational tables after the first database-backed release is verified.

## Security requirements

1. Keep password hashes and session hashes server-side only.
2. Continue enforcing role checks on the server; hiding UI controls is not authorization.
3. Member APIs and SSE must return only member-safe data and must never expose Telegram tokens, internal chat identifiers, delivery errors, diagnostics or raw storage objects.
4. Never commit .env, DATABASE_URL, Telegram bot tokens or session secrets.
5. Preserve existing JSON data during the first import and keep a restorable backup until database persistence is verified.

## Delivery sequence

1. Establish PostgreSQL connectivity and create the platform-state table.
2. Import the current JSON platform state only when the database is empty.
3. Route platform persistence to PostgreSQL while leaving scanner JSON storage untouched.
4. Add database connectivity/migration tests and verify login, roles, member feed and administrator workflows.
5. After stable operation, consider normalized tables and a separate scanner-state migration.
