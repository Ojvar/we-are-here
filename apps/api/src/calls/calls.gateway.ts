import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { ChatAuthService } from '../chat/chat-auth.service.js';
import { ChatFanoutService } from '../chat/chat-fanout.service.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CallQualityService } from './call-quality.service.js';
import { PttService } from './ptt.service.js';

interface AuthenticatedSocket extends Socket {
  data: {
    user?: AuthenticatedUser;
  };
}

@WebSocketGateway({
  namespace: '/chat',
  cors: { origin: true, credentials: true },
})
export class CallsGateway implements OnGatewayInit {
  private readonly logger = new Logger(CallsGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly auth: ChatAuthService,
    private readonly fanout: ChatFanoutService,
    private readonly ptt: PttService,
    private readonly quality: CallQualityService,
  ) {}

  afterInit(server: Server): void {
    this.fanout.attach(server);
  }

  @SubscribeMessage('ptt:acquire')
  async acquireFloor(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: { groupId?: string; sessionId?: string },
  ) {
    return this.handlePtt(client, body, 'acquire');
  }

  @SubscribeMessage('ptt:release')
  async releaseFloor(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: { groupId?: string; sessionId?: string },
  ) {
    return this.handlePtt(client, body, 'release');
  }

  @SubscribeMessage('call:quality')
  async reportQuality(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody()
    body: {
      groupId?: string;
      sessionId?: string;
      type?: 'QUALITY_DEGRADED' | 'RECONNECTING' | 'ICE_FAILED' | 'DISCONNECTED';
      packetLossPct?: number;
      rttMs?: number;
      jitterMs?: number;
    },
  ) {
    const user = await this.requireUser(client);
    if (!body.groupId || !body.sessionId || !body.type) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: 'groupId, sessionId, and type are required',
      };
    }
    try {
      const event = await this.quality.report(user, body.groupId, body.sessionId, {
        type: body.type,
        ...(body.packetLossPct !== undefined ? { packetLossPct: body.packetLossPct } : {}),
        ...(body.rttMs !== undefined ? { rttMs: body.rttMs } : {}),
        ...(body.jitterMs !== undefined ? { jitterMs: body.jitterMs } : {}),
      });
      this.fanout.emitToGroup(body.groupId, 'call:quality', event);
      return { ok: true, ...event };
    } catch (error) {
      return this.toError(error);
    }
  }

  private async handlePtt(
    client: AuthenticatedSocket,
    body: { groupId?: string; sessionId?: string },
    action: 'acquire' | 'release',
  ) {
    const user = await this.requireUser(client);
    if (!body.groupId || !body.sessionId) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'groupId and sessionId are required' };
    }
    try {
      const floor =
        action === 'acquire'
          ? await this.ptt.acquire(user, body.groupId, body.sessionId)
          : await this.ptt.release(user, body.groupId, body.sessionId);
      this.fanout.emitToGroup(body.groupId, 'ptt:floor', floor);
      return { ok: true, ...floor };
    } catch (error) {
      return this.toError(error);
    }
  }

  private async requireUser(client: AuthenticatedSocket): Promise<AuthenticatedUser> {
    if (client.data.user) {
      return client.data.user;
    }
    const token = this.readToken(client);
    if (!token) {
      client.disconnect(true);
      throw new Error('Authentication required');
    }
    client.data.user = await this.auth.authenticateAccessToken(token);
    return client.data.user;
  }

  private readToken(client: Socket): string | undefined {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.length > 0) {
      return authToken;
    }
    const header = client.handshake.headers.authorization;
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
      return header.slice('Bearer '.length);
    }
    return undefined;
  }

  private toError(error: unknown): { ok: false; code: string; message: string } {
    if (error instanceof Error) {
      this.logger.debug('call websocket request rejected');
      const status =
        'status' in error && typeof error.status === 'number' ? error.status : undefined;
      const response =
        'getResponse' in error && typeof error.getResponse === 'function'
          ? (error.getResponse() as { code?: string; message?: string })
          : undefined;
      if (response?.code) {
        return { ok: false, code: response.code, message: response.message ?? error.message };
      }
      if (status === 403) {
        return { ok: false, code: 'FORBIDDEN', message: error.message };
      }
      if (status === 404) {
        return { ok: false, code: 'NOT_FOUND', message: error.message };
      }
      if (status === 409) {
        return { ok: false, code: 'CONFLICT', message: error.message };
      }
      return { ok: false, code: 'VALIDATION_ERROR', message: error.message };
    }
    return { ok: false, code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' };
  }
}
