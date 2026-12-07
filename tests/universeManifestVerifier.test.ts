import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  canonicalizeUniverseManifestPayload,
  computeUniverseMembershipFingerprint,
  createEd25519UniverseManifestVerifier,
} from '../src/engine/universeManifestVerifier.ts';
import type { UniverseManifestVerificationPayload } from '../src/engine/strategyCompatibility.ts';

describe('signed universe manifest verification', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const members = ['ethusdt', 'BTCUSDT'];
  const unsigned: UniverseManifestVerificationPayload = {
    snapshotId: 'snapshot-2026-12-07',
    asOfAt: 1_800_000_000_000,
    members,
    membershipFingerprint: computeUniverseMembershipFingerprint(members),
    manifestSignature: '',
    manifestKeyId: 'universe-key-v1',
    datasetId: 'spot-dataset-v1',
    dataHash: 'sha256:dataset-fixture',
  };
  const payload: UniverseManifestVerificationPayload = {
    ...unsigned,
    manifestSignature: sign(
      null,
      Buffer.from(canonicalizeUniverseManifestPayload(unsigned), 'utf8'),
      privateKey
    ).toString('base64'),
  };

  it('verifies a signed manifest and canonical membership fingerprint', () => {
    const verifier = createEd25519UniverseManifestVerifier({ 'universe-key-v1': publicPem });
    expect(verifier(payload)).toBe(true);
  });

  it('rejects changes to members, dataset hash, snapshot time, or key identity', () => {
    const verifier = createEd25519UniverseManifestVerifier({ 'universe-key-v1': publicPem });
    expect(verifier({ ...payload, members: ['BTCUSDT', 'SOLUSDT'] })).toBe(false);
    expect(verifier({ ...payload, dataHash: 'sha256:tampered' })).toBe(false);
    expect(verifier({ ...payload, asOfAt: payload.asOfAt + 1 })).toBe(false);
    expect(verifier({ ...payload, manifestKeyId: 'unknown-key' })).toBe(false);
  });

  it('rejects invalid or duplicate normalized members and bad signatures', () => {
    const verifier = createEd25519UniverseManifestVerifier({ 'universe-key-v1': publicPem });
    expect(verifier({ ...payload, manifestSignature: 'not-a-signature' })).toBe(false);
    expect(verifier({ ...payload, members: ['BTCUSDT', 'btcusdt'] })).toBe(false);
    expect(() => computeUniverseMembershipFingerprint(['BTCUSDT', 'btcusdt'])).toThrow('unique');
  });

  it('rejects non-Ed25519 trusted keys', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const rsaPem = rsa.publicKey.export({ type: 'spki', format: 'pem' }).toString();
    expect(() => createEd25519UniverseManifestVerifier({ 'wrong-key-type': rsaPem })).toThrow('must be Ed25519');
  });

  it('rejects private PEM material in the trusted public-key ring', () => {
    const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    expect(() => createEd25519UniverseManifestVerifier({ 'private-key': privatePem })).toThrow('public-key PEMs only');
  });

});
