import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { holidayCreateSchema } from '@way2meal/shared';
import { createZodDto } from 'nestjs-zod';
import { AuthUser, CurrentUser, Roles } from '../../common/auth/decorators';
import { DateRangeQueryDto } from '../menu/menu.dto';
import { HolidayService } from './holiday.service';

class HolidayCreateDto extends createZodDto(holidayCreateSchema) {}

@ApiTags('admin: settings')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin/holidays')
export class HolidaysAdminController {
  constructor(private readonly holidays: HolidayService) {}

  @Get()
  list(@Query() q: DateRangeQueryDto) {
    return this.holidays.list(q.from, q.to);
  }

  /** Also moves affected subscription meals to the end of their plans. */
  @Post()
  create(@Body() body: HolidayCreateDto, @CurrentUser() user: AuthUser) {
    return this.holidays.create(body, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser): Promise<void> {
    await this.holidays.remove(id, user.id);
  }
}
