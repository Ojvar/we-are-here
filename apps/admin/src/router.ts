import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { apiRequest } from './api/client';
import type { AdminMe, UserMe } from './api/types';
import { getSession, isAuthenticated, setIdentity } from './auth/session';
import { useCatalogStore } from './stores/catalog';
import ChangePasswordView from './views/ChangePasswordView.vue';
import DashboardView from './views/DashboardView.vue';
import LoginView from './views/LoginView.vue';
import ResourceDetailView from './views/ResourceDetailView.vue';
import ResourceFormView from './views/ResourceFormView.vue';
import ResourceListView from './views/ResourceListView.vue';
import SettingsView from './views/SettingsView.vue';

const routes: RouteRecordRaw[] = [
  { path: '/login', name: 'login', component: LoginView, meta: { public: true } },
  { path: '/change-password', name: 'change-password', component: ChangePasswordView },
  { path: '/', name: 'dashboard', component: DashboardView },
  { path: '/settings', name: 'settings', component: SettingsView },
  { path: '/resources/:resource', name: 'resource-list', component: ResourceListView },
  { path: '/resources/:resource/new', name: 'resource-create', component: ResourceFormView },
  { path: '/resources/:resource/:id', name: 'resource-detail', component: ResourceDetailView },
  { path: '/resources/:resource/:id/edit', name: 'resource-edit', component: ResourceFormView },
  { path: '/users', redirect: '/resources/users' },
  { path: '/organizations', redirect: '/resources/organizations' },
  { path: '/tours', redirect: '/resources/tours' },
  { path: '/subscriptions', redirect: '/resources/subscriptions' },
  { path: '/complaints', redirect: '/resources/complaints' },
  { path: '/audit', redirect: '/resources/audit-logs' },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
});

export async function ensureAdminSession(): Promise<boolean> {
  if (!isAuthenticated()) {
    return false;
  }
  if (getSession().admin && getSession().user) {
    return true;
  }
  const user = await apiRequest<UserMe>('/api/v1/users/me');
  const admin = await apiRequest<AdminMe>('/api/v1/admin/me');
  setIdentity(user, admin);
  return true;
}

router.beforeEach(async (to) => {
  if (to.meta.public) {
    return true;
  }
  try {
    const ready = await ensureAdminSession();
    if (!ready) {
      return { name: 'login', query: { redirect: to.fullPath } };
    }
    if (getSession().user?.mustChangePassword && to.name !== 'change-password') {
      return { name: 'change-password' };
    }
    if (!getSession().user?.mustChangePassword && to.name === 'change-password') {
      return { name: 'dashboard' };
    }
    const catalog = useCatalogStore();
    if (!catalog.loaded && !getSession().user?.mustChangePassword) {
      await catalog.load();
    }
  } catch {
    return { name: 'login', query: { redirect: to.fullPath } };
  }
  return true;
});
