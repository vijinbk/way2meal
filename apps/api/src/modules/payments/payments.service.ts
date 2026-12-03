import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { OrderStatus, Payment, PaymentStatus, Prisma, SubStatus } from '@prisma/client';
import {
  type ManualPaymentInstructions,
  type PaymentDetail,
  type PaymentSubmitInput,
  type PaymentView,
  dbDateToIsoDate,
} from '@way2meal/shared';
import { Clock } from '../../common/clock/clock';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DeliveryService } from '../deliveries/delivery.service';
import { NotificationService } from '../notifications/notification.service';
import { STORAGE_PROVIDER, StorageProvider } from '../storage/storage-provider';
import { isOwnPaymentScreenshotKey } from '../storage/upload-keys';
import { toPaymentView } from '../subscriptions/views';
import { PAYMENT_PROVIDER, PaymentProvider } from './payment-provider';

type Tx = Prisma.TransactionClient;
const OPEN: PaymentStatus[] = [PaymentStatus.PENDING, PaymentStatus.SUBMITTED];
const ORDER_TITLE = { TRIAL: 'Trial meal', DAILY: 'Meal booking', ADDON: 'Extras' } as const;

const targetInclude = {
  user: { select: { id: true, name: true, phone: true } },
  subscription: { select: { status: true, plan: { select: { name: true, slot: true } } } },
  order: {
    select: {
      kind: true,
      status: true,
      totalPaise: true,
      plan: { select: { name: true, slot: true } },
      deliveries: { select: { date: true, slot: true }, take: 1 },
      addOnLines: { select: { delivery: { select: { date: true, slot: true } } }, take: 1 },
    },
  },
  refunds: { select: { amountPaise: true } },
} satisfies Prisma.PaymentInclude;
type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof targetInclude }>;

export interface AdminPaymentView extends PaymentView {
  customer: { id: string; name: string | null; phone: string };
  /** What is being paid for, in words the kitchen uses */
  title: string;
  plan: { name: string; slot: string } | null;
  subscriptionStatus: SubStatus | null;
  order: { kind: string; status: OrderStatus; date: string | null; slot: string | null } | null;
  /** Money received that no longer matches anything to deliver (cancelled order, removed extras) */
  refundDuePaise: number;
  screenshotUrl: string | null;
  notes: string | null;
}

/**
 * Phase 1 manual payments for plans, bookings and extras. The customer pays
 * outside the app and submits the UPI reference; an admin approves (which
 * activates a plan or confirms an order atomically), rejects, or records cash.
 * Approval goes through PaymentProvider.verify so Razorpay can replace it.
 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly deliveries: DeliveryService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly notifications: NotificationService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  // ───────────── Customer ─────────────

  async listMine(userId: string): Promise<PaymentView[]> {
    const rows = await this.prisma.payment.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toPaymentView);
  }

  /** Everything the pay screen needs for one payment, whatever it is for. */
  async detail(userId: string, paymentId: string): Promise<PaymentDetail> {
    const p = await this.prisma.payment.findFirst({
      where: { id: paymentId, userId },
      include: targetInclude,
    });
    if (!p) throw new NotFoundException('Payment not found');
    const purpose: PaymentDetail['purpose'] = p.subscriptionId
      ? {
          type: 'SUBSCRIPTION',
          id: p.subscriptionId,
          title: p.subscription!.plan.name,
          status: p.subscription!.status,
        }
      : {
          type: 'ORDER',
          id: p.orderId!,
          title: this.titleOf(p),
          status: p.order!.status,
          kind: p.order!.kind,
        };
    const payable = p.status === PaymentStatus.PENDING || p.status === PaymentStatus.REJECTED;
    return {
      payment: toPaymentView(p),
      instructions: payable ? await this.instructions(p) : null,
      purpose,
    };
  }

  /** Customer reports a UPI payment. A rejected payment can be resubmitted with a corrected reference. */
  async submit(userId: string, paymentId: string, input: PaymentSubmitInput): Promise<PaymentView> {
    const utr = input.utr.trim().toUpperCase();
    if (input.screenshotKey && !isOwnPaymentScreenshotKey(userId, input.screenshotKey)) {
      throw new BadRequestException('Upload the screenshot again');
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: { id: paymentId, userId },
        include: { subscription: true, order: true },
      });
      if (!payment) throw new NotFoundException('Payment not found');
      if (payment.status !== PaymentStatus.PENDING && payment.status !== PaymentStatus.REJECTED) {
        throw new ConflictException(
          payment.status === PaymentStatus.SUBMITTED
            ? 'This payment is already being checked.'
            : 'This payment is already settled.',
        );
      }
      if (payment.subscription && payment.subscription.status !== SubStatus.PENDING_PAYMENT) {
        throw new ConflictException('This plan is no longer awaiting payment.');
      }
      if (payment.order && payment.order.status !== OrderStatus.PENDING_PAYMENT) {
        throw new ConflictException('This order is no longer awaiting payment.');
      }
      const reused = await tx.payment.findFirst({
        where: {
          utr,
          id: { not: paymentId },
          status: { in: [PaymentStatus.SUBMITTED, PaymentStatus.PAID] },
        },
      });
      if (reused)
        throw new ConflictException('This UPI reference was already used for another payment.');

      return tx.payment.update({
        where: { id: paymentId },
        data: {
          status: PaymentStatus.SUBMITTED,
          utr,
          screenshotKey: input.screenshotKey ?? null,
          submittedAt: this.clock.now(),
          rejectionReason: null,
        },
      });
    });
    return toPaymentView(updated);
  }

  // ───────────── Admin ─────────────

  async adminList(status: PaymentStatus | 'OPEN' | 'REFUND_DUE'): Promise<AdminPaymentView[]> {
    const where: Prisma.PaymentWhereInput =
      status === 'OPEN'
        ? { status: { in: OPEN } }
        : status === 'REFUND_DUE'
          ? { status: PaymentStatus.PAID, orderId: { not: null } } // plan refunds arrive with M5 admin actions
          : { status };
    const rows = await this.prisma.payment.findMany({
      where,
      orderBy: [{ submittedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      take: 200,
      include: targetInclude,
    });
    const views = await Promise.all(rows.map((p) => this.adminView(p)));
    return status === 'REFUND_DUE' ? views.filter((v) => v.refundDuePaise > 0) : views;
  }

  /** Marks the payment PAID and activates the plan or confirms the order — all in one transaction. */
  async approve(adminId: string, paymentId: string): Promise<PaymentView> {
    const decision = await this.provider.verify(paymentId, { decision: 'APPROVE' });
    if (decision !== 'PAID')
      throw new ConflictException('The payment provider did not confirm this payment');
    const payment = await this.prisma.$transaction(async (tx) => {
      const before = await this.openPayment(tx, paymentId);
      const paid = await this.markPaid(tx, before, adminId, {});
      await this.fulfil(tx, paid, adminId);
      await this.audit.record(
        {
          actorId: adminId,
          action: 'payment.approve',
          entity: 'Payment',
          entityId: paymentId,
          before,
          after: paid,
        },
        tx,
      );
      return paid;
    });
    return toPaymentView(payment);
  }

  /** Nothing is activated; the customer sees the reason and can submit again. */
  async reject(adminId: string, paymentId: string, reason: string): Promise<PaymentView> {
    const decision = await this.provider.verify(paymentId, { decision: 'REJECT' });
    if (decision !== 'FAILED') throw new ConflictException('Unexpected provider response');
    const payment = await this.prisma.$transaction(async (tx) => {
      const before = await this.openPayment(tx, paymentId);
      const after = await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: PaymentStatus.REJECTED,
          rejectionReason: reason,
          verifiedById: adminId,
          verifiedAt: this.clock.now(),
        },
      });
      await this.notifications.notify(tx, after.userId, {
        kind: 'PAYMENT_REJECTED',
        title: 'Payment not confirmed',
        body: `${reason}. Please check and submit the payment details again.`,
        data: { paymentId },
      });
      await this.audit.record(
        {
          actorId: adminId,
          action: 'payment.reject',
          entity: 'Payment',
          entityId: paymentId,
          before,
          after,
        },
        tx,
      );
      return after;
    });
    return toPaymentView(payment);
  }

  /** Cash handed to the kitchen for a plan or an order: settles its open payment (or a new one). */
  async recordCash(
    adminId: string,
    target: { subscriptionId?: string | null; orderId?: string | null },
    notes: string | null | undefined,
  ): Promise<PaymentView> {
    if (Boolean(target.subscriptionId) === Boolean(target.orderId)) {
      throw new BadRequestException('Give either a subscriptionId or an orderId');
    }
    const payment = await this.prisma.$transaction(async (tx) => {
      let userId: string;
      let amountPaise: number;
      let payments: Payment[];
      if (target.subscriptionId) {
        const sub = await tx.subscription.findUnique({
          where: { id: target.subscriptionId },
          include: { payments: true },
        });
        if (!sub) throw new NotFoundException('Plan not found');
        if (sub.status !== SubStatus.PENDING_PAYMENT)
          throw new ConflictException('This plan is not awaiting payment');
        ({ userId, pricePaise: amountPaise, payments } = sub);
      } else {
        const order = await tx.order.findUnique({
          where: { id: target.orderId! },
          include: { payments: true },
        });
        if (!order) throw new NotFoundException('Order not found');
        if (order.status !== OrderStatus.PENDING_PAYMENT)
          throw new ConflictException('This order is not awaiting payment');
        ({ userId, totalPaise: amountPaise, payments } = order);
      }
      const open = payments.find((p) => OPEN.includes(p.status));
      const base =
        open ??
        (await tx.payment.create({
          data: {
            userId,
            subscriptionId: target.subscriptionId ?? null,
            orderId: target.orderId ?? null,
            amountPaise,
            method: 'CASH',
            status: PaymentStatus.PENDING,
          },
        }));
      const paid = await this.markPaid(tx, base, adminId, { method: 'CASH', notes: notes ?? null });
      await this.fulfil(tx, paid, adminId);
      await this.audit.record(
        {
          actorId: adminId,
          action: 'payment.cash',
          entity: 'Payment',
          entityId: paid.id,
          before: open,
          after: paid,
        },
        tx,
      );
      return paid;
    });
    return toPaymentView(payment);
  }

  // ───────────── internals ─────────────

  private async openPayment(tx: Tx, paymentId: string): Promise<Payment> {
    const payment = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw new NotFoundException('Payment not found');
    if (!OPEN.includes(payment.status))
      throw new ConflictException(`This payment is already ${payment.status.toLowerCase()}`);
    return payment;
  }

  /** Conditional update so two admins approving at once can't both succeed. */
  private async markPaid(
    tx: Tx,
    payment: Payment,
    adminId: string,
    extra: Prisma.PaymentUpdateManyMutationInput,
  ): Promise<Payment> {
    const { count } = await tx.payment.updateMany({
      where: { id: payment.id, status: { in: OPEN } },
      data: {
        ...extra,
        status: PaymentStatus.PAID,
        verifiedById: adminId,
        verifiedAt: this.clock.now(),
        rejectionReason: null,
      },
    });
    if (count === 0) throw new ConflictException('This payment was just handled by someone else');
    return tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
  }

  /**
   * After payment: activate the plan (scheduling its meals) or confirm the
   * order. Money for an order cancelled meanwhile is kept as PAID and shows as
   * refund due.
   */
  private async fulfil(tx: Tx, payment: Payment, adminId: string): Promise<void> {
    if (payment.orderId) {
      await tx.order.updateMany({
        where: { id: payment.orderId, status: OrderStatus.PENDING_PAYMENT },
        data: { status: OrderStatus.CONFIRMED },
      });
      await this.notifications.notify(tx, payment.userId, {
        kind: 'PAYMENT_CONFIRMED',
        title: 'Payment confirmed',
        body: 'Thanks! Your order is confirmed.',
        data: { orderId: payment.orderId },
      });
      return;
    }
    const subscriptionId = payment.subscriptionId!;
    const { count } = await tx.subscription.updateMany({
      where: { id: subscriptionId, status: SubStatus.PENDING_PAYMENT },
      data: { status: SubStatus.ACTIVE, activatedAt: this.clock.now() },
    });
    if (count === 0) throw new ConflictException('This plan was cancelled or is already active');
    const dates = await this.deliveries.scheduleSubscription(tx, subscriptionId);
    await this.notifications.notify(tx, payment.userId, {
      kind: 'PAYMENT_CONFIRMED',
      title: 'Your plan is active',
      body: `Payment confirmed. Your first meal is on ${dates[0]} and your plan runs until ${dates.at(-1)}.`,
      data: { subscriptionId },
    });
    await this.audit.record(
      {
        actorId: adminId,
        action: 'subscription.activate',
        entity: 'Subscription',
        entityId: subscriptionId,
        after: { firstMeal: dates[0], lastMeal: dates.at(-1), meals: dates.length },
      },
      tx,
    );
  }

  private titleOf(p: PaymentRow): string {
    if (p.subscription) return p.subscription.plan.name;
    if (!p.order) return 'Payment';
    return p.order.plan?.name ?? ORDER_TITLE[p.order.kind];
  }

  private async adminView(p: PaymentRow): Promise<AdminPaymentView> {
    const meal = p.order?.deliveries[0] ?? p.order?.addOnLines[0]?.delivery ?? null;
    const refunded = p.refunds.reduce((sum, r) => sum + r.amountPaise, 0);
    const owed = p.order
      ? p.order.status === OrderStatus.CANCELLED
        ? 0
        : p.order.totalPaise
      : p.amountPaise;
    const refundDuePaise =
      p.status === PaymentStatus.PAID ? Math.max(0, p.amountPaise - owed - refunded) : 0;
    return {
      ...toPaymentView(p),
      customer: p.user,
      title: this.titleOf(p),
      plan: p.subscription?.plan ?? p.order?.plan ?? null,
      subscriptionStatus: p.subscription?.status ?? null,
      order: p.order
        ? {
            kind: p.order.kind,
            status: p.order.status,
            date: meal ? dbDateToIsoDate(meal.date) : null,
            slot: meal?.slot ?? null,
          }
        : null,
      refundDuePaise,
      screenshotUrl:
        p.screenshotKey && this.storage.enabled
          ? await this.storage.signedReadUrl(p.screenshotKey)
          : null,
      notes: p.notes,
    };
  }

  /** UPI details, or null when the kitchen hasn't set them yet (cash still works). */
  private async instructions(p: Payment): Promise<ManualPaymentInstructions | null> {
    try {
      const intent = await this.provider.createIntent({
        amountPaise: p.amountPaise,
        refType: p.subscriptionId ? 'SUBSCRIPTION' : 'ORDER',
        refId: (p.subscriptionId ?? p.orderId)!,
      });
      return intent.instructions as ManualPaymentInstructions;
    } catch (e) {
      if (e instanceof ServiceUnavailableException) return null;
      throw e;
    }
  }
}
