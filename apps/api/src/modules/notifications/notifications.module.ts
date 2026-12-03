import { Global, Module } from '@nestjs/common';
import { BroadcastController, NotificationsController } from './notifications.controller';
import { NotificationService } from './notification.service';

@Global()
@Module({
  controllers: [NotificationsController, BroadcastController],
  providers: [NotificationService],
  exports: [NotificationService],
})
export class NotificationsModule {}
