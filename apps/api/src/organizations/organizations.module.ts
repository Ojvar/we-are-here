import { Module } from '@nestjs/common';
import { OrganizationAuthzService } from './organization-authz.service.js';
import { OrganizationsController } from './organizations.controller.js';
import { OrganizationsService } from './organizations.service.js';

@Module({
  controllers: [OrganizationsController],
  providers: [OrganizationsService, OrganizationAuthzService],
  exports: [OrganizationsService, OrganizationAuthzService],
})
export class OrganizationsModule {}
