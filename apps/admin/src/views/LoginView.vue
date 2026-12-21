<script setup lang="ts">
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ApiError, apiRequest, login } from '../api/client';
import type { AdminMe, UserMe } from '../api/types';
import { setIdentity } from '../auth/session';

const email = ref('');
const password = ref('');
const error = ref('');
const pending = ref(false);
const router = useRouter();
const route = useRoute();

async function submit(): Promise<void> {
  pending.value = true;
  error.value = '';
  try {
    await login(email.value.trim(), password.value);
    const user = await apiRequest<UserMe>('/api/v1/users/me');
    const admin = await apiRequest<AdminMe>('/api/v1/admin/me');
    setIdentity(user, admin);
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/';
    await router.replace(redirect);
  } catch (caught) {
    error.value = caught instanceof ApiError ? caught.message : 'Unable to sign in';
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <main class="login">
    <form class="card" @submit.prevent="submit">
      <p class="eyebrow">WeAreHere</p>
      <h1>Admin sign in</h1>
      <label>
        Email
        <input v-model="email" type="email" autocomplete="username" required />
      </label>
      <label>
        Password
        <input v-model="password" type="password" autocomplete="current-password" required />
      </label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="pending">{{ pending ? 'Signing in…' : 'Sign in' }}</button>
    </form>
  </main>
</template>
