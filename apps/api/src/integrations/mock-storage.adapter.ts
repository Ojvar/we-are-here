import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service.js';
import { signStorageToken, verifyStorageToken } from './storage-signing.js';
import type {
  SignedDownloadRequest,
  SignedDownloadResult,
  SignedUploadRequest,
  SignedUploadResult,
  StorageAdapter,
  StoredObject,
  VerifyUploadRequest,
  VerifyUploadResult,
} from './storage-adapter.js';

interface MockObject {
  bytes: Buffer;
  contentType: string;
}

/**
 * In-process sandbox storage for local development and CI.
 * Production refuses STORAGE_PROVIDER=mock.
 */
@Injectable()
export class MockStorageAdapter implements StorageAdapter {
  readonly provider = 'mock' as const;
  private readonly objects = new Map<string, MockObject>();

  constructor(private readonly config: AppConfigService) {}

  async createSignedUpload(request: SignedUploadRequest): Promise<SignedUploadResult> {
    const expiresAtUnix = Math.floor(Date.now() / 1000) + request.expiresInSeconds;
    const token = signStorageToken(this.config.storageMockSigningSecret, {
      objectKey: request.objectKey,
      expiresAtUnix,
      purpose: 'upload',
    });
    return {
      uploadUrl: `${this.config.storagePublicBaseUrl}/api/v1/media/mock-upload/${token}`,
      objectKey: request.objectKey,
      headers: {
        'Content-Type': request.contentType,
        'x-amz-checksum-sha256': request.checksumSha256,
      },
      expiresAt: new Date(expiresAtUnix * 1000).toISOString(),
    };
  }

  async verifyUpload(request: VerifyUploadRequest): Promise<VerifyUploadResult> {
    const stored = this.objects.get(request.objectKey);
    if (!stored) {
      return {
        exists: false,
        sizeBytes: 0,
        checksumSha256: '',
        contentType: '',
      };
    }
    return {
      exists: true,
      sizeBytes: stored.bytes.length,
      checksumSha256: createHash('sha256').update(stored.bytes).digest('hex'),
      contentType: stored.contentType,
    };
  }

  async createSignedDownload(request: SignedDownloadRequest): Promise<SignedDownloadResult> {
    const expiresAtUnix = Math.floor(Date.now() / 1000) + request.expiresInSeconds;
    const token = signStorageToken(this.config.storageMockSigningSecret, {
      objectKey: request.objectKey,
      expiresAtUnix,
      purpose: 'download',
    });
    return {
      downloadUrl: `${this.config.storagePublicBaseUrl}/api/v1/media/mock-download/${token}`,
      expiresAt: new Date(expiresAtUnix * 1000).toISOString(),
    };
  }

  async putObject(objectKey: string, bytes: Buffer, contentType: string): Promise<void> {
    this.objects.set(objectKey, { bytes, contentType });
  }

  async getObject(objectKey: string): Promise<StoredObject | undefined> {
    return this.objects.get(objectKey);
  }

  consumeUploadToken(token: string): string {
    return verifyStorageToken(this.config.storageMockSigningSecret, token, 'upload').objectKey;
  }

  consumeDownloadToken(token: string): string {
    return verifyStorageToken(this.config.storageMockSigningSecret, token, 'download').objectKey;
  }

  clear(): void {
    this.objects.clear();
  }
}
