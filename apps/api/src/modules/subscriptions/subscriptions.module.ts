import { Module } from '@nestjs/common';
import { DeliveriesModule } from '../deliveries/deliveries.module';
import { PaymentsModule } from '../payments/payments.module';
import { DeliveriesController, SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';

@Module({
  imports: [DeliveriesModule, PaymentsModule],
  controllers: [SubscriptionsController, DeliveriesController],
  providers: [SubscriptionsService],
})
export class SubscriptionsModule {}
