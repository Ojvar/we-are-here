export type AdminResourceGroup =
  | 'users-access'
  | 'organizations'
  | 'catalog'
  | 'bookings-groups'
  | 'finance'
  | 'live-ops'
  | 'communication'
  | 'content-moderation'
  | 'system';

export type AdminReadAccess = 'platform-admin' | 'platform-reader' | 'org';
export type AdminWriteAccess = 'platform-admin' | 'platform-reader' | 'org' | 'none';
export type AdminCrudLevel = 'full' | 'read-moderate' | 'read-only';

export type AdminFilterType = 'string' | 'enum' | 'uuid' | 'boolean';

export interface AdminResourceFilter {
  field: string;
  type: AdminFilterType;
  enumValues?: readonly string[];
}

export interface AdminResourceAction {
  key: string;
  label: string;
  bulk?: boolean;
  requiresReason?: boolean;
}

export interface AdminRelatedCollection {
  key: string;
  resource: string;
  foreignKey: string;
}

export interface AdminResourceDefinition {
  key: string;
  model: string;
  group: AdminResourceGroup;
  label: string;
  idField: string;
  crud: AdminCrudLevel;
  readAccess: AdminReadAccess;
  writeAccess: AdminWriteAccess;
  searchFields: string[];
  searchRelations?: Array<{ relation: string; fields: string[] }>;
  sortable: string[];
  defaultSort: { field: string; direction: 'asc' | 'desc' };
  filters: AdminResourceFilter[];
  listFields: string[];
  include?: Record<string, unknown>;
  orgWhere?: (organizationIds: string[]) => Record<string, unknown>;
  createFields?: string[];
  updateFields?: string[];
  actions: AdminResourceAction[];
  related: AdminRelatedCollection[];
  exportCoordinates?: boolean;
}

export interface AdminResourceCatalogItem {
  key: string;
  group: AdminResourceGroup;
  label: string;
  crud: AdminCrudLevel;
  readAccess: AdminReadAccess;
  writeAccess: AdminWriteAccess;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canExport: boolean;
  listFields: string[];
  defaultColumns: string[];
  fields: Array<{
    key: string;
    kind: string;
    relationResource?: string;
    currencyField?: string;
    defaultVisible: boolean;
  }>;
  sortable: string[];
  filters: AdminResourceFilter[];
  createFields: string[];
  updateFields: string[];
  actions: AdminResourceAction[];
  related: AdminRelatedCollection[];
}
