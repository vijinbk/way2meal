import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { type AddressView, addressCreateSchema, addressUpdateSchema } from '@way2meal/shared';
import { createZodDto } from 'nestjs-zod';
import { AuthUser, CurrentUser } from '../../common/auth/decorators';
import { Clock } from '../../common/clock/clock';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

class AddressCreateDto extends createZodDto(addressCreateSchema) {}
class AddressUpdateDto extends createZodDto(addressUpdateSchema) {}

const select = {
  id: true,
  label: true,
  line1: true,
  line2: true,
  landmark: true,
  area: true,
  pincode: true,
  lat: true,
  lng: true,
  isDefault: true,
} satisfies Prisma.AddressSelect;

@ApiTags('profile')
@ApiBearerAuth()
@Controller('me/addresses')
export class AddressesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly clock: Clock,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<AddressView[]> {
    return this.prisma.address.findMany({
      where: { userId: user.id, archivedAt: null },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      select,
    });
  }

  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Body() body: AddressCreateDto,
  ): Promise<AddressView> {
    await this.assertDeliverable(body.pincode);
    return this.prisma.$transaction(async (tx) => {
      const hasAny = (await tx.address.count({ where: { userId: user.id, archivedAt: null } })) > 0;
      const isDefault = body.isDefault ?? !hasAny;
      if (isDefault)
        await tx.address.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
      return tx.address.create({ data: { ...body, userId: user.id, isDefault }, select });
    });
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: AddressUpdateDto,
  ): Promise<AddressView> {
    if (body.pincode) await this.assertDeliverable(body.pincode);
    return this.prisma.$transaction(async (tx) => {
      await this.own(tx, user.id, id);
      if (body.isDefault)
        await tx.address.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
      return tx.address.update({ where: { id }, data: body, select });
    });
  }

  /** Archives rather than deletes: past and upcoming meals still point at it. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const address = await this.own(tx, user.id, id);
      const upcoming = await tx.delivery.count({ where: { addressId: id, status: 'SCHEDULED' } });
      if (upcoming > 0) {
        throw new BadRequestException(
          `${upcoming} upcoming meal(s) use this address. Change them to another address first.`,
        );
      }
      await tx.address.update({
        where: { id },
        data: { archivedAt: this.clock.now(), isDefault: false },
      });
      if (address.isDefault) {
        const next = await tx.address.findFirst({
          where: { userId: user.id, archivedAt: null },
          orderBy: { createdAt: 'asc' },
        });
        if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
      }
    });
  }

  private async own(tx: Prisma.TransactionClient, userId: string, id: string) {
    const address = await tx.address.findFirst({ where: { id, userId, archivedAt: null } });
    if (!address) throw new NotFoundException('Address not found');
    return address;
  }

  /** When the kitchen has configured delivery areas, the pincode must be in one of them. */
  private async assertDeliverable(pincode: string): Promise<void> {
    const areas = await this.settings.get('deliveryAreas');
    if (areas.length > 0 && !areas.some((a) => a.pincodes.includes(pincode))) {
      throw new BadRequestException(`Sorry, we don't deliver to ${pincode} yet.`);
    }
  }
}
