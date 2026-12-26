import { mount, flushPromises } from '@vue/test-utils';
import { Notify, Quasar } from 'quasar';
import { describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import PasswordResetDialog from './PasswordResetDialog.vue';

describe('PasswordResetDialog', () => {
  it('shows a generated temporary password once after a successful reset', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ userId: 'user-1', temporaryPassword: 'Temp-Pass-1234' }),
      }),
    );

    const wrapper = mount(PasswordResetDialog, {
      props: { modelValue: true, userId: 'user-1', userLabel: 'Ada Lovelace' },
      global: { plugins: [i18n, [Quasar, { plugins: { Notify } }]] },
      attachTo: document.body,
    });

    await wrapper.vm.$nextTick();
    await flushPromises();
    expect(document.body.textContent).toContain('Ada Lovelace');
    const reset = [...document.body.querySelectorAll('button')].find((button) =>
      (button.textContent ?? '').includes('Reset password'),
    );
    reset?.click();
    await flushPromises();
    await wrapper.vm.$nextTick();
    const passwordField = document.body.querySelector('input[readonly]') as HTMLInputElement | null;
    expect(passwordField?.value).toBe('Temp-Pass-1234');
    expect(document.body.textContent).toContain('It will not be shown again');
    wrapper.unmount();
  });
});
