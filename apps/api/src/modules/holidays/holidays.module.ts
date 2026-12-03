import { Module } from '@nestjs/common';
import { DeliveriesModule } from '../deliveries/deliveries.module';
import { HolidaysAdminController } from './holidays-admin.controller';
import { HolidayService } from './holiday.service';

@Module({
  imports: [DeliveriesModule],
  controllers: [HolidaysAdminController],
  providers: [HolidayService],
})
export class HolidaysModule {}
