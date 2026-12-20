import { Module } from '@nestjs/common';
import { ToursModule } from '../tours/tours.module.js';
import { GroupAuthzService } from './group-authz.service.js';
import { GroupsController } from './groups.controller.js';
import { GroupsService } from './groups.service.js';

@Module({
  imports: [ToursModule],
  controllers: [GroupsController],
  providers: [GroupsService, GroupAuthzService],
  exports: [GroupsService, GroupAuthzService],
})
export class GroupsModule {}
