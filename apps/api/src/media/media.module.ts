import { Module } from '@nestjs/common';
import { GroupsModule } from '../groups/groups.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { MediaAccessService } from './media-access.service.js';
import { MediaController } from './media.controller.js';
import { MediaService } from './media.service.js';

@Module({
  imports: [GroupsModule, OrganizationsModule],
  controllers: [MediaController],
  providers: [MediaService, MediaAccessService],
  exports: [MediaService, MediaAccessService],
})
export class MediaModule {}
