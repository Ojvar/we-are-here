<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiRequest } from '../api/client';
import type { AdminOrganization, PageResult } from '../api/types';
import { getSession } from '../auth/session';

const result = ref<PageResult<AdminOrganization> | null>(null);
const error = ref('');
const platform = ref(false);

async function load(): Promise<void> {
  const admin = getSession().admin;
  platform.value = Boolean(admin?.platformAdmin);
  if (platform.value) {
    result.value = await apiRequest<PageResult<AdminOrganization>>('/api/v1/admin/organizations');
    return;
  }
  const items = await Promise.all(
    (admin?.organizations ?? []).map((organization) =>
      apiRequest<AdminOrganization>(`/api/v1/admin/organizations/${organization.id}`),
    ),
  );
  result.value = { items, total: items.length, page: 1, pageSize: items.length || 20 };
}

async function mutate(
  organizationId: string,
  action: 'verify' | 'suspend' | 'reactivate',
): Promise<void> {
  await apiRequest(`/api/v1/admin/organizations/${organizationId}/${action}`, {
    method: 'POST',
    body: { reason: `Admin ${action}` },
  });
  await load();
}

onMounted(() => {
  void load().catch((caught: unknown) => {
    error.value = caught instanceof Error ? caught.message : 'Unable to load organizations';
  });
});
</script>

<template>
  <section>
    <h1>Organizations</h1>
    <p v-if="error" class="error">{{ error }}</p>
    <table v-if="result">
      <thead>
        <tr>
          <th>Name</th>
          <th>Status</th>
          <th>Verified</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="organization in result.items" :key="organization.id">
          <td>{{ organization.name }}</td>
          <td>{{ organization.status }}</td>
          <td>{{ organization.verifiedAt ? 'Yes' : 'No' }}</td>
          <td v-if="platform">
            <button type="button" @click="mutate(organization.id, 'verify')">Verify</button>
            <button
              v-if="organization.status !== 'SUSPENDED'"
              type="button"
              @click="mutate(organization.id, 'suspend')"
            >
              Suspend
            </button>
            <button v-else type="button" @click="mutate(organization.id, 'reactivate')">
              Reactivate
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
