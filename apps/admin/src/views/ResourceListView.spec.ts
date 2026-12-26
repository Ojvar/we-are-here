import { mount, flushPromises } from '@vue/test-utils';
import { Quasar } from 'quasar';
import { createPinia } from 'pinia';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import { i18n } from '../i18n';
import { useCatalogStore } from '../stores/catalog';
import ResourceListView from './ResourceListView.vue';

describe('ResourceListView', () => {
  it('renders a server-driven users table', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            items: [{ id: 'user-1', email: 'ada@example.com', status: 'ACTIVE' }],
            total: 1,
            page: 1,
            pageSize: 20,
          }),
      }),
    );

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/resources/:resource', component: ResourceListView }],
    });
    await router.push('/resources/users');
    await router.isReady();

    const pinia = createPinia();
    const wrapper = mount(ResourceListView, {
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
        listFields: ['email', 'status'],
        defaultColumns: ['email', 'status'],
        fields: [
          { key: 'email', kind: 'text', defaultVisible: true },
          { key: 'status', kind: 'enum', defaultVisible: true },
        ],
        sortable: ['createdAt'],
        filters: [{ field: 'status', type: 'enum', enumValues: ['ACTIVE'] }],
        createFields: ['email'],
        updateFields: ['email'],
        actions: [{ key: 'suspend', label: 'suspend', bulk: true }],
        related: [],
      },
    ];
    catalog.loaded = true;
    await flushPromises();
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain('Users');
  });
});
