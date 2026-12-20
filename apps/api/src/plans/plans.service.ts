import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { paginated, resolvePage } from '../common/pagination.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Plan, PlanFeature } from '../generated/prisma/client.js';
import { parseMinorUnits, serializeMinorUnits } from '../money/money.js';
import type { CreatePlanDto } from './dto/create-plan.dto.js';
import type { ListPlansQueryDto } from './dto/list-plans-query.dto.js';
import type { UpdatePlanDto } from './dto/update-plan.dto.js';
import type { UpsertPlanFeatureDto } from './dto/upsert-plan-feature.dto.js';

@Injectable()
export class PlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listPublic(query: ListPlansQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const where = {
      status: 'ACTIVE' as const,
      ...(query.audience
        ? {
            audience: {
              in: [query.audience, 'BOTH'] as Array<'TOUR_LEADER' | 'ORGANIZATION' | 'BOTH'>,
            },
          }
        : {}),
    };

    const [total, plans] = await this.prisma.$transaction([
      this.prisma.plan.count({ where }),
      this.prisma.plan.findMany({
        where,
        include: { features: { orderBy: { featureKey: 'asc' } } },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        skip,
        take: pageSize,
      }),
    ]);

    return paginated(
      plans.map((plan) => this.serializePlan(plan)),
      total,
      page,
      pageSize,
    );
  }

  async listAdmin(query: ListPlansQueryDto) {
    const { page, pageSize, skip } = resolvePage(query);
    const where = query.audience ? { audience: query.audience } : {};
    const [total, plans] = await this.prisma.$transaction([
      this.prisma.plan.count({ where }),
      this.prisma.plan.findMany({
        where,
        include: { features: { orderBy: { featureKey: 'asc' } } },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        skip,
        take: pageSize,
      }),
    ]);

    return paginated(
      plans.map((plan) => this.serializePlan(plan)),
      total,
      page,
      pageSize,
    );
  }

  async getPublic(planId: string) {
    const plan = await this.prisma.plan.findUnique({
      where: { id: planId },
      include: { features: { orderBy: { featureKey: 'asc' } } },
    });
    if (!plan || plan.status !== 'ACTIVE') {
      throw new NotFoundException('Plan was not found');
    }
    return this.serializePlan(plan);
  }

  async create(actorUserId: string, dto: CreatePlanDto) {
    const existing = await this.prisma.plan.findUnique({ where: { code: dto.code } });
    if (existing) {
      throw new ConflictException('Plan code already exists');
    }

    const plan = await this.prisma.$transaction(async (tx) => {
      const created = await tx.plan.create({
        data: {
          code: dto.code,
          name: dto.name.trim(),
          audience: dto.audience,
          billingInterval: dto.billingInterval,
          priceMinorUnits: parseMinorUnits(dto.priceMinorUnits),
          currency: dto.currency,
          status: dto.status ?? 'DRAFT',
          sortOrder: dto.sortOrder ?? 0,
          ...(dto.description ? { description: dto.description } : {}),
        },
        include: { features: true },
      });

      await this.audit.record(
        {
          actorUserId,
          action: 'PLAN_CREATED',
          resourceType: 'plan',
          resourceId: created.id,
        },
        tx,
      );

      return created;
    });

    return this.serializePlan(plan);
  }

  async update(actorUserId: string, planId: string, dto: UpdatePlanDto) {
    await this.requirePlan(planId);

    const plan = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.plan.update({
        where: { id: planId },
        data: {
          ...(dto.name ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.audience ? { audience: dto.audience } : {}),
          ...(dto.priceMinorUnits ? { priceMinorUnits: parseMinorUnits(dto.priceMinorUnits) } : {}),
          ...(dto.status ? { status: dto.status } : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        },
        include: { features: { orderBy: { featureKey: 'asc' } } },
      });

      await this.audit.record(
        {
          actorUserId,
          action: 'PLAN_UPDATED',
          resourceType: 'plan',
          resourceId: updated.id,
        },
        tx,
      );

      return updated;
    });

    return this.serializePlan(plan);
  }

  async upsertFeature(actorUserId: string, planId: string, dto: UpsertPlanFeatureDto) {
    await this.requirePlan(planId);
    const values = this.normalizeFeatureValues(dto);

    const feature = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.planFeature.upsert({
        where: { planId_featureKey: { planId, featureKey: dto.featureKey } },
        create: {
          planId,
          featureKey: dto.featureKey,
          valueType: dto.valueType,
          ...values,
        },
        update: {
          valueType: dto.valueType,
          booleanValue: values.booleanValue,
          integerValue: values.integerValue,
          stringValue: values.stringValue,
        },
      });

      await this.audit.record(
        {
          actorUserId,
          action: 'PLAN_FEATURE_UPSERTED',
          resourceType: 'plan_feature',
          resourceId: saved.id,
          metadata: { planId, featureKey: dto.featureKey },
        },
        tx,
      );

      return saved;
    });

    return this.serializeFeature(feature);
  }

  serializePlan(plan: Plan & { features: PlanFeature[] }) {
    return {
      id: plan.id,
      code: plan.code,
      name: plan.name,
      description: plan.description,
      audience: plan.audience,
      billingInterval: plan.billingInterval,
      priceMinorUnits: serializeMinorUnits(plan.priceMinorUnits),
      currency: plan.currency,
      status: plan.status,
      sortOrder: plan.sortOrder,
      features: plan.features.map((feature) => this.serializeFeature(feature)),
      createdAt: plan.createdAt.toISOString(),
      updatedAt: plan.updatedAt.toISOString(),
    };
  }

  serializeFeature(feature: PlanFeature) {
    return {
      id: feature.id,
      featureKey: feature.featureKey,
      valueType: feature.valueType,
      booleanValue: feature.booleanValue,
      integerValue:
        feature.integerValue === null ? null : serializeMinorUnits(feature.integerValue),
      stringValue: feature.stringValue,
    };
  }

  private async requirePlan(planId: string) {
    const plan = await this.prisma.plan.findUnique({ where: { id: planId } });
    if (!plan) {
      throw new NotFoundException('Plan was not found');
    }
    return plan;
  }

  private normalizeFeatureValues(dto: UpsertPlanFeatureDto): {
    booleanValue: boolean | null;
    integerValue: bigint | null;
    stringValue: string | null;
  } {
    if (dto.valueType === 'BOOLEAN') {
      if (dto.booleanValue === undefined) {
        throw new BadRequestException('booleanValue is required for BOOLEAN features');
      }
      return { booleanValue: dto.booleanValue, integerValue: null, stringValue: null };
    }
    if (dto.valueType === 'INTEGER') {
      if (!dto.integerValue) {
        throw new BadRequestException('integerValue is required for INTEGER features');
      }
      return {
        booleanValue: null,
        integerValue: parseMinorUnits(dto.integerValue),
        stringValue: null,
      };
    }
    if (!dto.stringValue) {
      throw new BadRequestException('stringValue is required for STRING features');
    }
    return { booleanValue: null, integerValue: null, stringValue: dto.stringValue };
  }
}
