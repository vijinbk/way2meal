import { Body, Controller, Inject, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { uploadRequestSchema } from '@way2meal/shared';
import { createZodDto } from 'nestjs-zod';
import { AuthUser, CurrentUser } from '../../common/auth/decorators';
import { STORAGE_PROVIDER, StorageProvider } from './storage-provider';
import { MAX_SCREENSHOT_BYTES, paymentScreenshotKey } from './upload-keys';

class UploadRequestDto extends createZodDto(uploadRequestSchema) {}

@ApiTags('uploads')
@ApiBearerAuth()
@Controller('uploads')
export class UploadsController {
  constructor(@Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider) {}

  /** Returns a presigned POST for uploading one image directly to the bucket. */
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() body: UploadRequestDto) {
    const key = paymentScreenshotKey(user.id, body.contentType);
    return this.storage.createUploadTicket(key, body.contentType, MAX_SCREENSHOT_BYTES);
  }
}
