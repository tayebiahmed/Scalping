import { describe, expect, it } from 'vitest';
import { parseTrustedUniversePublicKeys } from '../server/strategyCompatibilityRoutes.ts';

describe('strategy compatibility route configuration', () => {
  it('requires a trusted public-key configuration', () => {
    expect(() => parseTrustedUniversePublicKeys(undefined)).toThrow('not configured');
    expect(() => parseTrustedUniversePublicKeys('')).toThrow('not configured');
  });

  it('rejects malformed or non-object key configuration', () => {
    expect(() => parseTrustedUniversePublicKeys('{bad json')).toThrow('JSON is invalid');
    expect(() => parseTrustedUniversePublicKeys('[]')).toThrow('JSON object');
    expect(() => parseTrustedUniversePublicKeys('{"key":""}')).toThrow('non-empty key IDs');
  });

  it('parses a non-empty key ring without exposing private signing material', () => {
    const keys = parseTrustedUniversePublicKeys('{"research-key":"-----BEGIN PUBLIC KEY-----\\nabc\\n-----END PUBLIC KEY-----"}');
    expect(keys['research-key']).toContain('BEGIN PUBLIC KEY');
    expect(keys['research-key']).toContain('\n');
  });
});
