import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import {
  PAYMENT_STATUSES,
  cashPaymentSchema,
  paymentRejectSchema,
  paymentSubmitSchema,
} from '@way2meal/shared';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { AuthUser, CurrentUser, Roles } from '../../common/auth/decorators';
import { PaymentsService } from './payments.service';

class PaymentSubmitDto extends createZodDto(paymentSubmitSchema) {}
class PaymentRejectDto extends createZodDto(paymentRejectSchema) {}
class CashPaymentDto extends createZodDto(cashPaymentSchema) {}
class AdminPaymentsQueryDto extends createZodDto(
  z.object({ status: z.enum(['OPEN', 'REFUND_DUE', ...PAYMENT_STATUSES]).default('OPEN') }),
) {}

@ApiTags('payments')
@ApiBearerAuth()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.payments.listMine(user.id);
  }

  /** Amount, UPI details and what the payment is for (plan, booking or extras). */
  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.payments.detail(user.id, id);
  }

  /** Report a UPI payment: reference number plus an optional uploaded screenshot. */
  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  submit(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: PaymentSubmitDto) {
    return this.payments.submit(user.id, id, body);
  }
}

@ApiTags('admin: payments')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin/payments')
export class PaymentsAdminController {
  constructor(private readonly payments: PaymentsService) {}

  /** Default: payments awaiting review (pending + submitted). */
  @Get()
  list(@Query() q: AdminPaymentsQueryDto) {
    return this.payments.adminList(q.status);
  }

  @Post('cash')
  recordCash(@CurrentUser() user: AuthUser, @Body() body: CashPaymentDto) {
    return this.payments.recordCash(user.id, body, body.notes);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  approve(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.payments.approve(user.id, id);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  reject(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: PaymentRejectDto) {
    return this.payments.reject(user.id, id, body.reason);
  }
}
