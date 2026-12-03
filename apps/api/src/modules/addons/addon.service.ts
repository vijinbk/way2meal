import { Injectable, NotFoundException } from '@nestjs/common';
import {
  AddOnLineStatus,
  DeliveryStatus,
  OrderKind,
  OrderStatus,
  PaymentStatus,
  Prisma,
  Slot,
} from '@prisma/client';
import {
  type AddOnAttachInput,
  type IsoDate,
  dbDateToIsoDate,
  isBeforeCutoff,
  isoDateToDbDate,
} from '@way2meal/shared';
import { Clock } from '../../common/clock/clock';
import { domainError } from '../../common/http/domain-error';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

type Tx = Prisma.TransactionClient;

export interface PricedLine {
  addOnId: string;
  name: string;
  qty: number;
  pricePaise: number;
}

/**
 * Extras on meals. Booking customers add them with the booking (same order,
 * same payment); subscribers attach them to a scheduled day, which creates a
 * small ADDON order with its own payment, settled with the kitchen.
 */
@Injectable()
export class AddOnService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly clock: Clock,
  ) {}

  /**
   * Checks availability and prices each requested extra. Takes a per-extra,
   * per-day lock so two customers can't both buy the last portion.
   */
  async priceLines(
    tx: Tx,
    lines: { addOnId: string; qty: number }[],
    slot: Slot,
    date: IsoDate,
  ): Promise<PricedLine[]> {
    const priced = new Map<string, PricedLine>();
    // Lock in a fixed order (by id) so concurrent requests can't deadlock.
    for (const line of [...lines].sort((a, b) => a.addOnId.localeCompare(b.addOnId))) {
      const addOn = await tx.addOn.findUnique({ where: { id: line.addOnId } });
      if (!addOn || !addOn.active || addOn.pricePaise <= 0) {
        throw domainError('ADDON_UNAVAILABLE', 'One of the extras is no longer available.');
      }
      if (!addOn.slots.includes(slot)) {
        throw domainError(
          'ADDON_UNAVAILABLE',
          `${addOn.name} is not available for ${slot === 'LUNCH' ? 'lunch' : 'dinner'}.`,
        );
      }
      if (addOn.dailyStock != null) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`addon:${addOn.id}:${date}`}))`;
        const sold = await this.soldOn(tx, addOn.id, date);
        const left = addOn.dailyStock - sold;
        if (line.qty > left) {
          throw domainError(
            'ADDON_SOLD_OUT',
            left <= 0
              ? `${addOn.name} is sold out for that day.`
              : `Only ${left} × ${addOn.name} left for that day.`,
          );
        }
      }
      priced.set(addOn.id, {
        addOnId: addOn.id,
        name: addOn.name,
        qty: line.qty,
        pricePaise: addOn.pricePaise,
      });
    }
    // …but keep the customer's order for display.
    return lines.map((l) => priced.get(l.addOnId)!);
  }

  /** Portions of an extra already taken for a date (both slots: stock is per kitchen day). */
  private async soldOn(tx: Tx, addOnId: string, date: IsoDate): Promise<number> {
    const result = await tx.deliveryAddOn.aggregate({
      where: {
        addOnId,
        status: AddOnLineStatus.ACTIVE,
        delivery: { date: isoDateToDbDate(date), status: { not: DeliveryStatus.CANCELLED } },
      },
      _sum: { qty: true },
    });
    return result._sum.qty ?? 0;
  }

  async createLines(
    tx: Tx,
    deliveryId: string,
    orderId: string,
    lines: PricedLine[],
  ): Promise<number> {
    // One by one with increasing timestamps, so lines list in the order the customer chose.
    const base = this.clock.now().getTime();
    for (const [i, l] of lines.entries()) {
      await tx.deliveryAddOn.create({
        data: {
          deliveryId,
          orderId,
          addOnId: l.addOnId,
          qty: l.qty,
          pricePaise: l.pricePaise,
          createdAt: new Date(base + i),
        },
      });
    }
    return lines.reduce((sum, l) => sum + l.qty * l.pricePaise, 0);
  }

  /** Subscriber adds extras to one of their scheduled meals before cutoff. */
  attach(userId: string, deliveryId: string, input: AddOnAttachInput) {
    return this.prisma.$transaction(async (tx) => {
      const delivery = await tx.delivery.findFirst({ where: { id: deliveryId, userId } });
      if (!delivery) throw new NotFoundException('Meal not found');
      if (delivery.status !== DeliveryStatus.SCHEDULED) {
        throw domainError('NOT_SKIPPABLE', 'Extras can only be added to upcoming meals.');
      }
      const date = dbDateToIsoDate(delivery.date);
      await this.assertBeforeCutoff(tx, date, delivery.slot);

      const priced = await this.priceLines(tx, input.addOns, delivery.slot, date);
      const total = priced.reduce((sum, l) => sum + l.qty * l.pricePaise, 0);
      const order = await tx.order.create({
        data: {
          userId,
          kind: OrderKind.ADDON,
          mealPaise: 0,
          totalPaise: total,
          createdAt: this.clock.now(),
        },
      });
      await this.createLines(tx, delivery.id, order.id, priced);
      const payment = await tx.payment.create({
        data: {
          userId,
          orderId: order.id,
          amountPaise: total,
          method: 'UPI_MANUAL',
          status: PaymentStatus.PENDING,
        },
      });
      return { orderId: order.id, paymentId: payment.id, totalPaise: total };
    });
  }

  /** Customer removes one extra before cutoff. */
  removeLine(userId: string, lineId: string) {
    return this.prisma.$transaction(async (tx) => {
      const line = await tx.deliveryAddOn.findFirst({
        where: { id: lineId, delivery: { userId } },
        include: { delivery: true },
      });
      if (!line || line.status !== AddOnLineStatus.ACTIVE)
        throw new NotFoundException('Extra not found');
      await this.assertBeforeCutoff(tx, dbDateToIsoDate(line.delivery.date), line.delivery.slot);
      await tx.deliveryAddOn.update({
        where: { id: lineId },
        data: { status: AddOnLineStatus.CANCELLED },
      });
      await this.syncOrders(tx, [line.orderId]);
    });
  }

  /** Cancels every active extra on a delivery (skipped or cancelled day) and settles their orders. */
  async cancelLinesForDelivery(tx: Tx, deliveryId: string): Promise<void> {
    const lines = await tx.deliveryAddOn.findMany({
      where: { deliveryId, status: AddOnLineStatus.ACTIVE },
    });
    if (lines.length === 0) return;
    await tx.deliveryAddOn.updateMany({
      where: { deliveryId, status: AddOnLineStatus.ACTIVE },
      data: { status: AddOnLineStatus.CANCELLED },
    });
    await this.syncOrders(tx, [...new Set(lines.map((l) => l.orderId))]);
  }

  /**
   * Recomputes order totals after extras change. An extras-only order with
   * nothing left is cancelled. An unpaid payment follows the new total; money
   * already submitted or paid is left for the admin (refund due).
   */
  async syncOrders(tx: Tx, orderIds: string[]): Promise<void> {
    for (const orderId of orderIds) {
      const order = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { addOnLines: true, payments: true },
      });
      if (order.status === OrderStatus.CANCELLED) continue;
      const extras = order.addOnLines
        .filter((l) => l.status === AddOnLineStatus.ACTIVE)
        .reduce((sum, l) => sum + l.qty * l.pricePaise, 0);
      const total = order.mealPaise + extras;
      const emptyExtrasOrder = order.kind === OrderKind.ADDON && total === 0;

      await tx.order.update({
        where: { id: orderId },
        data: {
          totalPaise: total,
          ...(emptyExtrasOrder
            ? { status: OrderStatus.CANCELLED, cancelledAt: this.clock.now() }
            : {}),
        },
      });
      const pending = order.payments.find(
        (p) => p.status === PaymentStatus.PENDING || p.status === PaymentStatus.REJECTED,
      );
      if (pending) {
        await tx.payment.update({
          where: { id: pending.id },
          data: emptyExtrasOrder
            ? { status: PaymentStatus.REJECTED, rejectionReason: 'Extras cancelled' }
            : { amountPaise: total },
        });
      }
    }
  }

  private async assertBeforeCutoff(tx: Tx, date: IsoDate, slot: Slot): Promise<void> {
    const cutoffs = await this.settings.get('cutoffs', tx);
    if (!isBeforeCutoff(this.clock.now(), date, slot, cutoffs)) {
      throw domainError(
        'CUTOFF_PASSED',
        `Changes for ${slot === 'LUNCH' ? 'lunch' : 'dinner'} on ${date} closed at ${cutoffs[slot]} IST.`,
      );
    }
  }
}
