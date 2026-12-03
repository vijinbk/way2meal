import { Module } from '@nestjs/common';
import { DeliveriesModule } from '../deliveries/deliveries.module';
import { ImportService } from '../import/import.service';
import { CustomersAdminController } from './customers-admin.controller';
import { CustomersAdminService } from './customers-admin.service';

@Module({
  imports: [DeliveriesModule],
  controllers: [CustomersAdminController],
  providers: [CustomersAdminService, ImportService],
})
export class CustomersModule {}
