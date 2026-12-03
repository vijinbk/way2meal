import type { UploadTicket } from '@way2meal/shared';

/**
 * File storage seam. Phase 1: an S3-compatible bucket (MinIO locally,
 * Cloudflare R2 or AWS S3 in production) or none at all. Callers never
 * touch the S3 SDK directly.
 */
export interface StorageProvider {
  /** False when no bucket is configured; uploads are then unavailable. */
  readonly enabled: boolean;
  /** A short-lived ticket the client uses to upload one file straight to the bucket. */
  createUploadTicket(key: string, contentType: string, maxBytes: number): Promise<UploadTicket>;
  /** A short-lived URL to view a private file (e.g. a payment screenshot in the admin panel). */
  signedReadUrl(key: string): Promise<string>;
}

export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');
