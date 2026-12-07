import { createHash, createPublicKey, verify, type KeyObject } from 'node:crypto';
import type { UniverseManifestVerificationPayload } from './strategyCompatibility.ts';

function normalizeMembers(members: string[]): string[] {
  const normalized = members.map((member) => member.trim().toUpperCase()).sort();
  if (
    normalized.length === 0 ||
    normalized.some((member) => !member) ||
    new Set(normalized).size !== normalized.length
  ) {
    throw new Error('Universe manifest members must be non-empty and unique after normalization');
  }
  return normalized;
}

export function computeUniverseMembershipFingerprint(members: string[]): string {
  const canonicalMembers = normalizeMembers(members);
  return `sha256:${createHash('sha256').update(canonicalMembers.join('\n'), 'utf8').digest('hex')}`;
}

/** Stable signed payload; the signature itself is deliberately excluded. */
export function canonicalizeUniverseManifestPayload(
  payload: UniverseManifestVerificationPayload
): string {
  const members = normalizeMembers(payload.members);
  return JSON.stringify({
    schemaVersion: 1,
    snapshotId: payload.snapshotId,
    asOfAt: payload.asOfAt,
    members,
    membershipFingerprint: payload.membershipFingerprint,
    manifestKeyId: payload.manifestKeyId,
    datasetId: payload.datasetId,
    dataHash: payload.dataHash,
  });
}

/**
 * Build a verifier from a trusted key ring. Production callers must load this
 * map from protected configuration and rotate/revoke keys there.
 */
export function createEd25519UniverseManifestVerifier(
  trustedPublicKeys: Record<string, string>
): (payload: UniverseManifestVerificationPayload) => boolean {
  const keys = new Map<string, KeyObject>();
  for (const [keyId, pem] of Object.entries(trustedPublicKeys)) {
    if (!keyId.trim() || !pem.trim()) throw new Error('Trusted manifest keys require non-empty IDs and PEM values');
    if (!pem.includes('-----BEGIN PUBLIC KEY-----') || pem.includes('PRIVATE KEY')) {
      throw new Error('Trusted manifest key configuration must contain public-key PEMs only');
    }
    const key = createPublicKey(pem);
    if (key.asymmetricKeyType !== 'ed25519') {
      throw new Error(`Trusted manifest key ${keyId} must be Ed25519`);
    }
    keys.set(keyId, key);
  }

  return (payload) => {
    try {
      if (
        !payload.snapshotId.trim() ||
        !Number.isFinite(payload.asOfAt) ||
        !payload.datasetId.trim() ||
        !payload.dataHash.trim() ||
        !payload.manifestKeyId.trim() ||
        !payload.manifestSignature ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(payload.manifestSignature)
      ) return false;

      const members = normalizeMembers(payload.members);
      const expectedFingerprint = computeUniverseMembershipFingerprint(members);
      if (payload.membershipFingerprint !== expectedFingerprint) return false;
      const key = keys.get(payload.manifestKeyId);
      if (!key) return false;

      const signature = Buffer.from(payload.manifestSignature, 'base64');
      if (signature.toString('base64') !== payload.manifestSignature) return false;
      const canonicalPayload = canonicalizeUniverseManifestPayload({ ...payload, members });
      return verify(null, Buffer.from(canonicalPayload, 'utf8'), key, signature);
    } catch {
      return false;
    }
  };
}
