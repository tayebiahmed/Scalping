import { afterEach, describe, expect, it } from 'vitest';
import {
  normalizePostgresConnectionString,
  parsePostgresConnectionCandidate,
  resolveDatabaseConnectionInfo,
} from '../server/platformDatabase.ts';

describe('Platform Database Connection String Normalization', () => {
  const prevEnv: Record<string, string | undefined> = {};
  const keys = ['DATABASE_URL', 'DATABASE_URL_UNPOOLED', 'POSTGRES_URL'];

  const snapshotEnv = () => {
    for (const k of keys) prevEnv[k] = process.env[k];
  };

  afterEach(() => {
    for (const k of keys) {
      if (prevEnv[k] === undefined) delete process.env[k];
      else process.env[k] = prevEnv[k];
    }
  });

  it('normalizes psql wrappers, KEY= prefixes, quotes, and unencoded password characters', () => {
    expect(
      normalizePostgresConnectionString(
        `psql 'postgresql://user:pass@ep-cool.neon.tech/neondb?sslmode=require'`
      )
    ).toBe('postgresql://user:pass@ep-cool.neon.tech/neondb?sslmode=require');

    expect(
      normalizePostgresConnectionString(
        `DATABASE_URL="postgresql://user:pass@db.example.com:5432/app"`
      )
    ).toBe('postgresql://user:pass@db.example.com:5432/app');

    const withHashAndAt = parsePostgresConnectionCandidate(
      'postgresql://owner:pa#ss@123@db.neon.tech:5432/scalp?sslmode=require'
    );
    expect(withHashAndAt.error).toBeNull();
    expect(withHashAndAt.parsedUrl?.hostname).toBe('db.neon.tech');
    expect(withHashAndAt.parsedUrl?.pathname).toBe('/scalp');
  });

  it('ignores placeholder strings and falls back to DATABASE_URL_UNPOOLED when DATABASE_URL is invalid', () => {
    snapshotEnv();
    process.env.DATABASE_URL = 'undefined';
    delete process.env.DATABASE_URL_UNPOOLED;
    delete process.env.POSTGRES_URL;
    expect(resolveDatabaseConnectionInfo().configured).toBe(false);

    process.env.DATABASE_URL = 'not-a-valid-uri';
    process.env.DATABASE_URL_UNPOOLED =
      'postgresql://owner:secret@ep-unpooled.neon.tech/app?sslmode=require';
    const resolved = resolveDatabaseConnectionInfo();
    expect(resolved.configured).toBe(true);
    expect(resolved.configError).toBeNull();
    expect(resolved.parsedUrl?.hostname).toBe('ep-unpooled.neon.tech');
  });
});
