import { Pool, type PoolConfig } from 'pg';

const PLACEHOLDER_VALUES = new Set([
  'undefined',
  'null',
  'none',
  'false',
  'true',
  'changeme',
  'change_me',
]);

function stripWrappingQuotes(val?: string | null): string {
  if (!val) return '';
  let s = val.trim();
  while (
    s.length >= 2 &&
    ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))
  ) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

/**
 * Normalizes real-world PostgreSQL connection strings pasted from Neon/Supabase/Render dashboards,
 * including `psql '...'`, `KEY=...`, `jdbc:postgresql://`, whitespace/quotes, and unencoded password chars.
 */
export function normalizePostgresConnectionString(raw?: string | null): string {
  let s = stripWrappingQuotes(raw);
  if (!s) return '';

  const lower = s.toLowerCase();
  if (PLACEHOLDER_VALUES.has(lower)) return '';

  // Strip copied `.env` line prefix like `DATABASE_URL=...` or `export DATABASE_URL=...`
  s = s.replace(/^export\s+/i, '').trim();
  s = s.replace(/^[A-Z0-9_]{3,64}\s*=\s*/i, '').trim();
  s = stripWrappingQuotes(s);

  // Strip copied `psql 'postgresql://...'` CLI wrapper or extra flags around URI
  if (/^psql\b/i.test(s)) {
    const uriMatch = s.match(/postgres(?:ql)?:\/\/[^\s'"]+/i);
    if (uriMatch) {
      s = uriMatch[0];
    } else {
      s = stripWrappingQuotes(s.replace(/^psql\s+/i, '').trim());
    }
  }

  // Strip `jdbc:` prefix if pasted from Java tooling
  if (/^jdbc:postgres(?:ql)?:\/\//i.test(s)) {
    s = s.replace(/^jdbc:/i, '');
  }

  // Normalize scheme case (`POSTGRESQL://` -> `postgresql://`)
  if (/^postgres(?:ql)?:\/\//i.test(s)) {
    s = s.replace(/^postgres(ql)?:\/\//i, (m) => m.toLowerCase());
  }

  return stripWrappingQuotes(s);
}

export function parsePostgresConnectionCandidate(raw?: string | null): {
  connectionString: string;
  parsedUrl: URL | null;
  error: string | null;
} {
  const normalized = normalizePostgresConnectionString(raw);
  if (!normalized) {
    return { connectionString: '', parsedUrl: null, error: null };
  }

  if (
    !normalized.startsWith('postgres://') &&
    !normalized.startsWith('postgresql://')
  ) {
    return {
      connectionString: normalized,
      parsedUrl: null,
      error:
        'DATABASE_URL must start with postgres:// or postgresql:// (full PostgreSQL URI required)',
    };
  }

  try {
    const parsed = new URL(normalized);
    if (!parsed.hostname) {
      return {
        connectionString: normalized,
        parsedUrl: null,
        error: 'DATABASE_URL is missing a database hostname',
      };
    }
    return { connectionString: normalized, parsedUrl: parsed, error: null };
  } catch {
    // Handle unencoded special characters (`#`, `@`, `?`, `%`, etc.) inside credentials
    const schemeSep = normalized.indexOf('://');
    const scheme = normalized.slice(0, schemeSep + 3);
    const remainder = normalized.slice(schemeSep + 3);
    const lastAt = remainder.lastIndexOf('@');
    if (lastAt > 0) {
      const creds = remainder.slice(0, lastAt);
      const hostAndRest = remainder.slice(lastAt + 1);
      const firstColon = creds.indexOf(':');
      const rawUser = firstColon >= 0 ? creds.slice(0, firstColon) : creds;
      const rawPass = firstColon >= 0 ? creds.slice(firstColon + 1) : '';
      const safeEncode = (part: string) => {
        try {
          return encodeURIComponent(decodeURIComponent(part));
        } catch {
          return encodeURIComponent(part);
        }
      };
      const rebuilt = `${scheme}${safeEncode(rawUser)}${
        firstColon >= 0 ? `:${safeEncode(rawPass)}` : ''
      }@${hostAndRest}`;
      try {
        const parsed = new URL(rebuilt);
        if (parsed.hostname) {
          return { connectionString: rebuilt, parsedUrl: parsed, error: null };
        }
      } catch {
        // Fall through to standard error
      }
    }
    return {
      connectionString: normalized,
      parsedUrl: null,
      error: 'DATABASE_URL is not a valid PostgreSQL URI',
    };
  }
}

export function resolveDatabaseConnectionInfo(): {
  connectionString: string;
  parsedUrl: URL | null;
  configured: boolean;
  configError: string | null;
} {
  const envKeys = [
    'DATABASE_URL',
    'DATABASE_URL_UNPOOLED',
    'POSTGRES_URL',
    'POSTGRES_PRISMA_URL',
    'POSTGRES_URL_NON_POOLING',
    'DATABASE_URI',
    'PG_CONNECTION_STRING',
    'DB_URL',
    'PG_URL',
    'SQL_DATABASE_URL',
  ];

  const candidateStrings: string[] = [];
  for (const k of envKeys) {
    const val = stripWrappingQuotes(process.env[k]);
    if (val && !PLACEHOLDER_VALUES.has(val.toLowerCase())) {
      candidateStrings.push(val);
    }
  }

  // Discrete parameters fallback
  const host = stripWrappingQuotes(process.env.PGHOST || process.env.DB_HOST || process.env.POSTGRES_HOST);
  const user = stripWrappingQuotes(process.env.PGUSER || process.env.DB_USER || process.env.DB_USERNAME || process.env.POSTGRES_USER);
  const pass = stripWrappingQuotes(process.env.PGPASSWORD || process.env.DB_PASSWORD || process.env.DB_PASS || process.env.POSTGRES_PASSWORD);
  const db = stripWrappingQuotes(process.env.PGDATABASE || process.env.DB_NAME || process.env.DB_DATABASE || process.env.POSTGRES_DB || process.env.POSTGRES_DATABASE);
  const port = stripWrappingQuotes(process.env.PGPORT || process.env.DB_PORT || process.env.POSTGRES_PORT) || '5432';

  if (host && user && db) {
    const encodedUser = encodeURIComponent(user);
    const encodedPass = pass ? `:${encodeURIComponent(pass)}` : '';
    candidateStrings.push(`postgres://${encodedUser}${encodedPass}@${host}:${port}/${db}`);
  }

  let firstError: string | null = null;
  let firstRaw = '';

  for (const raw of candidateStrings) {
    const parsed = parsePostgresConnectionCandidate(raw);
    if (!parsed.connectionString) continue;
    if (!parsed.error && parsed.parsedUrl) {
      return {
        connectionString: parsed.connectionString,
        parsedUrl: parsed.parsedUrl,
        configured: true,
        configError: null,
      };
    }
    if (!firstError && parsed.error) {
      firstError = parsed.error;
      firstRaw = parsed.connectionString;
    }
  }

  return {
    connectionString: firstRaw,
    parsedUrl: null,
    configured: firstRaw.length > 0,
    configError: firstError,
  };
}

export function resolveDatabaseConnectionString(): string {
  return resolveDatabaseConnectionInfo().connectionString;
}

const resolvedDb = resolveDatabaseConnectionInfo();

// Distinguish local development (no database configured) from a broken production DB connection.
export const platformDatabaseConfigured = resolvedDb.configured;
export const platformDatabaseConfigError = resolvedDb.configError;

function buildSslConfig(url: URL): PoolConfig['ssl'] {
  const sslMode = (url.searchParams.get('sslmode') || '').toLowerCase();
  if (sslMode === 'disable') {
    return false;
  }
  const host = url.hostname.toLowerCase();
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (isLocal && !sslMode) {
    return undefined;
  }
  if (sslMode === 'verify-full') {
    return { rejectUnauthorized: true };
  }
  return { rejectUnauthorized: false };
}

function createPool(): Pool | null {
  if (!resolvedDb.connectionString || resolvedDb.configError || !resolvedDb.parsedUrl) {
    return null;
  }
  const pool = new Pool({
    connectionString: resolvedDb.connectionString,
    max: 5,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    keepAlive: true,
    application_name: 'cryptoscanner-platform',
    ssl: buildSslConfig(resolvedDb.parsedUrl),
  });
  pool.on('error', (err) => {
    console.error('[platform-db] Pool background error:', err.message);
  });
  return pool;
}

// The pooler endpoint is recommended by the hosting provider. Keep the pool small
// because managed hosting may impose a limited connection budget.
export const platformDatabase = createPool();
