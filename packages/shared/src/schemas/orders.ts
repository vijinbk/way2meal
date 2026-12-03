import { z } from 'zod';
import type { Slot } from '../enums';
import type { IsoDate } from '../time/ist';
import { isoDateSchema } from './common';
import type { ManualPaymentInstructions, PaymentView } from './subscriptions';

/** One extra and how many. A booking or attach call takes a short list of them. */
export const addOnLineSchema = z.object({
  addOnId: z.string().min(1),
  qty: z.number().int().min(1).max(5),
});
const addOnLines = z
  .array(addOnLineSchema)
  .max(10)
  .refine(
    (lines) => new Set(lines.map((l) => l.addOnId)).size === lines.length,
    'Each extra can be listed once',
  );

/** Trial or daily booking for one date. The plan fixes the slot and price. */
export const orderCreateSchema = z.object({
  planId: z.string().min(1),
  date: isoDateSchema,
  addressId: z.string().min(1),
  flavourId: z.string().min(1).nullable().optional(),
  addOns: addOnLines.default([]),
});
export type OrderCreateInput = z.input<typeof orderCreateSchema>;

/** Extras for a subscription meal. */
export const addOnAttachSchema = z.object({ addOns: addOnLines.min(1, 'Pick at least one extra') });
export type AddOnAttachInput = z.input<typeof addOnAttachSchema>;

export const ORDER_KINDS = ['TRIAL', 'DAILY', 'ADDON'] as const;
export type OrderKind = (typeof ORDER_KINDS)[number];
export const ORDER_STATUSES = ['PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED', 'COMPLETED'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface AddOnLineView {
  id: string;
  addOnId: string;
  name: string;
  qty: number;
  /** Unit price snapshotted when added */
  pricePaise: number;
  status: 'ACTIVE' | 'CANCELLED';
  orderId: string;
}

export interface OrderView {
  id: string;
  kind: OrderKind;
  status: OrderStatus;
  /** Plan for trial/daily bookings; null for extras */
  plan: { id: string; name: string } | null;
  date: IsoDate;
  slot: Slot;
  deliveryId: string;
  totalPaise: number;
  addOns: AddOnLineView[];
  /** Customer may still cancel (before cutoff, not already cancelled) */
  cancellable: boolean;
  openPayment: PaymentView | null;
  createdAt: string;
}

/** Everything the pay screen needs, whatever the payment is for. */
export interface PaymentDetail {
  payment: PaymentView;
  instructions: ManualPaymentInstructions | null;
  purpose:
    | { type: 'SUBSCRIPTION'; id: string; title: string; status: string }
    | { type: 'ORDER'; id: string; title: string; status: string; kind: OrderKind };
}
