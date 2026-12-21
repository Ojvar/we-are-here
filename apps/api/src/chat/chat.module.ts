import { Module } from '@nestjs/common';
import { DriverModeModule } from '../driver-mode/driver-mode.module.js';
import { GroupsModule } from '../groups/groups.module.js';
import { IdentityModule } from '../identity/identity.module.js';
import { ChatAccessService } from './chat-access.service.js';
import { ChatAuthService } from './chat-auth.service.js';
import { ChatController } from './chat.controller.js';
import { ChatGateway } from './chat.gateway.js';
import { ChatService } from './chat.service.js';

@Module({
  imports: [GroupsModule, IdentityModule, DriverModeModule],
  controllers: [ChatController],
  providers: [ChatAccessService, ChatAuthService, ChatService, ChatGateway],
  exports: [ChatAccessService, ChatAuthService, ChatService],
})
export class ChatModule {}
