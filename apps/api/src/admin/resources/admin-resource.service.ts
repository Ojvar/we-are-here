import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { paginated, resolvePage } from '../../common/pagination.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedUser } from '../../identity/auth-user.js';
import { AdminAccessService } from '../admin-access.service.js';
import type { AdminResourceListQueryDto } from '../dto/admin-resource-list-query.dto.js';
import { csvEscape, serializeAdminRecord, type AdminJson } from './admin-json.js';
import {
  ADMIN_RESOURCE_MAP,
  ADMIN_RESOURCES,
  requireAdminResource,
} from './admin-resource.catalog.js';
import { buildResourceLabel } from './admin-resource-labels.js';
import {
  allFieldMeta,
  defaultColumns,
  polymorphicBindings,
  relationBindingsForRows,
  resourceForPolymorphicType,
} from './admin-resource-meta.js';
import { buildResourceOrder, buildResourceWhere } from './admin-resource-query.js';
import type { AdminResourceCatalogItem, AdminResourceDefinition } from './admin-resource.types.js';
import { prismaDelegate } from './prisma-delegate.js';

const EXPORT_LIMIT = 5000;
const COORDINATE_FIELDS = new Set(['latitude', 'longitude']);

@Injectable()
export class AdminResourceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AdminAccessService,
  ) {}

  async catalog(actor: AuthenticatedUser): Promise<{ items: AdminResourceCatalogItem[] }> {
    await this.access.requireAdminConsoleAccess(actor);
    const items: AdminResourceCatalogItem[] = [];
    for (const resource of ADMIN_RESOURCES) {
      if (!(await this.canRead(actor, resource))) {
        continue;
      }
      const canWrite = this.canWrite(actor, resource);
      items.push({
        key: resource.key,
        group: resource.group,
        label: resource.label,
        crud: resource.crud,
        readAccess: resource.readAccess,
        writeAccess: resource.writeAccess,
        canCreate: canWrite && Boolean(resource.createFields?.length),
        canUpdate: canWrite && Boolean(resource.updateFields?.length),
        canDelete:
          canWrite &&
          (resource.crud === 'full' || resource.actions.some((action) => action.key === 'delete')),
        canExport: true,
        listFields: resource.listFields,
        defaultColumns: defaultColumns(resource),
        fields: allFieldMeta(resource),
        sortable: resource.sortable,
        filters: resource.filters,
        createFields: resource.createFields ?? [],
        updateFields: resource.updateFields ?? [],
        actions: this.visibleActions(actor, resource, canWrite),
        related: resource.related,
      });
    }
    return { items };
  }

  async list(actor: AuthenticatedUser, resourceKey: string, query: AdminResourceListQueryDto) {
    const resource = this.requireResource(resourceKey);
    const scopeWhere = await this.resolveScope(actor, resource, query.organizationId);
    const { page, pageSize, skip } = resolvePage(query);
    const where = buildResourceWhere(resource, query, scopeWhere);
    const orderBy = buildResourceOrder(resource, query.sort);
    const delegate = prismaDelegate(this.prisma, resource.model);
    const [total, rows] = await Promise.all([
      delegate.count({ where }),
      delegate.findMany({
        where,
        orderBy,
        skip,
        take: pageSize,
        ...(resource.include ? { include: resource.include } : {}),
      }),
    ]);
    return paginated(await this.presentMany(resource, rows, false), total, page, pageSize);
  }

  async getById(
    actor: AuthenticatedUser,
    resourceKey: string,
    id: string,
    organizationId?: string,
  ) {
    const resource = this.requireResource(resourceKey);
    const scopeWhere = await this.resolveScope(actor, resource, organizationId);
    const row = await this.findScoped(resource, id, scopeWhere);
    const related: Record<string, AdminJson> = {};
    for (const collection of resource.related) {
      const relatedResource = requireAdminResource(collection.resource);
      if (!(await this.canRead(actor, relatedResource))) {
        continue;
      }
      const relatedDelegate = prismaDelegate(this.prisma, relatedResource.model);
      const parentId = String(row[resource.idField] ?? id);
      const relatedRows = await relatedDelegate.findMany({
        where: { [collection.foreignKey]: parentId },
        take: 50,
        orderBy: { [relatedResource.defaultSort.field]: relatedResource.defaultSort.direction },
        ...(relatedResource.include ? { include: relatedResource.include } : {}),
      });
      related[collection.key] = await this.presentMany(relatedResource, relatedRows, false);
    }
    const [record] = await this.presentMany(resource, [row], false);
    return {
      resource: resource.key,
      record: record ?? this.present(resource, row, false),
      related,
      actions: resource.actions,
    };
  }

  async exportCsv(
    actor: AuthenticatedUser,
    resourceKey: string,
    query: AdminResourceListQueryDto,
  ): Promise<string> {
    const resource = this.requireResource(resourceKey);
    const scopeWhere = await this.resolveScope(actor, resource, query.organizationId);
    const where = buildResourceWhere(resource, query, scopeWhere);
    const orderBy = buildResourceOrder(resource, query.sort);
    const delegate = prismaDelegate(this.prisma, resource.model);
    const rows = await delegate.findMany({
      where,
      orderBy,
      take: EXPORT_LIMIT,
      ...(resource.include ? { include: resource.include } : {}),
    });
    const records = await this.presentMany(resource, rows, true);
    const headers = resource.listFields.filter(
      (field) => resource.exportCoordinates !== false || !COORDINATE_FIELDS.has(field),
    );
    const lines = [headers.join(',')];
    for (const record of records) {
      lines.push(
        headers
          .map((header) => {
            const relation = record.relations;
            if (relation && typeof relation === 'object' && !Array.isArray(relation)) {
              const linked = relation[header];
              if (
                linked &&
                typeof linked === 'object' &&
                !Array.isArray(linked) &&
                'label' in linked
              ) {
                return csvEscape(linked.label ?? null);
              }
            }
            return csvEscape(record[header] ?? null);
          })
          .join(','),
      );
    }
    return `${lines.join('\n')}\n`;
  }

  async findScoped(
    resource: AdminResourceDefinition,
    id: string,
    scopeWhere: Record<string, unknown> | undefined,
  ): Promise<Record<string, unknown>> {
    const delegate = prismaDelegate(this.prisma, resource.model);
    const row = await delegate.findFirst({
      where: {
        AND: [{ [resource.idField]: id }, ...(scopeWhere ? [scopeWhere] : [])],
      },
      ...(resource.include ? { include: resource.include } : {}),
    });
    if (!row) {
      throw new NotFoundException('Record was not found');
    }
    return row;
  }

  requireResource(resourceKey: string): AdminResourceDefinition {
    try {
      return requireAdminResource(resourceKey);
    } catch {
      throw new NotFoundException('Admin resource was not found');
    }
  }

  async resolveScope(
    actor: AuthenticatedUser,
    resource: AdminResourceDefinition,
    organizationId?: string,
  ): Promise<Record<string, unknown> | undefined> {
    if (this.access.isPlatformAdmin(actor)) {
      if (organizationId && resource.orgWhere) {
        return resource.orgWhere([organizationId]);
      }
      return undefined;
    }

    if (this.access.isSupportAgent(actor) && resource.readAccess !== 'platform-admin') {
      if (resource.readAccess === 'platform-reader' || resource.readAccess === 'org') {
        return undefined;
      }
    }

    if (resource.readAccess === 'platform-admin' || resource.readAccess === 'platform-reader') {
      throw new ForbiddenException('Platform operator role is required');
    }

    const managed = await this.access.listManagedOrganizations(actor);
    const managedIds = managed.map((entry) => entry.id);
    if (managedIds.length === 0) {
      throw new ForbiddenException('Admin console access is required');
    }
    if (organizationId) {
      if (!managedIds.includes(organizationId)) {
        throw new ForbiddenException('You do not have access to this organization');
      }
      if (!resource.orgWhere) {
        throw new ForbiddenException('This resource is not available to organization admins');
      }
      return resource.orgWhere([organizationId]);
    }
    if (!resource.orgWhere) {
      throw new ForbiddenException('This resource is not available to organization admins');
    }
    return resource.orgWhere(managedIds);
  }

  private visibleActions(
    actor: AuthenticatedUser,
    resource: AdminResourceDefinition,
    canWrite: boolean,
  ) {
    const actions = canWrite || resource.writeAccess === 'platform-reader' ? resource.actions : [];
    if (resource.key !== 'users') {
      return actions;
    }
    const canReset =
      this.access.isPlatformAdmin(actor) ||
      (!this.access.isSupportAgent(actor) && !this.access.isPlatformAdmin(actor));
    if (!canReset || actions.some((action) => action.key === 'reset-password')) {
      return actions;
    }
    const reset = resource.actions.find((action) => action.key === 'reset-password');
    return reset ? [...actions, reset] : actions;
  }

  canWrite(actor: AuthenticatedUser, resource: AdminResourceDefinition): boolean {
    if (resource.writeAccess === 'none') {
      return false;
    }
    if (this.access.isPlatformAdmin(actor)) {
      return true;
    }
    if (resource.writeAccess === 'org') {
      return !this.access.isSupportAgent(actor);
    }
    return false;
  }

  private async canRead(
    actor: AuthenticatedUser,
    resource: AdminResourceDefinition,
  ): Promise<boolean> {
    try {
      await this.resolveScope(actor, resource);
      return true;
    } catch {
      return false;
    }
  }

  private async presentMany(
    resource: AdminResourceDefinition,
    rows: Array<Record<string, unknown>>,
    exporting: boolean,
  ): Promise<Array<{ [key: string]: AdminJson }>> {
    const labels = await this.loadRelationLabels(resource, rows);
    return rows.map((row) => this.present(resource, row, exporting, labels));
  }

  private async loadRelationLabels(
    resource: AdminResourceDefinition,
    rows: Array<Record<string, unknown>>,
  ): Promise<
    Map<
      string,
      { resource: string; id: string; label: string; subtitle?: string; verified?: boolean }
    >
  > {
    const idsByResource = new Map<string, Set<string>>();
    for (const binding of relationBindingsForRows(resource, rows)) {
      for (const row of rows) {
        const value = row[binding.field];
        if (typeof value !== 'string' || value.length === 0) {
          continue;
        }
        const current = idsByResource.get(binding.resource) ?? new Set<string>();
        current.add(value);
        idsByResource.set(binding.resource, current);
      }
    }
    for (const binding of polymorphicBindings(resource)) {
      for (const row of rows) {
        const resourceKey = resourceForPolymorphicType(row[binding.typeField]);
        const value = row[binding.field];
        if (!resourceKey || typeof value !== 'string' || value.length === 0) {
          continue;
        }
        const current = idsByResource.get(resourceKey) ?? new Set<string>();
        current.add(value);
        idsByResource.set(resourceKey, current);
      }
    }
    const labels = new Map<
      string,
      { resource: string; id: string; label: string; subtitle?: string; verified?: boolean }
    >();
    for (const [resourceKey, ids] of idsByResource) {
      if (!ADMIN_RESOURCE_MAP.has(resourceKey)) {
        continue;
      }
      const related = requireAdminResource(resourceKey);
      const delegate = prismaDelegate(this.prisma, related.model);
      const relatedRows = await delegate.findMany({
        where: { [related.idField]: { in: [...ids] } },
        ...(related.key === 'users' ? { include: { profile: true } } : {}),
      });
      for (const relatedRow of relatedRows) {
        const id = String(relatedRow[related.idField] ?? '');
        const built = buildResourceLabel(related.key, relatedRow);
        labels.set(`${resourceKey}:${id}`, {
          resource: resourceKey,
          id,
          label: built.label,
          ...(built.subtitle ? { subtitle: built.subtitle } : {}),
          ...(built.verified ? { verified: true } : {}),
        });
      }
    }
    return labels;
  }

  private present(
    resource: AdminResourceDefinition,
    row: Record<string, unknown>,
    exporting: boolean,
    labels?: Map<
      string,
      { resource: string; id: string; label: string; subtitle?: string; verified?: boolean }
    >,
  ): { [key: string]: AdminJson } {
    const serialized = serializeAdminRecord(row);
    if (resource.key === 'users' && row.profile && typeof row.profile === 'object') {
      const profile = serializeAdminRecord(row.profile);
      serialized.displayName = profile.displayName ?? null;
    }
    if (resource.key === 'users' && Array.isArray(row.roles)) {
      serialized.roles = row.roles.map((entry) => {
        if (entry && typeof entry === 'object' && 'role' in entry) {
          return String((entry as { role: unknown }).role);
        }
        return String(entry);
      });
    }
    const built = buildResourceLabel(resource.key, row);
    const relations: { [key: string]: AdminJson } = {};
    for (const binding of relationBindingsForRows(resource, [row])) {
      const id = serialized[binding.field];
      if (typeof id !== 'string') {
        continue;
      }
      const linked = labels?.get(`${binding.resource}:${id}`);
      relations[binding.field] = linked ?? {
        resource: binding.resource,
        id,
        label: id.slice(0, 8),
        missing: true,
      };
    }
    for (const binding of polymorphicBindings(resource)) {
      const id = serialized[binding.field];
      const resourceKey = resourceForPolymorphicType(serialized[binding.typeField]);
      if (typeof id !== 'string' || !resourceKey) {
        continue;
      }
      const linked = labels?.get(`${resourceKey}:${id}`);
      relations[binding.field] = linked ?? {
        resource: resourceKey,
        id,
        label: id.slice(0, 8),
        missing: true,
      };
    }
    serialized.relations = relations;
    const relatedUser = ['userId', 'ownerUserId', 'bookerUserId', 'leaderUserId', 'actorUserId']
      .map((field) => relations[field])
      .find(
        (entry) => entry && typeof entry === 'object' && !Array.isArray(entry) && 'label' in entry,
      );
    const genericLabel =
      built.label === resource.key ||
      built.label.startsWith(`${resource.key} `) ||
      /^[0-9a-f]{8}$/i.test(built.label);
    serialized.displayLabel =
      genericLabel && relatedUser && typeof relatedUser === 'object' && 'label' in relatedUser
        ? String(relatedUser.label)
        : built.label;
    if (built.subtitle) {
      serialized.displaySubtitle = built.subtitle;
    } else if (
      genericLabel &&
      relatedUser &&
      typeof relatedUser === 'object' &&
      'subtitle' in relatedUser &&
      typeof relatedUser.subtitle === 'string'
    ) {
      serialized.displaySubtitle = relatedUser.subtitle;
    }
    const jsonFields = new Set(
      allFieldMeta(resource)
        .filter((field) => field.kind === 'json')
        .map((field) => field.key),
    );
    for (const [key, value] of Object.entries(serialized)) {
      if (
        value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        key !== 'relations' &&
        !jsonFields.has(key)
      ) {
        delete serialized[key];
      }
    }
    if (exporting && resource.exportCoordinates === false) {
      for (const field of COORDINATE_FIELDS) {
        delete serialized[field];
      }
    }
    return serialized;
  }
}
