import { z } from 'zod';
import { DELIVERY_STATUSES, type DeliveryStatus, type Role, type Slot } from '../enums';
import type { IsoDate } from '../time/ist';
import { isoDateSchema, paiseSchema, phoneSchema, roleSchema, slotSchema } from './common';

// ── Queries ──
export const dateSlotQuerySchema = z.object({ date: isoDateSchema, slot: slotSchema });
export const deliveriesQuerySchema = z.object({
  date: isoDateSchema,
  slot: slotSchema,
  area: z.string().trim().min(1).optional(),
});
export const dashboardQuerySchema = z.object({ date: isoDateSchema });
export const customerSearchSchema = z.object({ q: z.string().trim().max(100).default('') });

// ── Delivery operations ──
/** The status flow staff can move a delivery along (skips are customer/admin actions). */
export const STAFF_DELIVERY_STATUSES = [
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'MISSED',
] as const satisfies readonly DeliveryStatus[];
export const adminDeliveryUpdateSchema = z
  .object({
    status: z.enum(STAFF_DELIVERY_STATUSES).optional(),
    /** null = unassign */
    assignedToId: z.string().min(1).nullable().optional(),
  })
  .refine((v) => v.status !== undefined || v.assignedToId !== undefined, 'Nothing to change');
export type AdminDeliveryUpdate = z.input<typeof adminDeliveryUpdateSchema>;

// ── Customer / plan actions ──
export const grantCreditSchema = z.object({
  credits: z.number().int().min(1).max(30),
  reason: z.string().trim().min(1, 'Required').max(300),
});
export const extendPlanSchema = z.object({
  days: z.number().int().min(1).max(120),
  reason: z.string().trim().min(1, 'Required').max(300),
});
export const cancelPlanSchema = z.object({ reason: z.string().trim().min(1, 'Required').max(300) });
export const customerNotesSchema = z.object({ notes: z.string().trim().max(2000).nullable() });
export const refundSchema = z.object({
  paymentId: z.string().min(1),
  amountPaise: paiseSchema.refine((v) => v > 0, 'Amount must be more than ₹0'),
  reason: z.string().trim().min(1, 'Required').max(300),
});

// ── Staff & broadcast ──
export const STAFF_ROLES = ['ADMIN', 'KITCHEN', 'DELIVERY'] as const satisfies readonly Role[];
export const staffUpsertSchema = z.object({
  phone: phoneSchema,
  name: z.string().trim().min(1, 'Required').max(80),
  role: z.enum(STAFF_ROLES),
});
export const staffRoleSchema = z.object({ role: roleSchema });
export const broadcastSchema = z.object({
  title: z.string().trim().min(1, 'Required').max(80),
  body: z.string().trim().min(1, 'Required').max(500),
  audience: z.enum(['ALL', 'ACTIVE_SUBSCRIBERS']),
});

// ── Import ──
export const importCustomersSchema = z.object({
  csv: z.string().min(1).max(500_000),
  /** true = validate and report only; nothing is written */
  dryRun: z.boolean().default(true),
});
export interface ImportRowResult {
  row: number;
  phone: string | null;
  status: 'OK' | 'ERROR' | 'SKIPPED';
  message: string;
}
export interface ImportReport {
  dryRun: boolean;
  total: number;
  ok: number;
  errors: number;
  skipped: number;
  rows: ImportRowResult[];
}

// ── Views ──
export interface SlotCounts {
  /** Plan meals that day (scheduled through delivered/missed) */
  subscribed: number;
  /** Trial/daily bookings that day (not cancelled) */
  booked: number;
  /** Bookings still awaiting payment */
  unpaidBookings: number;
  skipped: number;
  /** Portions of extras */
  addOns: number;
  /** Capacity setting for the slot; null = unlimited */
  capacity: number | null;
}

export interface DashboardView {
  date: IsoDate;
  slots: Record<Slot, SlotCounts>;
  paymentsToReview: number;
  refundsDue: number;
  expiringThisWeek: {
    subscriptionId: string;
    customer: string;
    phone: string;
    plan: string;
    endDate: IsoDate;
    mealsRemaining: number;
  }[];
}

export interface PrepSheet {
  date: IsoDate;
  slot: Slot;
  /** Non-skipped, non-cancelled plan meals + bookings */
  totalMeals: number;
  fromPlans: number;
  fromBookings: number;
  unpaidBookings: number;
  /** Each menu item × meals (every meal has the same items) */
  items: { name: string; count: number }[];
  flavours: { name: string; count: number }[];
  addOns: { name: string; count: number }[];
  menuSource: 'OVERRIDE' | 'TEMPLATE' | null;
}

export interface AdminDeliveryRow {
  id: string;
  status: DeliveryStatus;
  source: 'PLAN' | 'BOOKING';
  /** Booking awaiting payment */
  unpaid: boolean;
  customer: { id: string; name: string | null; phone: string };
  address: {
    label: string;
    line1: string;
    line2: string | null;
    landmark: string | null;
    area: string;
    pincode: string;
    lat: number | null;
    lng: number | null;
  };
  flavour: string | null;
  addOns: string[];
  note: string | null;
  assignedTo: { id: string; name: string | null } | null;
  deliveredAt: string | null;
}

export interface NotificationView {
  id: string;
  kind: string;
  title: string;
  body: string;
  data: unknown;
  readAt: string | null;
  createdAt: string;
}

export const ADMIN_DELIVERY_STATUSES = DELIVERY_STATUSES;
