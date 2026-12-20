import { Module } from '@nestjs/common';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { PlansModule } from '../plans/plans.module.js';
import { TourAuthzService } from './tour-authz.service.js';
import { ToursController } from './tours.controller.js';
import { ToursService } from './tours.service.js';

@Module({
  imports: [OrganizationsModule, PlansModule],
  controllers: [ToursController],
  providers: [ToursService, TourAuthzService],
  exports: [ToursService, TourAuthzService],
})
export class ToursModule {}
