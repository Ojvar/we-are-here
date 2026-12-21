<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiRequest } from '../api/client';
import type { DashboardSummary } from '../api/types';
import { getSession } from '../auth/session';

const summary = ref<DashboardSummary | null>(null);
const error = ref('');

onMounted(async () => {
  try {
    const admin = getSession().admin;
    if (admin?.platformAdmin || admin?.supportAgent) {
      summary.value = await apiRequest<DashboardSummary>('/api/v1/admin/dashboard');
      return;
    }
    const organizationId = admin?.organizations[0]?.id;
    if (!organizationId) {
      error.value = 'No organization scope is available for this account.';
      return;
    }
    summary.value = await apiRequest<DashboardSummary>(
      `/api/v1/admin/orgs/${organizationId}/dashboard`,
    );
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : 'Unable to load dashboard';
  }
});
</script>

<template>
  <section>
    <h1>Operational dashboard</h1>
    <p v-if="error" class="error">{{ error }}</p>
    <div v-else-if="summary" class="grid">
      <article class="kpi">
        <span>Health</span>
        <strong>{{ summary.health.status }}</strong>
      </article>
      <article class="kpi">
        <span>Active users</span>
        <strong>{{ summary.counts.activeUsers }}</strong>
      </article>
      <article class="kpi">
        <span>Organizations</span>
        <strong>{{ summary.counts.organizations }}</strong>
      </article>
      <article class="kpi">
        <span>Published tours</span>
        <strong>{{ summary.counts.publishedTours }}</strong>
      </article>
      <article class="kpi">
        <span>Open complaints</span>
        <strong>{{ summary.counts.openComplaints }}</strong>
      </article>
      <article class="kpi">
        <span>Pending memories</span>
        <strong>{{ summary.counts.pendingMemoryApprovals }}</strong>
      </article>
      <article class="kpi wide">
        <span>Succeeded payments</span>
        <strong v-if="summary.finance.succeededPaymentsMinorUnits.length === 0">0</strong>
        <strong v-for="row in summary.finance.succeededPaymentsMinorUnits" :key="row.currency">
          {{ row.amountMinorUnits }} {{ row.currency }}
        </strong>
      </article>
    </div>
  </section>
</template>
