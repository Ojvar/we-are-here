import { Injectable } from '@nestjs/common';
import type { AuditAction, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';

export interface AuditRecordInput {
  actorUserId?: string | undefined;
  action: AuditAction;
  resourceType: string;
  resourceId?: string | undefined;
  organizationId?: string | undefined;
  metadata?: Prisma.InputJsonValue | undefined;
  ipHash?: string | undefined;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: AuditRecordInput, tx?: Prisma.TransactionClient): Promise<void> {
    const client = tx ?? this.prisma;
    await client.auditLog.create({
      data: {
        action: input.action,
        resourceType: input.resourceType,
        ...(input.actorUserId ? { actorUserId: input.actorUserId } : {}),
        ...(input.resourceId ? { resourceId: input.resourceId } : {}),
        ...(input.organizationId ? { organizationId: input.organizationId } : {}),
        ...(input.metadata ? { metadata: input.metadata } : {}),
        ...(input.ipHash ? { ipHash: input.ipHash } : {}),
      },
    });
  }
}
