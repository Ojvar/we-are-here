import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ChatFanoutService } from '../chat/chat-fanout.service.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { CallQualityService } from './call-quality.service.js';
import { CallsService } from './calls.service.js';
import { ReportCallQualityDto } from './dto/report-call-quality.dto.js';
import { StartCallDto } from './dto/start-call.dto.js';
import { PttService } from './ptt.service.js';

@ApiTags('calls')
@ApiBearerAuth()
@Controller()
export class CallsController {
  constructor(
    private readonly calls: CallsService,
    private readonly ptt: PttService,
    private readonly quality: CallQualityService,
    private readonly fanout: ChatFanoutService,
  ) {}

  @Post('tour-groups/:groupId/calls')
  @ApiOperation({ summary: 'Start a voice, video, or PTT call session for a tour group' })
  async start(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Body() body: StartCallDto,
  ) {
    const session = await this.calls.start(user, groupId, body.kind);
    this.fanout.emitToGroup(groupId, 'call:started', session);
    return session;
  }

  @Get('tour-groups/:groupId/calls')
  @ApiOperation({ summary: 'List call sessions for an authorized tour group' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.calls.list(user, groupId);
  }

  @Get('tour-groups/:groupId/calls/:sessionId')
  @ApiOperation({ summary: 'Read a call session after group membership checks' })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
  ) {
    return this.calls.get(user, groupId, sessionId);
  }

  @Post('tour-groups/:groupId/calls/:sessionId/end')
  @ApiOperation({ summary: 'End a call session. Leaders and tour managers only.' })
  async end(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
  ) {
    const session = await this.calls.end(user, groupId, sessionId);
    this.fanout.emitToGroup(groupId, 'call:ended', session);
    return session;
  }

  @Post('tour-groups/:groupId/calls/:sessionId/token')
  @ApiOperation({
    summary: 'Issue a resource-authorized LiveKit token for an active group call session',
  })
  issueToken(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
  ) {
    return this.calls.issueToken(user, groupId, sessionId);
  }

  @Get('tour-groups/:groupId/calls/:sessionId/ptt')
  @ApiOperation({ summary: 'Read the current PTT floor holder' })
  pttStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
  ) {
    return this.ptt.status(user, groupId, sessionId);
  }

  @Post('tour-groups/:groupId/calls/:sessionId/ptt/acquire')
  @ApiOperation({ summary: 'Acquire the atomic single-speaker PTT floor' })
  async acquire(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
  ) {
    const floor = await this.ptt.acquire(user, groupId, sessionId);
    this.fanout.emitToGroup(groupId, 'ptt:floor', floor);
    return floor;
  }

  @Post('tour-groups/:groupId/calls/:sessionId/ptt/release')
  @ApiOperation({ summary: 'Release the PTT floor held by the current user' })
  async release(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
  ) {
    const floor = await this.ptt.release(user, groupId, sessionId);
    this.fanout.emitToGroup(groupId, 'ptt:floor', floor);
    return floor;
  }

  @Post('tour-groups/:groupId/calls/:sessionId/ptt/force-release')
  @ApiOperation({ summary: 'Leader force-release of the current PTT floor holder' })
  async forceRelease(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
  ) {
    const floor = await this.ptt.forceRelease(user, groupId, sessionId);
    this.fanout.emitToGroup(groupId, 'ptt:floor', floor);
    return floor;
  }

  @Post('tour-groups/:groupId/calls/:sessionId/quality')
  @ApiOperation({ summary: 'Report call connection quality or failure telemetry' })
  async reportQuality(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
    @Param('sessionId', new ParseUUIDPipe()) sessionId: string,
    @Body() body: ReportCallQualityDto,
  ) {
    const event = await this.quality.report(user, groupId, sessionId, body);
    this.fanout.emitToGroup(groupId, 'call:quality', event);
    return event;
  }
}
