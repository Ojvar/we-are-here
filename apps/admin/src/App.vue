<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { logout } from './api/client';
import { getSession } from './auth/session';

const route = useRoute();
const router = useRouter();
const isPublic = computed(() => Boolean(route.meta.public));
const admin = computed(() => getSession().admin);
const user = computed(() => getSession().user);

async function signOut(): Promise<void> {
  await logout();
  await router.replace({ name: 'login' });
}
</script>

<template>
  <router-view v-if="isPublic" />
  <div v-else class="layout">
    <aside>
      <p class="eyebrow">WeAreHere</p>
      <h1>Admin</h1>
      <p class="meta">{{ user?.profile.displayName ?? 'Operator' }}</p>
      <nav>
        <router-link to="/">Dashboard</router-link>
        <router-link v-if="admin?.platformAdmin" to="/users">Users</router-link>
        <router-link to="/organizations">Organizations</router-link>
        <router-link to="/tours">Tours</router-link>
        <router-link to="/subscriptions">Subscriptions</router-link>
        <router-link to="/complaints">Moderation</router-link>
        <router-link to="/audit">Audit log</router-link>
      </nav>
      <button type="button" class="ghost" @click="signOut">Sign out</button>
    </aside>
    <main>
      <router-view />
    </main>
  </div>
</template>
