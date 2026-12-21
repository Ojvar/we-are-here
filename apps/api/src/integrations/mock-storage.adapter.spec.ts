import { createHash } from 'node:crypto';
import { MockStorageAdapter } from './mock-storage.adapter.js';
import { signStorageToken, verifyStorageToken } from './storage-signing.js';
import type { AppConfigService } from '../config/app-config.service.js';

function configStub(): AppConfigService {
  return {
    storageMockSigningSecret: 'test-storage-mock-signing-secret-32',
    storagePublicBaseUrl: 'http://localhost:3000',
    storageSignedUrlTtlSeconds: 120,
  } as AppConfigService;
}

describe('mock storage adapter', () => {
  it('stores bytes, verifies checksum, and expires signed tokens', async () => {
    const adapter = new MockStorageAdapter(configStub());
    const bytes = Buffer.from('phase7-photo');
    const checksum = createHash('sha256').update(bytes).digest('hex');
    const signed = await adapter.createSignedUpload({
      objectKey: 'media/user/asset',
      contentType: 'image/jpeg',
      expiresInSeconds: 120,
      contentLength: bytes.length,
      checksumSha256: checksum,
    });
    expect(signed.uploadUrl).toContain('/api/v1/media/mock-upload/');

    await adapter.putObject('media/user/asset', bytes, 'image/jpeg');
    const verified = await adapter.verifyUpload({
      objectKey: 'media/user/asset',
      expectedSizeBytes: bytes.length,
      expectedChecksumSha256: checksum,
      expectedContentType: 'image/jpeg',
    });
    expect(verified.exists).toBe(true);
    expect(verified.checksumSha256).toBe(checksum);

    const download = await adapter.createSignedDownload({
      objectKey: 'media/user/asset',
      expiresInSeconds: 120,
      contentType: 'image/jpeg',
    });
    expect(download.downloadUrl).toContain('/api/v1/media/mock-download/');
  });

  it('rejects expired signed storage tokens', () => {
    const token = signStorageToken('test-storage-mock-signing-secret-32', {
      objectKey: 'media/user/asset',
      expiresAtUnix: 10,
      purpose: 'download',
    });
    expect(() =>
      verifyStorageToken('test-storage-mock-signing-secret-32', token, 'download', 11),
    ).toThrow(/expired/);
  });
});
