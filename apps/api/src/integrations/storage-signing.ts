import { hmacSha256Hex, safeEqualHex } from '../common/crypto/hash.js';

export interface SignedStorageToken {
  objectKey: string;
  expiresAtUnix: number;
  purpose: 'upload' | 'download';
}

export function signStorageToken(secret: string, token: SignedStorageToken): string {
  const payload = `${token.purpose}:${token.objectKey}:${token.expiresAtUnix}`;
  const signature = hmacSha256Hex(secret, payload);
  return Buffer.from(JSON.stringify({ ...token, signature }), 'utf8').toString('base64url');
}

export function verifyStorageToken(
  secret: string,
  encoded: string,
  purpose: SignedStorageToken['purpose'],
  nowUnix = Math.floor(Date.now() / 1000),
): SignedStorageToken {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as unknown;
  } catch {
    throw new Error('Signed storage token is invalid');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Signed storage token is invalid');
  }

  const record = parsed as Record<string, unknown>;
  if (
    typeof record.objectKey !== 'string' ||
    typeof record.expiresAtUnix !== 'number' ||
    typeof record.purpose !== 'string' ||
    typeof record.signature !== 'string'
  ) {
    throw new Error('Signed storage token is invalid');
  }

  if (record.purpose !== purpose) {
    throw new Error('Signed storage token purpose mismatch');
  }

  const expected = hmacSha256Hex(
    secret,
    `${record.purpose}:${record.objectKey}:${record.expiresAtUnix}`,
  );
  if (!safeEqualHex(expected, record.signature)) {
    throw new Error('Signed storage token signature mismatch');
  }

  if (record.expiresAtUnix < nowUnix) {
    throw new Error('Signed storage token has expired');
  }

  return {
    objectKey: record.objectKey,
    expiresAtUnix: record.expiresAtUnix,
    purpose,
  };
}
