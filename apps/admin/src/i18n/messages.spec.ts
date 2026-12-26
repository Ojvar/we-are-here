import { describe, expect, it } from 'vitest';
import { fieldMessages } from './fields';
import { messages } from './messages';

describe('admin translations', () => {
  it('covers English, Persian, and Arabic for core chrome and resources', () => {
    for (const locale of ['en', 'fa', 'ar'] as const) {
      expect(messages[locale].signIn.length).toBeGreaterThan(0);
      expect(messages[locale].resources.users.length).toBeGreaterThan(0);
      expect(messages[locale].groups.finance.length).toBeGreaterThan(0);
      expect(fieldMessages[locale].fields.userId.length).toBeGreaterThan(0);
      expect(fieldMessages[locale].enums.ACTIVE.length).toBeGreaterThan(0);
    }
    expect(messages.fa.signIn).not.toBe(messages.en.signIn);
    expect(messages.ar.signIn).not.toBe(messages.en.signIn);
  });
});
