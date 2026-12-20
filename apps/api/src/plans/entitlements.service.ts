import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { PlanFeature } from '../generated/prisma/client.js';
import { serializeMinorUnits } from '../money/money.js';

export interface EntitlementSnapshot {
  subscriptionId: string | null;
  planId: string | null;
  planCode: string | null;
  features: Record<
    string,
    { valueType: 'BOOLEAN' | 'INTEGER' | 'STRING'; value: boolean | string | null }
  >;
}

@Injectable()
export class EntitlementsService {
  constructor(private readonly prisma: PrismaService) {}

  async forLeader(userId: string): Promise<EntitlementSnapshot> {
    const subscription = await this.prisma.subscription.findFirst({
      where: { subscriberUserId: userId, status: 'ACTIVE' },
      include: { plan: { include: { features: true } } },
      orderBy: { activatedAt: 'desc' },
    });
    return this.toSnapshot(subscription);
  }

  async forOrganization(organizationId: string): Promise<EntitlementSnapshot> {
    const subscription = await this.prisma.subscription.findFirst({
      where: { organizationId, status: 'ACTIVE' },
      include: { plan: { include: { features: true } } },
      orderBy: { activatedAt: 'desc' },
    });
    return this.toSnapshot(subscription);
  }

  async forSubscription(subscriptionId: string): Promise<EntitlementSnapshot> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { id: subscriptionId },
      include: { plan: { include: { features: true } } },
    });
    if (!subscription || subscription.status !== 'ACTIVE') {
      return this.emptySnapshot();
    }
    return this.toSnapshot(subscription);
  }

  getBoolean(snapshot: EntitlementSnapshot, featureKey: string): boolean {
    const feature = snapshot.features[featureKey];
    return feature?.valueType === 'BOOLEAN' ? feature.value === true : false;
  }

  getInteger(snapshot: EntitlementSnapshot, featureKey: string): bigint | null {
    const feature = snapshot.features[featureKey];
    if (!feature || feature.valueType !== 'INTEGER' || typeof feature.value !== 'string') {
      return null;
    }
    return BigInt(feature.value);
  }

  private toSnapshot(
    subscription: {
      id: string;
      plan: { id: string; code: string; features: PlanFeature[] };
    } | null,
  ): EntitlementSnapshot {
    if (!subscription) {
      return this.emptySnapshot();
    }

    const features: EntitlementSnapshot['features'] = {};
    for (const feature of subscription.plan.features) {
      features[feature.featureKey] = {
        valueType: feature.valueType,
        value: this.readFeatureValue(feature),
      };
    }

    return {
      subscriptionId: subscription.id,
      planId: subscription.plan.id,
      planCode: subscription.plan.code,
      features,
    };
  }

  private readFeatureValue(feature: PlanFeature): boolean | string | null {
    if (feature.valueType === 'BOOLEAN') {
      return feature.booleanValue;
    }
    if (feature.valueType === 'INTEGER') {
      return feature.integerValue === null ? null : serializeMinorUnits(feature.integerValue);
    }
    return feature.stringValue;
  }

  private emptySnapshot(): EntitlementSnapshot {
    return {
      subscriptionId: null,
      planId: null,
      planCode: null,
      features: {},
    };
  }
}
