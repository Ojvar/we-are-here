<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuasar } from 'quasar';
import { useRoute, useRouter } from 'vue-router';
import { apiRequest } from '../api/client';
import { useCatalogStore } from '../stores/catalog';
import { useUiStore } from '../stores/ui';
import { displayValue } from '../utils/format';

interface DetailResponse {
  record: Record<string, unknown>;
  related: Record<string, Array<Record<string, unknown>>>;
  actions: Array<{ key: string; label: string }>;
}

const route = useRoute();
const router = useRouter();
const catalog = useCatalogStore();
const ui = useUiStore();
const { t, te } = useI18n();
const $q = useQuasar();

const resourceKey = computed(() => String(route.params.resource ?? ''));
const recordId = computed(() => String(route.params.id ?? ''));
const resource = computed(() => catalog.byKey(resourceKey.value));
const detail = ref<DetailResponse | null>(null);
const error = ref('');
const loading = ref(true);
const tab = ref('details');

const title = computed(() => {
  const key = `resources.${resourceKey.value}`;
  return te(key) ? t(key) : (resource.value?.label ?? resourceKey.value);
});

async function load(): Promise<void> {
  loading.value = true;
  error.value = '';
  try {
    detail.value = await apiRequest<DetailResponse>(
      `/api/v1/admin/resources/${resourceKey.value}/${recordId.value}`,
    );
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : t('error');
  } finally {
    loading.value = false;
  }
}

function runAction(action: string): void {
  $q.dialog({
    title: t('confirmAction'),
    prompt: { model: '', type: 'text', label: t('reason') },
    cancel: true,
  }).onOk((reason: string) => {
    void apiRequest(
      `/api/v1/admin/resources/${resourceKey.value}/${recordId.value}/actions/${action}`,
      { method: 'POST', body: { reason: reason || 'Admin console action' } },
    )
      .then(async () => {
        $q.notify({ type: 'positive', message: t('save') });
        await load();
      })
      .catch((caught: unknown) => {
        $q.notify({
          type: 'negative',
          message: caught instanceof Error ? caught.message : t('error'),
        });
      });
  });
}

watch([resourceKey, recordId], () => {
  void load();
});

onMounted(() => {
  void load();
});
</script>

<template>
  <div class="q-pa-md">
    <div class="row items-center q-mb-md q-gutter-sm">
      <q-btn flat icon="arrow_back" @click="router.push(`/resources/${resourceKey}`)" />
      <div class="text-h5">{{ title }}</div>
      <q-space />
      <q-btn
        v-if="resource?.canUpdate"
        outline
        :label="t('edit')"
        :to="`/resources/${resourceKey}/${recordId}/edit`"
      />
      <q-btn
        v-for="action in resource?.actions ?? []"
        :key="action.key"
        color="primary"
        outline
        :label="action.label"
        @click="runAction(action.key)"
      />
    </div>
    <q-inner-loading :showing="loading" />
    <q-banner v-if="error" class="bg-negative text-white">{{ error }}</q-banner>
    <template v-else-if="detail">
      <q-tabs v-model="tab" dense align="left">
        <q-tab name="details" :label="t('details')" />
        <q-tab
          v-for="related in resource?.related ?? []"
          :key="related.key"
          :name="related.key"
          :label="related.key"
        />
      </q-tabs>
      <q-separator />
      <q-tab-panels v-model="tab" animated>
        <q-tab-panel name="details">
          <q-markup-table flat bordered>
            <tbody>
              <tr v-for="(value, key) in detail.record" :key="String(key)">
                <td class="text-weight-medium">{{ key }}</td>
                <td>{{ displayValue(value, ui.locale, ui.jalali) }}</td>
              </tr>
            </tbody>
          </q-markup-table>
        </q-tab-panel>
        <q-tab-panel
          v-for="related in resource?.related ?? []"
          :key="related.key"
          :name="related.key"
        >
          <div v-if="(detail.related[related.key] ?? []).length === 0">{{ t('empty') }}</div>
          <q-markup-table v-else flat bordered>
            <thead>
              <tr>
                <th
                  v-for="field in Object.keys(detail.related[related.key]?.[0] ?? {})"
                  :key="field"
                >
                  {{ field }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, index) in detail.related[related.key]" :key="index">
                <td v-for="field in Object.keys(row)" :key="field">
                  {{ displayValue(row[field], ui.locale, ui.jalali) }}
                </td>
              </tr>
            </tbody>
          </q-markup-table>
        </q-tab-panel>
      </q-tab-panels>
    </template>
  </div>
</template>
