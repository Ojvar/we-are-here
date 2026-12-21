<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiRequest } from '../api/client';
import type { AdminComplaint, AdminMemory, PageResult } from '../api/types';
import { getSession } from '../auth/session';

const complaints = ref<PageResult<AdminComplaint> | null>(null);
const memories = ref<PageResult<AdminMemory> | null>(null);
const error = ref('');

async function load(): Promise<void> {
  const admin = getSession().admin;
  if (admin?.platformAdmin || admin?.supportAgent) {
    complaints.value = await apiRequest<PageResult<AdminComplaint>>(
      '/api/v1/admin/complaints/queue?status=OPEN',
    );
    memories.value = await apiRequest<PageResult<AdminMemory>>(
      '/api/v1/admin/memories?status=PENDING',
    );
    return;
  }
  const organizationId = admin?.organizations[0]?.id;
  if (!organizationId) {
    return;
  }
  complaints.value = await apiRequest<PageResult<AdminComplaint>>(
    `/api/v1/admin/orgs/${organizationId}/complaints`,
  );
  memories.value = await apiRequest<PageResult<AdminMemory>>(
    `/api/v1/admin/orgs/${organizationId}/memories?status=PENDING`,
  );
}

async function moderate(memoryId: string, action: 'APPROVE' | 'REJECT' | 'HIDE'): Promise<void> {
  await apiRequest(`/api/v1/admin/memories/${memoryId}/moderate`, {
    method: 'POST',
    body: { action, reason: `Admin ${action.toLowerCase()}` },
  });
  await load();
}

onMounted(() => {
  void load().catch((caught: unknown) => {
    error.value = caught instanceof Error ? caught.message : 'Unable to load moderation queues';
  });
});
</script>

<template>
  <section>
    <h1>Complaints and moderation</h1>
    <p v-if="error" class="error">{{ error }}</p>
    <h2>Open complaints</h2>
    <ul v-if="complaints">
      <li v-for="item in complaints.items" :key="item.id">
        {{ item.category }} · {{ item.targetType }} · {{ item.status }} — {{ item.description }}
      </li>
    </ul>
    <h2>Pending memories</h2>
    <ul v-if="memories">
      <li v-for="item in memories.items" :key="item.id">
        {{ item.caption || item.id }}
        <button type="button" @click="moderate(item.id, 'APPROVE')">Approve</button>
        <button type="button" @click="moderate(item.id, 'REJECT')">Reject</button>
      </li>
    </ul>
  </section>
</template>
