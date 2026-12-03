import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { broadcastSchema } from '@way2meal/shared';
import { createZodDto } from 'nestjs-zod';
import { AuthUser, CurrentUser, Roles } from '../../common/auth/decorators';
import { NotificationService } from './notification.service';

class BroadcastDto extends createZodDto(broadcastSchema) {}

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.notifications.list(user.id);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  async readAll(@CurrentUser() user: AuthUser): Promise<void> {
    await this.notifications.markAllRead(user.id);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  async read(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.notifications.markRead(user.id, id);
  }
}

@ApiTags('admin: staff & broadcast')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin/broadcast')
export class BroadcastController {
  constructor(private readonly notifications: NotificationService) {}

  /** In-app notice to every customer or to active subscribers. */
  @Post()
  send(@CurrentUser() user: AuthUser, @Body() body: BroadcastDto) {
    return this.notifications.broadcast(user.id, body);
  }
}
