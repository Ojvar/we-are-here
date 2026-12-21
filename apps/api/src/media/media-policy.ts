import { BadRequestException } from '@nestjs/common';

export const MEDIA_MIME_ALLOWLIST = new Set(['image/jpeg', 'image/png', 'image/webp', 'video/mp4']);

const CHECKSUM_PATTERN = /^[a-f0-9]{64}$/;

export function assertMediaMimeType(mimeType: string): void {
  if (!MEDIA_MIME_ALLOWLIST.has(mimeType)) {
    throw new BadRequestException('Media mimeType is not allowed');
  }
}

export function assertMediaSize(sizeBytes: number, maxBytes: number): void {
  if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > maxBytes) {
    throw new BadRequestException('Media sizeBytes is outside the allowed range');
  }
}

export function assertMediaChecksum(checksumSha256: string): void {
  if (!CHECKSUM_PATTERN.test(checksumSha256)) {
    throw new BadRequestException('Media checksumSha256 must be a SHA-256 hex digest');
  }
}

export function isPubliclyVisibleMemory(input: {
  visibility: string;
  moderationStatus: string;
  ownerPublicConsent: boolean;
}): boolean {
  return (
    input.visibility === 'PUBLIC_APPROVED' &&
    input.moderationStatus === 'APPROVED' &&
    input.ownerPublicConsent
  );
}
