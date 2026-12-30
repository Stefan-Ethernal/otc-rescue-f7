import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './passwords.js';

describe('passwords', () => {
  it('a hash is salted and has the agreed cost', async () => {
    const hashes = [await hashPassword('nora-demo'), await hashPassword('nora-demo')];
    expect(hashes[0]).not.toBe(hashes[1]);
    for (const hash of hashes) {
      expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
      expect(await verifyPassword(hash, 'nora-demo')).toBe(true);
    }
  });

  it('a wrong password and a damaged hash are refused', async () => {
    const hash = await hashPassword('nora-demo');
    for (const wrong of ['', 'nora-dem', 'Nora-demo', 'nora-demo ']) {
      expect(await verifyPassword(hash, wrong)).toBe(false);
    }
    for (const damaged of ['', 'nora-demo', hash.slice(0, -10), hash.replace('argon2id', 'x')]) {
      expect(await verifyPassword(damaged, 'nora-demo')).toBe(false);
    }
  });
});
