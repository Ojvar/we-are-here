<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuasar } from 'quasar';
import { useRoute, useRouter } from 'vue-router';
import { apiRequest } from '../api/client';
import { useCatalogStore } from '../stores/catalog';

const route = useRoute();
const router = useRouter();
const catalog = useCatalogStore();
const { t, te } = useI18n();
const $q = useQuasar();

const resourceKey = computed(() => String(route.params.resource ?? ''));
const recordId = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''));
const isCreate = computed(() => route.name === 'resource-create');
const resource = computed(() => catalog.byKey(resourceKey.value));
const fields = computed(() =>
  isCreate.value ? (resource.value?.createFields ?? []) : (resource.value?.updateFields ?? []),
);
const form = reactive<Record<string, string>>({});
const error = ref('');
const pending = ref(false);

const title = computed(() => {
  const key = `resources.${resourceKey.value}`;
  const label = te(key) ? t(key) : (resource.value?.label ?? resourceKey.value);
  return `${isCreate.value ? t('create') : t('edit')} ${label}`;
});

onMounted(async () => {
  if (!isCreate.value && recordId.value) {
    const detail = await apiRequest<{ record: Record<string, unknown> }>(
      `/api/v1/admin/resources/${resourceKey.value}/${recordId.value}`,
    );
    for (const field of fields.value) {
      const value = detail.record[field];
      form[field] = value === null || value === undefined ? '' : String(value);
    }
  }
});

async function submit(): Promise<void> {
  pending.value = true;
  error.value = '';
  const data: Record<string, unknown> = {};
  for (const field of fields.value) {
    if (form[field] !== undefined && form[field] !== '') {
      data[field] = form[field];
    }
  }
  try {
    if (isCreate.value) {
      const created = await apiRequest<Record<string, unknown>>(
        `/api/v1/admin/resources/${resourceKey.value}`,
        { method: 'POST', body: { data } },
      );
      $q.notify({ type: 'positive', message: t('save') });
      const id = String(created.id ?? created.userId ?? '');
      await router.replace(
        id ? `/resources/${resourceKey.value}/${id}` : `/resources/${resourceKey.value}`,
      );
      return;
    }
    await apiRequest(`/api/v1/admin/resources/${resourceKey.value}/${recordId.value}`, {
      method: 'PATCH',
      body: { data },
    });
    $q.notify({ type: 'positive', message: t('save') });
    await router.replace(`/resources/${resourceKey.value}/${recordId.value}`);
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : t('error');
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <div class="q-pa-md">
    <div class="text-h5 q-mb-md">{{ title }}</div>
    <q-banner v-if="error" class="bg-negative text-white q-mb-md">{{ error }}</q-banner>
    <q-form class="q-gutter-md" style="max-width: 640px" @submit.prevent="submit">
      <q-input
        v-for="field in fields"
        :key="field"
        v-model="form[field]"
        outlined
        :label="field"
        :type="field === 'password' ? 'password' : 'text'"
        :rules="
          field === 'password' || field === 'name' || field === 'email'
            ? [(value: string) => Boolean(value) || t('error')]
            : []
        "
      />
      <div class="row q-gutter-sm">
        <q-btn type="submit" color="primary" :loading="pending" :label="t('save')" />
        <q-btn flat :label="t('cancel')" @click="router.back()" />
      </div>
    </q-form>
  </div>
</template>
