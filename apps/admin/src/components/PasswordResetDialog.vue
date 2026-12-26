<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuasar } from 'quasar';
import { apiRequest } from '../api/client';

const props = defineProps<{
  modelValue: boolean;
  userId: string;
  userLabel: string;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: boolean];
}>();

const { t } = useI18n();
const $q = useQuasar();
const mode = ref<'generate' | 'set'>('generate');
const password = ref('');
const confirm = ref('');
const reason = ref('');
const pending = ref(false);
const error = ref('');
const temporaryPassword = ref('');

const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
});

watch(
  () => props.modelValue,
  (value) => {
    if (value) {
      mode.value = 'generate';
      password.value = '';
      confirm.value = '';
      reason.value = '';
      error.value = '';
      temporaryPassword.value = '';
    }
  },
);

async function submit(): Promise<void> {
  error.value = '';
  if (mode.value === 'set') {
    if (password.value.length < 10) {
      error.value = t('passwordTooShort');
      return;
    }
    if (password.value !== confirm.value) {
      error.value = t('passwordMismatch');
      return;
    }
  }
  pending.value = true;
  try {
    const result = await apiRequest<{ temporaryPassword?: string }>(
      `/api/v1/admin/resources/users/${props.userId}/actions/reset-password`,
      {
        method: 'POST',
        body: {
          reason: reason.value || 'Admin password reset',
          ...(mode.value === 'set' ? { payload: { password: password.value } } : {}),
        },
      },
    );
    temporaryPassword.value = result.temporaryPassword ?? '';
    $q.notify({ type: 'positive', message: t('passwordResetDone') });
    if (!temporaryPassword.value) {
      open.value = false;
    }
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : t('error');
  } finally {
    pending.value = false;
  }
}

async function copyTemporary(): Promise<void> {
  await navigator.clipboard.writeText(temporaryPassword.value);
  $q.notify({ type: 'positive', message: t('copied') });
}
</script>

<template>
  <q-dialog v-model="open">
    <q-card style="min-width: min(460px, 92vw)">
      <q-card-section>
        <div class="text-h6">{{ t('resetPassword') }}</div>
        <div class="text-caption text-grey-7">{{ userLabel }}</div>
      </q-card-section>
      <q-card-section v-if="temporaryPassword" class="q-gutter-sm">
        <q-banner class="bg-warning text-dark">{{ t('temporaryPasswordOnce') }}</q-banner>
        <q-input :model-value="temporaryPassword" outlined readonly :label="t('temporaryPassword')">
          <template #append>
            <q-btn flat round icon="content_copy" @click="copyTemporary" />
          </template>
        </q-input>
      </q-card-section>
      <q-card-section v-else class="q-gutter-md">
        <q-option-group
          v-model="mode"
          :options="[
            { label: t('generateTemporaryPassword'), value: 'generate' },
            { label: t('setNewPassword'), value: 'set' },
          ]"
        />
        <q-input
          v-if="mode === 'set'"
          v-model="password"
          outlined
          type="password"
          :label="t('newPassword')"
          autocomplete="new-password"
        />
        <q-input
          v-if="mode === 'set'"
          v-model="confirm"
          outlined
          type="password"
          :label="t('confirmPassword')"
          autocomplete="new-password"
        />
        <q-input v-model="reason" outlined :label="t('reason')" />
        <q-banner v-if="error" class="bg-negative text-white">{{ error }}</q-banner>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn flat :label="temporaryPassword ? t('close') : t('cancel')" @click="open = false" />
        <q-btn
          v-if="!temporaryPassword"
          color="primary"
          :loading="pending"
          :label="t('resetPassword')"
          @click="submit"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>
