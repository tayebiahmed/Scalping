import { Pool, type PoolConfig } from 'pg';

// Use the pooled application connection first; the unpooled URL is a safe fallback.
const rawConnectionString =
  process.env.DATABASE_URL?.trim() || process.env.DATABASE_URL_UNPOOLED?.trim() || '';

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
