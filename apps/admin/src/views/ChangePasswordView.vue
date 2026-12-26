<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { ApiError, apiRequest } from '../api/client';
import type { AdminMe, AuthTokens, UserMe } from '../api/types';
import { setIdentity, setTokens } from '../auth/session';
import { useCatalogStore } from '../stores/catalog';

const currentPassword = ref('');
const newPassword = ref('');
const confirm = ref('');
const error = ref('');
const pending = ref(false);
const router = useRouter();
const catalog = useCatalogStore();
const { t } = useI18n();

async function submit(): Promise<void> {
  error.value = '';
  if (newPassword.value.length < 10) {
    error.value = t('passwordTooShort');
    return;
  }
  if (newPassword.value !== confirm.value) {
    error.value = t('passwordMismatch');
    return;
  }
  pending.value = true;
  try {
    const tokens = await apiRequest<AuthTokens>('/api/v1/auth/change-password', {
      method: 'POST',
      body: { currentPassword: currentPassword.value, newPassword: newPassword.value },
    });
    setTokens(tokens);
    const user = await apiRequest<UserMe>('/api/v1/users/me');
    const admin = await apiRequest<AdminMe>('/api/v1/admin/me');
    setIdentity(user, admin);
    await catalog.load();
    await router.replace('/');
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
          <h1 class="text-h5 q-mt-none">{{ t('changePassword') }}</h1>
          <p>{{ t('mustChangePassword') }}</p>
          <q-form class="q-gutter-md" @submit.prevent="submit">
            <q-input
              v-model="currentPassword"
              type="password"
              :label="t('currentPassword')"
              autocomplete="current-password"
            />
            <q-input
              v-model="newPassword"
              type="password"
              :label="t('newPassword')"
              autocomplete="new-password"
            />
            <q-input
              v-model="confirm"
              type="password"
              :label="t('confirmPassword')"
              autocomplete="new-password"
            />
            <q-banner v-if="error" class="bg-negative text-white" rounded>{{ error }}</q-banner>
            <q-btn
              type="submit"
              color="primary"
              class="full-width"
              :loading="pending"
              :label="t('save')"
            />
          </q-form>
        </q-card>
      </q-page>
    </q-page-container>
  </q-layout>
</template>
