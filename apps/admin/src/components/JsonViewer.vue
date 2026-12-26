<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

const props = defineProps<{
  value: unknown;
}>();

const { t } = useI18n();
const open = ref(false);
const pretty = computed(() => {
  try {
    return JSON.stringify(props.value, null, 2);
  } catch {
    return String(props.value);
  }
});
</script>

<template>
  <div>
    <q-btn flat dense :label="open ? t('hideJson') : t('showJson')" @click="open = !open" />
    <pre v-if="open" class="json-viewer">{{ pretty }}</pre>
  </div>
</template>

<style scoped>
.json-viewer {
  margin: 8px 0 0;
  padding: 12px;
  border-radius: 8px;
  background: #0f172a;
  color: #e2e8f0;
  overflow: auto;
  max-height: 320px;
  font-size: 12px;
}
</style>
