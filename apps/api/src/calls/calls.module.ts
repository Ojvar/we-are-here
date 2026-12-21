import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module.js';
import { DriverModeModule } from '../driver-mode/driver-mode.module.js';
import { GroupsModule } from '../groups/groups.module.js';
import { PlansModule } from '../plans/plans.module.js';
import { CallQualityService } from './call-quality.service.js';
import { CallsController } from './calls.controller.js';
import { CallsGateway } from './calls.gateway.js';
import { CallsService } from './calls.service.js';
import { PttService } from './ptt.service.js';

@Module({
  imports: [GroupsModule, ChatModule, DriverModeModule, PlansModule],
  controllers: [CallsController],
  providers: [CallsService, PttService, CallQualityService, CallsGateway],
  exports: [CallsService, PttService, CallQualityService],
})
export class CallsModule {}
