<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { ApiError, apiRequest, login } from '../api/client';
import type { AdminMe, UserMe } from '../api/types';
import { setIdentity } from '../auth/session';
import { useCatalogStore } from '../stores/catalog';

const email = ref('');
const password = ref('');
const error = ref('');
const pending = ref(false);
const router = useRouter();
const route = useRoute();
const catalog = useCatalogStore();
const { t } = useI18n();

async function submit(): Promise<void> {
  pending.value = true;
  error.value = '';
  try {
    await login(email.value.trim(), password.value);
    const user = await apiRequest<UserMe>('/api/v1/users/me');
    const admin = await apiRequest<AdminMe>('/api/v1/admin/me');
    setIdentity(user, admin);
    if (user.mustChangePassword) {
      await router.replace({ name: 'change-password' });
      return;
    }
    await catalog.load();
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/';
    await router.replace(redirect);
  } catch (caught) {
    error.value = caught instanceof ApiError ? caught.message : t('error');
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <q-layout>
    <q-page-container>
      <q-page class="flex flex-center bg-grey-2">
        <q-card class="login-card q-pa-lg" flat bordered>
          <div class="text-overline">{{ t('appName') }}</div>
          <h1 class="text-h5 q-mt-none">{{ t('signIn') }}</h1>
          <q-form class="q-gutter-md" @submit.prevent="submit">
            <q-input v-model="email" type="email" :label="t('email')" autocomplete="username" />
            <q-input
              v-model="password"
              type="password"
              :label="t('password')"
              autocomplete="current-password"
            />
            <q-banner v-if="error" class="bg-negative text-white" rounded>{{ error }}</q-banner>
            <q-btn
              type="submit"
              color="primary"
              class="full-width"
              :loading="pending"
              :label="pending ? t('signingIn') : t('signInAction')"
            />
          </q-form>
        </q-card>
      </q-page>
    </q-page-container>
  </q-layout>
</template>
