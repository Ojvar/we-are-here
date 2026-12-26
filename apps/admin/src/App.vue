<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { logout } from './api/client';
import { getSession } from './auth/session';
import { useCatalogStore } from './stores/catalog';
import { useUiStore } from './stores/ui';
import type { AppLocale } from './i18n/messages';

const route = useRoute();
const router = useRouter();
const catalog = useCatalogStore();
const ui = useUiStore();
const { t, te } = useI18n();
const drawer = ref(true);
const isPublic = computed(() => Boolean(route.meta.public));
const user = computed(() => getSession().user);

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

function resourceLabel(key: string, fallback: string): string {
  const path = `resources.${key}`;
  return te(path) ? t(path) : fallback;
}

function groupLabel(group: string): string {
  const path = `groups.${group}`;
  return te(path) ? t(path) : group;
}

async function signOut(): Promise<void> {
  await logout();
  catalog.reset();
  await router.replace({ name: 'login' });
}

onMounted(() => {
  ui.hydrate();
  if (!isPublic.value && getSession().accessToken && !catalog.loaded) {
    void catalog.load();
  }
});
</script>

<template>
  <router-view v-if="isPublic" />
  <q-layout v-else view="hHh lpR fFf">
    <q-header elevated>
      <q-toolbar>
        <q-btn flat dense round icon="menu" @click="drawer = !drawer" />
        <q-toolbar-title>{{ t('appName') }} {{ t('admin') }}</q-toolbar-title>
        <q-btn-dropdown flat :label="ui.locale.toUpperCase()">
          <q-list>
            <q-item
              v-for="locale in ['en', 'fa', 'ar'] as AppLocale[]"
              :key="locale"
              v-close-popup
              clickable
              @click="ui.setLocale(locale)"
            >
              <q-item-section>{{ locale }}</q-item-section>
            </q-item>
          </q-list>
        </q-btn-dropdown>
        <q-btn
          flat
          round
          :icon="ui.dark ? 'light_mode' : 'dark_mode'"
          @click="ui.setDark(!ui.dark)"
        />
        <q-btn flat :label="t('signOut')" @click="signOut" />
      </q-toolbar>
    </q-header>
    <q-drawer v-model="drawer" show-if-above bordered :side="ui.locale === 'en' ? 'left' : 'right'">
      <q-scroll-area class="fit">
        <q-list padding>
          <q-item-label header>{{ user?.profile.displayName ?? 'Operator' }}</q-item-label>
          <q-item clickable to="/" exact>
            <q-item-section avatar><q-icon name="dashboard" /></q-item-section>
            <q-item-section>{{ t('dashboard') }}</q-item-section>
          </q-item>
          <template v-for="group in groupOrder" :key="group">
            <q-expansion-item
              v-if="(catalog.grouped.get(group) ?? []).length > 0"
              :label="groupLabel(group)"
              default-opened
              dense
            >
              <q-item
                v-for="item in catalog.grouped.get(group) ?? []"
                :key="item.key"
                clickable
                :to="`/resources/${item.key}`"
              >
                <q-item-section>{{ resourceLabel(item.key, item.label) }}</q-item-section>
              </q-item>
            </q-expansion-item>
          </template>
          <q-item clickable to="/settings">
            <q-item-section avatar><q-icon name="settings" /></q-item-section>
            <q-item-section>{{ t('settings') }}</q-item-section>
          </q-item>
        </q-list>
      </q-scroll-area>
    </q-drawer>
    <q-page-container>
      <div class="q-px-md q-pt-md">
        <q-breadcrumbs>
          <q-breadcrumbs-el :label="t('dashboard')" to="/" />
          <q-breadcrumbs-el
            v-if="route.params.resource"
            :label="resourceLabel(String(route.params.resource), String(route.params.resource))"
            :to="`/resources/${String(route.params.resource)}`"
          />
          <q-breadcrumbs-el v-if="route.params.id" :label="String(route.params.id)" />
        </q-breadcrumbs>
      </div>
      <router-view />
    </q-page-container>
  </q-layout>
</template>
