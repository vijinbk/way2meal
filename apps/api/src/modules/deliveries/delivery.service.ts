import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DeliveryStatus, Prisma, Slot, SubStatus } from '@prisma/client';
import {
  CREDIT_CONSUMING_STATUSES,
  type DeliveryUpdateInput,
  type IsoDate,
  compareDates,
  cutoffInstant,
  dbDateToIsoDate,
  earliestStartDate,
  isBeforeCutoff,
  isoDateToDbDate,
  istDateOf,
  nextFreeServiceDayAfter,
  scheduleDates,
  validUntil,
} from '@way2meal/shared';
import { Clock } from '../../common/clock/clock';
import { domainError } from '../../common/http/domain-error';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AddOnService } from '../addons/addon.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';

type Tx = Prisma.TransactionClient;

/** Who is making the change. Admins may act after cutoff (M5 exposes this); customers may not. */
export type Actor = { kind: 'customer'; userId: string } | { kind: 'admin'; adminId: string };

const CREDIT = CREDIT_CONSUMING_STATUSES as DeliveryStatus[];
const SLOT_NAME: Record<Slot, string> = { LUNCH: 'Lunch', DINNER: 'Dinner' };

const dateText = (date: IsoDate) =>
  new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(isoDateToDbDate(date));

/**
 * Server-side rules for subscription deliveries: scheduling, cutoff, skip
 * limits, validity and carry-forward. Every mutation runs in one transaction
 * with the subscription row locked, so concurrent requests can't break the
 * invariant: credit-consuming deliveries = mealsTotal + extraCredits.
 */
@Injectable()
export class DeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly addOns: AddOnService,
  ) {}

  // ───────────────────────── Scheduling ─────────────────────────

  /**
   * Creates one delivery per meal credit on free service days, starting on the
   * later of the requested start date and the earliest date still open now.
   * Call inside the activation transaction.
   */
  async scheduleSubscription(tx: Tx, subscriptionId: string): Promise<IsoDate[]> {
    await this.lock(tx, subscriptionId);
    const sub = await tx.subscription.findUniqueOrThrow({ where: { id: subscriptionId } });
    const existing = await tx.delivery.count({ where: { subscriptionId } });
    if (existing > 0) throw new Error(`Subscription ${subscriptionId} is already scheduled`);

    const now = this.clock.now();
    const today = istDateOf(now);
    const cutoffs = await this.settings.get('cutoffs', tx);
    const openCalendar = await this.settings.getServiceCalendar(today, null, tx);
    const earliest = earliestStartDate(now, sub.slot, cutoffs, openCalendar);
    const requested = dbDateToIsoDate(sub.startDate);
    const start = compareDates(requested, earliest) >= 0 ? requested : earliest;

    const occupied = await this.occupiedDates(tx, sub.userId, sub.slot, start, subscriptionId);
    const dates = scheduleDates(
      start,
      sub.mealsTotal + sub.extraCredits,
      sub.slot,
      openCalendar,
      occupied,
    );

    await tx.delivery.createMany({
      data: dates.map((date) => ({
        userId: sub.userId,
        slot: sub.slot,
        date: isoDateToDbDate(date),
        subscriptionId,
        addressId: sub.addressId,
        flavourId: sub.flavourId,
      })),
    });
    await tx.subscription.update({
      where: { id: subscriptionId },
      data: { startDate: isoDateToDbDate(dates[0]!), endDate: isoDateToDbDate(dates.at(-1)!) },
    });
    return dates;
  }

  // ───────────────────────── Skip / unskip ─────────────────────────

  /** Skips one delivery and appends a carry-forward meal after the plan's last one. */
  skip(actor: Actor, deliveryId: string) {
    return this.prisma.$transaction(async (tx) => {
      const delivery = await this.loadForChange(tx, actor, deliveryId);
      const sub = await this.activeSubscription(tx, delivery.subscriptionId);
      await this.skipWithin(tx, actor, sub, delivery.id, 1);
      await this.auditIfAdmin(tx, actor, 'delivery.skip', deliveryId);
      return this.summary(tx, sub.id);
    });
  }

  /** Skips every scheduled meal in [from, to] — all or nothing. */
  skipRange(actor: Actor, subscriptionId: string, from: IsoDate, to: IsoDate) {
    if (compareDates(from, to) > 0)
      throw new BadRequestException('"to" must be on or after "from"');
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, subscriptionId);
      const sub = await tx.subscription.findUnique({ where: { id: subscriptionId } });
      if (!sub || (actor.kind === 'customer' && sub.userId !== actor.userId)) {
        throw new NotFoundException('Plan not found');
      }
      this.assertActive(sub);
      const targets = await tx.delivery.findMany({
        where: {
          subscriptionId,
          status: DeliveryStatus.SCHEDULED,
          date: { gte: isoDateToDbDate(from), lte: isoDateToDbDate(to) },
        },
        orderBy: { date: 'asc' },
      });
      if (targets.length === 0)
        throw new BadRequestException('There are no scheduled meals to skip in those dates');

      const left = sub.maxSkips - sub.skipsUsed;
      if (targets.length > left) {
        throw domainError(
          'SKIP_LIMIT',
          `That range has ${targets.length} meals but you have ${left} of ${sub.maxSkips} skips left on this plan.`,
        );
      }
      for (const target of targets) {
        await this.skipWithin(tx, actor, sub, target.id, targets.length);
      }
      await this.auditIfAdmin(tx, actor, 'subscription.skipRange', subscriptionId, { from, to });
      return this.summary(tx, subscriptionId);
    });
  }

  /**
   * Restores a skipped meal and removes the most recently appended
   * carry-forward meal, so the meal count stays the same.
   */
  unskip(actor: Actor, deliveryId: string) {
    return this.prisma.$transaction(async (tx) => {
      const delivery = await this.loadForChange(tx, actor, deliveryId);
      const sub = await this.activeSubscription(tx, delivery.subscriptionId);
      if (delivery.status !== DeliveryStatus.SKIPPED) {
        throw domainError('NOT_SKIPPED', 'This meal is not skipped.');
      }
      const date = dbDateToIsoDate(delivery.date);
      await this.assertBeforeCutoff(tx, actor, date, delivery.slot);

      const clash = await tx.delivery.findFirst({
        where: {
          userId: delivery.userId,
          slot: delivery.slot,
          date: delivery.date,
          status: { in: CREDIT },
          id: { not: delivery.id },
        },
      });
      if (clash) {
        throw domainError(
          'DATE_TAKEN',
          `You already have a ${SLOT_NAME[delivery.slot].toLowerCase()} on ${dateText(date)} from another order or plan.`,
        );
      }

      const latest = await tx.delivery.findFirst({
        where: { subscriptionId: sub.id, isCarryForward: true, status: { in: CREDIT } },
        orderBy: { date: 'desc' },
      });
      if (!latest || latest.status !== DeliveryStatus.SCHEDULED) {
        throw domainError(
          'NOT_SKIPPABLE',
          'This skip can no longer be undone because the extra day is already being prepared.',
        );
      }
      const linked = await tx.delivery.findFirst({
        where: { carriedFromId: delivery.id, status: { not: DeliveryStatus.CANCELLED } },
      });

      await this.cancelDelivery(tx, latest.id);
      await tx.delivery.update({
        where: { id: delivery.id },
        data: { status: DeliveryStatus.SCHEDULED },
      });

      // Skipped carry days now beyond the plan's end belonged to the meal just removed: drop them.
      const last = await this.lastCreditDate(tx, sub.id);
      const orphans = await tx.delivery.findMany({
        where: {
          subscriptionId: sub.id,
          status: DeliveryStatus.SKIPPED,
          isCarryForward: true,
          date: { gt: isoDateToDbDate(last) },
        },
      });
      for (const orphan of orphans) await this.cancelDelivery(tx, orphan.id);

      // Keep provenance links meaningful: the surviving carry row now covers the removed row's skip.
      if (linked && linked.id !== latest.id && !orphans.some((o) => o.id === linked.id)) {
        const origin = latest.carriedFromId;
        const originAlive =
          origin &&
          origin !== linked.id &&
          (await tx.delivery.findFirst({ where: { id: origin, status: DeliveryStatus.SKIPPED } }));
        await tx.delivery.update({
          where: { id: linked.id },
          data: { carriedFromId: originAlive ? origin : null },
        });
      }

      await this.refreshSubscription(tx, sub.id);
      await this.auditIfAdmin(tx, actor, 'delivery.unskip', deliveryId);
      return this.summary(tx, sub.id);
    });
  }

  // ───────────────────────── Per-delivery changes ─────────────────────────

  /** Customer changes to one day before cutoff: address, flavour, note. */
  update(actor: Actor, deliveryId: string, input: DeliveryUpdateInput) {
    return this.prisma.$transaction(async (tx) => {
      const delivery = await this.loadForChange(tx, actor, deliveryId);
      if (delivery.status !== DeliveryStatus.SCHEDULED) {
        throw domainError('NOT_SKIPPABLE', 'Only upcoming meals can be changed.');
      }
      await this.assertBeforeCutoff(tx, actor, dbDateToIsoDate(delivery.date), delivery.slot);

      if (input.addressId) {
        const address = await tx.address.findFirst({
          where: { id: input.addressId, userId: delivery.userId, archivedAt: null },
        });
        if (!address) throw new BadRequestException('Unknown address');
      }
      if (input.flavourId) {
        const flavour = await tx.flavour.findFirst({
          where: { id: input.flavourId, active: true },
        });
        if (!flavour) throw new BadRequestException('Unknown flavour');
      }
      const updated = await tx.delivery.update({
        where: { id: deliveryId },
        data: {
          ...(input.addressId !== undefined ? { addressId: input.addressId } : {}),
          ...(input.flavourId !== undefined ? { flavourId: input.flavourId } : {}),
          ...(input.note !== undefined ? { note: input.note } : {}),
        },
      });
      await this.auditIfAdmin(tx, actor, 'delivery.update', deliveryId, input);
      return updated;
    });
  }

  // ───────────────────────── Holidays ─────────────────────────

  /**
   * Moves subscription meals on a newly declared holiday to the end of their
   * plans. Not counted as a skip. Call in the same transaction that creates
   * the holiday, so the calendar already includes it.
   */
  async rescheduleForHoliday(tx: Tx, date: IsoDate, slot: Slot | null): Promise<number> {
    const affected = await tx.delivery.findMany({
      where: {
        date: isoDateToDbDate(date),
        ...(slot ? { slot } : {}),
        subscriptionId: { not: null },
        status: { in: [DeliveryStatus.SCHEDULED, DeliveryStatus.PREPARING] },
      },
      orderBy: { subscriptionId: 'asc' },
    });
    for (const delivery of affected) {
      const subscriptionId = delivery.subscriptionId!;
      await this.lock(tx, subscriptionId);
      const last = await this.lastCreditDate(tx, subscriptionId);
      const calendar = await this.settings.getServiceCalendar(last, null, tx);
      const occupied = await this.occupiedDates(
        tx,
        delivery.userId,
        delivery.slot,
        last,
        subscriptionId,
      );
      const newDate = nextFreeServiceDayAfter(last, delivery.slot, calendar, occupied);
      await tx.delivery.update({
        where: { id: delivery.id },
        data: { date: isoDateToDbDate(newDate), status: DeliveryStatus.SCHEDULED },
      });
      await this.refreshSubscription(tx, subscriptionId);
    }
    return affected.length;
  }

  // ───────────────────────── Admin plan actions ─────────────────────────

  /**
   * Adds meal credits (e.g. the kitchen missed a delivery): each credit becomes
   * a meal on the next free service day after the plan's last one. Not limited
   * by validity — it's the kitchen's choice.
   */
  grantCredits(adminId: string, subscriptionId: string, credits: number, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, subscriptionId);
      const sub = await tx.subscription.findUnique({ where: { id: subscriptionId } });
      if (!sub) throw new NotFoundException('Plan not found');
      this.assertActive(sub);
      const added = await this.appendMeals(tx, sub, credits);
      await tx.subscription.update({
        where: { id: subscriptionId },
        data: { extraCredits: { increment: credits } },
      });
      await this.refreshSubscription(tx, subscriptionId);
      await this.audit.record(
        {
          actorId: adminId,
          action: 'subscription.grantCredit',
          entity: 'Subscription',
          entityId: subscriptionId,
          after: { credits, reason, dates: added },
        },
        tx,
      );
      return this.summary(tx, subscriptionId);
    });
  }

  /** Re-credits a delivery the kitchen marked MISSED (once). */
  recreditMissed(adminId: string, deliveryId: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const delivery = await tx.delivery.findUnique({ where: { id: deliveryId } });
      if (!delivery) throw new NotFoundException('Meal not found');
      if (delivery.status !== DeliveryStatus.MISSED)
        throw new BadRequestException('Only missed meals can be re-credited');
      if (!delivery.subscriptionId) {
        throw new BadRequestException(
          'Missed bookings are settled with a refund (Payments → record refund)',
        );
      }
      const done = await tx.auditLog.findFirst({
        where: { action: 'delivery.recredit', entityId: deliveryId },
      });
      if (done) throw new BadRequestException('This meal was already re-credited');
      await this.lock(tx, delivery.subscriptionId);
      const sub = await tx.subscription.findUniqueOrThrow({
        where: { id: delivery.subscriptionId },
      });
      this.assertActive(sub);
      const [date] = await this.appendMeals(tx, sub, 1);
      await tx.subscription.update({
        where: { id: sub.id },
        data: { extraCredits: { increment: 1 } },
      });
      await this.refreshSubscription(tx, sub.id);
      await this.audit.record(
        {
          actorId: adminId,
          action: 'delivery.recredit',
          entity: 'Delivery',
          entityId: deliveryId,
          after: { reason, newDate: date },
        },
        tx,
      );
      return this.summary(tx, sub.id);
    });
  }

  /** Gives more days for carried-forward meals (validity), e.g. after an illness. */
  extendValidity(adminId: string, subscriptionId: string, days: number, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.subscription.findUnique({ where: { id: subscriptionId } });
      if (!before) throw new NotFoundException('Plan not found');
      this.assertActive(before);
      const after = await tx.subscription.update({
        where: { id: subscriptionId },
        data: { validityDays: { increment: days } },
      });
      await this.audit.record(
        {
          actorId: adminId,
          action: 'subscription.extend',
          entity: 'Subscription',
          entityId: subscriptionId,
          before: { validityDays: before.validityDays },
          after: { validityDays: after.validityDays, reason },
        },
        tx,
      );
      return this.summary(tx, subscriptionId);
    });
  }

  /**
   * Cancels a plan: every upcoming SCHEDULED meal is cancelled (meals already
   * being prepared stay). Returns how many meals went unused, for a refund.
   */
  cancelSubscription(adminId: string, subscriptionId: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, subscriptionId);
      const sub = await tx.subscription.findUnique({ where: { id: subscriptionId } });
      if (!sub) throw new NotFoundException('Plan not found');
      if (sub.status === SubStatus.CANCELLED || sub.status === SubStatus.COMPLETED) {
        throw domainError('PLAN_NOT_ACTIVE', 'This plan is already finished.');
      }
      const upcoming = await tx.delivery.findMany({
        where: { subscriptionId, status: DeliveryStatus.SCHEDULED },
      });
      for (const d of upcoming) await this.cancelDelivery(tx, d.id);
      await tx.subscription.update({
        where: { id: subscriptionId },
        data: { status: SubStatus.CANCELLED },
      });
      // A plan cancelled before payment has its open payment closed.
      await tx.payment.updateMany({
        where: { subscriptionId, status: { in: ['PENDING', 'REJECTED'] } },
        data: { status: 'REJECTED', rejectionReason: `Plan cancelled: ${reason}` },
      });
      const perMealPaise = Math.floor(sub.pricePaise / sub.mealsTotal);
      const result = {
        unusedMeals: upcoming.length,
        suggestedRefundPaise: perMealPaise * upcoming.length,
      };
      await this.audit.record(
        {
          actorId: adminId,
          action: 'subscription.cancel',
          entity: 'Subscription',
          entityId: subscriptionId,
          after: { reason, ...result },
        },
        tx,
      );
      return result;
    });
  }

  /** Appends `count` meals on the next free service days after the plan's last meal. */
  private async appendMeals(
    tx: Tx,
    sub: { id: string; userId: string; slot: Slot; addressId: string; flavourId: string | null },
    count: number,
  ): Promise<IsoDate[]> {
    const added: IsoDate[] = [];
    for (let i = 0; i < count; i++) {
      const last = await this.lastCreditDate(tx, sub.id);
      const calendar = await this.settings.getServiceCalendar(last, null, tx);
      const occupied = await this.occupiedDates(tx, sub.userId, sub.slot, last, sub.id);
      const date = nextFreeServiceDayAfter(last, sub.slot, calendar, occupied);
      await tx.delivery.create({
        data: {
          userId: sub.userId,
          slot: sub.slot,
          date: isoDateToDbDate(date),
          subscriptionId: sub.id,
          addressId: sub.addressId,
          flavourId: sub.flavourId,
          // Not a carry-forward: unskip must never remove a meal the kitchen granted.
          isCarryForward: false,
        },
      });
      added.push(date);
    }
    return added;
  }

  // ───────────────────────── Internals ─────────────────────────

  /** The skip itself, inside an open transaction with the subscription locked. */
  private async skipWithin(
    tx: Tx,
    actor: Actor,
    sub: {
      id: string;
      userId: string;
      slot: Slot;
      startDate: Date;
      validityDays: number;
      maxSkips: number;
    },
    deliveryId: string,
    batchSize: number,
  ): Promise<void> {
    const delivery = await tx.delivery.findUniqueOrThrow({ where: { id: deliveryId } });
    if (delivery.status !== DeliveryStatus.SCHEDULED) {
      throw domainError('NOT_SKIPPABLE', 'Only upcoming meals can be skipped.');
    }
    const date = dbDateToIsoDate(delivery.date);
    await this.assertBeforeCutoff(tx, actor, date, delivery.slot);

    if (!(await this.settings.get('carryForwardEnabled', tx))) {
      throw domainError(
        'CARRY_FORWARD_DISABLED',
        'Skipping is turned off right now. Please contact the kitchen.',
      );
    }
    const current = await tx.subscription.findUniqueOrThrow({
      where: { id: sub.id },
      select: { skipsUsed: true },
    });
    if (current.skipsUsed >= sub.maxSkips) {
      throw domainError(
        'SKIP_LIMIT',
        sub.maxSkips === 0
          ? 'This plan does not allow skips.'
          : `You've used all ${sub.maxSkips} skips allowed on this plan.`,
      );
    }

    const start = dbDateToIsoDate(sub.startDate);
    const calendar = await this.settings.getServiceCalendar(start, null, tx);

    // Validity limits how far the customer's own skips stretch the plan: the
    // plan must fit its meals + skips into service days before the limit.
    // Days taken by their other plans (an early renewal) don't count against it.
    const [credits, skipped] = await Promise.all([
      tx.delivery.count({ where: { subscriptionId: sub.id, status: { in: CREDIT } } }),
      tx.delivery.count({ where: { subscriptionId: sub.id, status: DeliveryStatus.SKIPPED } }),
    ]);
    const span = scheduleDates(start, credits + skipped + 1, sub.slot, calendar).at(-1)!;
    const limit = validUntil(start, sub.validityDays);
    if (compareDates(span, limit) > 0) {
      throw domainError(
        'VALIDITY_EXCEEDED',
        `${batchSize > 1 ? 'Skipping these meals' : 'Skipping this meal'} would move your plan past ${dateText(limit)}, the last day it is valid.`,
      );
    }

    const last = await this.lastCreditDate(tx, sub.id);
    const occupied = await this.occupiedDates(tx, sub.userId, sub.slot, last, sub.id);
    const newDate = nextFreeServiceDayAfter(last, sub.slot, calendar, occupied);

    await tx.delivery.update({
      where: { id: delivery.id },
      data: { status: DeliveryStatus.SKIPPED },
    });
    // Extras attached to a skipped day are cancelled, not carried forward.
    await this.addOns.cancelLinesForDelivery(tx, delivery.id);
    await tx.delivery.create({
      data: {
        userId: delivery.userId,
        slot: delivery.slot,
        date: isoDateToDbDate(newDate),
        subscriptionId: sub.id,
        addressId: delivery.addressId,
        flavourId: delivery.flavourId,
        isCarryForward: true,
        carriedFromId: delivery.id,
      },
    });
    await this.refreshSubscription(tx, sub.id);
  }

  /** Recomputes the derived subscription fields from its deliveries. */
  private async refreshSubscription(tx: Tx, subscriptionId: string): Promise<void> {
    const [skipsUsed, last] = await Promise.all([
      tx.delivery.count({ where: { subscriptionId, status: DeliveryStatus.SKIPPED } }),
      this.lastCreditDate(tx, subscriptionId),
    ]);
    await tx.subscription.update({
      where: { id: subscriptionId },
      data: { skipsUsed, endDate: isoDateToDbDate(last) },
    });
  }

  private async cancelDelivery(tx: Tx, deliveryId: string): Promise<void> {
    await tx.delivery.update({
      where: { id: deliveryId },
      data: { status: DeliveryStatus.CANCELLED, carriedFromId: null },
    });
    await this.addOns.cancelLinesForDelivery(tx, deliveryId);
  }

  /** Row lock: serialises every change to one subscription. */
  private async lock(tx: Tx, subscriptionId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM "Subscription" WHERE id = ${subscriptionId} FOR UPDATE`;
  }

  private async lastCreditDate(tx: Tx, subscriptionId: string): Promise<IsoDate> {
    const last = await tx.delivery.findFirst({
      where: { subscriptionId, status: { in: CREDIT } },
      orderBy: { date: 'desc' },
      select: { date: true },
    });
    if (!last) throw new Error(`Subscription ${subscriptionId} has no deliveries`);
    return dbDateToIsoDate(last.date);
  }

  /**
   * Dates from `from` on which the customer already has a meal in this slot
   * from another plan or order (skipped days included: they asked for no food).
   */
  private async occupiedDates(
    tx: Tx,
    userId: string,
    slot: Slot,
    from: IsoDate,
    excludeSubscriptionId: string,
  ): Promise<Set<IsoDate>> {
    const rows = await tx.delivery.findMany({
      where: {
        userId,
        slot,
        date: { gte: isoDateToDbDate(from) },
        status: { not: DeliveryStatus.CANCELLED },
        OR: [{ subscriptionId: null }, { subscriptionId: { not: excludeSubscriptionId } }],
      },
      select: { date: true },
    });
    return new Set(rows.map((r) => dbDateToIsoDate(r.date)));
  }

  /** Loads a delivery the actor may change; 404 (not 403) for other customers' deliveries. */
  private async loadForChange(tx: Tx, actor: Actor, deliveryId: string) {
    const delivery = await tx.delivery.findUnique({ where: { id: deliveryId } });
    if (!delivery || (actor.kind === 'customer' && delivery.userId !== actor.userId)) {
      throw new NotFoundException('Meal not found');
    }
    if (delivery.subscriptionId) {
      await this.lock(tx, delivery.subscriptionId);
      // Re-read under the lock: a concurrent change may have just committed.
      return tx.delivery.findUniqueOrThrow({ where: { id: deliveryId } });
    }
    return delivery;
  }

  private async activeSubscription(tx: Tx, subscriptionId: string | null) {
    if (!subscriptionId) {
      throw domainError(
        'NOT_SKIPPABLE',
        'One-off bookings can be cancelled before cutoff, not skipped.',
      );
    }
    const sub = await tx.subscription.findUniqueOrThrow({ where: { id: subscriptionId } });
    this.assertActive(sub);
    return sub;
  }

  private assertActive(sub: { status: SubStatus }): void {
    if (sub.status !== SubStatus.ACTIVE) {
      throw domainError('PLAN_NOT_ACTIVE', 'This plan is not active.');
    }
  }

  private async assertBeforeCutoff(tx: Tx, actor: Actor, date: IsoDate, slot: Slot): Promise<void> {
    if (actor.kind === 'admin') return;
    const cutoffs = await this.settings.get('cutoffs', tx);
    if (!isBeforeCutoff(this.clock.now(), date, slot, cutoffs)) {
      const at = cutoffs[slot];
      throw domainError(
        'CUTOFF_PASSED',
        `Changes for ${SLOT_NAME[slot].toLowerCase()} on ${dateText(date)} closed at ${at} IST. Please contact the kitchen.`,
      );
    }
  }

  private async auditIfAdmin(
    tx: Tx,
    actor: Actor,
    action: string,
    entityId: string,
    after?: unknown,
  ): Promise<void> {
    if (actor.kind !== 'admin') return;
    await this.audit.record(
      { actorId: actor.adminId, action, entity: 'Delivery', entityId, after },
      tx,
    );
  }

  /** Small summary returned after a change; screens refetch details as needed. */
  private async summary(tx: Tx, subscriptionId: string) {
    const sub = await tx.subscription.findUniqueOrThrow({ where: { id: subscriptionId } });
    return {
      subscriptionId,
      skipsUsed: sub.skipsUsed,
      maxSkips: sub.maxSkips,
      endDate: sub.endDate ? dbDateToIsoDate(sub.endDate) : null,
    };
  }

  /** Exposed for views: when customer changes for a date/slot close. */
  async cutoffFor(date: IsoDate, slot: Slot): Promise<Date> {
    return cutoffInstant(date, slot, await this.settings.get('cutoffs'));
  }

  /** Is a customer still allowed to change this delivery? */
  static editable(
    status: DeliveryStatus,
    date: IsoDate,
    slot: Slot,
    now: Date,
    cutoffs: Record<Slot, string>,
  ): boolean {
    return (
      (status === DeliveryStatus.SCHEDULED || status === DeliveryStatus.SKIPPED) &&
      isBeforeCutoff(now, date, slot, cutoffs)
    );
  }
}
