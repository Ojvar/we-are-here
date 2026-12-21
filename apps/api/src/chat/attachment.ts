import { BadRequestException } from '@nestjs/common';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'audio/mpeg',
  'audio/ogg',
  'application/pdf',
]);

const CHECKSUM_PATTERN = /^[a-f0-9]{64}$/;

export interface ChatAttachmentInput {
  url?: string;
  mimeType?: string;
  sizeBytes?: number;
  checksum?: string;
}

export interface ChatAttachmentMetadata {
  url: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
}

export function parseAttachment(
  input: ChatAttachmentInput | undefined,
  maxBytes: number,
): ChatAttachmentMetadata | undefined {
  if (!input) {
    return undefined;
  }

  const hasAny =
    input.url !== undefined ||
    input.mimeType !== undefined ||
    input.sizeBytes !== undefined ||
    input.checksum !== undefined;
  if (!hasAny) {
    return undefined;
  }

  if (!input.url || !input.mimeType || input.sizeBytes === undefined || !input.checksum) {
    throw new BadRequestException(
      'Attachment metadata requires url, mimeType, sizeBytes, and checksum',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(input.url);
  } catch {
    throw new BadRequestException('Attachment url must be a valid URL');
  }
  if (parsed.protocol !== 'https:') {
    throw new BadRequestException('Attachment url must use https');
  }
  if (input.url.length > 2048) {
    throw new BadRequestException('Attachment url is too long');
  }
  if (!ALLOWED_MIME_TYPES.has(input.mimeType)) {
    throw new BadRequestException('Attachment mimeType is not allowed');
  }
  if (!Number.isInteger(input.sizeBytes) || input.sizeBytes < 1 || input.sizeBytes > maxBytes) {
    throw new BadRequestException('Attachment sizeBytes is outside the allowed range');
  }
  if (!CHECKSUM_PATTERN.test(input.checksum)) {
    throw new BadRequestException('Attachment checksum must be a SHA-256 hex digest');
  }

  return {
    url: input.url,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    checksum: input.checksum,
  };
}
