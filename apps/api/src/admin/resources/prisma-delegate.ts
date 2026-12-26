import type { PrismaService } from '../../database/prisma.service.js';

export interface PrismaModelDelegate {
  count(args?: { where?: Record<string, unknown> }): Promise<number>;
  findMany(args: Record<string, unknown>): Promise<Array<Record<string, unknown>>>;
  findFirst(args: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  findUnique(args: Record<string, unknown>): Promise<Record<string, unknown> | null>;
  create(args: Record<string, unknown>): Promise<Record<string, unknown>>;
  update(args: Record<string, unknown>): Promise<Record<string, unknown>>;
  delete(args: Record<string, unknown>): Promise<Record<string, unknown>>;
  deleteMany(args: Record<string, unknown>): Promise<{ count: number }>;
  updateMany(args: Record<string, unknown>): Promise<{ count: number }>;
}

export function prismaDelegate(prisma: PrismaService, model: string): PrismaModelDelegate {
  const client = prisma as unknown as Record<string, PrismaModelDelegate | undefined>;
  const delegate = client[model];
  if (!delegate) {
    throw new Error(`Unknown Prisma model delegate: ${model}`);
  }
  return delegate;
}
