import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DeliveryStatus, PlanKind, Prisma, Slot, SubStatus } from '@prisma/client';
import {
  type IsoDate,
  type ManualPaymentInstructions,
  type SubscriptionCreateInput,
  type SubscriptionDetail,
  type SubscriptionView,
  addDays,
  compareDates,
  earliestStartDate,
  isServiceDay,
  isoDateToDbDate,
  istDateOf,
} from '@way2meal/shared';
import { Clock } from '../../common/clock/clock';
import { assertRange } from '../../common/http/range';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PAYMENT_PROVIDER, PaymentProvider } from '../payments/payment-provider';
import { SettingsService } from '../settings/settings.service';
import {
  type DeliveryCounts,
  deliveryInclude,
  openPayment,
  toDeliveryView,
  toSubscriptionView,
} from './views';

const SUBSCRIPTION_KINDS: PlanKind[] = [PlanKind.WEEKLY, PlanKind.MONTHLY];
const withPlan = {
  plan: { select: { id: true, name: true, kind: true } },
  payments: true,
} satisfies Prisma.SubscriptionInclude;

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly clock: Clock,
    @Inject(PAYMENT_PROVIDER) private readonly payments: PaymentProvider,
  ) {}

  /** Creates the plan purchase as PENDING_PAYMENT with a matching payment awaiting the customer. */
  async create(userId: string, input: SubscriptionCreateInput): Promise<SubscriptionDetail> {
    const plan = await this.prisma.plan.findFirst({ where: { id: input.planId, active: true } });
    if (!plan) throw new BadRequestException('This plan is not available');
    if (!SUBSCRIPTION_KINDS.includes(plan.kind)) {
      throw new BadRequestException('Trial and daily meals are booked per date, not as a plan');
    }
    await this.assertStartDate(input.startDate, plan.slot);

    const address = await this.prisma.address.findFirst({
      where: { id: input.addressId, userId, archivedAt: null },
    });
    if (!address) throw new BadRequestException('Choose one of your delivery addresses');

    const flavourId = await this.resolveFlavour(userId, plan.slot, input.flavourId);

    const pending = await this.prisma.subscription.findFirst({
      where: { userId, slot: plan.slot, status: SubStatus.PENDING_PAYMENT },
    });
    if (pending) {
      throw new ConflictException(
        `You already have a ${plan.slot === 'LUNCH' ? 'lunch' : 'dinner'} plan awaiting payment. Pay for it or cancel it first.`,
      );
    }

    const sub = await this.prisma.$transaction(async (tx) => {
      const created = await tx.subscription.create({
        data: {
          userId,
          planId: plan.id,
          slot: plan.slot,
          startDate: isoDateToDbDate(input.startDate),
          // Plan terms are snapshotted: later price or rule edits don't change this purchase.
          mealsTotal: plan.mealCount,
          maxSkips: plan.maxSkips,
          validityDays: plan.validityDays,
          pricePaise: plan.pricePaise,
          addressId: address.id,
          flavourId,
          createdAt: this.clock.now(),
        },
      });
      await tx.payment.create({
        data: {
          userId,
          subscriptionId: created.id,
          amountPaise: plan.pricePaise,
          method: 'UPI_MANUAL',
          status: 'PENDING',
        },
      });
      return created;
    });
    return this.detail(userId, sub.id);
  }

  async list(userId: string): Promise<SubscriptionView[]> {
    const subs = await this.prisma.subscription.findMany({
      where: { userId, status: { not: SubStatus.CANCELLED } },
      include: withPlan,
      orderBy: { createdAt: 'desc' },
    });
    const counts = await this.counts(subs.map((s) => s.id));
    return subs.map((s) =>
      toSubscriptionView(s, counts.get(s.id) ?? { delivered: 0, remaining: 0 }),
    );
  }

  async detail(userId: string, id: string): Promise<SubscriptionDetail> {
    const sub = await this.prisma.subscription.findFirst({
      where: { id, userId },
      include: withPlan,
    });
    if (!sub) throw new NotFoundException('Plan not found');
    const [counts, deliveries, cutoffs] = await Promise.all([
      this.counts([id]),
      this.prisma.delivery.findMany({
        where: { subscriptionId: id, status: { not: DeliveryStatus.CANCELLED } },
        orderBy: { date: 'asc' },
        include: deliveryInclude,
      }),
      this.settings.get('cutoffs'),
    ]);
    const now = this.clock.now();
    const view = toSubscriptionView(sub, counts.get(id) ?? { delivered: 0, remaining: 0 });
    return {
      ...view,
      deliveries: deliveries.map((d) => toDeliveryView(d, now, cutoffs)),
      paymentInstructions:
        sub.status === SubStatus.PENDING_PAYMENT
          ? await this.instructions(sub.id, sub.pricePaise)
          : null,
    };
  }

  /** A customer may drop a plan they haven't paid for yet. Submitted payments must be resolved by the kitchen. */
  async cancel(userId: string, id: string): Promise<SubscriptionDetail> {
    await this.prisma.$transaction(async (tx) => {
      const sub = await tx.subscription.findFirst({
        where: { id, userId },
        include: { payments: true },
      });
      if (!sub) throw new NotFoundException('Plan not found');
      if (sub.status !== SubStatus.PENDING_PAYMENT) {
        throw new ConflictException(
          'Only plans awaiting payment can be cancelled here. Contact the kitchen for paid plans.',
        );
      }
      if (sub.payments.some((p) => p.status === 'SUBMITTED' || p.status === 'PAID')) {
        throw new ConflictException(
          'Your payment is being checked. Please contact the kitchen to cancel.',
        );
      }
      await tx.subscription.update({ where: { id }, data: { status: SubStatus.CANCELLED } });
      const open = openPayment(sub.payments);
      if (open && open.status === 'PENDING') {
        await tx.payment.update({
          where: { id: open.id },
          data: { status: 'REJECTED', rejectionReason: 'Cancelled by customer' },
        });
      }
    });
    return this.detail(userId, id);
  }

  /** The customer's meals (plans and bookings) in a date range, for the calendar. */
  async deliveries(userId: string, from: IsoDate, to: IsoDate) {
    assertRange(from, to, 120);
    const [rows, cutoffs] = await Promise.all([
      this.prisma.delivery.findMany({
        where: {
          userId,
          date: { gte: isoDateToDbDate(from), lte: isoDateToDbDate(to) },
          status: { not: DeliveryStatus.CANCELLED },
        },
        orderBy: [{ date: 'asc' }, { slot: 'asc' }],
        include: deliveryInclude,
      }),
      this.settings.get('cutoffs'),
    ]);
    const now = this.clock.now();
    return rows.map((d) => toDeliveryView(d, now, cutoffs));
  }

  // ───────────── helpers ─────────────

  private async assertStartDate(startDate: IsoDate, slot: Slot): Promise<void> {
    const now = this.clock.now();
    const today = istDateOf(now);
    const [cutoffs, daysAhead, calendar] = await Promise.all([
      this.settings.get('cutoffs'),
      this.settings.get('bookingDaysAhead'),
      this.settings.getServiceCalendar(today, null),
    ]);
    const earliest = earliestStartDate(now, slot, cutoffs, calendar);
    if (compareDates(startDate, earliest) < 0) {
      throw new BadRequestException(`The earliest start date is ${earliest}`);
    }
    const latest = addDays(today, daysAhead);
    if (compareDates(startDate, latest) > 0) {
      throw new BadRequestException(
        `Plans can start at most ${daysAhead} days ahead (by ${latest})`,
      );
    }
    if (!isServiceDay(startDate, slot, calendar)) {
      throw new BadRequestException('Pick a day the kitchen is open to start your plan');
    }
  }

  /** Dinner plans use the chosen flavour, else the profile default; lunch has no flavour choice. */
  private async resolveFlavour(
    userId: string,
    slot: Slot,
    flavourId: string | null | undefined,
  ): Promise<string | null> {
    if (slot !== Slot.DINNER) {
      if (flavourId) throw new BadRequestException('Flavour choice is only for dinner');
      return null;
    }
    if (flavourId) {
      const flavour = await this.prisma.flavour.findFirst({
        where: { id: flavourId, active: true },
      });
      if (!flavour) throw new BadRequestException('Unknown flavour');
      return flavourId;
    }
    if (flavourId === null) return null;
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { defaultFlavourId: true },
    });
    return user.defaultFlavourId;
  }

  /** UPI details for paying, or null when the kitchen hasn't set them yet (cash still works). */
  private async instructions(
    subscriptionId: string,
    amountPaise: number,
  ): Promise<ManualPaymentInstructions | null> {
    try {
      const intent = await this.payments.createIntent({
        amountPaise,
        refType: 'SUBSCRIPTION',
        refId: subscriptionId,
      });
      return intent.instructions as ManualPaymentInstructions;
    } catch (e) {
      if (e instanceof ServiceUnavailableException) return null;
      throw e;
    }
  }

  private async counts(ids: string[]): Promise<Map<string, DeliveryCounts>> {
    const grouped = await this.prisma.delivery.groupBy({
      by: ['subscriptionId', 'status'],
      where: { subscriptionId: { in: ids } },
      _count: { _all: true },
    });
    const map = new Map<string, DeliveryCounts>();
    for (const g of grouped) {
      const c = map.get(g.subscriptionId!) ?? { delivered: 0, remaining: 0 };
      if (g.status === DeliveryStatus.DELIVERED) c.delivered += g._count._all;
      if (
        g.status === DeliveryStatus.SCHEDULED ||
        g.status === DeliveryStatus.PREPARING ||
        g.status === DeliveryStatus.OUT_FOR_DELIVERY
      ) {
        c.remaining += g._count._all;
      }
      map.set(g.subscriptionId!, c);
    }
    return map;
  }
}
