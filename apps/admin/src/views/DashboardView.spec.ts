import { mount, flushPromises } from '@vue/test-utils';
import { Quasar } from 'quasar';
import { createPinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import { clearSession, setIdentity, setTokens } from '../auth/session';
import DashboardView from './DashboardView.vue';

describe('DashboardView', () => {
  afterEach(() => {
    clearSession();
    vi.unstubAllGlobals();
  });

  it('renders operational KPIs from the dashboard API', async () => {
    setTokens({
      accessToken: 'access',
      refreshToken: 'refresh',
      tokenType: 'Bearer',
      expiresIn: 900,
      sessionFamilyId: 'family',
    });
    setIdentity(
      {
        id: 'user',
        email: 'admin@example.com',
        status: 'ACTIVE',
        roles: ['PLATFORM_ADMIN'],
        profile: { displayName: 'Admin' },
      },
      {
        userId: 'user',
        roles: ['PLATFORM_ADMIN'],
        platformAdmin: true,
        supportAgent: false,
        organizations: [],
      },
    );

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            scope: 'platform',
            organizationId: null,
            generatedAt: '2026-12-21T00:00:00.000Z',
            health: { status: 'ok', checks: [] },
            counts: {
              activeUsers: 4,
              organizations: 2,
              publishedTours: 3,
              activeOrInProgressGroups: 1,
              openComplaints: 5,
              pendingMemoryApprovals: 6,
              bookingsByStatus: {},
              subscriptionsByStatus: {},
            },
            finance: {
              succeededPaymentsMinorUnits: [{ currency: 'IRR', amountMinorUnits: '1200' }],
              succeededRefundsMinorUnits: [],
              ledgerRevenueMinorUnits: [],
            },
          }),
      }),
    );

    const wrapper = mount(DashboardView, {
      global: { plugins: [createPinia(), i18n, [Quasar, {}]] },
    });
    await flushPromises();
    expect(wrapper.text()).toContain('Operational dashboard');
    expect(wrapper.text()).toContain('4');
    expect(wrapper.text()).toContain('1200 IRR');
  });
});
