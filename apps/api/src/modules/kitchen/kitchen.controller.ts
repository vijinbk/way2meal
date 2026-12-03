import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import {
  adminDeliveryUpdateSchema,
  cancelPlanSchema,
  dashboardQuerySchema,
  dateSlotQuerySchema,
  deliveriesQuerySchema,
  extendPlanSchema,
  grantCreditSchema,
} from '@way2meal/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { AuthUser, CurrentUser, Roles } from '../../common/auth/decorators';
import { DeliveryService } from '../deliveries/delivery.service';
import { KitchenService } from './kitchen.service';

class DashboardQueryDto extends createZodDto(dashboardQuerySchema) {}
class DateSlotQueryDto extends createZodDto(dateSlotQuerySchema) {}
class DeliveriesQueryDto extends createZodDto(deliveriesQuerySchema) {}
class AdminDeliveryUpdateDto extends createZodDto(adminDeliveryUpdateSchema) {}
class GrantCreditDto extends createZodDto(grantCreditSchema) {}
class ExtendPlanDto extends createZodDto(extendPlanSchema) {}
class CancelPlanDto extends createZodDto(cancelPlanSchema) {}
class ReasonDto extends createZodDto(z.object({ reason: z.string().trim().min(1).max(300) })) {}

const admin = (user: AuthUser) => ({ kind: 'admin' as const, adminId: user.id });

@ApiTags('admin: kitchen')
@ApiBearerAuth()
@Controller('admin')
export class KitchenController {
  constructor(
    private readonly kitchen: KitchenService,
    private readonly deliveries: DeliveryService,
  ) {}

  @Get('dashboard')
  @Roles(Role.ADMIN)
  dashboard(@Query() q: DashboardQueryDto) {
    return this.kitchen.dashboard(q.date);
  }

  @Get('prep-sheet')
  @Roles(Role.ADMIN, Role.KITCHEN)
  prepSheet(@Query() q: DateSlotQueryDto) {
    return this.kitchen.prepSheet(q.date, q.slot);
  }

  @Get('deliveries')
  @Roles(Role.ADMIN, Role.KITCHEN, Role.DELIVERY)
  list(@CurrentUser() user: AuthUser, @Query() q: DeliveriesQueryDto) {
    return this.kitchen.deliveries(user, q.date, q.slot, q.area);
  }

  @Get('deliveries/export')
  @Roles(Role.ADMIN, Role.KITCHEN)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  csv(@CurrentUser() user: AuthUser, @Query() q: DeliveriesQueryDto) {
    return this.kitchen.deliveriesCsv(user, q.date, q.slot, q.area);
  }

  /** Status along the delivery flow and/or assignment. Delivery staff: only their own, only the road part. */
  @Patch('deliveries/:id')
  @Roles(Role.ADMIN, Role.KITCHEN, Role.DELIVERY)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AdminDeliveryUpdateDto,
  ) {
    return this.kitchen.updateDelivery(user, id, body);
  }

  /** Skip on the customer's behalf, also after cutoff. Limits still apply. */
  @Post('deliveries/:id/skip')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  skip(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.deliveries.skip(admin(user), id);
  }

  @Post('deliveries/:id/unskip')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  unskip(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.deliveries.unskip(admin(user), id);
  }

  /** A MISSED plan meal (kitchen's fault) becomes a new meal at the end of the plan. */
  @Post('deliveries/:id/recredit')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  recredit(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: ReasonDto) {
    return this.deliveries.recreditMissed(user.id, id, body.reason);
  }

  @Post('subscriptions/:id/grant-credit')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  grant(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: GrantCreditDto) {
    return this.deliveries.grantCredits(user.id, id, body.credits, body.reason);
  }

  @Post('subscriptions/:id/extend')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  extend(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: ExtendPlanDto) {
    return this.deliveries.extendValidity(user.id, id, body.days, body.reason);
  }

  @Post('subscriptions/:id/cancel')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: CancelPlanDto) {
    return this.deliveries.cancelSubscription(user.id, id, body.reason);
  }
}
