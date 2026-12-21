import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

@Injectable()
export class ChatFanoutService {
  private server: Server | undefined;

  attach(server: Server): void {
    this.server = server;
  }

  conversationRoom(conversationId: string): string {
    return `conversation:${conversationId}`;
  }

  groupRoom(groupId: string): string {
    return `group:${groupId}`;
  }

  emitToConversation(conversationId: string, event: string, payload: unknown): void {
    this.server?.to(this.conversationRoom(conversationId)).emit(event, payload);
  }

  emitToGroup(groupId: string, event: string, payload: unknown): void {
    this.server?.to(this.groupRoom(groupId)).emit(event, payload);
  }
}
