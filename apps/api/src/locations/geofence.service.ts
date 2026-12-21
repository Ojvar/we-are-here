import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { decimalToNumber, haversineDistanceMeters } from '../geo/coordinates.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import type { CreateGeofenceRuleDto } from './dto/create-geofence-rule.dto.js';
import type { UpdateGeofenceRuleDto } from './dto/update-geofence-rule.dto.js';
import { LocationAccessService } from './location-access.service.js';

@Injectable()
export class GeofenceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: LocationAccessService,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
  ) {}

  async create(user: AuthenticatedUser, groupId: string, dto: CreateGeofenceRuleDto) {
    const group = await this.access.requireGroup(groupId);
    await this.access.requireManage(user, group);
    this.assertRuleShape(dto.kind, dto);

    const created = await this.prisma.geofenceRule.create({
      data: {
        tourGroupId: groupId,
        createdByUserId: user.id,
        kind: dto.kind,
        name: dto.name,
        enabled: dto.enabled ?? true,
        cooldownSeconds: dto.cooldownSeconds ?? this.config.locationAlertCooldownSeconds,
        ...(dto.centerLatitude !== undefined ? { centerLatitude: dto.centerLatitude } : {}),
        ...(dto.centerLongitude !== undefined ? { centerLongitude: dto.centerLongitude } : {}),
        ...(dto.radiusMeters !== undefined ? { radiusMeters: dto.radiusMeters } : {}),
        ...(dto.deviationThresholdMeters !== undefined
          ? { deviationThresholdMeters: dto.deviationThresholdMeters }
          : {}),
      },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'GEOFENCE_RULE_CREATED',
      resourceType: 'geofence_rule',
      resourceId: created.id,
      ...(group.tour.organizationId ? { organizationId: group.tour.organizationId } : {}),
    });
    return this.serializeRule(created);
  }

  async update(
    user: AuthenticatedUser,
    groupId: string,
    ruleId: string,
    dto: UpdateGeofenceRuleDto,
  ) {
    const group = await this.access.requireGroup(groupId);
    await this.access.requireManage(user, group);
    const existing = await this.prisma.geofenceRule.findUnique({ where: { id: ruleId } });
    if (!existing || existing.tourGroupId !== groupId) {
      throw new NotFoundException('Geofence rule was not found');
    }
    const updated = await this.prisma.geofenceRule.update({
      where: { id: ruleId },
      data: {
        ...(dto.name ? { name: dto.name } : {}),
        ...(dto.centerLatitude !== undefined ? { centerLatitude: dto.centerLatitude } : {}),
        ...(dto.centerLongitude !== undefined ? { centerLongitude: dto.centerLongitude } : {}),
        ...(dto.radiusMeters !== undefined ? { radiusMeters: dto.radiusMeters } : {}),
        ...(dto.deviationThresholdMeters !== undefined
          ? { deviationThresholdMeters: dto.deviationThresholdMeters }
          : {}),
        ...(dto.cooldownSeconds !== undefined ? { cooldownSeconds: dto.cooldownSeconds } : {}),
        ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
      },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'GEOFENCE_RULE_UPDATED',
      resourceType: 'geofence_rule',
      resourceId: ruleId,
    });
    return this.serializeRule(updated);
  }

  async listRules(user: AuthenticatedUser, groupId: string) {
    const group = await this.access.requireGroup(groupId);
    await this.access.requirePrivateRead(user, group);
    const rules = await this.prisma.geofenceRule.findMany({
      where: { tourGroupId: groupId },
      orderBy: { createdAt: 'asc' },
    });
    return { items: rules.map((rule) => this.serializeRule(rule)) };
  }

  async listAlerts(user: AuthenticatedUser, groupId: string) {
    const group = await this.access.requireGroup(groupId);
    await this.access.requirePrivateRead(user, group);
    await this.evaluateStaleSignals(groupId);
    const alerts = await this.prisma.locationAlert.findMany({
      where: { tourGroupId: groupId },
      orderBy: { lastTriggeredAt: 'desc' },
    });
    return { items: alerts.map((alert) => this.serializeAlert(alert)) };
  }

  async acknowledge(user: AuthenticatedUser, groupId: string, alertId: string) {
    const group = await this.access.requireGroup(groupId);
    await this.access.requireManage(user, group);
    const alert = await this.prisma.locationAlert.findUnique({ where: { id: alertId } });
    if (!alert || alert.tourGroupId !== groupId) {
      throw new NotFoundException('Location alert was not found');
    }
    const updated = await this.prisma.locationAlert.update({
      where: { id: alertId },
      data: {
        status: 'ACKNOWLEDGED',
        acknowledgedByUserId: user.id,
        acknowledgedAt: new Date(),
      },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'LOCATION_ALERT_ACKNOWLEDGED',
      resourceType: 'location_alert',
      resourceId: alertId,
    });
    return this.serializeAlert(updated);
  }

  async evaluateOnIngest(
    groupId: string,
    userId: string,
    latitude: number,
    longitude: number,
  ): Promise<void> {
    const rules = await this.prisma.geofenceRule.findMany({
      where: { tourGroupId: groupId, enabled: true },
    });
    const stops = await this.prisma.tourStop.findMany({
      where: { tour: { groups: { some: { id: groupId } } } },
    });

    for (const rule of rules) {
      if (rule.kind === 'CIRCULAR') {
        if (
          rule.centerLatitude === null ||
          rule.centerLongitude === null ||
          rule.radiusMeters === null
        ) {
          continue;
        }
        const distance = haversineDistanceMeters(
          latitude,
          longitude,
          decimalToNumber(rule.centerLatitude),
          decimalToNumber(rule.centerLongitude),
        );
        if (distance > rule.radiusMeters) {
          await this.raiseAlert(groupId, userId, 'GEOFENCE_EXIT', rule.id, rule.cooldownSeconds);
        }
      }

      if (rule.kind === 'ROUTE_DEVIATION') {
        const threshold = rule.deviationThresholdMeters;
        if (threshold === null || stops.length === 0) {
          continue;
        }
        const nearest = Math.min(
          ...stops.map((stop) =>
            haversineDistanceMeters(
              latitude,
              longitude,
              decimalToNumber(stop.latitude),
              decimalToNumber(stop.longitude),
            ),
          ),
        );
        if (nearest > threshold) {
          await this.raiseAlert(groupId, userId, 'ROUTE_DEVIATION', rule.id, rule.cooldownSeconds);
        }
      }
    }
  }

  async evaluateStaleSignals(groupId: string): Promise<void> {
    const cutoff = new Date(Date.now() - this.config.locationStaleSignalSeconds * 1000);
    const stale = await this.prisma.memberCurrentLocation.findMany({
      where: { tourGroupId: groupId, serverReceivedAt: { lt: cutoff } },
    });
    for (const point of stale) {
      await this.raiseAlert(
        groupId,
        point.userId,
        'STALE_SIGNAL',
        null,
        this.config.locationAlertCooldownSeconds,
      );
    }
  }

  private async raiseAlert(
    groupId: string,
    userId: string,
    type: 'GEOFENCE_EXIT' | 'ROUTE_DEVIATION' | 'STALE_SIGNAL',
    geofenceRuleId: string | null,
    cooldownSeconds: number,
  ): Promise<void> {
    const latest = await this.prisma.locationAlert.findFirst({
      where: {
        tourGroupId: groupId,
        userId,
        type,
        ...(geofenceRuleId ? { geofenceRuleId } : { geofenceRuleId: null }),
      },
      orderBy: { lastTriggeredAt: 'desc' },
    });
    const now = new Date();
    if (latest && now.getTime() - latest.lastTriggeredAt.getTime() < cooldownSeconds * 1000) {
      return;
    }
    if (latest && latest.status === 'OPEN') {
      await this.prisma.locationAlert.update({
        where: { id: latest.id },
        data: { lastTriggeredAt: now },
      });
      return;
    }
    await this.prisma.locationAlert.create({
      data: {
        tourGroupId: groupId,
        userId,
        type,
        lastTriggeredAt: now,
        ...(geofenceRuleId ? { geofenceRuleId } : {}),
      },
    });
  }

  private assertRuleShape(kind: 'CIRCULAR' | 'ROUTE_DEVIATION', dto: CreateGeofenceRuleDto): void {
    if (kind === 'CIRCULAR') {
      if (
        dto.centerLatitude === undefined ||
        dto.centerLongitude === undefined ||
        dto.radiusMeters === undefined
      ) {
        throw new BadRequestException('Circular geofences require a center and radius');
      }
    }
    if (kind === 'ROUTE_DEVIATION' && dto.deviationThresholdMeters === undefined) {
      throw new BadRequestException('Route deviation rules require a threshold in meters');
    }
  }

  serializeRule(rule: {
    id: string;
    tourGroupId: string;
    kind: string;
    name: string;
    enabled: boolean;
    centerLatitude: { toString(): string } | null;
    centerLongitude: { toString(): string } | null;
    radiusMeters: number | null;
    deviationThresholdMeters: number | null;
    cooldownSeconds: number;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: rule.id,
      tourGroupId: rule.tourGroupId,
      kind: rule.kind,
      name: rule.name,
      enabled: rule.enabled,
      centerLatitude: rule.centerLatitude ? decimalToNumber(rule.centerLatitude) : null,
      centerLongitude: rule.centerLongitude ? decimalToNumber(rule.centerLongitude) : null,
      radiusMeters: rule.radiusMeters,
      deviationThresholdMeters: rule.deviationThresholdMeters,
      cooldownSeconds: rule.cooldownSeconds,
      createdAt: rule.createdAt.toISOString(),
      updatedAt: rule.updatedAt.toISOString(),
    };
  }

  serializeAlert(alert: {
    id: string;
    tourGroupId: string;
    userId: string;
    geofenceRuleId: string | null;
    type: string;
    status: string;
    acknowledgedByUserId: string | null;
    acknowledgedAt: Date | null;
    lastTriggeredAt: Date;
    createdAt: Date;
  }) {
    return {
      id: alert.id,
      tourGroupId: alert.tourGroupId,
      userId: alert.userId,
      geofenceRuleId: alert.geofenceRuleId,
      type: alert.type,
      status: alert.status,
      acknowledgedByUserId: alert.acknowledgedByUserId,
      acknowledgedAt: alert.acknowledgedAt?.toISOString() ?? null,
      lastTriggeredAt: alert.lastTriggeredAt.toISOString(),
      createdAt: alert.createdAt.toISOString(),
    };
  }
}
