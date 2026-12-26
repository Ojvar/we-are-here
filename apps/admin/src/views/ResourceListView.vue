<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuasar, type QTableColumn } from 'quasar';
import { useRoute, useRouter } from 'vue-router';
import { apiDownload, apiRequest } from '../api/client';
import type { PageResult } from '../api/types';
import AdminCell from '../components/AdminCell.vue';
import PasswordResetDialog from '../components/PasswordResetDialog.vue';
import { useCatalogStore, type ResourceCatalogItem } from '../stores/catalog';

const route = useRoute();
const router = useRouter();
const catalog = useCatalogStore();
const { t, te } = useI18n();
const $q = useQuasar();

const resourceKey = computed(() => String(route.params.resource ?? ''));
const resource = computed(() => catalog.byKey(resourceKey.value));
const rows = ref<Array<Record<string, unknown>>>([]);
const total = ref(0);
const loading = ref(false);
const error = ref('');
const search = ref('');
const selected = ref<Array<Record<string, unknown>>>([]);
const visibleColumns = ref<string[]>([]);
const filterValues = ref<Record<string, string>>({});
const resetUserId = ref('');
const resetLabel = ref('');
const resetOpen = ref(false);
const canResetPassword = computed(
  () =>
    resourceKey.value === 'users' &&
    Boolean(resource.value?.actions.some((action) => action.key === 'reset-password')),
);

const pagination = ref({
  page: 1,
  rowsPerPage: 20,
  sortBy: 'createdAt',
  descending: true,
  rowsNumber: 0,
});

const title = computed(() => {
  const key = `resources.${resourceKey.value}`;
  return te(key) ? t(key) : (resource.value?.label ?? resourceKey.value);
});

function fieldLabel(field: string): string {
  return te(`fields.${field}`) ? t(`fields.${field}`) : field;
}

function fieldKind(field: string): string | undefined {
  return resource.value?.fields.find((entry) => entry.key === field)?.kind;
}

const columns = computed<QTableColumn[]>(() => {
  const fields = resource.value?.listFields ?? [];
  return [
    ...fields.map((field) => ({
      name: field,
      label: fieldLabel(field),
      field,
      align: 'left' as const,
      sortable: resource.value?.sortable.includes(field) ?? false,
    })),
    {
      name: 'rowActions',
      label: t('actions'),
      field: 'id',
      align: 'right' as const,
    },
  ];
});

function queryString(): string {
  const params = new URLSearchParams();
  params.set('page', String(pagination.value.page));
  params.set('pageSize', String(pagination.value.rowsPerPage));
  if (search.value) {
    params.set('search', search.value);
  }
  const sortField = pagination.value.sortBy || resource.value?.sortable[0] || 'createdAt';
  params.set('sort', `${sortField}:${pagination.value.descending ? 'desc' : 'asc'}`);
  const filters = Object.fromEntries(
    Object.entries(filterValues.value).filter(([, value]) => value !== ''),
  );
  if (Object.keys(filters).length > 0) {
    params.set('filters', JSON.stringify(filters));
  }
  return params.toString();
}

async function load(): Promise<void> {
  if (!resource.value) {
    return;
  }
  loading.value = true;
  error.value = '';
  try {
    const result = await apiRequest<PageResult<Record<string, unknown>>>(
      `/api/v1/admin/resources/${resourceKey.value}?${queryString()}`,
    );
    rows.value = result.items.map((item) => ({
      ...item,
      id: item.id ?? item.userId,
    }));
    total.value = result.total;
    pagination.value.rowsNumber = result.total;
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : t('error');
  } finally {
    loading.value = false;
  }
}

async function exportCsv(): Promise<void> {
  const blob = await apiDownload(
    `/api/v1/admin/resources/${resourceKey.value}/export?${queryString()}`,
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${resourceKey.value}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function recordId(row: Record<string, unknown>): string {
  return String(row.id ?? row.userId ?? '');
}

async function runBulk(action: string): Promise<void> {
  const ids = selected.value.map((row) => recordId(row)).filter(Boolean);
  if (ids.length === 0) {
    return;
  }
  await apiRequest(`/api/v1/admin/resources/${resourceKey.value}/bulk`, {
    method: 'POST',
    body: { ids, action, reason: 'Bulk admin action' },
  });
  selected.value = [];
  $q.notify({ type: 'positive', message: t('save') });
  await load();
}

function onRequest(request: {
  pagination: { page: number; rowsPerPage: number; sortBy: string; descending: boolean };
}): void {
  pagination.value = {
    ...pagination.value,
    ...request.pagination,
  };
  void load();
}

watch(
  resource,
  (value: ResourceCatalogItem | undefined) => {
    visibleColumns.value = [
      ...(value?.defaultColumns ?? value?.listFields.slice(0, 4) ?? []),
      'rowActions',
    ];
    pagination.value.sortBy = value?.sortable[0] ?? 'createdAt';
    pagination.value.page = 1;
    filterValues.value = {};
    selected.value = [];
    void load();
  },
  { immediate: true },
);

onMounted(() => {
  if (!catalog.loaded) {
    void catalog.load().then(() => load());
  }
});
</script>

<template>
  <div class="q-pa-md">
    <div class="row items-center q-mb-md q-gutter-sm">
      <div class="text-h5">{{ title }}</div>
      <q-space />
      <q-btn
        v-if="resource?.canCreate"
        color="primary"
        :label="t('create')"
        :to="`/resources/${resourceKey}/new`"
      />
      <q-btn v-if="resource?.canExport" outline :label="t('exportCsv')" @click="exportCsv" />
    </div>

    <div class="row q-col-gutter-sm q-mb-md">
      <div class="col-12 col-md-4">
        <q-input v-model="search" dense outlined :label="t('search')" @keyup.enter="load">
          <template #append>
            <q-btn flat round icon="search" @click="load" />
          </template>
        </q-input>
      </div>
      <div v-for="filter in resource?.filters ?? []" :key="filter.field" class="col-12 col-md-3">
        <q-select
          v-if="filter.type === 'enum'"
          v-model="filterValues[filter.field]"
          dense
          outlined
          clearable
          :label="fieldLabel(filter.field)"
          :options="
            (filter.enumValues ?? []).map((value) => ({
              label: te(`enums.${value}`) ? t(`enums.${value}`) : value,
              value,
            }))
          "
          emit-value
          map-options
          @update:model-value="load"
        />
        <q-input
          v-else
          v-model="filterValues[filter.field]"
          dense
          outlined
          :label="fieldLabel(filter.field)"
          @keyup.enter="load"
        />
      </div>
    </div>

    <div v-if="selected.length > 0" class="q-mb-md">
      <q-btn-dropdown color="secondary" :label="`${t('bulkActions')} (${selected.length})`">
        <q-list>
          <q-item
            v-for="action in resource?.actions.filter((entry) => entry.bulk) ?? []"
            :key="action.key"
            v-close-popup
            clickable
            @click="runBulk(action.key)"
          >
            <q-item-section>{{ action.label }}</q-item-section>
          </q-item>
        </q-list>
      </q-btn-dropdown>
    </div>

    <q-banner v-if="error" class="bg-negative text-white q-mb-md">
      {{ error }}
      <template #action>
        <q-btn flat :label="t('retry')" @click="load" />
      </template>
    </q-banner>

    <q-table
      v-model:selected="selected"
      v-model:pagination="pagination"
      class="resource-table"
      flat
      bordered
      row-key="id"
      selection="multiple"
      :rows="rows"
      :columns="columns"
      :visible-columns="visibleColumns"
      :loading="loading"
      :rows-per-page-options="[10, 20, 50]"
      :no-data-label="t('empty')"
      @request="onRequest"
    >
      <template #top-right>
        <q-select
          v-model="visibleColumns"
          multiple
          dense
          outlined
          options-dense
          emit-value
          map-options
          :label="t('columns')"
          :options="columns.map((column) => ({ label: column.label, value: column.name }))"
          style="min-width: 180px"
        />
      </template>
      <template #body-cell="props">
        <q-td :props="props">
          <template v-if="props.col.name === 'rowActions'">
            <q-btn
              flat
              dense
              :label="t('view')"
              @click="router.push(`/resources/${resourceKey}/${recordId(props.row)}`)"
            />
            <q-btn
              v-if="resource?.canUpdate"
              flat
              dense
              :label="t('edit')"
              @click="router.push(`/resources/${resourceKey}/${recordId(props.row)}/edit`)"
            />
            <q-btn
              v-if="canResetPassword"
              flat
              dense
              round
              icon="lock_reset"
              @click="
                resetUserId = recordId(props.row);
                resetLabel = String(
                  props.row.displayLabel ?? props.row.email ?? recordId(props.row),
                );
                resetOpen = true;
              "
            >
              <q-tooltip>{{ t('resetPassword') }}</q-tooltip>
            </q-btn>
          </template>
          <AdminCell
            v-else
            :record="props.row"
            :field="props.col.name"
            :kind="fieldKind(props.col.name)"
          />
        </q-td>
      </template>
    </q-table>
    <PasswordResetDialog
      v-if="canResetPassword"
      v-model="resetOpen"
      :user-id="resetUserId"
      :user-label="resetLabel"
    />
  </div>
</template>
