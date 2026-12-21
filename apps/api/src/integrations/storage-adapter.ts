export interface SignedUploadRequest {
  objectKey: string;
  contentType: string;
  expiresInSeconds: number;
  contentLength: number;
  checksumSha256: string;
}

export interface SignedUploadResult {
  uploadUrl: string;
  objectKey: string;
  headers: Record<string, string>;
  expiresAt: string;
}

export interface VerifyUploadRequest {
  objectKey: string;
  expectedSizeBytes: number;
  expectedChecksumSha256: string;
  expectedContentType: string;
}

export interface VerifyUploadResult {
  exists: boolean;
  sizeBytes: number;
  checksumSha256: string;
  contentType: string;
}

export interface SignedDownloadRequest {
  objectKey: string;
  expiresInSeconds: number;
  contentType: string;
}

export interface SignedDownloadResult {
  downloadUrl: string;
  expiresAt: string;
}

export interface StoredObject {
  bytes: Buffer;
  contentType: string;
}

/**
 * Replaceable S3-compatible object storage boundary.
 * Domain modules must not import provider SDKs directly.
 */
export interface StorageAdapter {
  readonly provider: 'mock' | 's3';
  createSignedUpload(request: SignedUploadRequest): Promise<SignedUploadResult>;
  verifyUpload(request: VerifyUploadRequest): Promise<VerifyUploadResult>;
  createSignedDownload(request: SignedDownloadRequest): Promise<SignedDownloadResult>;
  putObject?(objectKey: string, bytes: Buffer, contentType: string): Promise<void>;
  getObject?(objectKey: string): Promise<StoredObject | undefined>;
}
