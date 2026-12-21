import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { apiRequest } from './api/client';
import type { AdminMe, UserMe } from './api/types';
import { getSession, isAuthenticated, setIdentity } from './auth/session';
import AuditView from './views/AuditView.vue';
import ComplaintsView from './views/ComplaintsView.vue';
import DashboardView from './views/DashboardView.vue';
import LoginView from './views/LoginView.vue';
import OrganizationsView from './views/OrganizationsView.vue';
import SubscriptionsView from './views/SubscriptionsView.vue';
import ToursView from './views/ToursView.vue';
import UsersView from './views/UsersView.vue';

const routes: RouteRecordRaw[] = [
  { path: '/login', name: 'login', component: LoginView, meta: { public: true } },
  { path: '/', name: 'dashboard', component: DashboardView },
  { path: '/users', name: 'users', component: UsersView, meta: { platform: true } },
  { path: '/organizations', name: 'organizations', component: OrganizationsView },
  { path: '/tours', name: 'tours', component: ToursView },
  { path: '/subscriptions', name: 'subscriptions', component: SubscriptionsView },
  { path: '/complaints', name: 'complaints', component: ComplaintsView },
  { path: '/audit', name: 'audit', component: AuditView },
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
  } catch {
    return { name: 'login', query: { redirect: to.fullPath } };
  }

  if (to.meta.platform && !getSession().admin?.platformAdmin) {
    return { name: 'dashboard' };
  }
  return true;
});
