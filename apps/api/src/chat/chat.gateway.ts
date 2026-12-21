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
import { ChatAccessService } from './chat-access.service.js';
import { ChatAuthService } from './chat-auth.service.js';
import { ChatFanoutService } from './chat-fanout.service.js';
import { ChatService, type SendChatMessageInput } from './chat.service.js';

interface AuthenticatedSocket extends Socket {
  data: {
    user?: AuthenticatedUser;
  };
}

@WebSocketGateway({
  namespace: '/chat',
  cors: { origin: true, credentials: true },
})
export class ChatGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(ChatGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly auth: ChatAuthService,
    private readonly access: ChatAccessService,
    private readonly chat: ChatService,
    private readonly fanout: ChatFanoutService,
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

  @SubscribeMessage('conversation:join')
  async joinConversation(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: { conversationId?: string },
  ) {
    const user = await this.requireUser(client);
    if (!body.conversationId) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'conversationId is required' };
    }
    try {
      const conversation = await this.access.requireConversation(body.conversationId);
      await this.access.requireConversationAccess(user, conversation);
      await client.join(this.fanout.conversationRoom(conversation.id));
      if (conversation.tourGroupId) {
        await client.join(this.fanout.groupRoom(conversation.tourGroupId));
      }
      return { ok: true, room: this.fanout.conversationRoom(conversation.id) };
    } catch (error) {
      return this.toError(error);
    }
  }

  @SubscribeMessage('conversation:leave')
  async leaveConversation(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: { conversationId?: string },
  ) {
    if (!body.conversationId) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'conversationId is required' };
    }
    await client.leave(this.fanout.conversationRoom(body.conversationId));
    return { ok: true };
  }

  @SubscribeMessage('group:join')
  async joinGroup(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: { groupId?: string },
  ) {
    const user = await this.requireUser(client);
    if (!body.groupId) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'groupId is required' };
    }
    try {
      await this.access.requireActiveGroupParticipant(user, body.groupId);
      await client.join(this.fanout.groupRoom(body.groupId));
      return { ok: true, room: this.fanout.groupRoom(body.groupId) };
    } catch (error) {
      return this.toError(error);
    }
  }

  @SubscribeMessage('message:send')
  async sendMessage(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() body: SendChatMessageInput & { conversationId?: string },
  ) {
    const user = await this.requireUser(client);
    if (!body.conversationId || !body.clientMessageId) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: 'conversationId and clientMessageId are required',
      };
    }
    try {
      const result = await this.chat.sendMessage(user, body.conversationId, body);
      if (!result.duplicate) {
        this.fanout.emitToConversation(body.conversationId, 'message:created', result.message);
      }
      return { ok: true, ...result };
    } catch (error) {
      return this.toError(error);
    }
  }

  @SubscribeMessage('receipt:update')
  async updateReceipt(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody()
    body: { conversationId?: string; messageIds?: string[]; status?: 'DELIVERED' | 'READ' },
  ) {
    const user = await this.requireUser(client);
    if (!body.conversationId || !body.messageIds || !body.status) {
      return {
        ok: false,
        code: 'VALIDATION_ERROR',
        message: 'conversationId, messageIds, and status are required',
      };
    }
    try {
      const result = await this.chat.updateReceipts(user, body.conversationId, {
        messageIds: body.messageIds,
        status: body.status,
      });
      this.fanout.emitToConversation(body.conversationId, 'receipt:updated', result);
      return { ok: true, ...result };
    } catch (error) {
      return this.toError(error);
    }
  }

  @SubscribeMessage('conversation:catchup')
  async catchUp(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody()
    body: { conversationId?: string; afterMessageId?: string; after?: string; limit?: number },
  ) {
    const user = await this.requireUser(client);
    if (!body.conversationId) {
      return { ok: false, code: 'VALIDATION_ERROR', message: 'conversationId is required' };
    }
    try {
      const result = await this.chat.catchUp(user, body.conversationId, body);
      return { ok: true, ...result };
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
      this.logger.debug('chat websocket request rejected');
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
