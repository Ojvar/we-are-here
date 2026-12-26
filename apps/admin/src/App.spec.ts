import { mount } from '@vue/test-utils';
import { Quasar } from 'quasar';
import { createPinia } from 'pinia';
import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import App from './App.vue';
import { i18n } from './i18n';
import { setIdentity } from './auth/session';
import LoginView from './views/LoginView.vue';
import { useCatalogStore } from './stores/catalog';

const EmptyView = { template: '<p>Dashboard stub</p>' };

function mountApp(router: ReturnType<typeof createRouter>) {
  return mount(App, {
    global: {
      plugins: [router, createPinia(), i18n, [Quasar, {}]],
    },
  });
}

describe('Admin shell', () => {
  it('renders the login view on the public route', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/login', component: LoginView, meta: { public: true } }],
    });
    await router.push('/login');
    await router.isReady();

    const wrapper = mountApp(router);
    expect(wrapper.text()).toContain('Admin sign in');
  });

  it('shows the Users link after a platform admin identity is stored', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: EmptyView },
        { path: '/settings', component: EmptyView },
        { path: '/resources/:resource', component: EmptyView },
      ],
    });
    await router.push('/');
    await router.isReady();

    const pinia = createPinia();
    const wrapper = mount(App, {
      global: { plugins: [router, pinia, i18n, [Quasar, {}]] },
    });
    const catalog = useCatalogStore();
    catalog.items = [
      {
        key: 'users',
        group: 'users-access',
        label: 'Users',
        crud: 'full',
        canCreate: true,
        canUpdate: true,
        canDelete: true,
        canExport: true,
        listFields: ['email'],
        defaultColumns: ['email'],
        fields: [{ key: 'email', kind: 'text', defaultVisible: true }],
        sortable: ['createdAt'],
        filters: [],
        createFields: [],
        updateFields: [],
        actions: [],
        related: [],
      },
    ];
    catalog.loaded = true;

    setIdentity(
      {
        id: 'user',
        email: 'admin@example.com',
        status: 'ACTIVE',
        roles: ['PLATFORM_ADMIN'],
        profile: { displayName: 'Phase8 Admin' },
      },
      {
        userId: 'user',
        roles: ['PLATFORM_ADMIN'],
        platformAdmin: true,
        supportAgent: false,
        organizations: [],
      },
    );
    await wrapper.vm.$nextTick();

    expect(wrapper.text()).toContain('Phase8 Admin');
    expect(wrapper.text()).toContain('Users & Access');
    const usersGroup = wrapper
      .findAll('.q-expansion-item')
      .find((item) => item.text().includes('Users & Access'));
    expect(
      usersGroup?.attributes('aria-expanded') ??
        usersGroup?.find('[aria-expanded]').attributes('aria-expanded'),
    ).toBe('false');
  });
});
