import { Global, Module } from '@nestjs/common';
import { ChatFanoutService } from '../chat/chat-fanout.service.js';

@Global()
@Module({
  providers: [ChatFanoutService],
  exports: [ChatFanoutService],
})
export class RealtimeModule {}
