import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ServiceUnavailableException } from '@nestjs/common';
import type { UploadTicket } from '@way2meal/shared';
import { Clock } from '../../common/clock/clock';
import type { StorageProvider } from './storage-provider';

export interface S3Settings {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

const UPLOAD_TTL_SECONDS = 600;
const READ_TTL_SECONDS = 600;

/**
 * S3-compatible storage. Uploads use presigned POST (not PUT) because its
 * policy can cap the file size and pin the content type server-side.
 */
export class S3StorageProvider implements StorageProvider {
  readonly enabled = true;
  private readonly client: S3Client;

  constructor(
    private readonly settings: S3Settings,
    private readonly clock: Clock,
  ) {
    this.client = new S3Client({
      endpoint: settings.endpoint,
      region: settings.region,
      forcePathStyle: settings.forcePathStyle,
      credentials: { accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey },
    });
  }

  async createUploadTicket(
    key: string,
    contentType: string,
    maxBytes: number,
  ): Promise<UploadTicket> {
    const { url, fields } = await createPresignedPost(this.client, {
      Bucket: this.settings.bucket,
      Key: key,
      Conditions: [
        ['content-length-range', 1, maxBytes],
        ['eq', '$Content-Type', contentType],
      ],
      Fields: { 'Content-Type': contentType },
      Expires: UPLOAD_TTL_SECONDS,
    });
    return {
      key,
      url,
      fields,
      maxBytes,
      expiresAt: new Date(this.clock.now().getTime() + UPLOAD_TTL_SECONDS * 1000).toISOString(),
    };
  }

  signedReadUrl(key: string): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.settings.bucket, Key: key }),
      {
        expiresIn: READ_TTL_SECONDS,
      },
    );
  }
}

/** Used when no bucket is configured: screenshots are optional, so payments still work. */
export class DisabledStorageProvider implements StorageProvider {
  readonly enabled = false;

  createUploadTicket(): Promise<UploadTicket> {
    throw new ServiceUnavailableException(
      'Photo upload is not available. You can submit the UPI reference without a screenshot.',
    );
  }

  signedReadUrl(): Promise<string> {
    throw new ServiceUnavailableException('File storage is not configured');
  }
}
