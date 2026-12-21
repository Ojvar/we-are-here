<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiRequest } from '../api/client';
import type { AuditLogEntry, PageResult } from '../api/types';
import { getSession } from '../auth/session';

const action = ref('');
const result = ref<PageResult<AuditLogEntry> | null>(null);
const error = ref('');

async function load(): Promise<void> {
  const admin = getSession().admin;
  const params = new URLSearchParams();
  if (action.value) {
    params.set('action', action.value);
  }
  if (admin?.platformAdmin || admin?.supportAgent) {
    result.value = await apiRequest<PageResult<AuditLogEntry>>(
      `/api/v1/admin/audit-logs?${params.toString()}`,
    );
    return;
  }
  const organizationId = admin?.organizations[0]?.id;
  if (!organizationId) {
    result.value = { items: [], total: 0, page: 1, pageSize: 20 };
    return;
  }
  result.value = await apiRequest<PageResult<AuditLogEntry>>(
    `/api/v1/admin/orgs/${organizationId}/audit-logs?${params.toString()}`,
  );
}

onMounted(() => {
  void load().catch((caught: unknown) => {
    error.value = caught instanceof Error ? caught.message : 'Unable to load audit logs';
  });
});
</script>

<template>
  <section>
    <h1>Audit log</h1>
    <form class="filters" @submit.prevent="load">
      <input v-model="action" placeholder="Filter by action" />
      <button type="submit">Filter</button>
    </form>
    <p v-if="error" class="error">{{ error }}</p>
    <table v-if="result">
      <thead>
        <tr>
          <th>When</th>
          <th>Action</th>
          <th>Resource</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="entry in result.items" :key="entry.id">
          <td>{{ entry.createdAt }}</td>
          <td>{{ entry.action }}</td>
          <td>{{ entry.resourceType }} {{ entry.resourceId }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
