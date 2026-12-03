import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DeliveryStatus, PaymentStatus, Prisma, Role } from '@prisma/client';
import { addDays, isoDateToDbDate, istDateOf } from '@way2meal/shared';
import { Clock } from '../../common/clock/clock';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { audited } from '../audit/audited';
import { SettingsService } from '../settings/settings.service';
import {
  deliveryInclude,
  toDeliveryView,
  toPaymentView,
  toSubscriptionView,
} from '../subscriptions/views';

/** Admin view of customers, refunds and staff. Plan actions live in DeliveryService. */
@Injectable()
export class CustomersAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  /** Search by name or phone (digits match anywhere in the number). */
  async search(q: string) {
    const digits = q.replace(/\D/g, '');
    const where: Prisma.UserWhereInput = {
      role: Role.CUSTOMER,
      deletedAt: null,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
            ],
          }
        : {}),
    };
    const users = await this.prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        name: true,
        phone: true,
        createdAt: true,
        subscriptions: {
          where: { status: 'ACTIVE' },
          select: { slot: true, plan: { select: { name: true } } },
        },
      },
    });
    return users.map((u) => ({
      id: u.id,
      name: u.name,
      phone: u.phone,
      joinedAt: u.createdAt.toISOString(),
      activePlans: u.subscriptions.map((s) => s.plan.name),
    }));
  }

  async detail(id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: {
        addresses: { where: { archivedAt: null }, orderBy: { createdAt: 'asc' } },
        subscriptions: {
          include: { plan: { select: { id: true, name: true, kind: true } }, payments: true },
          orderBy: { createdAt: 'desc' },
        },
        payments: { include: { refunds: true }, orderBy: { createdAt: 'desc' }, take: 50 },
        orders: {
          include: { plan: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
      },
    });
    if (!user) throw new NotFoundException('Customer not found');

    const today = istDateOf(this.clock.now());
    const [deliveries, cutoffs, grouped] = await Promise.all([
      this.prisma.delivery.findMany({
        where: {
          userId: id,
          date: {
            gte: isoDateToDbDate(addDays(today, -14)),
            lte: isoDateToDbDate(addDays(today, 60)),
          },
          status: { not: DeliveryStatus.CANCELLED },
        },
        include: deliveryInclude,
        orderBy: [{ date: 'asc' }, { slot: 'asc' }],
      }),
      this.settings.get('cutoffs'),
      this.prisma.delivery.groupBy({
        by: ['subscriptionId', 'status'],
        where: { subscriptionId: { in: user.subscriptions.map((s) => s.id) } },
        _count: { _all: true },
      }),
    ]);
    const counts = (subId: string) => ({
      delivered: grouped
        .filter((g) => g.subscriptionId === subId && g.status === 'DELIVERED')
        .reduce((s, g) => s + g._count._all, 0),
      remaining: grouped
        .filter(
          (g) =>
            g.subscriptionId === subId &&
            ['SCHEDULED', 'PREPARING', 'OUT_FOR_DELIVERY'].includes(g.status),
        )
        .reduce((s, g) => s + g._count._all, 0),
    });
    const now = this.clock.now();
    return {
      id: user.id,
      name: user.name,
      phone: user.phone,
      email: user.email,
      dietaryNote: user.dietaryNote,
      notes: user.notes,
      joinedAt: user.createdAt.toISOString(),
      addresses: user.addresses,
      subscriptions: user.subscriptions.map((s) => toSubscriptionView(s, counts(s.id))),
      orders: user.orders.map((o) => ({
        id: o.id,
        kind: o.kind,
        status: o.status,
        plan: o.plan?.name ?? null,
        totalPaise: o.totalPaise,
        createdAt: o.createdAt.toISOString(),
      })),
      payments: user.payments.map((p) => ({
        ...toPaymentView(p),
        refundedPaise: p.refunds.reduce((s, r) => s + r.amountPaise, 0),
      })),
      deliveries: deliveries.map((d) => toDeliveryView(d, now, cutoffs)),
    };
  }

  updateNotes(adminId: string, id: string, notes: string | null) {
    return audited(
      this.prisma,
      this.audit,
      { actorId: adminId, action: 'customer.notes', entity: 'User' },
      async (tx) => {
        const before = await tx.user.findUniqueOrThrow({ where: { id }, select: { notes: true } });
        const after = await tx.user.update({
          where: { id },
          data: { notes },
          select: { id: true, notes: true },
        });
        return { entityId: id, before, after };
      },
    );
  }

  // ───────────── Refunds ─────────────

  /** Phase 1: the refund is paid outside the app (UPI/cash); this records it. */
  recordRefund(adminId: string, paymentId: string, amountPaise: number, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { refunds: true },
      });
      if (!payment) throw new NotFoundException('Payment not found');
      if (payment.status !== PaymentStatus.PAID)
        throw new BadRequestException('Only paid payments can be refunded');
      const refunded = payment.refunds.reduce((s, r) => s + r.amountPaise, 0);
      const left = payment.amountPaise - refunded;
      if (amountPaise > left)
        throw new BadRequestException(
          `At most ₹${(left / 100).toFixed(2)} can still be refunded on this payment`,
        );

      const refund = await tx.refund.create({
        data: {
          paymentId,
          amountPaise,
          reason,
          recordedById: adminId,
          createdAt: this.clock.now(),
        },
      });
      if (amountPaise === left)
        await tx.payment.update({
          where: { id: paymentId },
          data: { status: PaymentStatus.REFUNDED },
        });
      await this.audit.record(
        {
          actorId: adminId,
          action: 'refund.record',
          entity: 'Payment',
          entityId: paymentId,
          after: refund,
        },
        tx,
      );
      return { id: refund.id, paymentId, amountPaise, reason, remainingPaise: left - amountPaise };
    });
  }

  async refunds() {
    const rows = await this.prisma.refund.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        recordedBy: { select: { name: true } },
        payment: {
          select: { amountPaise: true, user: { select: { id: true, name: true, phone: true } } },
        },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      paymentId: r.paymentId,
      amountPaise: r.amountPaise,
      reason: r.reason,
      recordedBy: r.recordedBy.name,
      customer: r.payment.user,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  // ───────────── Staff ─────────────

  async staff() {
    const rows = await this.prisma.user.findMany({
      where: { role: { not: Role.CUSTOMER }, deletedAt: null },
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, phone: true, role: true },
    });
    return rows;
  }

  /** Adds a staff member (creating the user if needed) or changes their role. */
  upsertStaff(adminId: string, input: { phone: string; name: string; role: Role }) {
    return audited(
      this.prisma,
      this.audit,
      { actorId: adminId, action: 'staff.upsert', entity: 'User' },
      async (tx) => {
        const before = await tx.user.findUnique({
          where: { phone: input.phone },
          select: { id: true, role: true, name: true },
        });
        if (before?.id === adminId && input.role !== Role.ADMIN)
          throw new ConflictException("You can't remove your own admin access");
        const after = await tx.user.upsert({
          where: { phone: input.phone },
          create: { phone: input.phone, name: input.name, role: input.role },
          update: { name: input.name, role: input.role, deletedAt: null },
          select: { id: true, name: true, phone: true, role: true },
        });
        // The role lives in access tokens: end existing sessions so the change applies at next login.
        if (before && before.role !== input.role) {
          await tx.refreshToken.updateMany({
            where: { userId: after.id, revokedAt: null },
            data: { revokedAt: this.clock.now() },
          });
        }
        return { entityId: after.id, before, after };
      },
    );
  }

  /** Removes staff access (the account becomes a normal customer). */
  removeStaff(adminId: string, userId: string) {
    return audited(
      this.prisma,
      this.audit,
      { actorId: adminId, action: 'staff.remove', entity: 'User' },
      async (tx) => {
        if (userId === adminId)
          throw new ConflictException("You can't remove your own admin access");
        const before = await tx.user.findUnique({
          where: { id: userId },
          select: { id: true, role: true },
        });
        if (!before || before.role === Role.CUSTOMER)
          throw new NotFoundException('Staff member not found');
        if (
          before.role === Role.ADMIN &&
          (await tx.user.count({ where: { role: Role.ADMIN, deletedAt: null } })) <= 1
        ) {
          throw new ConflictException('At least one admin must remain');
        }
        const after = await tx.user.update({
          where: { id: userId },
          data: { role: Role.CUSTOMER },
          select: { id: true, role: true },
        });
        // Existing sessions keep their old role until the access token expires (15 min); revoke refresh tokens now.
        await tx.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: this.clock.now() },
        });
        return { entityId: userId, before, after };
      },
    );
  }
}
