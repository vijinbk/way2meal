import { z } from 'zod';
import type { DeliveryStatus, PaymentStatus, PlanKind, Slot, SubStatus } from '../enums';
import type { IsoDate } from '../time/ist';
import { isoDateSchema } from './common';
import type { AddOnLineView } from './orders';

// ── Addresses ──
const pincode = z.string().regex(/^\d{6}$/, 'Enter a 6-digit pincode');
const addressBase = z.object({
  label: z.string().trim().min(1, 'Required').max(40),
  line1: z.string().trim().min(1, 'Required').max(200),
  line2: z.string().trim().max(200).nullable().optional(),
  landmark: z.string().trim().max(200).nullable().optional(),
  area: z.string().trim().min(1, 'Required').max(100),
  pincode,
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  isDefault: z.boolean().optional(),
});
export const addressCreateSchema = addressBase;
export const addressUpdateSchema = addressBase.partial();
export type AddressInput = z.input<typeof addressCreateSchema>;

export interface AddressView {
  id: string;
  label: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  area: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
  isDefault: boolean;
}

// ── Subscriptions ──
export const subscriptionCreateSchema = z.object({
  planId: z.string().min(1),
  startDate: isoDateSchema,
  addressId: z.string().min(1),
  flavourId: z.string().min(1).nullable().optional(),
});
export type SubscriptionCreateInput = z.input<typeof subscriptionCreateSchema>;

export const skipRangeSchema = z.object({ from: isoDateSchema, to: isoDateSchema });

export const deliveryUpdateSchema = z.object({
  addressId: z.string().min(1).optional(),
  /** null = kitchen's choice */
  flavourId: z.string().min(1).nullable().optional(),
  note: z.string().trim().max(300).nullable().optional(),
});
export type DeliveryUpdateInput = z.input<typeof deliveryUpdateSchema>;

// ── Payments ──
/** UPI references (UTR) are usually 12 digits; accept common bank formats. */
export const utrSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9]{8,30}$/, 'Enter the UPI reference (UTR) from your payment app');

export const paymentSubmitSchema = z.object({
  utr: utrSchema,
  screenshotKey: z.string().min(1).max(300).nullable().optional(),
});
export type PaymentSubmitInput = z.input<typeof paymentSubmitSchema>;

export const paymentRejectSchema = z.object({
  reason: z.string().trim().min(1, 'Required').max(300),
});
/** Cash for a plan or a booking/extras order: exactly one of the two ids. */
export const cashPaymentSchema = z
  .object({
    subscriptionId: z.string().min(1).optional(),
    orderId: z.string().min(1).optional(),
    notes: z.string().trim().max(300).nullable().optional(),
  })
  .refine(
    (v) => Boolean(v.subscriptionId) !== Boolean(v.orderId),
    'Give either a subscriptionId or an orderId',
  );

// ── Uploads ──
export const UPLOAD_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
] as const;
export const uploadRequestSchema = z.object({
  purpose: z.enum(['PAYMENT_SCREENSHOT']),
  contentType: z.enum(UPLOAD_CONTENT_TYPES),
});
export type UploadRequestInput = z.input<typeof uploadRequestSchema>;

export interface UploadTicket {
  key: string;
  /** POST a multipart form to `url` with every field in `fields`, then the file as `file` (last). */
  url: string;
  fields: Record<string, string>;
  maxBytes: number;
  expiresAt: string;
}

// ── Errors ──
/** Machine-readable reasons a customer change was refused, so apps can explain disabled buttons. */
export const DELIVERY_ERROR_CODES = [
  'CUTOFF_PASSED',
  'SKIP_LIMIT',
  'VALIDITY_EXCEEDED',
  'CARRY_FORWARD_DISABLED',
  'NOT_SKIPPABLE',
  'NOT_SKIPPED',
  'DATE_TAKEN',
  'PLAN_NOT_ACTIVE',
  // M4: bookings and extras
  'CAPACITY_FULL',
  'TRIAL_USED',
  'ADDON_UNAVAILABLE',
  'ADDON_SOLD_OUT',
  'NOT_CANCELLABLE',
] as const;
export type DeliveryErrorCode = (typeof DELIVERY_ERROR_CODES)[number];

// ── Views returned by the API ──
export interface DeliveryView {
  /** Active extras on this meal */
  addOns: AddOnLineView[];
  id: string;
  date: IsoDate;
  slot: Slot;
  status: DeliveryStatus;
  subscriptionId: string | null;
  orderId: string | null;
  addressId: string;
  flavourId: string | null;
  note: string | null;
  isCarryForward: boolean;
  /** Customer can still change this delivery (before cutoff, in a changeable status). */
  editable: boolean;
}

export interface ManualPaymentInstructions {
  method: 'UPI_MANUAL';
  amountPaise: number;
  vpa: string;
  payeeName: string;
  qrImageUrl: string | null;
  upiUri: string;
  reference: string;
}

export interface PaymentView {
  id: string;
  subscriptionId: string | null;
  orderId: string | null;
  amountPaise: number;
  method: 'UPI_MANUAL' | 'CASH' | 'RAZORPAY';
  status: PaymentStatus;
  utr: string | null;
  hasScreenshot: boolean;
  submittedAt: string | null;
  verifiedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
}

export interface SubscriptionView {
  id: string;
  status: SubStatus;
  slot: Slot;
  plan: { id: string; name: string; kind: PlanKind };
  startDate: IsoDate;
  endDate: IsoDate | null;
  /** Last date carried-forward meals may land on */
  validUntil: IsoDate;
  pricePaise: number;
  mealsTotal: number;
  extraCredits: number;
  mealsDelivered: number;
  mealsRemaining: number;
  skipsUsed: number;
  maxSkips: number;
  addressId: string;
  flavourId: string | null;
  /** The payment awaiting action, if any */
  openPayment: PaymentView | null;
  createdAt: string;
}

export interface SubscriptionDetail extends SubscriptionView {
  deliveries: DeliveryView[];
  /** Present while the plan awaits payment */
  paymentInstructions: ManualPaymentInstructions | null;
}
