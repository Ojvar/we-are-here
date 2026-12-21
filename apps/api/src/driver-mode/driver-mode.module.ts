import { Module } from '@nestjs/common';
import { GroupsModule } from '../groups/groups.module.js';
import { DriverModeController } from './driver-mode.controller.js';
import { DriverModeService } from './driver-mode.service.js';

@Module({
  imports: [GroupsModule],
  controllers: [DriverModeController],
  providers: [DriverModeService],
  exports: [DriverModeService],
})
export class DriverModeModule {}
