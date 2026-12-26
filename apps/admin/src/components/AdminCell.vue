<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useQuasar } from 'quasar';
import { useRouter } from 'vue-router';
import { useUiStore } from '../stores/ui';
import {
  displayValue,
  formatDateTime,
  formatMoney,
  relationFromRecord,
  shortenId,
} from '../utils/format';

const props = defineProps<{
  record: Record<string, unknown>;
  field: string;
  kind?: string | undefined;
}>();

const ui = useUiStore();
const router = useRouter();
const { t, te } = useI18n();
const $q = useQuasar();

const value = computed(() => props.record[props.field]);
const relation = computed(() => relationFromRecord(props.record, props.field));
const kind = computed(() => {
  if (relation.value) {
    return 'relation';
  }
  return props.kind ?? inferKind(props.field, value.value);
});

function inferKind(field: string, current: unknown): string {
  if (field === 'id' || field.endsWith('Id')) {
    return 'id';
  }
  if (field.endsWith('MinorUnits')) {
    return 'money';
  }
  if (typeof current === 'boolean') {
    return 'boolean';
  }
  if (typeof current === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(current)) {
    return 'datetime';
  }
  if (current && typeof current === 'object') {
    return 'json';
  }
  return 'text';
}

function enumLabel(current: unknown): string {
  const raw = String(current ?? '');
  if (te(`enums.${raw}`)) {
    return t(`enums.${raw}`);
  }
  return raw
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function enumColor(current: unknown): string {
  const raw = String(current ?? '').toUpperCase();
  if (
    ['ACTIVE', 'PUBLISHED', 'SUCCEEDED', 'VERIFIED', 'RESOLVED', 'APPROVED', 'FINALIZED'].includes(
      raw,
    )
  ) {
    return 'positive';
  }
  if (['PENDING', 'DRAFT', 'OPEN', 'TRIALING', 'PAST_DUE', 'IN_REVIEW'].includes(raw)) {
    return 'warning';
  }
  if (
    ['SUSPENDED', 'FAILED', 'REJECTED', 'CANCELED', 'CANCELLED', 'HIDDEN', 'REVOKED'].includes(raw)
  ) {
    return 'negative';
  }
  return 'primary';
}

function initials(label: string): string {
  return label
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

async function copyId(): Promise<void> {
  if (typeof value.value === 'string') {
    await navigator.clipboard.writeText(value.value);
    $q.notify({ type: 'positive', message: t('copied') });
  }
}

function openRelation(): void {
  if (!relation.value) {
    return;
  }
  void router.push(`/resources/${relation.value.resource}/${relation.value.id}`);
}

const mapHref = computed(() => {
  const lat = props.record.latitude;
  const lng = props.record.longitude;
  if (typeof lat === 'number' && typeof lng === 'number') {
    return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=14/${lat}/${lng}`;
  }
  return undefined;
});
</script>

<template>
  <span v-if="value === null || value === undefined" class="text-grey-6">—</span>
  <span v-else-if="relation?.missing" class="text-grey-7">
    {{ t('missingTarget') }} · {{ shortenId(relation.id) }}
  </span>
  <q-btn
    v-else-if="kind === 'relation' && relation"
    flat
    dense
    no-caps
    class="relation-chip"
    @click.stop="openRelation"
  >
    <q-avatar v-if="relation.resource === 'users'" size="24px" color="primary" text-color="white">
      {{ initials(relation.label) }}
    </q-avatar>
    <span class="relation-text">
      <span class="text-weight-medium">{{ relation.label }}</span>
      <span v-if="relation.subtitle" class="text-caption text-grey-7">{{ relation.subtitle }}</span>
      <q-badge v-if="relation.verified" color="positive">{{ t('verified') }}</q-badge>
    </span>
  </q-btn>
  <span v-else-if="kind === 'id'" class="row items-center no-wrap">
    <code>{{ shortenId(value) }}</code>
    <q-btn flat dense round icon="content_copy" size="sm" @click.stop="copyId">
      <q-tooltip>{{ t('copy') }}</q-tooltip>
    </q-btn>
  </span>
  <span v-else-if="kind === 'money'">{{ formatMoney(value, record.currency, ui.locale) }}</span>
  <span v-else-if="kind === 'datetime'">{{ formatDateTime(value, ui.locale, ui.jalali) }}</span>
  <q-icon
    v-else-if="kind === 'boolean'"
    :name="value ? 'check_circle' : 'cancel'"
    :color="value ? 'positive' : 'grey-6'"
  />
  <q-chip v-else-if="kind === 'enum'" dense :color="enumColor(value)" text-color="white">
    {{ enumLabel(value) }}
  </q-chip>
  <a v-else-if="kind === 'coordinates' && mapHref" :href="mapHref" target="_blank" rel="noreferrer">
    {{ Number(record.latitude).toFixed(4) }}, {{ Number(record.longitude).toFixed(4) }}
  </a>
  <span v-else-if="kind === 'json'" class="text-caption text-grey-7">{{ t('jsonHidden') }}</span>
  <span v-else-if="kind === 'longtext' || String(value).length > 80">
    {{ String(value).slice(0, 80) }}…
    <q-tooltip>{{ String(value) }}</q-tooltip>
  </span>
  <span v-else>{{ displayValue(value, ui.locale, ui.jalali) }}</span>
</template>

<style scoped>
.relation-chip {
  justify-content: flex-start;
}
.relation-text {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-inline-start: 6px;
}
</style>
