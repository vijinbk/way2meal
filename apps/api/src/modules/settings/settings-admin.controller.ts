import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthUser, CurrentUser, Roles } from '../../common/auth/decorators';
import { SettingUpdateDto } from './settings.dto';
import { SettingsService } from './settings.service';

@ApiTags('admin: settings')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin/settings')
export class SettingsAdminController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  getAll() {
    return this.settings.getAll();
  }

  @Put(':key')
  set(@Param('key') key: string, @Body() body: SettingUpdateDto, @CurrentUser() user: AuthUser) {
    return this.settings.set(key, body.value, user.id);
  }
}
