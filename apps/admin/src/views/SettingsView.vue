<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useUiStore } from '../stores/ui';
import type { AppLocale } from '../i18n/messages';

const ui = useUiStore();
const { t } = useI18n();

const locales: Array<{ label: string; value: AppLocale }> = [
  { label: 'English', value: 'en' },
  { label: 'فارسی', value: 'fa' },
  { label: 'العربية', value: 'ar' },
];
</script>

<template>
  <div class="q-pa-md">
    <div class="text-h5 q-mb-md">{{ t('settings') }}</div>
    <q-card flat bordered class="q-pa-md" style="max-width: 480px">
      <q-select
        :model-value="ui.locale"
        :options="locales"
        emit-value
        map-options
        :label="t('language')"
        class="q-mb-md"
        @update:model-value="ui.setLocale"
      />
      <q-toggle
        :model-value="ui.dark"
        :label="ui.dark ? t('dark') : t('light')"
        class="q-mb-md"
        @update:model-value="ui.setDark"
      />
      <q-toggle :model-value="ui.jalali" :label="t('jalali')" @update:model-value="ui.setJalali" />
    </q-card>
  </div>
</template>
