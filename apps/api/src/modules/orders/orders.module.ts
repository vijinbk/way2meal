import { Module } from '@nestjs/common';
import { DeliveriesModule } from '../deliveries/deliveries.module';
import { DeliveryAddOnsController, OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [DeliveriesModule],
  controllers: [OrdersController, DeliveryAddOnsController],
  providers: [OrdersService],
})
export class OrdersModule {}
