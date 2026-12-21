import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { CurrentUser } from '../identity/decorators/current-user.decorator.js';
import { Public } from '../identity/decorators/public.decorator.js';
import { InitiateMediaUploadDto } from './dto/initiate-media-upload.dto.js';
import { MockMediaUploadDto } from './dto/mock-media-upload.dto.js';
import { MediaService } from './media.service.js';

@ApiTags('media')
@Controller()
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Public()
  @Post('media/mock-upload/:token')
  @ApiOperation({
    summary: 'Sandbox-only mock upload using a signed token. Disabled in production.',
  })
  mockUpload(@Param('token') token: string, @Body() dto: MockMediaUploadDto) {
    return this.media.putMockObject(token, dto.contentBase64);
  }

  @Public()
  @Get('media/mock-download/:token')
  @ApiOperation({
    summary: 'Sandbox-only mock download using a short-lived signed token. Disabled in production.',
  })
  async mockDownload(@Param('token') token: string) {
    const stored = await this.media.getMockObject(token);
    return {
      contentType: stored.contentType,
      contentBase64: stored.bytes.toString('base64'),
      sizeBytes: stored.bytes.length,
    };
  }

  @Post('media/uploads')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Initiate a private-by-default media upload and return a signed URL' })
  initiate(@CurrentUser() user: AuthenticatedUser, @Body() dto: InitiateMediaUploadDto) {
    return this.media.initiateUpload(user, dto);
  }

  @Post('media/:assetId/complete')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify the uploaded object checksum and mark the asset ready' })
  complete(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
  ) {
    return this.media.completeUpload(user, assetId);
  }

  @Get('media/:assetId')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Read media metadata after resource-level authorization' })
  getMetadata(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
  ) {
    return this.media.getMetadata(user, assetId);
  }

  @Post('media/:assetId/download-url')
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Issue a short-lived signed download URL after authorization. Private media is never public.',
  })
  downloadUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
  ) {
    return this.media.createDownloadUrl(user, assetId);
  }
}
