import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import type { IngestLocationDto } from './dto/ingest-location.dto.js';
import { LocationAccessService } from './location-access.service.js';
import { LocationAuthService } from './location-auth.service.js';
import { LocationConsentService } from './location-consent.service.js';
import { LocationFanoutService } from './location-fanout.service.js';
import { LocationIngestService } from './location-ingest.service.js';

interface AuthenticatedSocket extends Socket {
  data: {
    user?: AuthenticatedUser;
  };
}

@WebSocketGateway({
  namespace: '/location',
  cors: { origin: true, credentials: true },
})
export class LocationGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(LocationGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly auth: LocationAuthService,
    private readonly access: LocationAccessService,
    private readonly ingest: LocationIngestService,
    private readonly consents: LocationConsentService,
    private readonly fanout: LocationFanoutService,
  ) {}

  afterInit(server: Server): void {
    this.fanout.attach(server);
  }

  async handleConnection(client: AuthenticatedSocket): Promise<void> {
    try {
      const token = this.readToken(client);
      if (!token) {
        client.disconnect(true);
        return;
      }
      client.data.user = await this.auth.authenticateAccessToken(token);
    } catch {
      client.disconnect(true);
    }
  }

  @SubscribeMessage('group:join')
  async joinGroup(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: { groupId?: string },
  ) {
    const user = await this.requireUser(client);
    const groupId = body.groupId;
    if (!groupId) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'groupId is required' };
    }
    try {
      const group = await this.access.requireGroup(groupId);
      await this.access.requireActiveParticipant(user, group);
      await client.join(this.fanout.roomName(groupId));
      return { ok: true, room: this.fanout.roomName(groupId) };
    } catch (error) {
      return this.toError(error);
    }
  }

  @SubscribeMessage('group:leave')
  async leaveGroup(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: { groupId?: string },
  ) {
    const groupId = body.groupId;
    if (!groupId) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'groupId is required' };
    }
    await client.leave(this.fanout.roomName(groupId));
    return { ok: true };
  }

  @SubscribeMessage('location:update')
  async updateLocation(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: IngestLocationDto & { groupId?: string },
  ) {
    const user = await this.requireUser(client);
    if (!body.groupId) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'groupId is required' };
    }
    try {
      const result = await this.ingest.ingest(user, body.groupId, body);
      if (result.currentUpdated) {
        this.fanout.emitToGroup(body.groupId, 'location:updated', result.point);
      }
      return { ok: true, ...result };
    } catch (error) {
      if (this.isConsentOrWindowError(error)) {
        this.fanout.emitToGroup(body.groupId, 'location:stopped', {
          userId: user.id,
          tourGroupId: body.groupId,
        });
        await this.consents.stopSharing(body.groupId, user.id);
      }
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

  private isConsentOrWindowError(error: unknown): boolean {
    if (!(error instanceof Error)) {
      return false;
    }
    return (
      error.message.includes('consent') ||
      error.message.includes('Location tracking is not permitted')
    );
  }

  private toError(error: unknown): { ok: false; code: string; message: string } {
    if (error instanceof Error) {
      this.logger.debug('location websocket request rejected');
      const status =
        'status' in error && typeof error.status === 'number' ? error.status : undefined;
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
