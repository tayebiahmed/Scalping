import { Pool, type PoolConfig } from 'pg';

function stripQuotes(val?: string | null): string {
  if (!val) return '';
  let s = val.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

export function resolveDatabaseConnectionString(): string {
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

  for (const k of envKeys) {
    const val = stripQuotes(process.env[k]);
    if (val) return val;
  }

  // Discrete parameters fallback
  const host = stripQuotes(process.env.PGHOST || process.env.DB_HOST || process.env.POSTGRES_HOST);
  const user = stripQuotes(process.env.PGUSER || process.env.DB_USER || process.env.DB_USERNAME || process.env.POSTGRES_USER);
  const pass = stripQuotes(process.env.PGPASSWORD || process.env.DB_PASSWORD || process.env.DB_PASS || process.env.POSTGRES_PASSWORD);
  const db = stripQuotes(process.env.PGDATABASE || process.env.DB_NAME || process.env.DB_DATABASE || process.env.POSTGRES_DB || process.env.POSTGRES_DATABASE);
  const port = stripQuotes(process.env.PGPORT || process.env.DB_PORT || process.env.POSTGRES_PORT) || '5432';

  if (host && user && db) {
    const encodedUser = encodeURIComponent(user);
    const encodedPass = pass ? `:${encodeURIComponent(pass)}` : '';
    return `postgres://${encodedUser}${encodedPass}@${host}:${port}/${db}`;
  }

  return '';
}

const rawConnectionString = resolveDatabaseConnectionString();

// Distinguish local development (no database configured) from a broken production DB connection.
export const platformDatabaseConfigured = rawConnectionString.length > 0;

let configError: string | null = null;
let parsedUrl: URL | null = null;

if (rawConnectionString) {
  if (
    !rawConnectionString.startsWith('postgres://') &&
    !rawConnectionString.startsWith('postgresql://')
  ) {
    configError =
      'DATABASE_URL must start with postgres:// or postgresql:// (full PostgreSQL URI required)';
  } else {
    try {
      parsedUrl = new URL(rawConnectionString);
      if (!parsedUrl.hostname) {
        configError = 'DATABASE_URL is missing a database hostname';
      }
    } catch {
      configError = 'DATABASE_URL is not a valid PostgreSQL URI';
    }
  }
}

export const platformDatabaseConfigError = configError;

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
  if (!rawConnectionString || configError || !parsedUrl) {
    return null;
  }
  const pool = new Pool({
    connectionString: rawConnectionString,
    max: 5,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    keepAlive: true,
    application_name: 'cryptoscanner-platform',
    ssl: buildSslConfig(parsedUrl),
  });
  pool.on('error', (err) => {
    console.error('[platform-db] Pool background error:', err.message);
  });
  return pool;
}

// The pooler endpoint is recommended by the hosting provider. Keep the pool small
// because managed hosting may impose a limited connection budget.
export const platformDatabase = createPool();
