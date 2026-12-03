import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { addOnAttachSchema, orderCreateSchema } from '@way2meal/shared';
import { createZodDto } from 'nestjs-zod';
import { AuthUser, CurrentUser } from '../../common/auth/decorators';
import { AddOnService } from '../addons/addon.service';
import { OrdersService } from './orders.service';

class OrderCreateDto extends createZodDto(orderCreateSchema) {}
class AddOnAttachDto extends createZodDto(addOnAttachSchema) {}

@ApiTags('orders')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  /** Book a trial or daily meal (plus extras). Capacity- and cutoff-checked. */
  @Post()
  book(@CurrentUser() user: AuthUser, @Body() body: OrderCreateDto) {
    return this.orders.book(user.id, body);
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.orders.list(user.id);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orders.detail(user.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orders.cancel(user.id, id);
  }
}

@ApiTags('deliveries')
@ApiBearerAuth()
@Controller('deliveries')
export class DeliveryAddOnsController {
  constructor(private readonly addOns: AddOnService) {}

  /** Add extras to an upcoming meal before cutoff. Creates an extras order to pay the kitchen. */
  @Post(':id/addons')
  attach(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: AddOnAttachDto) {
    return this.addOns.attach(user.id, id, body);
  }

  @Delete(':id/addons/:lineId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('lineId') lineId: string): Promise<void> {
    await this.addOns.removeLine(user.id, lineId);
  }
}
