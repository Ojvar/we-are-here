export type {
  SignedDownloadRequest,
  SignedDownloadResult,
  SignedUploadRequest,
  SignedUploadResult,
  StorageAdapter,
  VerifyUploadRequest,
  VerifyUploadResult,
} from './storage-adapter.js';

/** @deprecated Use StorageAdapter. Retained as the Phase 1 adapter alias. */
export type { StorageAdapter as ObjectStorageProvider } from './storage-adapter.js';
