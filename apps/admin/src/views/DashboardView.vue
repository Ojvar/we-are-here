<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { apiRequest } from '../api/client';
import type { DashboardSummary } from '../api/types';
import { getSession } from '../auth/session';

const summary = ref<DashboardSummary | null>(null);
const error = ref('');
const loading = ref(true);
const { t } = useI18n();

onMounted(async () => {
  try {
    const admin = getSession().admin;
    if (admin?.platformAdmin || admin?.supportAgent) {
      summary.value = await apiRequest<DashboardSummary>('/api/v1/admin/dashboard');
      return;
    }
    const organizationId = admin?.organizations[0]?.id;
    if (!organizationId) {
      error.value = t('error');
      return;
    }
    summary.value = await apiRequest<DashboardSummary>(
      `/api/v1/admin/orgs/${organizationId}/dashboard`,
    );
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : t('error');
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <div class="q-pa-md">
    <div class="text-h5 q-mb-md">{{ t('operationalDashboard') }}</div>
    <q-inner-loading :showing="loading" />
    <q-banner v-if="error" class="bg-negative text-white q-mb-md">{{ error }}</q-banner>
    <div v-else-if="summary" class="row q-col-gutter-md">
      <div class="col-12 col-sm-6 col-md-3">
        <q-card flat bordered>
          <q-card-section>
            <div class="text-caption">{{ t('health') }}</div>
            <div class="text-h6">{{ summary.health.status }}</div>
          </q-card-section>
        </q-card>
      </div>
      <div class="col-12 col-sm-6 col-md-3">
        <q-card flat bordered>
          <q-card-section>
            <div class="text-caption">{{ t('activeUsers') }}</div>
            <div class="text-h6">{{ summary.counts.activeUsers }}</div>
          </q-card-section>
        </q-card>
      </div>
      <div class="col-12 col-sm-6 col-md-3">
        <q-card flat bordered>
          <q-card-section>
            <div class="text-caption">{{ t('organizations') }}</div>
            <div class="text-h6">{{ summary.counts.organizations }}</div>
          </q-card-section>
        </q-card>
      </div>
      <div class="col-12 col-sm-6 col-md-3">
        <q-card flat bordered>
          <q-card-section>
            <div class="text-caption">{{ t('publishedTours') }}</div>
            <div class="text-h6">{{ summary.counts.publishedTours }}</div>
          </q-card-section>
        </q-card>
      </div>
      <div class="col-12 col-sm-6 col-md-3">
        <q-card flat bordered>
          <q-card-section>
            <div class="text-caption">{{ t('openComplaints') }}</div>
            <div class="text-h6">{{ summary.counts.openComplaints }}</div>
          </q-card-section>
        </q-card>
      </div>
      <div class="col-12 col-sm-6 col-md-3">
        <q-card flat bordered>
          <q-card-section>
            <div class="text-caption">{{ t('pendingMemories') }}</div>
            <div class="text-h6">{{ summary.counts.pendingMemoryApprovals }}</div>
          </q-card-section>
        </q-card>
      </div>
      <div class="col-12 col-md-6">
        <q-card flat bordered>
          <q-card-section>
            <div class="text-caption">{{ t('succeededPayments') }}</div>
            <div v-if="summary.finance.succeededPaymentsMinorUnits.length === 0" class="text-h6">
              0
            </div>
            <div
              v-for="row in summary.finance.succeededPaymentsMinorUnits"
              :key="row.currency"
              class="text-h6"
            >
              {{ row.amountMinorUnits }} {{ row.currency }}
            </div>
          </q-card-section>
        </q-card>
      </div>
    </div>
  </div>
</template>
