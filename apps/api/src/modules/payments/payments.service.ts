import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Payment, PaymentStatus, Prisma, SubStatus } from '@prisma/client';
import type { PaymentSubmitInput, PaymentView } from '@way2meal/shared';
import { Clock } from '../../common/clock/clock';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DeliveryService } from '../deliveries/delivery.service';
import { STORAGE_PROVIDER, StorageProvider } from '../storage/storage-provider';
import { isOwnPaymentScreenshotKey } from '../storage/upload-keys';
import { toPaymentView } from '../subscriptions/views';
import { PAYMENT_PROVIDER, PaymentProvider } from './payment-provider';

type Tx = Prisma.TransactionClient;
const OPEN: PaymentStatus[] = [PaymentStatus.PENDING, PaymentStatus.SUBMITTED];

export interface AdminPaymentView extends PaymentView {
  customer: { id: string; name: string | null; phone: string };
  plan: { name: string; slot: string } | null;
  subscriptionStatus: SubStatus | null;
  screenshotUrl: string | null;
  notes: string | null;
}

/**
 * Phase 1 manual payments. The customer pays outside the app and submits the
 * UPI reference; an admin approves (which activates the plan and schedules its
 * meals atomically), rejects, or records cash. Approval goes through
 * PaymentProvider.verify so Razorpay can replace it in Phase 2.
 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly deliveries: DeliveryService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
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

  /** Customer reports a UPI payment. A rejected payment can be resubmitted with a corrected reference. */
  async submit(userId: string, paymentId: string, input: PaymentSubmitInput): Promise<PaymentView> {
    const utr = input.utr.trim().toUpperCase();
    if (input.screenshotKey && !isOwnPaymentScreenshotKey(userId, input.screenshotKey)) {
      throw new BadRequestException('Upload the screenshot again');
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: { id: paymentId, userId },
        include: { subscription: true },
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

  async adminList(status: PaymentStatus | 'OPEN'): Promise<AdminPaymentView[]> {
    const rows = await this.prisma.payment.findMany({
      where: { status: status === 'OPEN' ? { in: OPEN } : status },
      orderBy: [{ submittedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      take: 200,
      include: {
        user: { select: { id: true, name: true, phone: true } },
        subscription: { select: { status: true, plan: { select: { name: true, slot: true } } } },
      },
    });
    return Promise.all(
      rows.map(async (p) => ({
        ...toPaymentView(p),
        customer: p.user,
        plan: p.subscription?.plan ?? null,
        subscriptionStatus: p.subscription?.status ?? null,
        screenshotUrl:
          p.screenshotKey && this.storage.enabled
            ? await this.storage.signedReadUrl(p.screenshotKey)
            : null,
        notes: p.notes,
      })),
    );
  }

  /** Marks the payment PAID and, for a plan, activates it and schedules every meal — all in one transaction. */
  async approve(adminId: string, paymentId: string): Promise<PaymentView> {
    const decision = await this.provider.verify(paymentId, { decision: 'APPROVE' });
    if (decision !== 'PAID')
      throw new ConflictException('The payment provider did not confirm this payment');
    const payment = await this.prisma.$transaction(async (tx) => {
      const before = await this.openPayment(tx, paymentId);
      const paid = await this.markPaid(tx, before, adminId, {});
      await this.activateIfPlan(tx, paid, adminId);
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

  /** The plan stays awaiting payment; the customer sees the reason and can submit again. */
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

  /** Cash handed to the kitchen: settles the plan's open payment (or a new one) and activates the plan. */
  async recordCash(
    adminId: string,
    subscriptionId: string,
    notes: string | null | undefined,
  ): Promise<PaymentView> {
    const payment = await this.prisma.$transaction(async (tx) => {
      const sub = await tx.subscription.findUnique({
        where: { id: subscriptionId },
        include: { payments: true },
      });
      if (!sub) throw new NotFoundException('Plan not found');
      if (sub.status !== SubStatus.PENDING_PAYMENT)
        throw new ConflictException('This plan is not awaiting payment');
      const open = sub.payments.find((p) => OPEN.includes(p.status));
      const base =
        open ??
        (await tx.payment.create({
          data: {
            userId: sub.userId,
            subscriptionId,
            amountPaise: sub.pricePaise,
            method: 'CASH',
            status: PaymentStatus.PENDING,
          },
        }));
      const paid = await this.markPaid(tx, base, adminId, { method: 'CASH', notes: notes ?? null });
      await this.activateIfPlan(tx, paid, adminId);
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

  private async activateIfPlan(tx: Tx, payment: Payment, adminId: string): Promise<void> {
    if (!payment.subscriptionId) return; // Orders arrive in M4.
    const { count } = await tx.subscription.updateMany({
      where: { id: payment.subscriptionId, status: SubStatus.PENDING_PAYMENT },
      data: { status: SubStatus.ACTIVE, activatedAt: this.clock.now() },
    });
    if (count === 0) throw new ConflictException('This plan was cancelled or is already active');
    const dates = await this.deliveries.scheduleSubscription(tx, payment.subscriptionId);
    await this.audit.record(
      {
        actorId: adminId,
        action: 'subscription.activate',
        entity: 'Subscription',
        entityId: payment.subscriptionId,
        after: { firstMeal: dates[0], lastMeal: dates.at(-1), meals: dates.length },
      },
      tx,
    );
  }
}
