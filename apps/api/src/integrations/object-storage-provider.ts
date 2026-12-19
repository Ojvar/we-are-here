export interface SignedUploadRequest {
  objectKey: string;
  contentType: string;
  expiresInSeconds: number;
}

export interface SignedUploadResult {
  uploadUrl: string;
  objectKey: string;
}

/**
 * S3-compatible object storage boundary. Local development uses MinIO.
 * Production may bind a regional S3-compatible provider.
 */
export interface ObjectStorageProvider {
  createSignedUpload(request: SignedUploadRequest): Promise<SignedUploadResult>;
}
