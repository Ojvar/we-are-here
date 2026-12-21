<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiRequest } from '../api/client';
import type { AdminSubscription, PageResult } from '../api/types';
import { getSession } from '../auth/session';

const result = ref<PageResult<AdminSubscription> | null>(null);
const error = ref('');

onMounted(async () => {
  try {
    const admin = getSession().admin;
    if (admin?.platformAdmin) {
      result.value = await apiRequest<PageResult<AdminSubscription>>(
        '/api/v1/admin/subscriptions/overview',
      );
      return;
    }
    const organizationId = admin?.organizations[0]?.id;
    if (!organizationId) {
      result.value = { items: [], total: 0, page: 1, pageSize: 20 };
      return;
    }
    result.value = await apiRequest<PageResult<AdminSubscription>>(
      `/api/v1/admin/orgs/${organizationId}/subscriptions`,
    );
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : 'Unable to load subscriptions';
  }
});
</script>

<template>
  <section>
    <h1>Subscriptions</h1>
    <p v-if="error" class="error">{{ error }}</p>
    <table v-if="result">
      <thead>
        <tr>
          <th>Plan</th>
          <th>Status</th>
          <th>Price</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in result.items" :key="item.id">
          <td>{{ item.planCode }}</td>
          <td>{{ item.status }}</td>
          <td>{{ item.priceMinorUnits }} {{ item.currency }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
