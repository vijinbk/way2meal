import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../../common/auth/decorators';
import { DeliveryService } from '../deliveries/delivery.service';
import {
  DeliveriesQueryDto,
  DeliveryUpdateDto,
  SkipRangeDto,
  SubscriptionCreateDto,
} from './subscriptions.dto';
import { SubscriptionsService } from './subscriptions.service';

const customer = (user: AuthUser) => ({ kind: 'customer' as const, userId: user.id });

@ApiTags('subscriptions')
@ApiBearerAuth()
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(
    private readonly subscriptions: SubscriptionsService,
    private readonly deliveries: DeliveryService,
  ) {}

  /** Buy a weekly/monthly plan. It stays PENDING_PAYMENT until the kitchen confirms payment. */
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() body: SubscriptionCreateDto) {
    return this.subscriptions.create(user.id, body);
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.subscriptions.list(user.id);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.subscriptions.detail(user.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.subscriptions.cancel(user.id, id);
  }

  /** Bulk skip (e.g. travelling): every scheduled meal in the range, all or nothing. */
  @Post(':id/skip-range')
  @HttpCode(HttpStatus.OK)
  skipRange(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: SkipRangeDto) {
    return this.deliveries.skipRange(customer(user), id, body.from, body.to);
  }
}

@ApiTags('deliveries')
@ApiBearerAuth()
@Controller('deliveries')
export class DeliveriesController {
  constructor(
    private readonly subscriptions: SubscriptionsService,
    private readonly deliveries: DeliveryService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: DeliveriesQueryDto) {
    return this.subscriptions.deliveries(user.id, q.from, q.to);
  }

  /** Skip before cutoff; the meal is carried forward to the end of the plan. */
  @Post(':id/skip')
  @HttpCode(HttpStatus.OK)
  skip(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.deliveries.skip(customer(user), id);
  }

  @Post(':id/unskip')
  @HttpCode(HttpStatus.OK)
  unskip(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.deliveries.unskip(customer(user), id);
  }

  /** Change address, flavour or note for one day, before cutoff. */
  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: DeliveryUpdateDto,
  ) {
    await this.deliveries.update(customer(user), id, body);
    return { ok: true };
  }
}
