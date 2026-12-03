import type { Delivery, Payment, Plan, Slot, Subscription } from '@prisma/client';
import {
  type DeliveryView,
  type PaymentView,
  type SubscriptionView,
  dbDateToIsoDate,
  validUntil,
} from '@way2meal/shared';
import { DeliveryService } from '../deliveries/delivery.service';

export function toDeliveryView(
  d: Delivery,
  now: Date,
  cutoffs: Record<Slot, string>,
): DeliveryView {
  const date = dbDateToIsoDate(d.date);
  return {
    id: d.id,
    date,
    slot: d.slot,
    status: d.status,
    subscriptionId: d.subscriptionId,
    orderId: d.orderId,
    addressId: d.addressId,
    flavourId: d.flavourId,
    note: d.note,
    isCarryForward: d.isCarryForward,
    editable: DeliveryService.editable(d.status, date, d.slot, now, cutoffs),
  };
}

export function toPaymentView(p: Payment): PaymentView {
  return {
    id: p.id,
    subscriptionId: p.subscriptionId,
    orderId: p.orderId,
    amountPaise: p.amountPaise,
    method: p.method,
    status: p.status,
    utr: p.utr,
    hasScreenshot: Boolean(p.screenshotKey),
    submittedAt: p.submittedAt?.toISOString() ?? null,
    verifiedAt: p.verifiedAt?.toISOString() ?? null,
    rejectionReason: p.rejectionReason,
    createdAt: p.createdAt.toISOString(),
  };
}

export interface DeliveryCounts {
  delivered: number;
  remaining: number;
}

/** The payment that still needs the customer or admin: pending, submitted, or rejected (resubmittable). */
export function openPayment(payments: Payment[]): Payment | null {
  const open = payments
    .filter((p) => p.status === 'PENDING' || p.status === 'SUBMITTED' || p.status === 'REJECTED')
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return open[0] ?? null;
}

export function toSubscriptionView(
  s: Subscription & { plan: Pick<Plan, 'id' | 'name' | 'kind'>; payments: Payment[] },
  counts: DeliveryCounts,
): SubscriptionView {
  const startDate = dbDateToIsoDate(s.startDate);
  const pending = s.status === 'PENDING_PAYMENT' ? openPayment(s.payments) : null;
  return {
    id: s.id,
    status: s.status,
    slot: s.slot,
    plan: { id: s.plan.id, name: s.plan.name, kind: s.plan.kind },
    startDate,
    endDate: s.endDate ? dbDateToIsoDate(s.endDate) : null,
    validUntil: validUntil(startDate, s.validityDays),
    pricePaise: s.pricePaise,
    mealsTotal: s.mealsTotal,
    extraCredits: s.extraCredits,
    mealsDelivered: counts.delivered,
    mealsRemaining:
      s.status === 'PENDING_PAYMENT' ? s.mealsTotal + s.extraCredits : counts.remaining,
    skipsUsed: s.skipsUsed,
    maxSkips: s.maxSkips,
    addressId: s.addressId,
    flavourId: s.flavourId,
    openPayment: pending ? toPaymentView(pending) : null,
    createdAt: s.createdAt.toISOString(),
  };
}
