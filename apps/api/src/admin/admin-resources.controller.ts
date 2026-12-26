import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { AdminResourceMutationsService } from './resources/admin-resource-mutations.service.js';
import { AdminResourceService } from './resources/admin-resource.service.js';
import { AdminResourceActionDto } from './dto/admin-resource-action.dto.js';
import { AdminResourceBulkDto } from './dto/admin-resource-bulk.dto.js';
import { AdminResourceListQueryDto } from './dto/admin-resource-list-query.dto.js';
import { AdminResourceWriteDto } from './dto/admin-resource-write.dto.js';
import { AdminReasonDto } from './dto/admin-reason.dto.js';

@ApiTags('admin-resources')
@ApiBearerAuth()
@Controller('admin/resources')
export class AdminResourcesController {
  constructor(
    private readonly resources: AdminResourceService,
    private readonly mutations: AdminResourceMutationsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List admin resources visible to the current operator' })
  catalog(@CurrentUser() user: AuthenticatedUser) {
    return this.resources.catalog(user);
  }

  @Get(':resource/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @ApiOperation({ summary: 'Export a resource as CSV using the same list query contract' })
  exportCsv(
    @CurrentUser() user: AuthenticatedUser,
    @Param('resource') resource: string,
    @Query() query: AdminResourceListQueryDto,
  ) {
    return this.resources.exportCsv(user, resource, query);
  }

  @Post(':resource/bulk')
  @ApiOperation({ summary: 'Run a bulk action against selected resource records' })
  bulk(
    @CurrentUser() user: AuthenticatedUser,
    @Param('resource') resource: string,
    @Body() dto: AdminResourceBulkDto,
  ) {
    return this.mutations.bulk(user, resource, dto);
  }

  @Post(':resource/purge-expired')
  @ApiOperation({ summary: 'Purge expired location history. PLATFORM_ADMIN only.' })
  purgeExpired(@CurrentUser() user: AuthenticatedUser, @Param('resource') resource: string) {
    return this.mutations.runAction(
      user,
      resource,
      '00000000-0000-4000-8000-000000000000',
      'purge-expired',
      {
        reason: 'Retention purge from admin console',
      },
    );
  }

  @Get(':resource')
  @ApiOperation({
    summary: 'List a resource with page, pageSize, sort, search, and JSON filters',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('resource') resource: string,
    @Query() query: AdminResourceListQueryDto,
  ) {
    return this.resources.list(user, resource, query);
  }

  @Post(':resource')
  @ApiOperation({ summary: 'Create a resource record when the domain allows it' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('resource') resource: string,
    @Body() dto: AdminResourceWriteDto,
  ) {
    return this.mutations.create(user, resource, dto);
  }

  @Get(':resource/:id')
  @ApiOperation({ summary: 'Read a resource record and related collections' })
  getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('resource') resource: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query('organizationId') organizationId?: string,
  ) {
    return this.resources.getById(user, resource, id, organizationId);
  }

  @Patch(':resource/:id')
  @ApiOperation({ summary: 'Update writable fields on a resource record' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('resource') resource: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdminResourceWriteDto,
  ) {
    return this.mutations.update(user, resource, id, dto);
  }

  @Delete(':resource/:id')
  @ApiOperation({ summary: 'Delete or moderate-delete a resource record' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('resource') resource: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AdminReasonDto,
  ) {
    return this.mutations.remove(user, resource, id, dto.reason);
  }

  @Post(':resource/:id/actions/:action')
  @ApiOperation({ summary: 'Run a domain action such as suspend, hide, or approve' })
  runAction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('resource') resource: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('action') action: string,
    @Body() dto: AdminResourceActionDto,
  ) {
    return this.mutations.runAction(user, resource, id, action, dto);
  }
}
