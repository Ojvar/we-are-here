import { createHash } from 'node:crypto';
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service.js';
import type {
  SignedDownloadRequest,
  SignedDownloadResult,
  SignedUploadRequest,
  SignedUploadResult,
  StorageAdapter,
  VerifyUploadRequest,
  VerifyUploadResult,
} from './storage-adapter.js';

@Injectable()
export class S3StorageAdapter implements StorageAdapter {
  readonly provider = 's3' as const;
  private readonly client: S3Client;

  constructor(private readonly config: AppConfigService) {
    this.client = new S3Client({
      region: this.config.storageRegion,
      ...(this.config.storageEndpoint ? { endpoint: this.config.storageEndpoint } : {}),
      forcePathStyle: this.config.storageForcePathStyle,
      credentials: {
        accessKeyId: this.config.storageAccessKey,
        secretAccessKey: this.config.storageSecretKey,
      },
    });
  }

  async createSignedUpload(request: SignedUploadRequest): Promise<SignedUploadResult> {
    const command = new PutObjectCommand({
      Bucket: this.config.storageBucket,
      Key: request.objectKey,
      ContentType: request.contentType,
      ContentLength: request.contentLength,
      ChecksumSHA256: Buffer.from(request.checksumSha256, 'hex').toString('base64'),
    });
    const uploadUrl = await getSignedUrl(this.client, command, {
      expiresIn: request.expiresInSeconds,
    });
    return {
      uploadUrl,
      objectKey: request.objectKey,
      headers: {
        'Content-Type': request.contentType,
      },
      expiresAt: new Date(Date.now() + request.expiresInSeconds * 1000).toISOString(),
    };
  }

  async verifyUpload(request: VerifyUploadRequest): Promise<VerifyUploadResult> {
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.config.storageBucket,
          Key: request.objectKey,
        }),
      );
    } catch {
      return {
        exists: false,
        sizeBytes: 0,
        checksumSha256: '',
        contentType: '',
      };
    }

    const object = await this.client.send(
      new GetObjectCommand({
        Bucket: this.config.storageBucket,
        Key: request.objectKey,
      }),
    );
    if (!object.Body) {
      return {
        exists: false,
        sizeBytes: 0,
        checksumSha256: '',
        contentType: '',
      };
    }
    const bytes = Buffer.from(await object.Body.transformToByteArray());
    return {
      exists: true,
      sizeBytes: bytes.length,
      checksumSha256: createHash('sha256').update(bytes).digest('hex'),
      contentType: object.ContentType ?? request.expectedContentType,
    };
  }

  async createSignedDownload(request: SignedDownloadRequest): Promise<SignedDownloadResult> {
    const command = new GetObjectCommand({
      Bucket: this.config.storageBucket,
      Key: request.objectKey,
      ResponseContentType: request.contentType,
    });
    const downloadUrl = await getSignedUrl(this.client, command, {
      expiresIn: request.expiresInSeconds,
    });
    return {
      downloadUrl,
      expiresAt: new Date(Date.now() + request.expiresInSeconds * 1000).toISOString(),
    };
  }
}
