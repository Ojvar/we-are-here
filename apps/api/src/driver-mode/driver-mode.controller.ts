import { Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ChatFanoutService } from '../chat/chat-fanout.service.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { DriverModeService } from './driver-mode.service.js';

@ApiTags('driver-mode')
@ApiBearerAuth()
@Controller()
export class DriverModeController {
  constructor(
    private readonly driverMode: DriverModeService,
    private readonly fanout: ChatFanoutService,
  ) {}

  @Get('tour-groups/:groupId/driver-mode')
  @ApiOperation({ summary: 'Read the current user Driver Mode state for a tour group' })
  getMine(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.driverMode.getMine(user, groupId);
  }

  @Get('tour-groups/:groupId/driver-mode/members')
  @ApiOperation({ summary: 'Leaders can list active Driver Mode sessions in their group' })
  listMembers(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    return this.driverMode.listForLeaders(user, groupId);
  }

  @Post('tour-groups/:groupId/driver-mode/enable')
  @ApiOperation({ summary: 'Enable Driver Mode for the current active group participant' })
  async enable(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    const state = await this.driverMode.enable(user, groupId);
    this.fanout.emitToGroup(groupId, 'driver-mode:updated', state);
    return state;
  }

  @Post('tour-groups/:groupId/driver-mode/disable')
  @ApiOperation({ summary: 'Disable Driver Mode for the current active group participant' })
  async disable(
    @CurrentUser() user: AuthenticatedUser,
    @Param('groupId', new ParseUUIDPipe()) groupId: string,
  ) {
    const state = await this.driverMode.disable(user, groupId);
    this.fanout.emitToGroup(groupId, 'driver-mode:updated', state);
    return state;
  }
}
