import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { paginated, resolvePage } from '../../common/pagination.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedUser } from '../../identity/auth-user.js';
import { AdminAccessService } from '../admin-access.service.js';
import type { AdminResourceListQueryDto } from '../dto/admin-resource-list-query.dto.js';
import { csvEscape, serializeAdminRecord, type AdminJson } from './admin-json.js';
import { ADMIN_RESOURCES, requireAdminResource } from './admin-resource.catalog.js';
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
        sortable: resource.sortable,
        filters: resource.filters,
        createFields: resource.createFields ?? [],
        updateFields: resource.updateFields ?? [],
        actions: canWrite || resource.writeAccess === 'platform-reader' ? resource.actions : [],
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
    return paginated(
      rows.map((row) => this.present(resource, row, false)),
      total,
      page,
      pageSize,
    );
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
      related[collection.key] = relatedRows.map((entry) =>
        this.present(relatedResource, entry, false),
      );
    }
    return {
      resource: resource.key,
      record: this.present(resource, row, false),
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
    const records = rows.map((row) => this.present(resource, row, true));
    const headers = resource.listFields.filter(
      (field) => resource.exportCoordinates !== false || !COORDINATE_FIELDS.has(field),
    );
    const lines = [headers.join(',')];
    for (const record of records) {
      lines.push(headers.map((header) => csvEscape(record[header] ?? null)).join(','));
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

  private present(
    resource: AdminResourceDefinition,
    row: Record<string, unknown>,
    exporting: boolean,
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
    if (exporting && resource.exportCoordinates === false) {
      for (const field of COORDINATE_FIELDS) {
        delete serialized[field];
      }
    }
    return serialized;
  }
}
