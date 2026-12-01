import { describe, it, expect } from 'vitest';
import { createNonce, sha256Hex } from './googleIdentity';

describe('sha256Hex', () => {
  it('matches the known SHA-256 digest', async () => {
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('createNonce', () => {
  it('returns a random raw nonce and its SHA-256 hex hash', async () => {
    const a = await createNonce();
    const b = await createNonce();
    expect(a.raw).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hashed).toBe(await sha256Hex(a.raw));
    expect(a.raw).not.toBe(b.raw);
  });
});
