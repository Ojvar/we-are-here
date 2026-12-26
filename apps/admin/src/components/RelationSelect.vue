<script setup lang="ts">
import { ref, watch } from 'vue';
import { apiRequest } from '../api/client';
import type { PageResult } from '../api/types';

const props = defineProps<{
  modelValue: string;
  resource: string;
  label: string;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: string];
}>();

const options = ref<Array<{ label: string; value: string }>>([]);
const loading = ref(false);

async function search(term: string): Promise<void> {
  loading.value = true;
  try {
    const params = new URLSearchParams({ page: '1', pageSize: '20' });
    if (term) {
      params.set('search', term);
    }
    const result = await apiRequest<PageResult<Record<string, unknown>>>(
      `/api/v1/admin/resources/${props.resource}?${params.toString()}`,
    );
    options.value = result.items.map((item) => ({
      value: String(item.id ?? item.userId ?? ''),
      label: String(
        item.displayLabel ?? item.displayName ?? item.email ?? item.name ?? item.title ?? item.id,
      ),
    }));
  } finally {
    loading.value = false;
  }
}

function onFilter(value: string, update: (fn: () => void) => void): void {
  void search(value).then(() => update(() => undefined));
}

watch(
  () => props.modelValue,
  (value) => {
    if (value && !options.value.some((option) => option.value === value)) {
      options.value = [{ value, label: value }, ...options.value];
    }
  },
  { immediate: true },
);
</script>

<template>
  <q-select
    :model-value="modelValue"
    outlined
    use-input
    fill-input
    hide-selected
    emit-value
    map-options
    clearable
    :label="label"
    :options="options"
    :loading="loading"
    @filter="onFilter"
    @update:model-value="emit('update:modelValue', String($event ?? ''))"
    @focus="search('')"
  />
</template>
