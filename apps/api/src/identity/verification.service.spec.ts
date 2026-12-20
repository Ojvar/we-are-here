import { safeEqualHex } from '../common/crypto/hash.js';
import { TokenService } from './token.service.js';

describe('verification code hashing', () => {
  it('matches only the original code for the same user and channel', () => {
    const tokens = new TokenService(
      { signAsync: async () => 'unused', verifyAsync: async () => ({}) } as never,
      { jwtAccessSecret: 'unit-test-jwt-access-secret-value' } as never,
    );

    const hash = tokens.hashVerificationCode('user-1', 'EMAIL', '123456');
    expect(safeEqualHex(hash, tokens.hashVerificationCode('user-1', 'EMAIL', '123456'))).toBe(true);
    expect(safeEqualHex(hash, tokens.hashVerificationCode('user-1', 'EMAIL', '000000'))).toBe(
      false,
    );
    expect(safeEqualHex(hash, tokens.hashVerificationCode('user-2', 'EMAIL', '123456'))).toBe(
      false,
    );
  });
});
