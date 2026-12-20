import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { Roles } from '../identity/decorators/roles.decorator.js';
import { CheckpointService } from './checkpoint.service.js';
import { CheckinCheckpointDto } from './dto/checkin-checkpoint.dto.js';
import { CreateCheckpointDto } from './dto/create-checkpoint.dto.js';
import { CreateGeofenceRuleDto } from './dto/create-geofence-rule.dto.js';
import { IngestLocationDto } from './dto/ingest-location.dto.js';
import { UpdateGeofenceRuleDto } from './dto/update-geofence-rule.dto.js';
import { GeofenceService } from './geofence.service.js';
import { LocationConsentService } from './location-consent.service.js';
import { LocationFanoutService } from './location-fanout.service.js';
import { LocationIngestService } from './location-ingest.service.js';
import { LocationRetentionService } from './location-retention.service.js';

@ApiTags('live-location')
@ApiBearerAuth()
@Controller()
export class LocationsController {
  constructor(
    private readonly consents: LocationConsentService,
    private readonly ingest: LocationIngestService,
    private readonly retention: LocationRetentionService,
    private readonly checkpoints: CheckpointService,
    private readonly geofence: GeofenceService,
    private readonly fanout: LocationFanoutService,
  ) {}

  @Get('tour-groups/:groupId/location-consent')
  @ApiOperation({ summary: 'Read the current user location consent for a tour group' })
  getConsent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.consents.getMine(user, groupId);
  }

  @Post('tour-groups/:groupId/location-consent/grant')
  @ApiOperation({ summary: 'Grant explicit location consent for a tour group. Default is off.' })
  grantConsent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.consents.grant(user, groupId);
  }

  @Post('tour-groups/:groupId/location-consent/pause')
  @ApiOperation({ summary: 'Pause live location sharing for a tour group' })
  pauseConsent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.consents.pause(user, groupId);
  }

  @Post('tour-groups/:groupId/location-consent/resume')
  @ApiOperation({ summary: 'Resume live location sharing for a tour group' })
  resumeConsent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.consents.resume(user, groupId);
  }

  @Post('tour-groups/:groupId/location-consent/revoke')
  @ApiOperation({ summary: 'Revoke location consent and stop sharing for a tour group' })
  async revokeConsent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    const result = await this.consents.revoke(user, groupId);
    this.fanout.emitToGroup(groupId, 'location:stopped', { userId: user.id, tourGroupId: groupId });
    return result;
  }

  @Post('tour-groups/:groupId/locations')
  @ApiOperation({
    summary: 'HTTP fallback for location ingest. Requires active consent and an open tour window.',
  })
  async ingestLocation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Body() dto: IngestLocationDto,
  ) {
    const result = await this.ingest.ingest(user, groupId, dto);
    if (result.currentUpdated) {
      this.fanout.emitToGroup(groupId, 'location:updated', result.point);
    }
    return result;
  }

  @Get('tour-groups/:groupId/map')
  @ApiOperation({
    summary:
      'Authorized group map snapshot with consented member locations, meeting point, stops, and checkpoints',
  })
  getMap(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.ingest.getMapSnapshot(user, groupId);
  }

  @Get('tour-groups/:groupId/locations/history')
  @ApiOperation({ summary: 'List the current user location history for a tour group' })
  listHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.retention.listOwnHistory(user, groupId);
  }

  @Delete('tour-groups/:groupId/locations/history')
  @ApiOperation({ summary: 'Delete the current user location history for a tour group' })
  deleteHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.retention.deleteOwnHistory(user, groupId);
  }

  @Post('tour-groups/:groupId/checkpoints')
  @ApiOperation({ summary: 'Create a group checkpoint. Leaders only.' })
  createCheckpoint(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Body() dto: CreateCheckpointDto,
  ) {
    return this.checkpoints.create(user, groupId, dto);
  }

  @Post('tour-groups/:groupId/checkpoints/from-stops')
  @ApiOperation({ summary: 'Derive group checkpoints from tour stops. Leaders only.' })
  deriveCheckpoints(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.checkpoints.deriveFromStops(user, groupId);
  }

  @Get('tour-groups/:groupId/checkpoints')
  @ApiOperation({ summary: 'List group checkpoints' })
  listCheckpoints(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.checkpoints.list(user, groupId);
  }

  @Post('tour-groups/:groupId/checkpoints/:checkpointId/checkins')
  @ApiOperation({ summary: 'Check in at a checkpoint manually or by proximity' })
  checkIn(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Param('checkpointId', new ParseUUIDPipe()) checkpointId: string,
    @Body() dto: CheckinCheckpointDto,
  ) {
    return this.checkpoints.checkIn(user, groupId, checkpointId, dto);
  }

  @Get('tour-groups/:groupId/attendance')
  @ApiOperation({ summary: 'View checkpoint attendance. Leaders only.' })
  attendance(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.checkpoints.attendance(user, groupId);
  }

  @Post('tour-groups/:groupId/geofence-rules')
  @ApiOperation({ summary: 'Create a circular geofence or route-deviation rule. Leaders only.' })
  createRule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Body() dto: CreateGeofenceRuleDto,
  ) {
    return this.geofence.create(user, groupId, dto);
  }

  @Get('tour-groups/:groupId/geofence-rules')
  @ApiOperation({ summary: 'List geofence rules for a tour group' })
  listRules(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.geofence.listRules(user, groupId);
  }

  @Patch('tour-groups/:groupId/geofence-rules/:ruleId')
  @ApiOperation({ summary: 'Update a geofence rule. Leaders only.' })
  updateRule(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Param('ruleId', new ParseUUIDPipe()) ruleId: string,
    @Body() dto: UpdateGeofenceRuleDto,
  ) {
    return this.geofence.update(user, groupId, ruleId, dto);
  }

  @Get('tour-groups/:groupId/location-alerts')
  @ApiOperation({ summary: 'List location alerts for a tour group' })
  listAlerts(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.geofence.listAlerts(user, groupId);
  }

  @Post('tour-groups/:groupId/location-alerts/:alertId/acknowledge')
  @ApiOperation({ summary: 'Acknowledge a location alert. Leaders only.' })
  acknowledge(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Param('alertId', new ParseUUIDPipe()) alertId: string,
  ) {
    return this.geofence.acknowledge(user, groupId, alertId);
  }

  @Post('admin/locations/purge-expired')
  @Roles('PLATFORM_ADMIN')
  @ApiOperation({ summary: 'Purge expired location history according to the retention policy' })
  purgeExpired(@CurrentUser() user: AuthenticatedUser) {
    return this.retention.purgeExpired(user);
  }
}
