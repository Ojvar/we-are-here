<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { getSession } from '../auth/session';
import { useCatalogStore } from '../stores/catalog';

const route = useRoute();
const catalog = useCatalogStore();
const { t, te } = useI18n();
const user = computed(() => getSession().user);
const expanded = ref<Record<string, boolean>>({});

const groupOrder = [
  'users-access',
  'organizations',
  'catalog',
  'bookings-groups',
  'finance',
  'live-ops',
  'communication',
  'content-moderation',
  'system',
];

const groupIcons: Record<string, string> = {
  'users-access': 'group',
  organizations: 'apartment',
  catalog: 'map',
  'bookings-groups': 'event',
  finance: 'account_balance',
  'live-ops': 'my_location',
  communication: 'forum',
  'content-moderation': 'shield',
  system: 'history',
};

const activeResource = computed(() =>
  typeof route.params.resource === 'string' ? route.params.resource : '',
);

const activeGroup = computed(() => catalog.byKey(activeResource.value)?.group ?? '');

function resourceLabel(key: string, fallback: string): string {
  const path = `resources.${key}`;
  return te(path) ? t(path) : fallback;
}

function groupLabel(group: string): string {
  const path = `groups.${group}`;
  return te(path) ? t(path) : group;
}

function isExpanded(group: string): boolean {
  return expanded.value[group] ?? group === activeGroup.value;
}

function setExpanded(group: string, value: boolean): void {
  expanded.value = { ...expanded.value, [group]: value };
}

watch(
  activeGroup,
  (group) => {
    if (group) {
      expanded.value = { ...expanded.value, [group]: true };
    }
  },
  { immediate: true },
);
</script>

<template>
  <q-list class="admin-nav" padding>
    <q-item class="admin-nav__identity">
      <q-item-section avatar>
        <q-avatar color="primary" text-color="white" size="36px">
          {{ (user?.profile.displayName ?? 'A').slice(0, 1).toUpperCase() }}
        </q-avatar>
      </q-item-section>
      <q-item-section>
        <q-item-label>{{ user?.profile.displayName ?? 'Operator' }}</q-item-label>
        <q-item-label caption>{{ user?.email ?? t('admin') }}</q-item-label>
      </q-item-section>
    </q-item>

    <q-item clickable to="/" exact active-class="admin-nav__item--active">
      <q-item-section avatar><q-icon name="dashboard" /></q-item-section>
      <q-item-section>{{ t('dashboard') }}</q-item-section>
    </q-item>

    <q-expansion-item
      v-for="group in groupOrder"
      v-show="(catalog.grouped.get(group) ?? []).length > 0"
      :key="group"
      :model-value="isExpanded(group)"
      :icon="groupIcons[group]"
      :label="groupLabel(group)"
      :header-class="group === activeGroup ? 'admin-nav__group--active' : 'admin-nav__group'"
      expand-separator
      @update:model-value="setExpanded(group, $event)"
    >
      <q-item
        v-for="item in catalog.grouped.get(group) ?? []"
        :key="item.key"
        clickable
        dense
        :to="`/resources/${item.key}`"
        :active="activeResource === item.key"
        active-class="admin-nav__item--active"
      >
        <q-item-section>{{ resourceLabel(item.key, item.label) }}</q-item-section>
      </q-item>
    </q-expansion-item>

    <q-item clickable to="/settings" active-class="admin-nav__item--active">
      <q-item-section avatar><q-icon name="settings" /></q-item-section>
      <q-item-section>{{ t('settings') }}</q-item-section>
    </q-item>
  </q-list>
</template>
