import { mount } from '@vue/test-utils';
import { Quasar } from 'quasar';
import { createPinia } from 'pinia';
import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import { i18n } from '../i18n';
import { setIdentity } from '../auth/session';
import { useCatalogStore } from '../stores/catalog';
import AdminSidebar from './AdminSidebar.vue';

describe('AdminSidebar', () => {
  it('keeps categories collapsed until the active route expands its parent', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div />' } },
        { path: '/settings', component: { template: '<div />' } },
        { path: '/resources/:resource', component: { template: '<div />' } },
      ],
    });
    await router.push('/resources/users');
    await router.isReady();

    const pinia = createPinia();
    const wrapper = mount(AdminSidebar, {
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
      {
        key: 'organizations',
        group: 'organizations',
        label: 'Organizations',
        crud: 'full',
        canCreate: true,
        canUpdate: true,
        canDelete: true,
        canExport: true,
        listFields: ['name'],
        defaultColumns: ['name'],
        fields: [{ key: 'name', kind: 'text', defaultVisible: true }],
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

    expect(wrapper.text()).toContain('Users & Access');
    expect(wrapper.text()).toContain('Users');
    expect(wrapper.find('.admin-nav__item--active').exists()).toBe(true);
    const groups = wrapper.findAll('.q-expansion-item');
    const usersGroup = groups.find((item) => item.text().includes('Users & Access'));
    const orgGroup = groups.find((item) => item.text().includes('Organizations'));
    const expandedOf = (item: (typeof groups)[number] | undefined) =>
      item?.attributes('aria-expanded') ??
      item?.find('[aria-expanded]').attributes('aria-expanded');
    expect(expandedOf(usersGroup)).toBe('true');
    expect(expandedOf(orgGroup)).toBe('false');
  });
});
