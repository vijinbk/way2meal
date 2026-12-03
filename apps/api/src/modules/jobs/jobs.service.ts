import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DeliveryStatus, OrderStatus, PaymentStatus, SubStatus } from '@prisma/client';
import {
  BUSINESS_TIME_ZONE,
  SLOTS,
  addDays,
  isBeforeCutoff,
  isoDateToDbDate,
  istDateOf,
} from '@way2meal/shared';
import { Clock } from '../../common/clock/clock';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NotificationService } from '../notifications/notification.service';
import { SettingsService } from '../settings/settings.service';

const LIVE: DeliveryStatus[] = [
  DeliveryStatus.SCHEDULED,
  DeliveryStatus.PREPARING,
  DeliveryStatus.OUT_FOR_DELIVERY,
];

/**
 * Daily automation (single API instance assumed; see REQUIREMENTS).
 * Each job is idempotent and reads the time from Clock, so tests call the
 * methods directly at exact IST moments. The @Cron wrappers only trigger them.
 */
@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationService,
    private readonly clock: Clock,
  ) {}

  @Cron('* * * * *', { name: 'cutoff-lock' })
  async cutoffTick(): Promise<void> {
    await this.run('cutoff-lock', () => this.lockAtCutoff());
  }

  @Cron('0 20 * * *', { name: 'evening-reminders', timeZone: BUSINESS_TIME_ZONE })
  async eveningTick(): Promise<void> {
    await this.run('evening-reminders', () => this.eveningReminders());
  }

  @Cron('5 0 * * *', { name: 'complete-finished', timeZone: BUSINESS_TIME_ZONE })
  async midnightTick(): Promise<void> {
    await this.run('complete-finished', () => this.completeFinished());
  }

  /**
   * Once a slot's cutoff passes (any cutoff setting works because this runs
   * every minute): unpaid bookings for that slot are cancelled, and every
   * remaining meal is locked to PREPARING. Bookings whose payment is being
   * checked are kept.
   */
  async lockAtCutoff(): Promise<{ cancelledBookings: number; locked: number }> {
    const now = this.clock.now();
    const today = istDateOf(now);
    const cutoffs = await this.settings.get('cutoffs');
    let cancelledBookings = 0;
    let locked = 0;

    for (const slot of SLOTS) {
      if (isBeforeCutoff(now, today, slot, cutoffs)) continue;
      const day = isoDateToDbDate(today);

      const unpaid = await this.prisma.delivery.findMany({
        where: {
          date: day,
          slot,
          status: DeliveryStatus.SCHEDULED,
          order: {
            status: OrderStatus.PENDING_PAYMENT,
            payments: { none: { status: PaymentStatus.SUBMITTED } },
          },
        },
        select: { id: true, orderId: true, userId: true },
      });
      for (const d of unpaid) {
        await this.prisma.$transaction(async (tx) => {
          await tx.delivery.update({
            where: { id: d.id },
            data: { status: DeliveryStatus.CANCELLED },
          });
          await tx.deliveryAddOn.updateMany({
            where: { deliveryId: d.id, status: 'ACTIVE' },
            data: { status: 'CANCELLED' },
          });
          await tx.order.update({
            where: { id: d.orderId! },
            data: { status: OrderStatus.CANCELLED, cancelledAt: now },
          });
          await tx.payment.updateMany({
            where: {
              orderId: d.orderId!,
              status: { in: [PaymentStatus.PENDING, PaymentStatus.REJECTED] },
            },
            data: { status: PaymentStatus.REJECTED, rejectionReason: 'Not paid before cutoff' },
          });
          await this.notifications.notify(tx, d.userId, {
            kind: 'ORDER_CANCELLED',
            title: 'Booking cancelled',
            body: `Your ${slot === 'LUNCH' ? 'lunch' : 'dinner'} booking for today was cancelled because payment wasn't received before ${cutoffs[slot]}.`,
            data: { orderId: d.orderId },
            dedupeKey: `unpaid:${d.orderId}`,
          });
        });
        cancelledBookings++;
      }

      const { count } = await this.prisma.delivery.updateMany({
        where: { date: day, slot, status: DeliveryStatus.SCHEDULED },
        data: { status: DeliveryStatus.PREPARING },
      });
      locked += count;
    }
    return { cancelledBookings, locked };
  }

  /**
   * 8 PM IST: "2 meals left" (once per plan) and a reminder that tomorrow's
   * changes close at the cutoff (once per customer per day).
   */
  async eveningReminders(): Promise<{ expiring: number; reminders: number }> {
    const now = this.clock.now();
    const tomorrow = addDays(istDateOf(now), 1);
    const cutoffs = await this.settings.get('cutoffs');

    const active = await this.prisma.subscription.findMany({
      where: { status: SubStatus.ACTIVE },
      select: {
        id: true,
        userId: true,
        plan: { select: { name: true } },
        _count: { select: { deliveries: { where: { status: { in: LIVE } } } } },
      },
    });
    let expiring = 0;
    for (const s of active.filter((a) => a._count.deliveries === 2)) {
      const sent = await this.notifications.notify(this.prisma, s.userId, {
        kind: 'PLAN_EXPIRING',
        title: '2 meals left',
        body: `Your ${s.plan.name} has 2 meals left. Renew now to keep your meals coming.`,
        data: { subscriptionId: s.id },
        dedupeKey: `expiring:${s.id}`,
      });
      if (sent) expiring++;
    }

    const upcoming = await this.prisma.delivery.findMany({
      where: { date: isoDateToDbDate(tomorrow), status: DeliveryStatus.SCHEDULED },
      select: { userId: true, slot: true },
    });
    const byUser = new Map<string, Set<string>>();
    for (const d of upcoming) byUser.set(d.userId, (byUser.get(d.userId) ?? new Set()).add(d.slot));
    let reminders = 0;
    for (const [userId, slots] of byUser) {
      const times = SLOTS.filter((s) => slots.has(s)).map(
        (s) => `${s === 'LUNCH' ? 'lunch' : 'dinner'} at ${cutoffs[s]}`,
      );
      const sent = await this.notifications.notify(this.prisma, userId, {
        kind: 'CUTOFF_REMINDER',
        title: 'Changes for tomorrow',
        body: `To skip or change tomorrow's meal, do it before the cutoff: ${times.join(', ')}.`,
        data: { date: tomorrow },
        dedupeKey: `cutoff:${userId}:${tomorrow}`,
      });
      if (sent) reminders++;
    }
    return { expiring, reminders };
  }

  /** Just after midnight IST: plans with no meals left and delivered bookings are marked COMPLETED. */
  async completeFinished(): Promise<{ plans: number; orders: number }> {
    const today = isoDateToDbDate(istDateOf(this.clock.now()));
    const plans = await this.prisma.subscription.updateMany({
      where: { status: SubStatus.ACTIVE, deliveries: { none: { status: { in: LIVE } } } },
      data: { status: SubStatus.COMPLETED },
    });
    const orders = await this.prisma.order.updateMany({
      where: {
        status: OrderStatus.CONFIRMED,
        deliveries: { some: { date: { lt: today } }, none: { status: { in: LIVE } } },
      },
      data: { status: OrderStatus.COMPLETED },
    });
    return { plans: plans.count, orders: orders.count };
  }

  private async run(name: string, job: () => Promise<object>): Promise<void> {
    try {
      const result = await job();
      if (Object.values(result).some((v) => typeof v === 'number' && v > 0)) {
        this.logger.log(`${name}: ${JSON.stringify(result)}`);
      }
    } catch (e) {
      this.logger.error(`${name} failed`, e instanceof Error ? e.stack : String(e));
    }
  }
}
