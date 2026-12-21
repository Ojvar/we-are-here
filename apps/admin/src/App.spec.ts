import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import App from './App.vue';
import { setIdentity } from './auth/session';
import LoginView from './views/LoginView.vue';

const EmptyView = { template: '<p>Dashboard stub</p>' };

describe('Admin shell', () => {
  it('renders the login view on the public route', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/login', component: LoginView, meta: { public: true } }],
    });
    await router.push('/login');
    await router.isReady();

    const wrapper = mount(App, {
      global: { plugins: [router] },
    });

    expect(wrapper.get('h1').text()).toBe('Admin sign in');
  });

  it('shows the Users link after a platform admin identity is stored', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: EmptyView }],
    });
    await router.push('/');
    await router.isReady();

    const wrapper = mount(App, {
      global: { plugins: [router] },
    });
    expect(wrapper.text()).not.toContain('Users');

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
    expect(wrapper.text()).toContain('Users');
  });
});
