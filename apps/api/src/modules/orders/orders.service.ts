import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  DeliveryStatus,
  OrderKind,
  OrderStatus,
  PaymentStatus,
  PlanKind,
  Prisma,
  Slot,
} from '@prisma/client';
import {
  CREDIT_CONSUMING_STATUSES,
  type IsoDate,
  type OrderCreateInput,
  type OrderView,
  addDays,
  compareDates,
  dbDateToIsoDate,
  earliestStartDate,
  isBeforeCutoff,
  isServiceDay,
  isoDateToDbDate,
  istDateOf,
} from '@way2meal/shared';
import { Clock } from '../../common/clock/clock';
import { domainError } from '../../common/http/domain-error';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AddOnService } from '../addons/addon.service';
import { SettingsService } from '../settings/settings.service';
import { openPayment, toAddOnLineView, toPaymentView } from '../subscriptions/views';

type Tx = Prisma.TransactionClient;
const CREDIT = CREDIT_CONSUMING_STATUSES as DeliveryStatus[];
const BOOKABLE: PlanKind[] = [PlanKind.TRIAL, PlanKind.DAILY];
const SLOT_NAME: Record<Slot, string> = { LUNCH: 'lunch', DINNER: 'dinner' };

const orderInclude = {
  plan: { select: { id: true, name: true } },
  deliveries: true,
  addOnLines: {
    include: { addOn: { select: { name: true } }, delivery: true },
    orderBy: { createdAt: 'asc' },
  },
  payments: true,
} satisfies Prisma.OrderInclude;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

/** One-off bookings: trial and daily meals for a chosen date, with optional extras. */
@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly addOns: AddOnService,
    private readonly clock: Clock,
  ) {}

  /**
   * Books a meal. The delivery is created right away so it holds its place in
   * the day's capacity; the order stays PENDING_PAYMENT until the kitchen
   * confirms payment.
   */
  async book(userId: string, input: OrderCreateInput): Promise<OrderView> {
    const plan = await this.prisma.plan.findFirst({ where: { id: input.planId, active: true } });
    if (!plan || !BOOKABLE.includes(plan.kind))
      throw new BadRequestException('This meal option is not available');
    await this.assertBookableDate(input.date, plan.slot);

    const address = await this.prisma.address.findFirst({
      where: { id: input.addressId, userId, archivedAt: null },
    });
    if (!address) throw new BadRequestException('Choose one of your delivery addresses');
    const flavourId = await this.resolveFlavour(userId, plan.slot, input.flavourId);
    const date = isoDateToDbDate(input.date);

    const orderId = await this.prisma.$transaction(async (tx) => {
      // Serialise per customer (trial-once, one meal per slot) and per date+slot (capacity).
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`user:${userId}`}))`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`capacity:${input.date}:${plan.slot}`}))`;

      if (plan.oncePerUser) {
        const used = await tx.order.findFirst({
          where: { userId, planId: plan.id, status: { not: OrderStatus.CANCELLED } },
        });
        if (used)
          throw domainError(
            'TRIAL_USED',
            `You've already had the ${plan.name}. Choose a daily meal or a plan instead.`,
          );
      }

      const clash = await tx.delivery.findFirst({
        where: { userId, slot: plan.slot, date, status: { in: CREDIT } },
      });
      if (clash) {
        throw domainError(
          'DATE_TAKEN',
          `You already have ${SLOT_NAME[plan.slot]} on ${input.date}${clash.subscriptionId ? ' from your plan' : ''}.`,
        );
      }

      const capacity = (await this.settings.get('capacity', tx))[plan.slot];
      if (capacity != null) {
        const taken = await tx.delivery.count({
          where: { slot: plan.slot, date, status: { in: CREDIT } },
        });
        if (taken >= capacity) {
          throw domainError(
            'CAPACITY_FULL',
            `${plan.slot === 'LUNCH' ? 'Lunch' : 'Dinner'} on ${input.date} is fully booked. Please pick another day.`,
          );
        }
      }

      const priced = await this.addOns.priceLines(tx, input.addOns ?? [], plan.slot, input.date);
      const order = await tx.order.create({
        data: {
          userId,
          kind: plan.kind === PlanKind.TRIAL ? OrderKind.TRIAL : OrderKind.DAILY,
          planId: plan.id,
          mealPaise: plan.pricePaise,
          totalPaise: plan.pricePaise,
          createdAt: this.clock.now(),
        },
      });
      const delivery = await tx.delivery.create({
        data: {
          userId,
          slot: plan.slot,
          date,
          orderId: order.id,
          addressId: address.id,
          flavourId,
        },
      });
      const extras = await this.addOns.createLines(tx, delivery.id, order.id, priced);
      const total = plan.pricePaise + extras;
      await tx.order.update({ where: { id: order.id }, data: { totalPaise: total } });
      await tx.payment.create({
        data: {
          userId,
          orderId: order.id,
          amountPaise: total,
          method: 'UPI_MANUAL',
          status: PaymentStatus.PENDING,
        },
      });
      return order.id;
    });
    return this.detail(userId, orderId);
  }

  async list(userId: string): Promise<OrderView[]> {
    const [rows, cutoffs] = await Promise.all([
      this.prisma.order.findMany({
        where: { userId },
        include: orderInclude,
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.settings.get('cutoffs'),
    ]);
    return rows.map((o) => this.toView(o, cutoffs));
  }

  async detail(userId: string, id: string): Promise<OrderView> {
    const [order, cutoffs] = await Promise.all([
      this.prisma.order.findFirst({ where: { id, userId }, include: orderInclude }),
      this.settings.get('cutoffs'),
    ]);
    if (!order) throw new NotFoundException('Order not found');
    return this.toView(order, cutoffs);
  }

  /**
   * Cancels before cutoff. A booking frees its meal and extras; an extras
   * order cancels its extras. Money already submitted or paid stays recorded
   * so the admin can refund it.
   */
  async cancel(userId: string, id: string): Promise<OrderView> {
    await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id, userId },
        include: { deliveries: true, addOnLines: { include: { delivery: true } } },
      });
      if (!order) throw new NotFoundException('Order not found');
      if (order.status === OrderStatus.CANCELLED || order.status === OrderStatus.COMPLETED) {
        throw domainError('NOT_CANCELLABLE', 'This order can no longer be cancelled.');
      }
      const target = order.deliveries[0] ?? order.addOnLines[0]?.delivery;
      if (!target) throw domainError('NOT_CANCELLABLE', 'This order can no longer be cancelled.');
      await this.assertBeforeCutoff(tx, dbDateToIsoDate(target.date), target.slot);

      if (order.kind === OrderKind.ADDON) {
        await tx.deliveryAddOn.updateMany({
          where: { orderId: id, status: 'ACTIVE' },
          data: { status: 'CANCELLED' },
        });
      } else {
        const delivery = order.deliveries[0]!;
        if (delivery.status !== DeliveryStatus.SCHEDULED)
          throw domainError('NOT_CANCELLABLE', 'This meal is already being prepared.');
        await tx.delivery.update({
          where: { id: delivery.id },
          data: { status: DeliveryStatus.CANCELLED },
        });
        await tx.deliveryAddOn.updateMany({
          where: { deliveryId: delivery.id, status: 'ACTIVE' },
          data: { status: 'CANCELLED' },
        });
      }
      await tx.order.update({
        where: { id },
        data: { status: OrderStatus.CANCELLED, cancelledAt: this.clock.now() },
      });
      await this.closeUnpaidPayments(tx, id);
      // Extras of this booking that were billed on separate extras orders follow too.
      await this.addOns.syncOrders(tx, await this.otherOrdersOnDelivery(tx, id));
    });
    return this.detail(userId, id);
  }

  // ───────────── helpers ─────────────

  private async closeUnpaidPayments(tx: Tx, orderId: string): Promise<void> {
    await tx.payment.updateMany({
      where: { orderId, status: { in: [PaymentStatus.PENDING, PaymentStatus.REJECTED] } },
      data: { status: PaymentStatus.REJECTED, rejectionReason: 'Cancelled by customer' },
    });
  }

  private async otherOrdersOnDelivery(tx: Tx, orderId: string): Promise<string[]> {
    const deliveries = await tx.delivery.findMany({ where: { orderId }, select: { id: true } });
    const lines = await tx.deliveryAddOn.findMany({
      where: { deliveryId: { in: deliveries.map((d) => d.id) }, orderId: { not: orderId } },
      select: { orderId: true },
    });
    return [...new Set(lines.map((l) => l.orderId))];
  }

  private async assertBookableDate(date: IsoDate, slot: Slot): Promise<void> {
    const now = this.clock.now();
    const today = istDateOf(now);
    const [cutoffs, daysAhead, calendar] = await Promise.all([
      this.settings.get('cutoffs'),
      this.settings.get('bookingDaysAhead'),
      this.settings.getServiceCalendar(today, null),
    ]);
    if (!isServiceDay(date, slot, calendar))
      throw new BadRequestException('The kitchen is closed on that day');
    if (compareDates(date, earliestStartDate(now, slot, cutoffs, calendar)) < 0) {
      throw domainError(
        'CUTOFF_PASSED',
        `Booking for ${SLOT_NAME[slot]} on ${date} closed at ${cutoffs[slot]} IST.`,
      );
    }
    if (compareDates(date, addDays(today, daysAhead)) > 0) {
      throw new BadRequestException(`Meals can be booked at most ${daysAhead} days ahead`);
    }
  }

  private async assertBeforeCutoff(tx: Tx, date: IsoDate, slot: Slot): Promise<void> {
    const cutoffs = await this.settings.get('cutoffs', tx);
    if (!isBeforeCutoff(this.clock.now(), date, slot, cutoffs)) {
      throw domainError(
        'CUTOFF_PASSED',
        `Changes for ${SLOT_NAME[slot]} on ${date} closed at ${cutoffs[slot]} IST. Please contact the kitchen.`,
      );
    }
  }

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
    return (
      await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { defaultFlavourId: true },
      })
    ).defaultFlavourId;
  }

  private toView(o: OrderRow, cutoffs: Record<Slot, string>): OrderView {
    // A booking owns its meal; an extras order points at a subscription meal through its lines.
    const meal = o.deliveries[0] ?? o.addOnLines[0]?.delivery;
    if (!meal) throw new Error(`Order ${o.id} has no meal`);
    const date = dbDateToIsoDate(meal.date);
    const pending = o.status !== OrderStatus.CANCELLED ? openPayment(o.payments) : null;
    const open = o.status !== OrderStatus.CANCELLED && o.status !== OrderStatus.COMPLETED;
    return {
      id: o.id,
      kind: o.kind,
      status: o.status,
      plan: o.plan,
      date,
      slot: meal.slot,
      deliveryId: meal.id,
      totalPaise: o.totalPaise,
      addOns: o.addOnLines.map(toAddOnLineView),
      cancellable:
        open &&
        meal.status === DeliveryStatus.SCHEDULED &&
        isBeforeCutoff(this.clock.now(), date, meal.slot, cutoffs),
      openPayment: pending ? toPaymentView(pending) : null,
      createdAt: o.createdAt.toISOString(),
    };
  }
}
