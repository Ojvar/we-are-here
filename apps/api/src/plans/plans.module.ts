import { Module } from '@nestjs/common';
import { AdminPlansController } from './admin-plans.controller.js';
import { EntitlementsService } from './entitlements.service.js';
import { PlansController } from './plans.controller.js';
import { PlansService } from './plans.service.js';

@Module({
  controllers: [PlansController, AdminPlansController],
  providers: [PlansService, EntitlementsService],
  exports: [PlansService, EntitlementsService],
})
export class PlansModule {}
