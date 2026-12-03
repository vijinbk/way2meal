import { Module } from '@nestjs/common';
import { DeliveriesModule } from '../deliveries/deliveries.module';
import { MenuModule } from '../menu/menu.module';
import { KitchenController } from './kitchen.controller';
import { KitchenService } from './kitchen.service';

@Module({
  imports: [DeliveriesModule, MenuModule],
  controllers: [KitchenController],
  providers: [KitchenService],
})
export class KitchenModule {}
