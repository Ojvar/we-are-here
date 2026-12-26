<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuasar } from 'quasar';
import { useRoute, useRouter } from 'vue-router';
import { apiRequest } from '../api/client';
import AdminCell from '../components/AdminCell.vue';
import JsonViewer from '../components/JsonViewer.vue';
import PasswordResetDialog from '../components/PasswordResetDialog.vue';
import { useCatalogStore } from '../stores/catalog';
import { looksLikeJson } from '../utils/format';

interface DetailResponse {
  record: Record<string, unknown>;
  related: Record<string, Array<Record<string, unknown>>>;
  actions: Array<{ key: string; label: string }>;
}

const route = useRoute();
const router = useRouter();
const catalog = useCatalogStore();
const { t, te } = useI18n();
const $q = useQuasar();

const resourceKey = computed(() => String(route.params.resource ?? ''));
const recordId = computed(() => String(route.params.id ?? ''));
const resource = computed(() => catalog.byKey(resourceKey.value));
const detail = ref<DetailResponse | null>(null);
const error = ref('');
const loading = ref(true);
const tab = ref('details');
const resetOpen = ref(false);
const canResetPassword = computed(
  () =>
    resourceKey.value === 'users' &&
    Boolean(resource.value?.actions.some((action) => action.key === 'reset-password')),
);

const title = computed(() => {
  const label = detail.value?.record.displayLabel;
  if (typeof label === 'string' && label.length > 0) {
    return label;
  }
  const key = `resources.${resourceKey.value}`;
  return te(key) ? t(key) : (resource.value?.label ?? resourceKey.value);
});

const detailFields = computed(() => {
  const record = detail.value?.record ?? {};
  return Object.keys(record).filter(
    (key) => key !== 'relations' && key !== 'displayLabel' && key !== 'displaySubtitle',
  );
});

function fieldLabel(field: string): string {
  return te(`fields.${field}`) ? t(`fields.${field}`) : field;
}

function isFreeformJson(field: string, value: unknown): boolean {
  if (field === 'roles' || field === 'features') {
    return false;
  }
  return looksLikeJson(value) || fieldKind(resourceKey.value, field) === 'json';
}

function featureValue(feature: Record<string, unknown>): string {
  if (feature.valueType === 'BOOLEAN') {
    return feature.booleanValue ? t('yes') : t('no');
  }
  if (feature.integerValue !== null && feature.integerValue !== undefined) {
    return String(feature.integerValue);
  }
  if (typeof feature.stringValue === 'string') {
    return feature.stringValue;
  }
  return '—';
}

function fieldKind(resourceName: string, field: string): string | undefined {
  return catalog.byKey(resourceName)?.fields.find((entry) => entry.key === field)?.kind;
}

function relatedColumns(relatedKey: string): string[] {
  const related = resource.value?.related.find((entry) => entry.key === relatedKey);
  const relatedResource = related ? catalog.byKey(related.resource) : undefined;
  const defaults = relatedResource?.defaultColumns ?? relatedResource?.listFields ?? [];
  return defaults.filter((field) => field !== related?.foreignKey);
}

function relatedLabel(key: string): string {
  const related = resource.value?.related.find((entry) => entry.key === key);
  if (related && te(`resources.${related.resource}`)) {
    return t(`resources.${related.resource}`);
  }
  return key;
}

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
  if (action === 'reset-password') {
    resetOpen.value = true;
    return;
  }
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
        :label="action.key === 'reset-password' ? t('resetPassword') : action.label"
        @click="runAction(action.key)"
      />
    </div>
    <PasswordResetDialog
      v-if="canResetPassword"
      v-model="resetOpen"
      :user-id="recordId"
      :user-label="title"
    />
    <q-inner-loading :showing="loading" />
    <q-banner v-if="error" class="bg-negative text-white">{{ error }}</q-banner>
    <template v-else-if="detail">
      <q-tabs v-model="tab" dense align="left">
        <q-tab name="details" :label="t('details')" />
        <q-tab
          v-for="related in resource?.related ?? []"
          :key="related.key"
          :name="related.key"
          :label="relatedLabel(related.key)"
        />
      </q-tabs>
      <q-separator />
      <q-tab-panels v-model="tab" animated>
        <q-tab-panel name="details">
          <q-markup-table flat bordered>
            <tbody>
              <tr v-for="field in detailFields" :key="field">
                <td class="text-weight-medium">{{ fieldLabel(field) }}</td>
                <td>
                  <div
                    v-if="field === 'roles' && Array.isArray(detail.record[field])"
                    class="row q-gutter-xs"
                  >
                    <q-chip
                      v-for="role in detail.record[field]"
                      :key="String(role)"
                      dense
                      color="primary"
                      text-color="white"
                    >
                      {{ te(`enums.${String(role)}`) ? t(`enums.${String(role)}`) : String(role) }}
                    </q-chip>
                  </div>
                  <q-markup-table
                    v-else-if="field === 'features' && Array.isArray(detail.record[field])"
                    flat
                    bordered
                    dense
                  >
                    <thead>
                      <tr>
                        <th>{{ t('fields.featureKey') }}</th>
                        <th>{{ t('fields.valueType') }}</th>
                        <th>{{ t('fields.value') }}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr
                        v-for="feature in detail.record[field] as Array<Record<string, unknown>>"
                        :key="String(feature.id ?? feature.featureKey)"
                      >
                        <td>{{ feature.featureKey }}</td>
                        <td>{{ feature.valueType }}</td>
                        <td>{{ featureValue(feature) }}</td>
                      </tr>
                    </tbody>
                  </q-markup-table>
                  <JsonViewer
                    v-else-if="isFreeformJson(field, detail.record[field])"
                    :value="detail.record[field]"
                  />
                  <AdminCell
                    v-else
                    :record="detail.record"
                    :field="field"
                    :kind="fieldKind(resourceKey, field)"
                  />
                </td>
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
                <th v-for="field in relatedColumns(related.key)" :key="field">
                  {{ fieldLabel(field) }}
                </th>
                <th>{{ t('actions') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, index) in detail.related[related.key]" :key="index">
                <td v-for="field in relatedColumns(related.key)" :key="field">
                  <AdminCell
                    :record="row"
                    :field="field"
                    :kind="fieldKind(related.resource, field)"
                  />
                </td>
                <td>
                  <q-btn
                    flat
                    dense
                    :label="t('view')"
                    @click="
                      router.push(
                        `/resources/${related.resource}/${String(row.id ?? row.userId ?? '')}`,
                      )
                    "
                  />
                </td>
              </tr>
            </tbody>
          </q-markup-table>
        </q-tab-panel>
      </q-tab-panels>
    </template>
  </div>
</template>
