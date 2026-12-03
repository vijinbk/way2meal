import { Global, Module } from '@nestjs/common';
import { SettingsAdminController } from './settings-admin.controller';
import { SettingsService } from './settings.service';

@Global()
@Module({
  controllers: [SettingsAdminController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
