import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import {
  customerNotesSchema,
  customerSearchSchema,
  importCustomersSchema,
  refundSchema,
  staffUpsertSchema,
} from '@way2meal/shared';
import { createZodDto } from 'nestjs-zod';
import { AuthUser, CurrentUser, Roles } from '../../common/auth/decorators';
import { ImportService } from '../import/import.service';
import { CustomersAdminService } from './customers-admin.service';

class CustomerSearchDto extends createZodDto(customerSearchSchema) {}
class CustomerNotesDto extends createZodDto(customerNotesSchema) {}
class RefundDto extends createZodDto(refundSchema) {}
class StaffUpsertDto extends createZodDto(staffUpsertSchema) {}
class ImportDto extends createZodDto(importCustomersSchema) {}

@ApiTags('admin: customers')
@ApiBearerAuth()
@Controller('admin')
export class CustomersAdminController {
  constructor(
    private readonly customers: CustomersAdminService,
    private readonly importer: ImportService,
  ) {}

  @Get('customers')
  @Roles(Role.ADMIN)
  search(@Query() q: CustomerSearchDto) {
    return this.customers.search(q.q);
  }

  @Get('customers/:id')
  @Roles(Role.ADMIN)
  detail(@Param('id') id: string) {
    return this.customers.detail(id);
  }

  @Patch('customers/:id')
  @Roles(Role.ADMIN)
  notes(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: CustomerNotesDto) {
    return this.customers.updateNotes(user.id, id, body.notes);
  }

  /** Records a refund paid outside the app (Phase 1). */
  @Post('refunds')
  @Roles(Role.ADMIN)
  refund(@CurrentUser() user: AuthUser, @Body() body: RefundDto) {
    return this.customers.recordRefund(user.id, body.paymentId, body.amountPaise, body.reason);
  }

  @Get('refunds')
  @Roles(Role.ADMIN)
  refunds() {
    return this.customers.refunds();
  }

  /** Staff list (kitchen needs it to assign deliveries). */
  @Get('staff')
  @Roles(Role.ADMIN, Role.KITCHEN)
  staff() {
    return this.customers.staff();
  }

  @Put('staff')
  @Roles(Role.ADMIN)
  upsertStaff(@CurrentUser() user: AuthUser, @Body() body: StaffUpsertDto) {
    return this.customers.upsertStaff(user.id, body);
  }

  @Delete('staff/:id')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeStaff(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.customers.removeStaff(user.id, id);
  }

  /** CSV of existing WhatsApp subscribers. dryRun (default) validates without writing. */
  @Post('import/customers')
  @Roles(Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  import(@CurrentUser() user: AuthUser, @Body() body: ImportDto) {
    return this.importer.importCustomers(user.id, body.csv, body.dryRun);
  }
}
