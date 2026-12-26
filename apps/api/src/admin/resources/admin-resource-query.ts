import { BadRequestException } from '@nestjs/common';
import type { AdminResourceDefinition } from './admin-resource.types.js';
import type { AdminResourceListQueryDto } from '../dto/admin-resource-list-query.dto.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseFilters(raw: string | undefined): Record<string, string> {
  if (!raw) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new BadRequestException('filters must be a JSON object');
    }
    const output: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value === undefined || value === null || value === '') {
        continue;
      }
      if (typeof value === 'boolean' || typeof value === 'number') {
        output[key] = String(value);
        continue;
      }
      if (typeof value !== 'string') {
        throw new BadRequestException(`Filter ${key} must be a scalar value`);
      }
      output[key] = value;
    }
    return output;
  } catch (error) {
    if (error instanceof BadRequestException) {
      throw error;
    }
    throw new BadRequestException('filters must be valid JSON');
  }
}

export function buildResourceWhere(
  resource: AdminResourceDefinition,
  query: AdminResourceListQueryDto,
  scopeWhere: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const clauses: Record<string, unknown>[] = [];
  if (scopeWhere) {
    clauses.push(scopeWhere);
  }

  const filters = parseFilters(query.filters);
  for (const filter of resource.filters) {
    const value = filters[filter.field];
    if (value === undefined) {
      continue;
    }
    if (filter.type === 'boolean') {
      if (value !== 'true' && value !== 'false') {
        throw new BadRequestException(`Filter ${filter.field} must be true or false`);
      }
      clauses.push({ [filter.field]: value === 'true' });
      continue;
    }
    if (filter.type === 'enum' && filter.enumValues && !filter.enumValues.includes(value)) {
      throw new BadRequestException(`Filter ${filter.field} has an invalid value`);
    }
    clauses.push({ [filter.field]: value });
  }

  const search = (query.search ?? query.q)?.trim();
  if (search) {
    const searchClauses: Record<string, unknown>[] = [];
    if (UUID_PATTERN.test(search)) {
      searchClauses.push({ [resource.idField]: search });
    }
    for (const field of resource.searchFields) {
      searchClauses.push({ [field]: { contains: search, mode: 'insensitive' } });
    }
    for (const relation of resource.searchRelations ?? []) {
      for (const field of relation.fields) {
        searchClauses.push({
          [relation.relation]: { [field]: { contains: search, mode: 'insensitive' } },
        });
      }
    }
    if (searchClauses.length > 0) {
      clauses.push({ OR: searchClauses });
    }
  }

  if (clauses.length === 0) {
    return {};
  }
  if (clauses.length === 1) {
    return clauses[0] ?? {};
  }
  return { AND: clauses };
}

export function buildResourceOrder(
  resource: AdminResourceDefinition,
  sort: string | undefined,
): Record<string, 'asc' | 'desc'> {
  if (!sort) {
    return { [resource.defaultSort.field]: resource.defaultSort.direction };
  }
  const [field, direction] = sort.split(':');
  if (!field || !resource.sortable.includes(field)) {
    throw new BadRequestException('sort field is not allowed for this resource');
  }
  if (direction && direction !== 'asc' && direction !== 'desc') {
    throw new BadRequestException('sort direction must be asc or desc');
  }
  return { [field]: direction === 'asc' ? 'asc' : 'desc' };
}
