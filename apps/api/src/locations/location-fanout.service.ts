import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

@Injectable()
export class LocationFanoutService {
  private server: Server | undefined;

  attach(server: Server): void {
    this.server = server;
  }

  emitToGroup(groupId: string, event: string, payload: unknown): void {
    this.server?.to(this.roomName(groupId)).emit(event, payload);
  }

  roomName(groupId: string): string {
    return `group:${groupId}`;
  }
}
