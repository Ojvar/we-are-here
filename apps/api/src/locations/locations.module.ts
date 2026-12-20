import { Module } from '@nestjs/common';
import { GroupsModule } from '../groups/groups.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { CheckpointService } from './checkpoint.service.js';
import { GeofenceService } from './geofence.service.js';
import { LocationAccessService } from './location-access.service.js';
import { LocationAuthService } from './location-auth.service.js';
import { LocationConsentService } from './location-consent.service.js';
import { LocationFanoutService } from './location-fanout.service.js';
import { LocationIngestService } from './location-ingest.service.js';
import { LocationRetentionService } from './location-retention.service.js';
import { LocationGateway } from './location.gateway.js';
import { LocationsController } from './locations.controller.js';

@Module({
  imports: [GroupsModule, IdentityModule],
  controllers: [LocationsController],
  providers: [
    LocationAccessService,
    LocationAuthService,
    LocationConsentService,
    LocationIngestService,
    LocationRetentionService,
    LocationFanoutService,
    CheckpointService,
    GeofenceService,
    LocationGateway,
  ],
  exports: [LocationConsentService, LocationRetentionService],
})
export class LocationsModule {}
