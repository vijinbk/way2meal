import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AddOnLineStatus,
  DeliveryStatus,
  OrderStatus,
  PaymentStatus,
  Prisma,
  Role,
  Slot,
  SubStatus,
} from '@prisma/client';
import {
  type AdminDeliveryRow,
  type AdminDeliveryUpdate,
  CREDIT_CONSUMING_STATUSES,
  type DashboardView,
  type IsoDate,
  type PrepSheet,
  SLOTS,
  type SlotCounts,
  addDays,
  compareDates,
  dbDateToIsoDate,
  isoDateToDbDate,
  istDateOf,
} from '@way2meal/shared';
import { AuthUser } from '../../common/auth/decorators';
import { Clock } from '../../common/clock/clock';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MenuService } from '../menu/menu.service';
import { SettingsService } from '../settings/settings.service';

const CREDIT = CREDIT_CONSUMING_STATUSES as DeliveryStatus[];
const KITCHENS_CHOICE = "Kitchen's choice";

/** Allowed status moves for staff. Skips and cancellations are customer/admin actions elsewhere. */
const TRANSITIONS: Partial<Record<DeliveryStatus, DeliveryStatus[]>> = {
  SCHEDULED: [DeliveryStatus.PREPARING, DeliveryStatus.MISSED],
  PREPARING: [DeliveryStatus.OUT_FOR_DELIVERY, DeliveryStatus.MISSED],
  OUT_FOR_DELIVERY: [DeliveryStatus.DELIVERED, DeliveryStatus.MISSED],
};
/** Delivery staff only handle the road part, and only for deliveries assigned to them. */
const DELIVERY_ROLE_TARGETS: DeliveryStatus[] = [
  DeliveryStatus.OUT_FOR_DELIVERY,
  DeliveryStatus.DELIVERED,
  DeliveryStatus.MISSED,
];

const rowInclude = {
  user: { select: { id: true, name: true, phone: true } },
  address: true,
  flavour: { select: { name: true } },
  addOns: {
    where: { status: AddOnLineStatus.ACTIVE },
    include: { addOn: { select: { name: true } } },
  },
  assignedTo: { select: { id: true, name: true } },
  order: { select: { status: true } },
} satisfies Prisma.DeliveryInclude;
type Row = Prisma.DeliveryGetPayload<{ include: typeof rowInclude }>;

/** Kitchen operations: dashboard counts, prep sheet, delivery list and status updates. */
@Injectable()
export class KitchenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly menu: MenuService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  async dashboard(date: IsoDate): Promise<DashboardView> {
    const day = isoDateToDbDate(date);
    const [capacity, deliveries, addOnRows, paymentsToReview, paidOrders, expiring] =
      await Promise.all([
        this.settings.get('capacity'),
        this.prisma.delivery.findMany({
          where: { date: day, status: { not: DeliveryStatus.CANCELLED } },
          select: {
            slot: true,
            status: true,
            subscriptionId: true,
            order: { select: { status: true } },
          },
        }),
        this.prisma.deliveryAddOn.findMany({
          where: {
            status: AddOnLineStatus.ACTIVE,
            delivery: { date: day, status: { in: CREDIT } },
          },
          select: { qty: true, delivery: { select: { slot: true } } },
        }),
        this.prisma.payment.count({
          where: {
            status: { in: [PaymentStatus.PENDING, PaymentStatus.SUBMITTED] },
            submittedAt: { not: null },
          },
        }),
        this.prisma.payment.findMany({
          where: { status: PaymentStatus.PAID, order: { status: OrderStatus.CANCELLED } },
          select: { amountPaise: true, refunds: { select: { amountPaise: true } } },
        }),
        this.expiringThisWeek(date),
      ]);

    const slots = {} as Record<Slot, SlotCounts>;
    for (const slot of SLOTS) {
      const mine = deliveries.filter((d) => d.slot === slot);
      const credit = mine.filter((d) => CREDIT.includes(d.status));
      slots[slot] = {
        subscribed: credit.filter((d) => d.subscriptionId).length,
        booked: credit.filter((d) => !d.subscriptionId).length,
        unpaidBookings: credit.filter(
          (d) => !d.subscriptionId && d.order?.status === OrderStatus.PENDING_PAYMENT,
        ).length,
        skipped: mine.filter((d) => d.status === DeliveryStatus.SKIPPED).length,
        addOns: addOnRows
          .filter((a) => a.delivery.slot === slot)
          .reduce((sum, a) => sum + a.qty, 0),
        capacity: capacity[slot],
      };
    }
    const refundsDue = paidOrders.filter(
      (p) => p.amountPaise > p.refunds.reduce((s, r) => s + r.amountPaise, 0),
    ).length;
    return { date, slots, paymentsToReview, refundsDue, expiringThisWeek: expiring };
  }

  /** What to cook: total meals, per menu item, per flavour, per extra. */
  async prepSheet(date: IsoDate, slot: Slot): Promise<PrepSheet> {
    const day = isoDateToDbDate(date);
    const [meals, lines, [menu]] = await Promise.all([
      this.prisma.delivery.findMany({
        where: { date: day, slot, status: { in: CREDIT } },
        select: {
          subscriptionId: true,
          flavour: { select: { name: true } },
          order: { select: { status: true } },
        },
      }),
      this.prisma.deliveryAddOn.findMany({
        where: {
          status: AddOnLineStatus.ACTIVE,
          delivery: { date: day, slot, status: { in: CREDIT } },
        },
        select: { qty: true, addOn: { select: { name: true } } },
      }),
      this.menu.resolve(date, date, [slot]),
    ]);
    const total = meals.length;
    const flavours = new Map<string, number>();
    if (slot === Slot.DINNER) {
      for (const m of meals) {
        const name = m.flavour?.name ?? KITCHENS_CHOICE;
        flavours.set(name, (flavours.get(name) ?? 0) + 1);
      }
    }
    const addOns = new Map<string, number>();
    for (const l of lines) addOns.set(l.addOn.name, (addOns.get(l.addOn.name) ?? 0) + l.qty);

    const sorted = (m: Map<string, number>) =>
      [...m.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    return {
      date,
      slot,
      totalMeals: total,
      fromPlans: meals.filter((m) => m.subscriptionId).length,
      fromBookings: meals.filter((m) => !m.subscriptionId).length,
      unpaidBookings: meals.filter(
        (m) => !m.subscriptionId && m.order?.status === OrderStatus.PENDING_PAYMENT,
      ).length,
      items: (menu?.items ?? []).map((i) => ({ name: i.name, count: total })),
      flavours: sorted(flavours),
      addOns: sorted(addOns),
      menuSource: menu?.source ?? null,
    };
  }

  /** Delivery list for a date and slot, optionally for one delivery area. Delivery staff see only their own. */
  async deliveries(
    user: AuthUser,
    date: IsoDate,
    slot: Slot,
    area?: string,
  ): Promise<AdminDeliveryRow[]> {
    const where: Prisma.DeliveryWhereInput = {
      date: isoDateToDbDate(date),
      slot,
      status: { not: DeliveryStatus.CANCELLED },
      ...(user.role === Role.DELIVERY ? { assignedToId: user.id } : {}),
    };
    if (area) {
      const areas = await this.settings.get('deliveryAreas');
      const pincodes =
        areas.find((a) => a.name.toLowerCase() === area.toLowerCase())?.pincodes ?? [];
      where.address = {
        OR: [{ area: { equals: area, mode: 'insensitive' } }, { pincode: { in: pincodes } }],
      };
    }
    const rows = await this.prisma.delivery.findMany({
      where,
      include: rowInclude,
      orderBy: [
        { address: { pincode: 'asc' } },
        { address: { area: 'asc' } },
        { createdAt: 'asc' },
      ],
    });
    return rows.map(toRow);
  }

  async deliveriesCsv(user: AuthUser, date: IsoDate, slot: Slot, area?: string): Promise<string> {
    const rows = await this.deliveries(user, date, slot, area);
    const header = [
      'Date',
      'Slot',
      'Status',
      'Customer',
      'Phone',
      'Address',
      'Landmark',
      'Area',
      'Pincode',
      'Map',
      'Flavour',
      'Extras',
      'Note',
      'Assigned to',
      'Source',
      'Unpaid',
    ];
    const lines = rows
      .filter((r) => r.status !== DeliveryStatus.SKIPPED)
      .map((r) => [
        date,
        slot,
        r.status,
        r.customer.name ?? '',
        r.customer.phone,
        [r.address.line1, r.address.line2].filter(Boolean).join(', '),
        r.address.landmark ?? '',
        r.address.area,
        r.address.pincode,
        r.address.lat != null && r.address.lng != null
          ? `https://maps.google.com/?q=${r.address.lat},${r.address.lng}`
          : '',
        r.flavour ?? '',
        r.addOns.join('; '),
        r.note ?? '',
        r.assignedTo?.name ?? '',
        r.source,
        r.unpaid ? 'yes' : '',
      ]);
    return [header, ...lines].map((cols) => cols.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  /** Staff move a delivery along its status flow and/or assign a delivery person. */
  async updateDelivery(
    user: AuthUser,
    id: string,
    input: AdminDeliveryUpdate,
  ): Promise<AdminDeliveryRow> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.delivery.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Delivery not found');
      const data: Prisma.DeliveryUncheckedUpdateInput = {};

      if (input.assignedToId !== undefined) {
        if (user.role === Role.DELIVERY)
          throw new ForbiddenException('Only the kitchen can assign deliveries');
        if (input.assignedToId) {
          const assignee = await tx.user.findUnique({ where: { id: input.assignedToId } });
          if (!assignee || (assignee.role !== Role.DELIVERY && assignee.role !== Role.ADMIN)) {
            throw new BadRequestException('Assign a delivery person');
          }
        }
        data.assignedToId = input.assignedToId;
      }

      if (input.status) {
        const target = input.status;
        if (user.role === Role.DELIVERY) {
          if (before.assignedToId !== user.id)
            throw new ForbiddenException('This delivery is not assigned to you');
          if (!DELIVERY_ROLE_TARGETS.includes(target))
            throw new ForbiddenException('Delivery staff can only update the delivery itself');
        }
        if (!TRANSITIONS[before.status]?.includes(target)) {
          throw new BadRequestException(
            `Can't change a ${before.status.toLowerCase()} meal to ${target.toLowerCase()}`,
          );
        }
        const today = istDateOf(this.clock.now());
        if (
          target !== DeliveryStatus.PREPARING &&
          compareDates(dbDateToIsoDate(before.date), today) > 0
        ) {
          throw new BadRequestException('This meal is for a later day');
        }
        data.status = target;
        if (target === DeliveryStatus.DELIVERED) data.deliveredAt = this.clock.now();
      }

      await tx.delivery.update({ where: { id }, data });
      await this.audit.record(
        {
          actorId: user.id,
          action: 'delivery.staffUpdate',
          entity: 'Delivery',
          entityId: id,
          before: { status: before.status, assignedToId: before.assignedToId },
          after: data,
        },
        tx,
      );
      return toRow(await tx.delivery.findUniqueOrThrow({ where: { id }, include: rowInclude }));
    });
  }

  /** Active plans whose last meal is within 7 days of `date`. */
  private async expiringThisWeek(date: IsoDate): Promise<DashboardView['expiringThisWeek']> {
    const subs = await this.prisma.subscription.findMany({
      where: {
        status: SubStatus.ACTIVE,
        endDate: { gte: isoDateToDbDate(date), lte: isoDateToDbDate(addDays(date, 7)) },
      },
      include: {
        user: { select: { name: true, phone: true } },
        plan: { select: { name: true } },
        _count: {
          select: {
            deliveries: {
              where: {
                status: {
                  in: [
                    DeliveryStatus.SCHEDULED,
                    DeliveryStatus.PREPARING,
                    DeliveryStatus.OUT_FOR_DELIVERY,
                  ],
                },
              },
            },
          },
        },
      },
      orderBy: { endDate: 'asc' },
    });
    return subs.map((s) => ({
      subscriptionId: s.id,
      customer: s.user.name ?? 'Unnamed',
      phone: s.user.phone,
      plan: s.plan.name,
      endDate: dbDateToIsoDate(s.endDate!),
      mealsRemaining: s._count.deliveries,
    }));
  }
}

function toRow(d: Row): AdminDeliveryRow {
  return {
    id: d.id,
    status: d.status,
    source: d.subscriptionId ? 'PLAN' : 'BOOKING',
    unpaid: d.order?.status === OrderStatus.PENDING_PAYMENT,
    customer: d.user,
    address: {
      label: d.address.label,
      line1: d.address.line1,
      line2: d.address.line2,
      landmark: d.address.landmark,
      area: d.address.area,
      pincode: d.address.pincode,
      lat: d.address.lat,
      lng: d.address.lng,
    },
    flavour: d.slot === Slot.DINNER ? (d.flavour?.name ?? KITCHENS_CHOICE) : null,
    addOns: d.addOns.map((l) => `${l.addOn.name} × ${l.qty}`),
    note: d.note,
    assignedTo: d.assignedTo,
    deliveredAt: d.deliveredAt?.toISOString() ?? null,
  };
}

/** RFC 4180 cell, plus a guard against spreadsheet formula injection. */
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
