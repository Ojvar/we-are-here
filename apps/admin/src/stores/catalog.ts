import { defineStore } from 'pinia';
import { apiRequest } from '../api/client';

export interface ResourceFilter {
  field: string;
  type: 'string' | 'enum' | 'uuid' | 'boolean';
  enumValues?: string[];
}

export interface ResourceAction {
  key: string;
  label: string;
  bulk?: boolean;
  requiresReason?: boolean;
}

export interface ResourceFieldMeta {
  key: string;
  kind: string;
  relationResource?: string;
  currencyField?: string;
  defaultVisible: boolean;
}

export interface ResourceCatalogItem {
  key: string;
  group: string;
  label: string;
  crud: 'full' | 'read-moderate' | 'read-only';
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canExport: boolean;
  listFields: string[];
  defaultColumns: string[];
  fields: ResourceFieldMeta[];
  sortable: string[];
  filters: ResourceFilter[];
  createFields: string[];
  updateFields: string[];
  actions: ResourceAction[];
  related: Array<{ key: string; resource: string; foreignKey: string }>;
}

export const useCatalogStore = defineStore('catalog', {
  state: () => ({
    items: [] as ResourceCatalogItem[],
    loaded: false,
  }),
  getters: {
    byKey: (state) => {
      return (key: string): ResourceCatalogItem | undefined =>
        state.items.find((item) => item.key === key);
    },
    grouped: (state) => {
      const groups = new Map<string, ResourceCatalogItem[]>();
      for (const item of state.items) {
        const current = groups.get(item.group) ?? [];
        current.push(item);
        groups.set(item.group, current);
      }
      return groups;
    },
  },
  actions: {
    async load(): Promise<void> {
      const result = await apiRequest<{ items: ResourceCatalogItem[] }>('/api/v1/admin/resources');
      this.items = result.items;
      this.loaded = true;
    },
    reset(): void {
      this.items = [];
      this.loaded = false;
    },
  },
});
