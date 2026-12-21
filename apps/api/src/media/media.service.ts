import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AppConfigService } from '../config/app-config.service.js';
import { PrismaService } from '../database/prisma.service.js';
import type { MediaAsset } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from '../identity/auth-user.js';
import { STORAGE_ADAPTER } from '../integrations/adapter.tokens.js';
import { MockStorageAdapter } from '../integrations/mock-storage.adapter.js';
import type { StorageAdapter } from '../integrations/storage-adapter.js';
import { OrganizationAuthzService } from '../organizations/organization-authz.service.js';
import type { InitiateMediaUploadDto } from './dto/initiate-media-upload.dto.js';
import { MediaAccessService } from './media-access.service.js';
import { assertMediaChecksum, assertMediaMimeType, assertMediaSize } from './media-policy.js';

@Injectable()
export class MediaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
    private readonly access: MediaAccessService,
    private readonly orgAuthz: OrganizationAuthzService,
    private readonly mockStorage: MockStorageAdapter,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter,
  ) {}

  async initiateUpload(user: AuthenticatedUser, dto: InitiateMediaUploadDto) {
    assertMediaMimeType(dto.mimeType);
    assertMediaSize(dto.sizeBytes, this.config.mediaMaxBytes);
    assertMediaChecksum(dto.checksumSha256);

    const scope =
      dto.scope ?? (dto.tourGroupId ? 'GROUP' : dto.organizationId ? 'ORGANIZATION' : 'USER');
    if (scope === 'GROUP') {
      if (!dto.tourGroupId) {
        throw new BadRequestException('tourGroupId is required for GROUP media');
      }
      await this.access.requireAlbumParticipant(user, dto.tourGroupId);
    }
    if (scope === 'ORGANIZATION') {
      if (!dto.organizationId) {
        throw new BadRequestException('organizationId is required for ORGANIZATION media');
      }
      await this.orgAuthz.requireActiveMembership(dto.organizationId, user.id);
    }

    const assetId = randomUUID();
    const storageKey = `media/${user.id}/${assetId}`;
    const created = await this.prisma.mediaAsset.create({
      data: {
        id: assetId,
        ownerUserId: user.id,
        scope,
        storageKey,
        mimeType: dto.mimeType,
        sizeBytes: dto.sizeBytes,
        checksumSha256: dto.checksumSha256,
        visibility: dto.visibility ?? 'PRIVATE',
        status: 'PENDING_UPLOAD',
        ...(dto.tourGroupId ? { tourGroupId: dto.tourGroupId } : {}),
        ...(dto.organizationId ? { organizationId: dto.organizationId } : {}),
      },
    });

    const signed = await this.storage.createSignedUpload({
      objectKey: storageKey,
      contentType: dto.mimeType,
      expiresInSeconds: this.config.storageSignedUrlTtlSeconds,
      contentLength: dto.sizeBytes,
      checksumSha256: dto.checksumSha256,
    });

    await this.audit.record({
      actorUserId: user.id,
      action: 'MEDIA_UPLOAD_INITIATED',
      resourceType: 'media_asset',
      resourceId: created.id,
      ...(dto.organizationId ? { organizationId: dto.organizationId } : {}),
    });

    return {
      asset: this.serialize(created),
      uploadUrl: signed.uploadUrl,
      headers: signed.headers,
      expiresAt: signed.expiresAt,
      provider: this.storage.provider,
    };
  }

  async completeUpload(user: AuthenticatedUser, assetId: string) {
    const asset = await this.access.requireAsset(assetId);
    if (asset.ownerUserId !== user.id) {
      throw new ForbiddenException('You do not have access to this media asset');
    }
    if (asset.status === 'READY') {
      return this.serialize(asset);
    }
    if (asset.status !== 'PENDING_UPLOAD') {
      throw new ConflictException('Media asset cannot be completed from its current status');
    }

    const verified = await this.storage.verifyUpload({
      objectKey: asset.storageKey,
      expectedSizeBytes: asset.sizeBytes,
      expectedChecksumSha256: asset.checksumSha256,
      expectedContentType: asset.mimeType,
    });
    if (!verified.exists) {
      throw new ConflictException('Uploaded object was not found in storage');
    }
    if (verified.sizeBytes !== asset.sizeBytes) {
      await this.prisma.mediaAsset.update({
        where: { id: asset.id },
        data: { status: 'REJECTED' },
      });
      throw new BadRequestException('Uploaded object size does not match the declared size');
    }
    if (verified.checksumSha256 !== asset.checksumSha256) {
      await this.prisma.mediaAsset.update({
        where: { id: asset.id },
        data: { status: 'REJECTED' },
      });
      throw new BadRequestException(
        'Uploaded object checksum does not match the declared checksum',
      );
    }

    const updated = await this.prisma.mediaAsset.update({
      where: { id: asset.id },
      data: { status: 'READY', uploadedAt: new Date() },
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'MEDIA_UPLOAD_COMPLETED',
      resourceType: 'media_asset',
      resourceId: updated.id,
    });
    return this.serialize(updated);
  }

  async getMetadata(user: AuthenticatedUser, assetId: string) {
    const asset = await this.access.requireAsset(assetId);
    await this.access.requireDownloadAccess(user, asset);
    return this.serialize(asset);
  }

  async createDownloadUrl(user: AuthenticatedUser, assetId: string) {
    const asset = await this.access.requireAsset(assetId);
    if (asset.status !== 'READY') {
      throw new ConflictException('Media asset is not ready for download');
    }
    await this.access.requireDownloadAccess(user, asset);
    const signed = await this.storage.createSignedDownload({
      objectKey: asset.storageKey,
      expiresInSeconds: this.config.storageSignedUrlTtlSeconds,
      contentType: asset.mimeType,
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'MEDIA_DOWNLOAD_AUTHORIZED',
      resourceType: 'media_asset',
      resourceId: asset.id,
    });
    return {
      assetId: asset.id,
      downloadUrl: signed.downloadUrl,
      expiresAt: signed.expiresAt,
      mimeType: asset.mimeType,
    };
  }

  async putMockObject(token: string, contentBase64: string) {
    this.assertMockEnabled();
    const objectKey = this.mockStorage.consumeUploadToken(token);
    const bytes = Buffer.from(contentBase64, 'base64');
    if (bytes.length < 1) {
      throw new BadRequestException('Mock upload content is empty');
    }
    const asset = await this.prisma.mediaAsset.findUnique({ where: { storageKey: objectKey } });
    if (!asset) {
      throw new NotFoundException('Media asset was not found');
    }
    await this.mockStorage.putObject(objectKey, bytes, asset.mimeType);
    return { stored: true, sizeBytes: bytes.length };
  }

  async getMockObject(token: string) {
    this.assertMockEnabled();
    const objectKey = this.mockStorage.consumeDownloadToken(token);
    const stored = await this.mockStorage.getObject(objectKey);
    if (!stored) {
      throw new NotFoundException('Stored object was not found');
    }
    return stored;
  }

  serialize(asset: MediaAsset) {
    return {
      id: asset.id,
      ownerUserId: asset.ownerUserId,
      tourGroupId: asset.tourGroupId,
      organizationId: asset.organizationId,
      scope: asset.scope,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
      checksumSha256: asset.checksumSha256,
      visibility: asset.visibility,
      status: asset.status,
      uploadedAt: asset.uploadedAt?.toISOString() ?? null,
      createdAt: asset.createdAt.toISOString(),
    };
  }

  private assertMockEnabled(): void {
    if (this.config.isProduction || this.config.storageProvider !== 'mock') {
      throw new NotFoundException('Media asset was not found');
    }
  }
}
