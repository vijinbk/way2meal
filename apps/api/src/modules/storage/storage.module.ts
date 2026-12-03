import { Global, Module } from '@nestjs/common';
import { Clock } from '../../common/clock/clock';
import { AppConfig } from '../../config/env';
import { DisabledStorageProvider, S3StorageProvider } from './s3-storage.provider';
import { STORAGE_PROVIDER } from './storage-provider';
import { UploadsController } from './uploads.controller';

@Global()
@Module({
  controllers: [UploadsController],
  providers: [
    {
      provide: STORAGE_PROVIDER,
      inject: [AppConfig, Clock],
      useFactory: ({ env }: AppConfig, clock: Clock) =>
        env.STORAGE_DRIVER === 's3'
          ? new S3StorageProvider(
              {
                endpoint: env.S3_ENDPOINT!,
                region: env.S3_REGION,
                bucket: env.S3_BUCKET!,
                accessKeyId: env.S3_ACCESS_KEY!,
                secretAccessKey: env.S3_SECRET_KEY!,
                forcePathStyle: env.S3_FORCE_PATH_STYLE,
              },
              clock,
            )
          : new DisabledStorageProvider(),
    },
  ],
  exports: [STORAGE_PROVIDER],
})
export class StorageModule {}
