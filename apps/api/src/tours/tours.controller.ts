import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { Public } from '../identity/decorators/public.decorator.js';
import { Roles } from '../identity/decorators/roles.decorator.js';
import { CreateTourCategoryDto } from './dto/create-tour-category.dto.js';
import { CreateTourDto } from './dto/create-tour.dto.js';
import { ListToursQueryDto } from './dto/list-tours-query.dto.js';
import { UpdateTourDto } from './dto/update-tour.dto.js';
import { ToursService } from './tours.service.js';

@ApiTags('tours')
@Controller()
export class ToursController {
  constructor(private readonly tours: ToursService) {}

  @Public()
  @Get('tour-categories')
  @ApiOperation({ summary: 'List active tour categories' })
  listCategories() {
    return this.tours.listCategories();
  }

  @Post('tour-categories')
  @Roles('PLATFORM_ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a tour category. PLATFORM_ADMIN only.' })
  createCategory(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateTourCategoryDto) {
    return this.tours.createCategory(user.id, dto);
  }

  @Public()
  @Get('tours')
  @ApiOperation({
    summary: 'Discover published tours with category, search, date, and price filters',
  })
  listPublic(@Query() query: ListToursQueryDto) {
    return this.tours.listPublic(query);
  }

  @Get('tours/mine')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List tours managed by the current leader or organization manager' })
  listManaged(@CurrentUser() user: AuthenticatedUser, @Query() query: ListToursQueryDto) {
    return this.tours.listManaged(user, query);
  }

  @Public()
  @Get('tours/:tourId')
  @ApiOperation({ summary: 'Read a published tour. Drafts and archives are not publicly visible.' })
  getPublic(@Param('tourId', new ParseUUIDPipe()) tourId: string) {
    return this.tours.getPublic(tourId);
  }

  @Get('managed-tours/:tourId')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Read a managed tour, including drafts. Cross-owner access is denied.' })
  getManaged(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tourId', new ParseUUIDPipe()) tourId: string,
  ) {
    return this.tours.getManaged(user, tourId);
  }

  @Post('tours')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a draft tour owned by a leader or organization' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateTourDto) {
    return this.tours.create(user, dto);
  }

  @Patch('tours/:tourId')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update a managed tour without breaking active bookings' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tourId', new ParseUUIDPipe()) tourId: string,
    @Body() dto: UpdateTourDto,
  ) {
    return this.tours.update(user, tourId, dto);
  }

  @Post('tours/:tourId/publish')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Publish a draft tour after entitlement checks' })
  publish(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tourId', new ParseUUIDPipe()) tourId: string,
  ) {
    return this.tours.publish(user, tourId);
  }

  @Post('tours/:tourId/archive')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Archive a tour that has no active bookings' })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tourId', new ParseUUIDPipe()) tourId: string,
  ) {
    return this.tours.archive(user, tourId);
  }
}
