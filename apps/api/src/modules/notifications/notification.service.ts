import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role, SubStatus } from '@prisma/client';
import type { NotificationView } from '@way2meal/shared';
import { Clock } from '../../common/clock/clock';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

type Db = PrismaService | Prisma.TransactionClient;

export interface NotifyInput {
  kind: string;
  title: string;
  body: string;
  data?: Prisma.InputJsonValue;
  /** Same key twice → sent once (scheduled reminders). */
  dedupeKey?: string;
}

/**
 * In-app inbox. Push notifications (Expo) can be layered on later; Phase 1
 * keeps everything inside the app. Broadcasts fan out to one row per
 * recipient so each customer has their own read state.
 */
@Injectable()
export class NotificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  /** Returns false when a notification with the same dedupe key already exists. */
  async notify(db: Db, userId: string, input: NotifyInput): Promise<boolean> {
    const { count } = await db.notification.createMany({
      data: [{ userId, ...input, createdAt: this.clock.now() }],
      skipDuplicates: true,
    });
    return count > 0;
  }

  async broadcast(
    adminId: string,
    input: { title: string; body: string; audience: 'ALL' | 'ACTIVE_SUBSCRIBERS' },
  ) {
    return this.prisma.$transaction(async (tx) => {
      const recipients = await tx.user.findMany({
        where: {
          role: Role.CUSTOMER,
          deletedAt: null,
          ...(input.audience === 'ACTIVE_SUBSCRIBERS'
            ? { subscriptions: { some: { status: SubStatus.ACTIVE } } }
            : {}),
        },
        select: { id: true },
      });
      const now = this.clock.now();
      await tx.notification.createMany({
        data: recipients.map((r) => ({
          userId: r.id,
          kind: 'BROADCAST',
          title: input.title,
          body: input.body,
          createdAt: now,
        })),
      });
      await this.audit.record(
        {
          actorId: adminId,
          action: 'notification.broadcast',
          entity: 'Notification',
          entityId: 'broadcast',
          after: { ...input, recipients: recipients.length },
        },
        tx,
      );
      return { recipients: recipients.length };
    });
  }

  async list(userId: string): Promise<{ unread: number; items: NotificationView[] }> {
    const [rows, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return {
      unread,
      items: rows.map((n) => ({
        id: n.id,
        kind: n.kind,
        title: n.title,
        body: n.body,
        data: n.data,
        readAt: n.readAt?.toISOString() ?? null,
        createdAt: n.createdAt.toISOString(),
      })),
    };
  }

  async markRead(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: this.clock.now() },
    });
    if (count === 0 && !(await this.prisma.notification.findFirst({ where: { id, userId } }))) {
      throw new NotFoundException('Notification not found');
    }
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: this.clock.now() },
    });
  }
}
