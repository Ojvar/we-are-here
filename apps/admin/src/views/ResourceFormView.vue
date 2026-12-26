<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuasar } from 'quasar';
import { useRoute, useRouter } from 'vue-router';
import { apiRequest } from '../api/client';
import RelationSelect from '../components/RelationSelect.vue';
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

function fieldMeta(field: string) {
  return resource.value?.fields.find((entry) => entry.key === field);
}

function fieldLabel(field: string): string {
  return te(`fields.${field}`) ? t(`fields.${field}`) : field;
}

onMounted(async () => {
  if (!catalog.loaded) {
    await catalog.load();
  }
  if (!isCreate.value && recordId.value) {
    const detail = await apiRequest<{ record: Record<string, unknown> }>(
      `/api/v1/admin/resources/${resourceKey.value}/${recordId.value}`,
    );
    for (const field of fields.value) {
      const value = detail.record[field];
      if (value && typeof value === 'object') {
        form[field] = JSON.stringify(value, null, 2);
      } else {
        form[field] = value === null || value === undefined ? '' : String(value);
      }
    }
  }
});

async function submit(): Promise<void> {
  pending.value = true;
  error.value = '';
  const data: Record<string, unknown> = {};
  try {
    for (const field of fields.value) {
      if (form[field] === undefined || form[field] === '') {
        continue;
      }
      if (fieldMeta(field)?.kind === 'json') {
        data[field] = JSON.parse(form[field] ?? 'null');
      } else if (fieldMeta(field)?.kind === 'boolean') {
        data[field] = form[field] === 'true';
      } else {
        data[field] = form[field];
      }
    }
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
      <template v-for="field in fields" :key="field">
        <RelationSelect
          v-if="fieldMeta(field)?.kind === 'relation' && fieldMeta(field)?.relationResource"
          :model-value="form[field] ?? ''"
          :resource="fieldMeta(field)?.relationResource ?? ''"
          :label="fieldLabel(field)"
          @update:model-value="form[field] = $event"
        />
        <q-input
          v-else-if="fieldMeta(field)?.kind === 'json'"
          :model-value="form[field] ?? ''"
          outlined
          type="textarea"
          autogrow
          :label="fieldLabel(field)"
          :rules="[
            (value: string) => {
              if (!value) return true;
              try {
                JSON.parse(value);
                return true;
              } catch {
                return t('invalidJson');
              }
            },
          ]"
          @update:model-value="form[field] = String($event ?? '')"
        />
        <q-toggle
          v-else-if="fieldMeta(field)?.kind === 'boolean'"
          :model-value="form[field] === 'true'"
          :label="fieldLabel(field)"
          @update:model-value="form[field] = $event ? 'true' : 'false'"
        />
        <q-input
          v-else
          :model-value="form[field] ?? ''"
          outlined
          :label="fieldLabel(field)"
          :type="field === 'password' ? 'password' : 'text'"
          :rules="
            field === 'password' || field === 'name' || field === 'email'
              ? [(value: string) => Boolean(value) || t('error')]
              : []
          "
          @update:model-value="form[field] = String($event ?? '')"
        />
      </template>
      <div class="row q-gutter-sm">
        <q-btn type="submit" color="primary" :loading="pending" :label="t('save')" />
        <q-btn flat :label="t('cancel')" @click="router.back()" />
      </div>
    </q-form>
  </div>
</template>
