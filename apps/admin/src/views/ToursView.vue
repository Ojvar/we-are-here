<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiRequest } from '../api/client';
import type { AdminTour, PageResult } from '../api/types';
import { getSession } from '../auth/session';

const result = ref<PageResult<AdminTour> | null>(null);
const error = ref('');

async function load(): Promise<void> {
  const admin = getSession().admin;
  if (admin?.platformAdmin) {
    result.value = await apiRequest<PageResult<AdminTour>>('/api/v1/admin/tours');
    return;
  }
  const organizationId = admin?.organizations[0]?.id;
  if (!organizationId) {
    result.value = { items: [], total: 0, page: 1, pageSize: 20 };
    return;
  }
  result.value = await apiRequest<PageResult<AdminTour>>(
    `/api/v1/admin/orgs/${organizationId}/tours`,
  );
}

async function mutate(tour: AdminTour, action: 'suspend' | 'force-archive'): Promise<void> {
  const admin = getSession().admin;
  const path =
    admin?.platformAdmin || !tour.organizationId
      ? `/api/v1/admin/tours/${tour.id}/${action}`
      : `/api/v1/admin/orgs/${tour.organizationId}/tours/${tour.id}/${action}`;
  await apiRequest(path, { method: 'POST', body: { reason: `Admin ${action}` } });
  await load();
}

onMounted(() => {
  void load().catch((caught: unknown) => {
    error.value = caught instanceof Error ? caught.message : 'Unable to load tours';
  });
});
</script>

<template>
  <section>
    <h1>Tours</h1>
    <p v-if="error" class="error">{{ error }}</p>
    <table v-if="result">
      <thead>
        <tr>
          <th>Title</th>
          <th>Status</th>
          <th>Price</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="tour in result.items" :key="tour.id">
          <td>{{ tour.title }}</td>
          <td>{{ tour.status }}</td>
          <td>{{ tour.priceMinorUnits }} {{ tour.currency }}</td>
          <td>
            <button type="button" @click="mutate(tour, 'suspend')">Suspend</button>
            <button type="button" @click="mutate(tour, 'force-archive')">Archive</button>
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
