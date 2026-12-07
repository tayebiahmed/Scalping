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
    expect(parseTrustedUniversePublicKeys('{"research-key":"-----BEGIN PUBLIC KEY-----\\nabc\\n-----END PUBLIC KEY-----"}')).toEqual({
      'research-key': '-----BEGIN PUBLIC KEY-----\\nabc\\n-----END PUBLIC KEY-----',
    });
  });
});
