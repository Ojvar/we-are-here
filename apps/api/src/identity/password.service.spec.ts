import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const passwords = new PasswordService();

  it('hashes with Argon2id and verifies the original password', async () => {
    const hash = await passwords.hash('correct-horse-battery');

    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).not.toContain('correct-horse-battery');
    await expect(passwords.verify(hash, 'correct-horse-battery')).resolves.toBe(true);
    await expect(passwords.verify(hash, 'wrong-password-value')).resolves.toBe(false);
  });

  it('returns false for a malformed hash instead of throwing', async () => {
    await expect(passwords.verify('not-a-valid-hash', 'anything-goes-here')).resolves.toBe(false);
  });
});
