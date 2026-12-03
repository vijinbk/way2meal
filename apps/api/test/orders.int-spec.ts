import { HttpException } from '@nestjs/common';
import { Role } from '@prisma/client';
import request from 'supertest';
import { AddOnService } from '../src/modules/addons/addon.service';
import { OrdersService } from '../src/modules/orders/orders.service';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { bearerFor, userWithRole } from './setup/auth-helpers';
import { type Kitchen, buyAndActivate, deliveryOn, freshKitchen, planId } from './setup/fixtures';
import { type TestApp, createTestApp } from './setup/test-app';

/** November 2026: Thu 12 is "today"; Sun 15 is closed; Mon 16 starts a new week. */
const IST = (dateTime: string) => `${dateTime}+05:30`;

async function refusal(
  fn: () => Promise<unknown>,
): Promise<{ status: number; code?: string; message: string }> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof HttpException) {
      const body = e.getResponse() as { code?: string; message: string };
      return { status: e.getStatus(), code: body.code, message: body.message };
    }
    throw e;
  }
  throw new Error('Expected the call to be refused');
}

describe('Bookings and extras', () => {
  let t: TestApp;
  let k: Kitchen;
  let orders: OrdersService;
  let addOns: AddOnService;
  let yogurt: string;
  let salad: string;

  /** Another customer with a home address. */
  const customer = async () => {
    const c = await userWithRole(t, Role.CUSTOMER);
    const address = await t.prisma.address.create({
      data: { userId: c.id, label: 'Home', line1: 'x', area: 'Kakkanad', pincode: '682030' },
    });
    return { ...c, addressId: address.id };
  };
  const book = async (
    who: { id: string; addressId: string },
    plan: string,
    date: string,
    extras: { addOnId: string; qty: number }[] = [],
  ) =>
    orders.book(who.id, {
      planId: await planId(t, plan),
      date,
      addressId: who.addressId,
      addOns: extras,
    });

  beforeAll(async () => {
    t = await createTestApp();
    orders = t.app.get(OrdersService);
    addOns = t.app.get(AddOnService);
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    t.clock.set(IST('2026-11-12T08:00:00'));
    k = await freshKitchen(t);
    // The kitchen has priced the daily meals and two extras.
    await t.prisma.plan.updateMany({
      where: { kind: 'DAILY' },
      data: { active: true, pricePaise: 18_900 },
    });
    yogurt = (
      await t.prisma.addOn.update({
        where: { name: 'Extra Yogurt/Curd' },
        data: { pricePaise: 3_000, active: true },
      })
    ).id;
    salad = (
      await t.prisma.addOn.update({
        where: { name: 'Premium Protein Veg Salad (300 g)' },
        data: { pricePaise: 12_000, active: true, slots: ['LUNCH'], dailyStock: 2 },
      })
    ).id;
  });

  describe('acceptance criteria', () => {
    it('a trial can be bought once per phone', async () => {
      const first = await book(k.customer, 'Lunch Trial', '2026-11-13');
      expect(first).toMatchObject({
        kind: 'TRIAL',
        status: 'PENDING_PAYMENT',
        totalPaise: 16_900,
        date: '2026-11-13',
        slot: 'LUNCH',
      });

      const again = await refusal(() => book(k.customer, 'Lunch Trial', '2026-11-14'));
      expect(again).toMatchObject({ status: 409, code: 'TRIAL_USED' });
      expect(again.message).toBe(
        "You've already had the Lunch Trial. Choose a daily meal or a plan instead.",
      );

      // The dinner trial is a separate offer.
      await expect(book(k.customer, 'Dinner Trial', '2026-11-13')).resolves.toMatchObject({
        kind: 'TRIAL',
      });
      // A cancelled trial doesn't count as used.
      await orders.cancel(k.customer.id, first.id);
      await expect(book(k.customer, 'Lunch Trial', '2026-11-14')).resolves.toMatchObject({
        kind: 'TRIAL',
      });
    });

    it('booking fails when slot capacity is full (subscription meals count too)', async () => {
      await t.prisma.setting.update({
        where: { key: 'capacity' },
        data: { value: { LUNCH: 2, DINNER: null } },
      });
      await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16'); // takes 1 of 2 lunches on Mon 16
      const a = await customer();
      const b = await customer();

      const booked = await book(a, 'Lunch Daily', '2026-11-16');
      const full = await refusal(() => book(b, 'Lunch Daily', '2026-11-16'));
      expect(full).toMatchObject({ status: 409, code: 'CAPACITY_FULL' });
      expect(full.message).toBe('Lunch on 2026-11-16 is fully booked. Please pick another day.');

      // Dinner and other days are unaffected; a cancellation frees the place.
      await expect(book(b, 'Dinner Daily', '2026-11-16')).resolves.toBeDefined();
      await orders.cancel(a.id, booked.id);
      await expect(book(b, 'Lunch Daily', '2026-11-16')).resolves.toBeDefined();
    });
  });

  describe('booking rules', () => {
    it('concurrent bookings cannot exceed capacity', async () => {
      await t.prisma.setting.update({
        where: { key: 'capacity' },
        data: { value: { LUNCH: 1, DINNER: null } },
      });
      const people = await Promise.all([customer(), customer(), customer(), customer()]);
      const results = await Promise.allSettled(
        people.map((p) => book(p, 'Lunch Daily', '2026-11-13')),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(
        await t.prisma.delivery.count({
          where: { date: new Date('2026-11-13T00:00:00Z'), slot: 'LUNCH', status: 'SCHEDULED' },
        }),
      ).toBe(1);
    });

    it('checks cutoff, service days and the booking window', async () => {
      await expect(book(k.customer, 'Lunch Daily', '2026-11-12')).resolves.toBeDefined(); // today, 08:00
      const other = await customer();
      t.clock.set(IST('2026-11-12T10:00:00'));
      expect(await refusal(() => book(other, 'Lunch Daily', '2026-11-12'))).toMatchObject({
        code: 'CUTOFF_PASSED',
      });
      expect((await refusal(() => book(other, 'Lunch Daily', '2026-11-15'))).message).toBe(
        'The kitchen is closed on that day',
      );
      expect((await refusal(() => book(other, 'Lunch Daily', '2026-11-20'))).message).toBe(
        'Meals can be booked at most 7 days ahead',
      );
    });

    it('one meal per slot per day, including plan days', async () => {
      await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16');
      const clash = await refusal(() => book(k.customer, 'Lunch Daily', '2026-11-17'));
      expect(clash).toMatchObject({
        code: 'DATE_TAKEN',
        message: 'You already have lunch on 2026-11-17 from your plan.',
      });
      await expect(book(k.customer, 'Dinner Daily', '2026-11-17')).resolves.toBeDefined();
    });

    it('only trial and daily plans can be booked, and only active ones', async () => {
      expect((await refusal(() => book(k.customer, 'Lunch Weekly', '2026-11-13'))).status).toBe(
        400,
      );
      await t.prisma.plan.updateMany({ where: { name: 'Lunch Daily' }, data: { active: false } });
      expect((await refusal(() => book(k.customer, 'Lunch Daily', '2026-11-13'))).status).toBe(400);
    });

    it('cancel: before cutoff only; frees extras and closes an unpaid payment', async () => {
      const order = await book(k.customer, 'Lunch Daily', '2026-11-13', [
        { addOnId: yogurt, qty: 2 },
      ]);
      t.clock.set(IST('2026-11-13T10:00:00'));
      expect(await refusal(() => orders.cancel(k.customer.id, order.id))).toMatchObject({
        code: 'CUTOFF_PASSED',
      });

      const second = await book(k.customer, 'Lunch Daily', '2026-11-14', [
        { addOnId: yogurt, qty: 1 },
      ]);
      const cancelled = await orders.cancel(k.customer.id, second.id);
      expect(cancelled).toMatchObject({
        status: 'CANCELLED',
        cancellable: false,
        openPayment: null,
      });
      expect(cancelled.addOns.every((l) => l.status === 'CANCELLED')).toBe(true);
      const payment = await t.prisma.payment.findFirstOrThrow({ where: { orderId: second.id } });
      expect(payment).toMatchObject({
        status: 'REJECTED',
        rejectionReason: 'Cancelled by customer',
      });
      expect(await refusal(() => orders.cancel(k.customer.id, second.id))).toMatchObject({
        code: 'NOT_CANCELLABLE',
      });
    });
  });

  describe('extras', () => {
    it('are priced into the booking and its payment', async () => {
      const order = await book(k.customer, 'Lunch Daily', '2026-11-13', [
        { addOnId: yogurt, qty: 2 },
        { addOnId: salad, qty: 1 },
      ]);
      expect(order.totalPaise).toBe(18_900 + 2 * 3_000 + 12_000);
      expect(order.openPayment?.amountPaise).toBe(36_900);
      expect(order.addOns.map((l) => `${l.name}×${l.qty}`)).toEqual([
        'Extra Yogurt/Curd×2',
        'Premium Protein Veg Salad (300 g)×1',
      ]);

      // Removing one extra lowers the total and the unpaid payment.
      await addOns.removeLine(k.customer.id, order.addOns.find((l) => l.addOnId === salad)!.id);
      const after = await orders.detail(k.customer.id, order.id);
      expect(after.totalPaise).toBe(24_900);
      expect(after.openPayment?.amountPaise).toBe(24_900);
    });

    it('must be active, priced and available for the slot', async () => {
      const unavailable = await refusal(() =>
        book(k.customer, 'Dinner Daily', '2026-11-13', [{ addOnId: salad, qty: 1 }]),
      );
      expect(unavailable).toMatchObject({
        code: 'ADDON_UNAVAILABLE',
        message: 'Premium Protein Veg Salad (300 g) is not available for dinner.',
      });
      const fruit = await t.prisma.addOn.findFirstOrThrow({ where: { name: 'Extra Fruit Bowl' } }); // seeded inactive, ₹0
      expect(
        await refusal(() =>
          book(k.customer, 'Lunch Daily', '2026-11-13', [{ addOnId: fruit.id, qty: 1 }]),
        ),
      ).toMatchObject({
        code: 'ADDON_UNAVAILABLE',
      });
    });

    it('respect daily stock, counted across both slots', async () => {
      const a = await customer();
      await book(a, 'Lunch Daily', '2026-11-13', [{ addOnId: salad, qty: 1 }]);
      const b = await customer();
      expect(
        await refusal(() => book(b, 'Lunch Daily', '2026-11-13', [{ addOnId: salad, qty: 2 }])),
      ).toMatchObject({
        code: 'ADDON_SOLD_OUT',
        message: 'Only 1 × Premium Protein Veg Salad (300 g) left for that day.',
      });
      await book(b, 'Lunch Daily', '2026-11-13', [{ addOnId: salad, qty: 1 }]);
      const c = await customer();
      expect(
        (await refusal(() => book(c, 'Lunch Daily', '2026-11-13', [{ addOnId: salad, qty: 1 }])))
          .message,
      ).toBe('Premium Protein Veg Salad (300 g) is sold out for that day.');
      // Another day has its own stock.
      await expect(
        book(c, 'Lunch Daily', '2026-11-14', [{ addOnId: salad, qty: 2 }]),
      ).resolves.toBeDefined();
    });

    it('subscribers attach extras to a plan day as a separate order; removing the last one cancels it', async () => {
      const subId = await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16');
      const tuesday = await deliveryOn(t, subId, '2026-11-17');

      const attached = await addOns.attach(k.customer.id, tuesday.id, {
        addOns: [{ addOnId: yogurt, qty: 1 }],
      });
      expect(attached.totalPaise).toBe(3_000);
      const extrasOrder = await orders.detail(k.customer.id, attached.orderId);
      expect(extrasOrder).toMatchObject({
        kind: 'ADDON',
        date: '2026-11-17',
        slot: 'LUNCH',
        plan: null,
        cancellable: true,
      });

      await addOns.removeLine(k.customer.id, extrasOrder.addOns[0]!.id);
      expect(await orders.detail(k.customer.id, attached.orderId)).toMatchObject({
        status: 'CANCELLED',
      });

      t.clock.set(IST('2026-11-17T10:30:00'));
      expect(
        await refusal(() =>
          addOns.attach(k.customer.id, tuesday.id, { addOns: [{ addOnId: yogurt, qty: 1 }] }),
        ),
      ).toMatchObject({ code: 'CUTOFF_PASSED' });
    });
  });

  describe('payments for orders', () => {
    it('approval confirms the order; a paid order cancelled later shows as refund due', async () => {
      const payments = t.app.get(PaymentsService);
      const order = await book(k.customer, 'Lunch Daily', '2026-11-13');
      await payments.submit(k.customer.id, order.openPayment!.id, { utr: '612345678901' });
      await payments.approve(k.admin.id, order.openPayment!.id);
      expect(await orders.detail(k.customer.id, order.id)).toMatchObject({
        status: 'CONFIRMED',
        openPayment: null,
      });

      await orders.cancel(k.customer.id, order.id);
      const due = await payments.adminList('REFUND_DUE');
      expect(due).toEqual([
        expect.objectContaining({
          id: order.openPayment!.id,
          refundDuePaise: 18_900,
          title: 'Lunch Daily',
        }),
      ]);
    });

    it('cash can be recorded for a booking', async () => {
      const order = await book(k.customer, 'Dinner Daily', '2026-11-13');
      await t.app
        .get(PaymentsService)
        .recordCash(k.admin.id, { orderId: order.id }, 'Paid to rider');
      expect(await orders.detail(k.customer.id, order.id)).toMatchObject({ status: 'CONFIRMED' });
    });
  });

  describe('over HTTP', () => {
    it('book, see it in orders and the calendar, open the pay screen, cancel', async () => {
      const auth = await bearerFor(t, k.customer.id);
      const http = () => request(t.app.getHttpServer());
      const res = await http()
        .post('/v1/orders')
        .set('Authorization', auth)
        .send({
          planId: await planId(t, 'Lunch Daily'),
          date: '2026-11-13',
          addressId: k.customer.addressId,
          addOns: [{ addOnId: yogurt, qty: 1 }],
        })
        .expect(201);

      const pay = await http()
        .get(`/v1/payments/${res.body.openPayment.id}`)
        .set('Authorization', auth)
        .expect(200);
      expect(pay.body).toMatchObject({
        payment: { amountPaise: 21_900, status: 'PENDING' },
        instructions: null,
        purpose: { type: 'ORDER', id: res.body.id, title: 'Lunch Daily', kind: 'DAILY' },
      });

      const calendar = await http()
        .get('/v1/deliveries?from=2026-11-13&to=2026-11-13')
        .set('Authorization', auth)
        .expect(200);
      expect(calendar.body[0]).toMatchObject({
        orderId: res.body.id,
        addOns: [expect.objectContaining({ name: 'Extra Yogurt/Curd', qty: 1 })],
      });

      const list = await http().get('/v1/orders').set('Authorization', auth).expect(200);
      expect(list.body).toHaveLength(1);
      await http().post(`/v1/orders/${res.body.id}/cancel`).set('Authorization', auth).expect(200);

      const capacity = await http()
        .post('/v1/orders')
        .set('Authorization', auth)
        .send({
          planId: await planId(t, 'Lunch Daily'),
          date: '2026-11-15',
          addressId: k.customer.addressId,
        })
        .expect(400);
      expect(capacity.body.message).toBe('The kitchen is closed on that day');
    });

    it("customers can't see or change others' orders", async () => {
      const order = await book(k.customer, 'Lunch Daily', '2026-11-13');
      const other = await customer();
      const auth = await bearerFor(t, other.id);
      await request(t.app.getHttpServer())
        .get(`/v1/orders/${order.id}`)
        .set('Authorization', auth)
        .expect(404);
      await request(t.app.getHttpServer())
        .post(`/v1/orders/${order.id}/cancel`)
        .set('Authorization', auth)
        .expect(404);
      await request(t.app.getHttpServer())
        .get(`/v1/payments/${order.openPayment!.id}`)
        .set('Authorization', auth)
        .expect(404);
    });
  });
});
