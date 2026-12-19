import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { GlobalRole } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { Roles } from '../identity/decorators/roles.decorator.js';
import { AssignRoleDto } from './dto/assign-role.dto.js';
import { UpdatePreferencesDto } from './dto/update-preferences.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UsersService } from './users.service.js';
import type { UserMeResponse } from './user.serializer.js';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Read the authenticated user profile, preferences, and roles' })
  getMe(@CurrentUser() user: AuthenticatedUser): Promise<UserMeResponse> {
    return this.usersService.getMe(user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update the authenticated user profile' })
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<UserMeResponse> {
    return this.usersService.updateProfile(user.id, dto);
  }

  @Patch('me/preferences')
  @ApiOperation({ summary: 'Update the authenticated user preferences' })
  updatePreferences(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdatePreferencesDto,
  ): Promise<UserMeResponse> {
    return this.usersService.updatePreferences(user.id, dto);
  }

  @Post(':userId/roles')
  @Roles('PLATFORM_ADMIN')
  @ApiOperation({ summary: 'Assign a global role. Restricted to PLATFORM_ADMIN.' })
  assignRole(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() dto: AssignRoleDto,
  ): Promise<UserMeResponse> {
    return this.usersService.assignRole(actor.id, userId, dto.role);
  }

  @Delete(':userId/roles/:role')
  @Roles('PLATFORM_ADMIN')
  @ApiOperation({ summary: 'Revoke a global role. Restricted to PLATFORM_ADMIN.' })
  revokeRole(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Param('role') role: GlobalRole,
  ): Promise<UserMeResponse> {
    return this.usersService.revokeRole(actor.id, userId, role);
  }
}
