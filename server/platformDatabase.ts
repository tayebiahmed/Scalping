import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL?.trim();

if (connectionString && !connectionString.startsWith('postgres://') && !connectionString.startsWith('postgresql://')) {
  throw new Error('DATABASE_URL must be a PostgreSQL connection string');
}

// The pooler endpoint is recommended by the hosting provider. Keep the pool small
// because managed hosting may impose a limited connection budget.
export const platformDatabase = connectionString
  ? new Pool({
      connectionString,
      max: 5,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
      keepAlive: true,
      application_name: 'cryptoscanner-platform',
    })
  : null;
