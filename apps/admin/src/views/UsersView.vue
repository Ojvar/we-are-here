<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiRequest } from '../api/client';
import type { AdminUserSummary, PageResult } from '../api/types';

const q = ref('');
const status = ref('');
const result = ref<PageResult<AdminUserSummary> | null>(null);
const error = ref('');

async function load(): Promise<void> {
  error.value = '';
  const params = new URLSearchParams();
  if (q.value) {
    params.set('q', q.value);
  }
  if (status.value) {
    params.set('status', status.value);
  }
  result.value = await apiRequest<PageResult<AdminUserSummary>>(
    `/api/v1/admin/users?${params.toString()}`,
  );
}

async function mutate(userId: string, action: 'suspend' | 'reactivate'): Promise<void> {
  await apiRequest(`/api/v1/admin/users/${userId}/${action}`, {
    method: 'POST',
    body: { reason: `Admin ${action}` },
  });
  await load();
}

onMounted(() => {
  void load().catch((caught: unknown) => {
    error.value = caught instanceof Error ? caught.message : 'Unable to load users';
  });
});
</script>

<template>
  <section>
    <h1>Users</h1>
    <form class="filters" @submit.prevent="load">
      <input v-model="q" placeholder="Search email or name" />
      <select v-model="status">
        <option value="">All statuses</option>
        <option>ACTIVE</option>
        <option>SUSPENDED</option>
        <option>PENDING_VERIFICATION</option>
      </select>
      <button type="submit">Filter</button>
    </form>
    <p v-if="error" class="error">{{ error }}</p>
    <table v-if="result">
      <thead>
        <tr>
          <th>Name</th>
          <th>Email</th>
          <th>Status</th>
          <th>Roles</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="user in result.items" :key="user.id">
          <td>{{ user.displayName }}</td>
          <td>{{ user.email }}</td>
          <td>{{ user.status }}</td>
          <td>{{ user.roles.join(', ') }}</td>
          <td>
            <button
              v-if="user.status !== 'SUSPENDED'"
              type="button"
              @click="mutate(user.id, 'suspend')"
            >
              Suspend
            </button>
            <button v-else type="button" @click="mutate(user.id, 'reactivate')">Reactivate</button>
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
