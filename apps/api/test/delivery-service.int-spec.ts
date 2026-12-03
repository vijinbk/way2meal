import { HttpException } from '@nestjs/common';
import { AddOnService } from '../src/modules/addons/addon.service';
import { type Actor, DeliveryService } from '../src/modules/deliveries/delivery.service';
import { HolidayService } from '../src/modules/holidays/holiday.service';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { SubscriptionsService } from '../src/modules/subscriptions/subscriptions.service';
import {
  type Kitchen,
  buyAndActivate,
  calendar,
  deliveryOn,
  expectInvariants,
  freshKitchen,
  planId,
} from './setup/fixtures';
import { type TestApp, createTestApp } from './setup/test-app';

/**
 * DeliveryService rules against a real Postgres with a fixed IST clock.
 * November 2026: Mon 9, Mon 16, Mon 23, Mon 30; Sundays 15, 22, 29.
 */
const IST = (dateTime: string) => `${dateTime}+05:30`;

/** Runs `fn` and returns the domain error body it threw (fails the test if it didn't throw). */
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

describe('DeliveryService', () => {
  let t: TestApp;
  let k: Kitchen;
  let deliveries: DeliveryService;
  let me: Actor;
  const WEEK_OF_16 = [
    '2026-11-16:SCHEDULED',
    '2026-11-17:SCHEDULED',
    '2026-11-18:SCHEDULED',
    '2026-11-19:SCHEDULED',
    '2026-11-20:SCHEDULED',
    '2026-11-21:SCHEDULED',
  ];

  beforeAll(async () => {
    t = await createTestApp();
    deliveries = t.app.get(DeliveryService);
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    t.clock.set(IST('2026-11-12T10:30:00'));
    k = await freshKitchen(t);
    me = { kind: 'customer', userId: k.customer.id };
  });

  /** Weekly lunch plan, Mon 16 – Sat 21 Nov, bought and approved on Thu 12 Nov. */
  const weeklyFrom16 = () => buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16');

  describe('acceptance criteria', () => {
    it('monthly plan bought Monday with start Tuesday creates 26 deliveries on Mon–Sat only, skipping holidays', async () => {
      t.clock.set(IST('2026-11-09T09:00:00'));
      await t.app
        .get(HolidayService)
        .create({ date: '2026-11-19', slot: null, reason: 'Festival' }, k.admin.id);

      const subId = await buyAndActivate(t, k, 'Lunch Monthly', '2026-11-10');
      const days = (await calendar(t, subId)).map((d) => d.split(':')[0]!);

      expect(days).toHaveLength(26);
      expect(days.every((d) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 0)).toBe(true);
      expect(days).not.toContain('2026-11-19');
      expect(days[0]).toBe('2026-11-10');
      expect(days.at(-1)).toBe('2026-12-10');
      const sub = await t.prisma.subscription.findUniqueOrThrow({ where: { id: subId } });
      expect(sub.status).toBe('ACTIVE');
      expect(sub.endDate?.toISOString().slice(0, 10)).toBe('2026-12-10');
      await expectInvariants(t, subId);
    });

    it('skipping a day before 10:00 IST marks it SKIPPED, appends one delivery after the last one, and moves endDate', async () => {
      const subId = await weeklyFrom16();
      t.clock.set(IST('2026-11-16T09:59:00'));
      const monday = await deliveryOn(t, subId, '2026-11-16');

      const result = await deliveries.skip(me, monday.id);

      expect(result).toMatchObject({ skipsUsed: 1, maxSkips: 2, endDate: '2026-11-23' });
      expect(await calendar(t, subId)).toEqual([
        '2026-11-16:SKIPPED',
        ...WEEK_OF_16.slice(1),
        '2026-11-23:SCHEDULED', // Sat 21 is last; Sunday is off → Mon 23
      ]);
      const appended = await deliveryOn(t, subId, '2026-11-23');
      expect(appended).toMatchObject({ isCarryForward: true, carriedFromId: monday.id });
      await expectInvariants(t, subId);
    });

    it('skipping at 10:01 IST on the same day is rejected with a clear error', async () => {
      const subId = await weeklyFrom16();
      t.clock.set(IST('2026-11-16T10:01:00'));
      const monday = await deliveryOn(t, subId, '2026-11-16');

      const err = await refusal(() => deliveries.skip(me, monday.id));
      expect(err).toMatchObject({ status: 409, code: 'CUTOFF_PASSED' });
      expect(err.message).toBe(
        'Changes for lunch on Mon, 16 Nov closed at 10:00 IST. Please contact the kitchen.',
      );
      expect(await calendar(t, subId)).toEqual(WEEK_OF_16);

      // Tomorrow is still open.
      const tuesday = await deliveryOn(t, subId, '2026-11-17');
      await expect(deliveries.skip(me, tuesday.id)).resolves.toMatchObject({ skipsUsed: 1 });
    });

    it('unskip restores the date and removes the appended row; meal count stays constant', async () => {
      const subId = await weeklyFrom16();
      t.clock.set(IST('2026-11-16T12:00:00'));
      const tuesday = await deliveryOn(t, subId, '2026-11-17');

      await deliveries.skip(me, tuesday.id);
      await expectInvariants(t, subId);
      const result = await deliveries.unskip(me, tuesday.id);

      expect(result).toMatchObject({ skipsUsed: 0, endDate: '2026-11-21' });
      expect(await calendar(t, subId)).toEqual(WEEK_OF_16);
      await expectInvariants(t, subId);
    });

    it('skip limit reached → 409 with the limit in the message', async () => {
      const subId = await weeklyFrom16();
      t.clock.set(IST('2026-11-16T08:00:00'));
      await deliveries.skip(me, (await deliveryOn(t, subId, '2026-11-16')).id);
      await deliveries.skip(me, (await deliveryOn(t, subId, '2026-11-17')).id);

      const err = await refusal(async () =>
        deliveries.skip(me, (await deliveryOn(t, subId, '2026-11-18')).id),
      );
      expect(err).toMatchObject({ status: 409, code: 'SKIP_LIMIT' });
      expect(err.message).toBe("You've used all 2 skips allowed on this plan.");
      await expectInvariants(t, subId);
    });

    it('holiday added after purchase moves affected deliveries to the end of the plan', async () => {
      const subId = await weeklyFrom16();
      const dinnerId = await buyAndActivate(t, k, 'Dinner Weekly', '2026-11-16');

      t.clock.set(IST('2026-11-14T15:00:00'));
      const holiday = await t.app
        .get(HolidayService)
        .create({ date: '2026-11-18', slot: 'LUNCH', reason: 'Gas outage' }, k.admin.id);

      expect(holiday).toMatchObject({ mealsMoved: 1 });
      expect(await calendar(t, subId)).toEqual([
        '2026-11-16:SCHEDULED',
        '2026-11-17:SCHEDULED',
        '2026-11-19:SCHEDULED',
        '2026-11-20:SCHEDULED',
        '2026-11-21:SCHEDULED',
        '2026-11-23:SCHEDULED',
      ]);
      const sub = await t.prisma.subscription.findUniqueOrThrow({ where: { id: subId } });
      expect(sub.skipsUsed).toBe(0); // not the customer's skip
      await expectInvariants(t, subId);
      // A lunch-only holiday leaves dinner alone.
      expect(await calendar(t, dinnerId)).toContain('2026-11-18:SCHEDULED');
    });

    it('plan stays PENDING_PAYMENT until admin approves; approval schedules deliveries', async () => {
      const subs = t.app.get(SubscriptionsService);
      const payments = t.app.get(PaymentsService);
      const created = await subs.create(k.customer.id, {
        planId: await planId(t, 'Lunch Weekly'),
        startDate: '2026-11-16',
        addressId: k.customer.addressId,
      });
      expect(created.status).toBe('PENDING_PAYMENT');

      const paymentId = created.openPayment!.id;
      await payments.submit(k.customer.id, paymentId, { utr: '612345678901' });
      await payments.reject(k.admin.id, paymentId, 'Amount did not match');
      await payments.submit(k.customer.id, paymentId, { utr: '612345678902' });

      const pending = await t.prisma.subscription.findUniqueOrThrow({ where: { id: created.id } });
      expect(pending.status).toBe('PENDING_PAYMENT');
      expect(await t.prisma.delivery.count({ where: { subscriptionId: created.id } })).toBe(0);

      await payments.approve(k.admin.id, paymentId);
      const active = await t.prisma.subscription.findUniqueOrThrow({ where: { id: created.id } });
      expect(active.status).toBe('ACTIVE');
      expect(await calendar(t, created.id)).toEqual(WEEK_OF_16);
      await expectInvariants(t, created.id);
    });
  });

  describe('scheduling', () => {
    it('starts at the earliest open date when approval comes after the chosen start', async () => {
      const subs = t.app.get(SubscriptionsService);
      const created = await subs.create(k.customer.id, {
        planId: await planId(t, 'Lunch Weekly'),
        startDate: '2026-11-13',
        addressId: k.customer.addressId,
      });
      // Approved on Fri 13 after the 10:00 cutoff → first meal Sat 14.
      t.clock.set(IST('2026-11-13T11:00:00'));
      await t.app.get(PaymentsService).approve(k.admin.id, created.openPayment!.id);
      const days = await calendar(t, created.id);
      expect(days[0]).toBe('2026-11-14:SCHEDULED');
      expect(days).toHaveLength(6);
      const sub = await t.prisma.subscription.findUniqueOrThrow({ where: { id: created.id } });
      expect(sub.startDate.toISOString().slice(0, 10)).toBe('2026-11-14');
    });

    it('an overlapping renewal fills only free days, and carry-forward skips days taken by the other plan', async () => {
      const first = await weeklyFrom16();
      const second = await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-19');
      expect(await calendar(t, second)).toEqual([
        '2026-11-23:SCHEDULED',
        '2026-11-24:SCHEDULED',
        '2026-11-25:SCHEDULED',
        '2026-11-26:SCHEDULED',
        '2026-11-27:SCHEDULED',
        '2026-11-28:SCHEDULED',
      ]);

      t.clock.set(IST('2026-11-16T08:00:00'));
      await deliveries.skip(me, (await deliveryOn(t, first, '2026-11-16')).id);
      // Mon 23 – Sat 28 belong to the renewal → first plan's meal moves to Mon 30.
      expect((await calendar(t, first)).at(-1)).toBe('2026-11-30:SCHEDULED');
      await expectInvariants(t, first);
      await expectInvariants(t, second);
    });
  });

  describe('skip rules', () => {
    it('refuses a skip that would push the plan past its validity', async () => {
      const id = await planId(t, 'Lunch Weekly');
      await t.prisma.plan.update({ where: { id }, data: { maxSkips: 10 } }); // validity stays 14 days
      const subId = await weeklyFrom16(); // valid until Sun 29 Nov
      t.clock.set(IST('2026-11-16T08:00:00'));

      // Carry days: 23, 24, 25, 26, 27, 28 fit; the next would be Mon 30.
      for (const date of [
        '2026-11-16',
        '2026-11-17',
        '2026-11-18',
        '2026-11-19',
        '2026-11-20',
        '2026-11-21',
      ]) {
        await deliveries.skip(me, (await deliveryOn(t, subId, date)).id);
      }
      const err = await refusal(async () =>
        deliveries.skip(me, (await deliveryOn(t, subId, '2026-11-23')).id),
      );
      expect(err).toMatchObject({ status: 409, code: 'VALIDITY_EXCEEDED' });
      expect(err.message).toContain('Sun, 29 Nov');
      await expectInvariants(t, subId);
    });

    it('skipping a carried-forward day, then unskipping the original, leaves a consistent plan', async () => {
      const subId = await weeklyFrom16();
      t.clock.set(IST('2026-11-16T08:00:00'));
      const tuesday = await deliveryOn(t, subId, '2026-11-17');
      await deliveries.skip(me, tuesday.id); // → carry Mon 23
      await deliveries.skip(me, (await deliveryOn(t, subId, '2026-11-23')).id); // → carry Tue 24
      await expectInvariants(t, subId);

      await deliveries.unskip(me, tuesday.id);

      expect(await calendar(t, subId)).toEqual(WEEK_OF_16);
      await expectInvariants(t, subId);
    });

    it('unskip with two skips removes the latest carry row and keeps links meaningful', async () => {
      const subId = await weeklyFrom16();
      t.clock.set(IST('2026-11-16T08:00:00'));
      const tue = await deliveryOn(t, subId, '2026-11-17');
      const thu = await deliveryOn(t, subId, '2026-11-19');
      await deliveries.skip(me, tue.id); // → Mon 23
      await deliveries.skip(me, thu.id); // → Tue 24

      await deliveries.unskip(me, tue.id);

      expect(await calendar(t, subId)).toEqual([
        '2026-11-16:SCHEDULED',
        '2026-11-17:SCHEDULED',
        '2026-11-18:SCHEDULED',
        '2026-11-19:SKIPPED',
        '2026-11-20:SCHEDULED',
        '2026-11-21:SCHEDULED',
        '2026-11-23:SCHEDULED',
      ]);
      expect(await deliveryOn(t, subId, '2026-11-23')).toMatchObject({ carriedFromId: thu.id });
      await expectInvariants(t, subId);
    });

    it('bulk skip is all or nothing', async () => {
      const subId = await weeklyFrom16();
      t.clock.set(IST('2026-11-16T08:00:00'));

      const tooMany = await refusal(() =>
        deliveries.skipRange(me, subId, '2026-11-17', '2026-11-19'),
      );
      expect(tooMany).toMatchObject({ status: 409, code: 'SKIP_LIMIT' });
      expect(tooMany.message).toBe(
        'That range has 3 meals but you have 2 of 2 skips left on this plan.',
      );
      expect(await calendar(t, subId)).toEqual(WEEK_OF_16);

      t.clock.set(IST('2026-11-17T11:00:00')); // Tue's cutoff has passed
      const pastCutoff = await refusal(() =>
        deliveries.skipRange(me, subId, '2026-11-17', '2026-11-18'),
      );
      expect(pastCutoff.code).toBe('CUTOFF_PASSED');
      expect(await calendar(t, subId)).toEqual(WEEK_OF_16);

      await deliveries.skipRange(me, subId, '2026-11-18', '2026-11-19');
      expect(await calendar(t, subId)).toEqual([
        '2026-11-16:SCHEDULED',
        '2026-11-17:SCHEDULED',
        '2026-11-18:SKIPPED',
        '2026-11-19:SKIPPED',
        '2026-11-20:SCHEDULED',
        '2026-11-21:SCHEDULED',
        '2026-11-23:SCHEDULED',
        '2026-11-24:SCHEDULED',
      ]);
      await expectInvariants(t, subId);
    });

    it('concurrent skips cannot exceed the limit', async () => {
      const id = await planId(t, 'Lunch Weekly');
      await t.prisma.plan.update({ where: { id }, data: { maxSkips: 1 } });
      const subId = await weeklyFrom16();
      t.clock.set(IST('2026-11-16T08:00:00'));
      const days = await Promise.all(
        ['2026-11-17', '2026-11-18', '2026-11-19'].map((d) => deliveryOn(t, subId, d)),
      );

      const results = await Promise.allSettled(days.map((d) => deliveries.skip(me, d.id)));

      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      await expectInvariants(t, subId);
    });

    it("cancels a skipped day's add-ons instead of carrying them forward", async () => {
      const subId = await weeklyFrom16();
      const addOn = await t.prisma.addOn.update({
        where: { name: 'Extra Yogurt/Curd' },
        data: { pricePaise: 3000, active: true },
      });
      const tuesday = await deliveryOn(t, subId, '2026-11-17');
      const extras = await t.app
        .get(AddOnService)
        .attach(k.customer.id, tuesday.id, { addOns: [{ addOnId: addOn.id, qty: 1 }] });
      t.clock.set(IST('2026-11-16T08:00:00'));

      await deliveries.skip(me, tuesday.id);

      const line = await t.prisma.deliveryAddOn.findFirstOrThrow({
        where: { deliveryId: tuesday.id },
      });
      expect(line.status).toBe('CANCELLED');
      // The unpaid extras order is cancelled with it.
      expect(
        await t.prisma.order.findUniqueOrThrow({ where: { id: extras.orderId } }),
      ).toMatchObject({
        status: 'CANCELLED',
      });
      expect(
        await t.prisma.payment.findUniqueOrThrow({ where: { id: extras.paymentId } }),
      ).toMatchObject({
        status: 'REJECTED',
        rejectionReason: 'Extras cancelled',
      });
      const carried = await deliveryOn(t, subId, '2026-11-23');
      expect(await t.prisma.deliveryAddOn.count({ where: { deliveryId: carried.id } })).toBe(0);
    });

    it('refuses when carry-forward is turned off in settings', async () => {
      const subId = await weeklyFrom16();
      await t.prisma.setting.update({
        where: { key: 'carryForwardEnabled' },
        data: { value: false },
      });
      t.clock.set(IST('2026-11-16T08:00:00'));
      const err = await refusal(async () =>
        deliveries.skip(me, (await deliveryOn(t, subId, '2026-11-17')).id),
      );
      expect(err.code).toBe('CARRY_FORWARD_DISABLED');
    });

    it("customers can't touch other customers' meals; admins can act after cutoff", async () => {
      const subId = await weeklyFrom16();
      const tuesday = await deliveryOn(t, subId, '2026-11-17');
      const stranger: Actor = { kind: 'customer', userId: k.admin.id };
      expect((await refusal(() => deliveries.skip(stranger, tuesday.id))).status).toBe(404);

      t.clock.set(IST('2026-11-17T12:00:00'));
      expect((await refusal(() => deliveries.skip(me, tuesday.id))).code).toBe('CUTOFF_PASSED');
      await deliveries.skip({ kind: 'admin', adminId: k.admin.id }, tuesday.id);
      expect(
        await t.prisma.auditLog.count({ where: { action: 'delivery.skip', entityId: tuesday.id } }),
      ).toBe(1);
      await expectInvariants(t, subId);
    });
  });

  describe('per-day changes', () => {
    it('changes flavour, address and note before cutoff only', async () => {
      const subId = await buyAndActivate(t, k, 'Dinner Weekly', '2026-11-16');
      const flavour = await t.prisma.flavour.findFirstOrThrow({ where: { name: 'Flavour 3' } });
      const office = await t.prisma.address.create({
        data: {
          userId: k.customer.id,
          label: 'Office',
          line1: 'Infopark',
          area: 'Kakkanad',
          pincode: '682042',
        },
      });
      const tuesday = await deliveryOn(t, subId, '2026-11-17');
      t.clock.set(IST('2026-11-17T09:00:00'));

      await deliveries.update(me, tuesday.id, {
        flavourId: flavour.id,
        addressId: office.id,
        note: 'Gate 2',
      });
      expect(
        await t.prisma.delivery.findUniqueOrThrow({ where: { id: tuesday.id } }),
      ).toMatchObject({
        flavourId: flavour.id,
        addressId: office.id,
        note: 'Gate 2',
      });

      t.clock.set(IST('2026-11-17T10:00:00'));
      expect((await refusal(() => deliveries.update(me, tuesday.id, { note: 'late' }))).code).toBe(
        'CUTOFF_PASSED',
      );
    });
  });
});
