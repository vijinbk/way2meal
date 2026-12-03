import { Module } from '@nestjs/common';
import { AddOnService } from '../addons/addon.service';
import { DeliveryService } from './delivery.service';

@Module({
  providers: [DeliveryService, AddOnService],
  exports: [DeliveryService, AddOnService],
})
export class DeliveriesModule {}
