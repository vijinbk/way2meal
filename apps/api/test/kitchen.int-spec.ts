import { HttpException } from '@nestjs/common';
import { Role } from '@prisma/client';
import request from 'supertest';
import { AddOnService } from '../src/modules/addons/addon.service';
import { CustomersAdminService } from '../src/modules/customers/customers-admin.service';
import { DeliveryService } from '../src/modules/deliveries/delivery.service';
import { ImportService } from '../src/modules/import/import.service';
import { JobsService } from '../src/modules/jobs/jobs.service';
import { KitchenService } from '../src/modules/kitchen/kitchen.service';
import { NotificationService } from '../src/modules/notifications/notification.service';
import { OrdersService } from '../src/modules/orders/orders.service';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { bearerFor, userWithRole } from './setup/auth-helpers';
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

/** November 2026: Thu 12 "today"; Mon 16 starts the plans used below. */
const IST = (dateTime: string) => `${dateTime}+05:30`;

async function refusal(
  fn: () => Promise<unknown>,
): Promise<{ status: number; code?: string; message: string }> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof HttpException) {
      const body = e.getResponse() as { code?: string; message: string } | string;
      return typeof body === 'string'
        ? { status: e.getStatus(), message: body }
        : { status: e.getStatus(), code: body.code, message: body.message };
    }
    throw e;
  }
  throw new Error('Expected the call to be refused');
}

describe('Kitchen operations', () => {
  let t: TestApp;
  let k: Kitchen;
  let kitchen: KitchenService;
  let yogurt: string;

  const customer = async (area = 'Kakkanad', pincode = '682030') => {
    const c = await userWithRole(t, Role.CUSTOMER);
    const address = await t.prisma.address.create({
      data: { userId: c.id, label: 'Home', line1: `${c.id} St`, area, pincode },
    });
    return { ...c, addressId: address.id };
  };
  const bookDaily = async (
    who: { id: string; addressId: string },
    plan: string,
    date: string,
    extras: { addOnId: string; qty: number }[] = [],
  ) =>
    t.app.get(OrdersService).book(who.id, {
      planId: await planId(t, plan),
      date,
      addressId: who.addressId,
      addOns: extras,
    });

  beforeAll(async () => {
    t = await createTestApp();
    kitchen = t.app.get(KitchenService);
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    t.clock.set(IST('2026-11-12T08:00:00'));
    k = await freshKitchen(t);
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
  });

  describe('prep sheet', () => {
    it('ACCEPTANCE: totals equal non-skipped deliveries + bookings, with flavour and add-on breakdowns', async () => {
      const [f1, f2] = await t.prisma.flavour.findMany({ orderBy: { sortOrder: 'asc' }, take: 2 });
      // Three dinner subscribers on Mon 16: one skips, one chose Flavour 1, one has no flavour (kitchen's choice).
      const a = k.customer;
      const b = { ...(await customer()) };
      const c = { ...(await customer()) };
      const subA = await buyAndActivate(t, k, 'Dinner Weekly', '2026-11-16');
      const kb: Kitchen = { admin: k.admin, customer: b };
      const kc: Kitchen = { admin: k.admin, customer: c };
      const subB = await buyAndActivate(t, kb, 'Dinner Weekly', '2026-11-16');
      await buyAndActivate(t, kc, 'Dinner Weekly', '2026-11-16');
      await t.prisma.delivery.update({
        where: { id: (await deliveryOn(t, subB, '2026-11-16')).id },
        data: { flavourId: f1!.id },
      });
      await t.app
        .get(DeliveryService)
        .skip({ kind: 'customer', userId: a.id }, (await deliveryOn(t, subA, '2026-11-16')).id);

      // Two dinner bookings, one with Flavour 2 and extras; one cancelled booking that must not count.
      const d = await customer();
      const e = await customer();
      const x = await customer();
      t.clock.set(IST('2026-11-14T09:00:00'));
      const booked = await bookDaily(d, 'Dinner Daily', '2026-11-16', [
        { addOnId: yogurt, qty: 2 },
      ]);
      await t.prisma.delivery.update({
        where: { id: booked.deliveryId },
        data: { flavourId: f2!.id },
      });
      await bookDaily(e, 'Dinner Daily', '2026-11-16');
      const cancelled = await bookDaily(x, 'Dinner Daily', '2026-11-16', [
        { addOnId: yogurt, qty: 5 },
      ]);
      await t.app.get(OrdersService).cancel(x.id, cancelled.id);
      // A subscriber's extra on their plan day.
      await t.app
        .get(AddOnService)
        .attach(
          c.id,
          (
            await deliveryOn(
              t,
              (await t.prisma.subscription.findFirstOrThrow({ where: { userId: c.id } })).id,
              '2026-11-16',
            )
          ).id,
          {
            addOns: [{ addOnId: yogurt, qty: 1 }],
          },
        );

      const sheet = await kitchen.prepSheet('2026-11-16', 'DINNER');
      const expected = await t.prisma.delivery.count({
        where: {
          date: new Date('2026-11-16T00:00:00Z'),
          slot: 'DINNER',
          status: { notIn: ['SKIPPED', 'CANCELLED'] },
        },
      });
      expect(sheet.totalMeals).toBe(expected);
      expect(sheet).toMatchObject({
        totalMeals: 4,
        fromPlans: 2,
        fromBookings: 2,
        unpaidBookings: 2,
        menuSource: 'TEMPLATE',
      });
      expect(sheet.items).toEqual([
        { name: 'Wheat Macaroni', count: 4 },
        { name: '100 g Chicken Breast (cooked)', count: 4 },
        { name: 'Fruits', count: 4 },
      ]);
      expect(sheet.flavours).toEqual([
        { name: "Kitchen's choice", count: 2 },
        { name: f1!.name, count: 1 },
        { name: f2!.name, count: 1 },
      ]);
      expect(sheet.addOns).toEqual([{ name: 'Extra Yogurt/Curd', count: 3 }]);
      // Lunch is separate.
      expect((await kitchen.prepSheet('2026-11-16', 'LUNCH')).totalMeals).toBe(0);
    });
  });

  describe('dashboard', () => {
    it('counts per slot, payments to review and plans ending this week', async () => {
      await t.prisma.setting.update({
        where: { key: 'capacity' },
        data: { value: { LUNCH: 40, DINNER: null } },
      });
      const subId = await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16');
      const other = await customer();
      t.clock.set(IST('2026-11-14T09:00:00'));
      const order = await bookDaily(other, 'Lunch Daily', '2026-11-16', [
        { addOnId: yogurt, qty: 1 },
      ]);
      await t.app
        .get(PaymentsService)
        .submit(other.id, order.openPayment!.id, { utr: '612345678901' });

      const view = await kitchen.dashboard('2026-11-16');
      expect(view.slots.LUNCH).toEqual({
        subscribed: 1,
        booked: 1,
        unpaidBookings: 1,
        skipped: 0,
        addOns: 1,
        capacity: 40,
      });
      expect(view.slots.DINNER).toMatchObject({ subscribed: 0, booked: 0, capacity: null });
      expect(view.paymentsToReview).toBe(1);
      expect(view.expiringThisWeek).toEqual([
        expect.objectContaining({
          subscriptionId: subId,
          plan: 'Lunch Weekly',
          endDate: '2026-11-21',
          mealsRemaining: 6,
        }),
      ]);
    });
  });

  describe('delivery list', () => {
    it('filters by area (name or pincode), exports CSV safely', async () => {
      await t.prisma.setting.update({
        where: { key: 'deliveryAreas' },
        data: {
          value: [
            { name: 'Kakkanad', pincodes: ['682030', '682042'] },
            { name: 'Edappally', pincodes: ['682024'] },
          ],
        },
      });
      const far = await customer('Edappally', '682024');
      await t.prisma.user.update({ where: { id: far.id }, data: { name: '=HYPERLINK("x")' } });
      t.clock.set(IST('2026-11-12T08:00:00'));
      await bookDaily(k.customer, 'Lunch Daily', '2026-11-13');
      await bookDaily(far, 'Lunch Daily', '2026-11-13');
      const admin = { id: k.admin.id, role: Role.ADMIN };

      expect(await kitchen.deliveries(admin, '2026-11-13', 'LUNCH')).toHaveLength(2);
      const kakkanad = await kitchen.deliveries(admin, '2026-11-13', 'LUNCH', 'kakkanad');
      expect(kakkanad.map((r) => r.customer.id)).toEqual([k.customer.id]);

      const csv = await kitchen.deliveriesCsv(admin, '2026-11-13', 'LUNCH');
      const lines = csv.trim().split('\r\n');
      expect(lines[0]).toBe(
        'Date,Slot,Status,Customer,Phone,Address,Landmark,Area,Pincode,Map,Flavour,Extras,Note,Assigned to,Source,Unpaid',
      );
      expect(lines).toHaveLength(3);
      expect(csv).toContain(`"'=HYPERLINK(""x"")"`); // formula neutralised and quoted
    });

    it('status flow and roles: kitchen prepares, rider delivers only their own', async () => {
      const subId = await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16');
      const rider = await userWithRole(t, Role.DELIVERY);
      const otherRider = await userWithRole(t, Role.DELIVERY);
      const cook = await userWithRole(t, Role.KITCHEN);
      const asRider = { id: rider.id, role: Role.DELIVERY };
      const asCook = { id: cook.id, role: Role.KITCHEN };
      const d = await deliveryOn(t, subId, '2026-11-16');

      t.clock.set(IST('2026-11-16T11:00:00'));
      expect(
        (await refusal(() => kitchen.updateDelivery(asRider, d.id, { assignedToId: rider.id })))
          .status,
      ).toBe(403);
      await kitchen.updateDelivery(asCook, d.id, { assignedToId: rider.id, status: 'PREPARING' });
      expect(await kitchen.deliveries(asRider, '2026-11-16', 'LUNCH')).toHaveLength(1);
      expect(
        await kitchen.deliveries({ id: otherRider.id, role: Role.DELIVERY }, '2026-11-16', 'LUNCH'),
      ).toHaveLength(0);

      expect(
        (
          await refusal(() =>
            kitchen.updateDelivery({ id: otherRider.id, role: Role.DELIVERY }, d.id, {
              status: 'OUT_FOR_DELIVERY',
            }),
          )
        ).status,
      ).toBe(403);
      expect(
        (await refusal(() => kitchen.updateDelivery(asRider, d.id, { status: 'DELIVERED' })))
          .message,
      ).toMatch(/Can't change a preparing meal to delivered/);
      await kitchen.updateDelivery(asRider, d.id, { status: 'OUT_FOR_DELIVERY' });
      const done = await kitchen.updateDelivery(asRider, d.id, { status: 'DELIVERED' });
      expect(done.deliveredAt).toBe('2026-11-16T05:30:00.000Z');

      // Future meals can't be marked delivered.
      const tomorrow = await deliveryOn(t, subId, '2026-11-17');
      await kitchen.updateDelivery(asCook, tomorrow.id, { status: 'PREPARING' });
      expect(
        (
          await refusal(() =>
            kitchen.updateDelivery(asCook, tomorrow.id, { status: 'OUT_FOR_DELIVERY' }),
          )
        ).message,
      ).toBe('This meal is for a later day');
    });
  });

  describe('admin plan actions', () => {
    it('grant credits appends meals; a missed meal is re-credited once', async () => {
      const deliveries = t.app.get(DeliveryService);
      const subId = await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16');
      await deliveries.grantCredits(k.admin.id, subId, 2, 'Sorry for the late delivery');
      expect((await calendar(t, subId)).slice(-2)).toEqual([
        '2026-11-23:SCHEDULED',
        '2026-11-24:SCHEDULED',
      ]);
      await expectInvariants(t, subId);

      const monday = await deliveryOn(t, subId, '2026-11-16');
      await t.prisma.delivery.update({ where: { id: monday.id }, data: { status: 'MISSED' } });
      await deliveries.recreditMissed(k.admin.id, monday.id, 'Rider fell ill');
      expect((await calendar(t, subId)).at(-1)).toBe('2026-11-25:SCHEDULED');
      expect(
        (await refusal(() => deliveries.recreditMissed(k.admin.id, monday.id, 'again'))).message,
      ).toBe('This meal was already re-credited');
      await expectInvariants(t, subId);
    });

    it('extend validity and cancel a plan (unused meals reported for refund)', async () => {
      const deliveries = t.app.get(DeliveryService);
      const subId = await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16');
      await deliveries.extendValidity(k.admin.id, subId, 7, 'Customer travelling');
      expect(
        (await t.prisma.subscription.findUniqueOrThrow({ where: { id: subId } })).validityDays,
      ).toBe(21);

      t.clock.set(IST('2026-11-17T12:00:00'));
      await t.prisma.delivery.updateMany({
        where: { subscriptionId: subId, date: { lte: new Date('2026-11-17T00:00:00Z') } },
        data: { status: 'DELIVERED' },
      });
      const result = await deliveries.cancelSubscription(k.admin.id, subId, 'Moving city');
      expect(result).toEqual({ unusedMeals: 4, suggestedRefundPaise: 66_000 });
      expect(await calendar(t, subId)).toEqual(['2026-11-16:DELIVERED', '2026-11-17:DELIVERED']);
      expect((await t.prisma.subscription.findUniqueOrThrow({ where: { id: subId } })).status).toBe(
        'CANCELLED',
      );
    });
  });

  describe('refunds and staff', () => {
    it('records partial and full refunds, refusing more than was paid', async () => {
      const customers = t.app.get(CustomersAdminService);
      const order = await bookDaily(k.customer, 'Lunch Daily', '2026-11-13');
      await t.app.get(PaymentsService).recordCash(k.admin.id, { orderId: order.id }, null);
      const paymentId = order.openPayment!.id;

      await customers.recordRefund(k.admin.id, paymentId, 10_000, 'Partial goodwill');
      expect(
        (await refusal(() => customers.recordRefund(k.admin.id, paymentId, 9_000, 'Too much')))
          .message,
      ).toBe('At most ₹89.00 can still be refunded on this payment');
      t.clock.advance(60_000);
      await customers.recordRefund(k.admin.id, paymentId, 8_900, 'Rest');
      expect((await t.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe(
        'REFUNDED',
      );
      expect((await customers.refunds()).map((r) => r.amountPaise)).toEqual([8_900, 10_000]);
    });

    it('manages staff roles safely', async () => {
      const customers = t.app.get(CustomersAdminService);
      const cook = await customers.upsertStaff(k.admin.id, {
        phone: '+919811100001',
        name: 'Cook',
        role: Role.KITCHEN,
      });
      expect((await customers.staff()).map((s) => s.role).sort()).toEqual(['ADMIN', 'KITCHEN']);
      await customers.removeStaff(k.admin.id, cook.id);
      expect((await refusal(() => customers.removeStaff(k.admin.id, k.admin.id))).message).toBe(
        "You can't remove your own admin access",
      );
      const myPhone = (await t.prisma.user.findUniqueOrThrow({ where: { id: k.admin.id } })).phone;
      expect(
        (
          await refusal(() =>
            customers.upsertStaff(k.admin.id, { phone: myPhone, name: 'Me', role: Role.KITCHEN }),
          )
        ).status,
      ).toBe(409);
    });
  });

  describe('CSV import', () => {
    const csv = [
      'name,phone,address,area,pincode,plan,meals_remaining,start_date',
      'Asha,98111 22233,"12 MG Road, Flat 4",Kakkanad,682030,Lunch Monthly,12,',
      'Ravi,9811122234,Infopark,Kakkanad,682042,Dinner Weekly,3,2026-11-16',
      'Bad Phone,12345,x,Kakkanad,682030,Lunch Monthly,5,',
      'No Plan,9811122235,x,Kakkanad,682030,Breakfast Plan,5,',
      'Sunday,9811122236,x,Kakkanad,682030,Lunch Weekly,2,2026-11-15',
    ].join('\n');

    it('dry run reports every row without writing; commit creates active plans with meals', async () => {
      const importer = t.app.get(ImportService);
      const dry = await importer.importCustomers(k.admin.id, csv, true);
      expect(dry).toMatchObject({ dryRun: true, total: 5, ok: 2, errors: 3, skipped: 0 });
      expect(dry.rows.map((r) => `${r.row}:${r.status}`)).toEqual([
        '2:OK',
        '3:OK',
        '4:ERROR',
        '5:ERROR',
        '6:ERROR',
      ]);
      expect(dry.rows[3]!.message).toMatch(/Unknown plan "Breakfast Plan"/);
      expect(await t.prisma.user.count({ where: { phone: '+919811122233' } })).toBe(0);

      const done = await importer.importCustomers(k.admin.id, csv, false);
      expect(done).toMatchObject({ ok: 2, errors: 3 });
      const asha = await t.prisma.user.findUniqueOrThrow({
        where: { phone: '+919811122233' },
        include: { subscriptions: true, addresses: true },
      });
      expect(asha.addresses[0]).toMatchObject({ line1: '12 MG Road, Flat 4', isDefault: true });
      expect(asha.subscriptions[0]).toMatchObject({
        status: 'ACTIVE',
        mealsTotal: 12,
        pricePaise: 0,
      });
      expect(await calendar(t, asha.subscriptions[0]!.id)).toHaveLength(12);
      await expectInvariants(t, asha.subscriptions[0]!.id);

      // Running it again skips customers who already have that plan.
      const again = await importer.importCustomers(k.admin.id, csv, true);
      expect(again).toMatchObject({ ok: 0, skipped: 2 });
    });

    it('rejects a file without the required columns', async () => {
      const err = await refusal(() =>
        t.app.get(ImportService).importCustomers(k.admin.id, 'name,phone\nA,9811122233', true),
      );
      expect(err.message).toMatch(/Missing columns: address, area, pincode, plan, meals_remaining/);
    });
  });

  describe('notifications', () => {
    it('payment approval notifies the customer; broadcasts fan out; read state per customer', async () => {
      const notifications = t.app.get(NotificationService);
      await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16');
      const mine = await notifications.list(k.customer.id);
      expect(mine).toMatchObject({
        unread: 1,
        items: [{ kind: 'PAYMENT_CONFIRMED', title: 'Your plan is active' }],
      });

      const other = await customer();
      const sent = await notifications.broadcast(k.admin.id, {
        title: 'Onam special',
        body: 'Sadya on Friday!',
        audience: 'ACTIVE_SUBSCRIBERS',
      });
      expect(sent).toEqual({ recipients: 1 });
      await notifications.broadcast(k.admin.id, {
        title: 'Hello',
        body: 'Everyone',
        audience: 'ALL',
      });
      expect((await notifications.list(other.id)).items.map((n) => n.title)).toEqual(['Hello']);

      const auth = await bearerFor(t, k.customer.id);
      const http = () => request(t.app.getHttpServer());
      const list = await http().get('/v1/notifications').set('Authorization', auth).expect(200);
      expect(list.body.unread).toBe(3);
      await http()
        .post(`/v1/notifications/${list.body.items[0].id}/read`)
        .set('Authorization', auth)
        .expect(204);
      await http()
        .post(`/v1/notifications/${list.body.items[0].id}/read`)
        .set('Authorization', await bearerFor(t, other.id))
        .expect(404);
      await http().post('/v1/notifications/read-all').set('Authorization', auth).expect(204);
      expect((await http().get('/v1/notifications').set('Authorization', auth)).body.unread).toBe(
        0,
      );
    });
  });

  describe('scheduled jobs', () => {
    it('at cutoff: cancels unpaid bookings, keeps ones being checked, locks the rest to PREPARING', async () => {
      const jobs = t.app.get(JobsService);
      const subId = await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16');
      const unpaidCustomer = await customer();
      const checkingCustomer = await customer();
      t.clock.set(IST('2026-11-16T08:00:00'));
      const unpaid = await bookDaily(unpaidCustomer, 'Lunch Daily', '2026-11-16');
      const checking = await bookDaily(checkingCustomer, 'Lunch Daily', '2026-11-16');
      await t.app
        .get(PaymentsService)
        .submit(checkingCustomer.id, checking.openPayment!.id, { utr: '612345678901' });

      t.clock.set(IST('2026-11-16T09:59:00'));
      expect(await jobs.lockAtCutoff()).toEqual({ cancelledBookings: 0, locked: 0 });

      t.clock.set(IST('2026-11-16T10:00:00'));
      expect(await jobs.lockAtCutoff()).toEqual({ cancelledBookings: 1, locked: 2 });
      expect(await t.app.get(OrdersService).detail(unpaidCustomer.id, unpaid.id)).toMatchObject({
        status: 'CANCELLED',
      });
      expect((await deliveryOn(t, subId, '2026-11-16')).status).toBe('PREPARING');
      expect(
        (await t.prisma.delivery.findUniqueOrThrow({ where: { id: checking.deliveryId } })).status,
      ).toBe('PREPARING');
      expect((await t.app.get(NotificationService).list(unpaidCustomer.id)).items[0]).toMatchObject(
        { kind: 'ORDER_CANCELLED' },
      );
      // Dinner (cutoff 10:00 too) had nothing; tomorrow is untouched; running again is a no-op.
      expect((await deliveryOn(t, subId, '2026-11-17')).status).toBe('SCHEDULED');
      expect(await jobs.lockAtCutoff()).toEqual({ cancelledBookings: 0, locked: 0 });
    });

    it('8 PM: "2 meals left" once per plan and one cutoff reminder per customer per day', async () => {
      const jobs = t.app.get(JobsService);
      const subId = await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16');
      await t.prisma.delivery.updateMany({
        where: { subscriptionId: subId, date: { lte: new Date('2026-11-19T00:00:00Z') } },
        data: { status: 'DELIVERED' },
      });

      t.clock.set(IST('2026-11-19T20:00:00'));
      expect(await jobs.eveningReminders()).toEqual({ expiring: 1, reminders: 1 });
      expect(await jobs.eveningReminders()).toEqual({ expiring: 0, reminders: 0 });
      const kinds = (await t.app.get(NotificationService).list(k.customer.id)).items.map(
        (n) => n.kind,
      );
      expect(kinds).toEqual(expect.arrayContaining(['PLAN_EXPIRING', 'CUTOFF_REMINDER']));
    });

    it('midnight: finished plans and delivered bookings become COMPLETED', async () => {
      const jobs = t.app.get(JobsService);
      const subId = await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16');
      const order = await bookDaily(k.customer, 'Dinner Daily', '2026-11-13');
      await t.app.get(PaymentsService).recordCash(k.admin.id, { orderId: order.id }, null);
      await t.prisma.delivery.updateMany({
        where: { OR: [{ subscriptionId: subId }, { orderId: order.id }] },
        data: { status: 'DELIVERED' },
      });

      t.clock.set(IST('2026-11-22T00:05:00'));
      expect(await jobs.completeFinished()).toEqual({ plans: 1, orders: 1 });
      expect((await t.prisma.subscription.findUniqueOrThrow({ where: { id: subId } })).status).toBe(
        'COMPLETED',
      );
    });
  });

  describe('access', () => {
    it('kitchen sees the prep sheet but not the dashboard; riders only the delivery list', async () => {
      const http = () => request(t.app.getHttpServer());
      const cook = await userWithRole(t, Role.KITCHEN);
      const rider = await userWithRole(t, Role.DELIVERY);
      const q = 'date=2026-11-16&slot=LUNCH';
      await http().get(`/v1/admin/prep-sheet?${q}`).set('Authorization', cook.auth).expect(200);
      await http()
        .get('/v1/admin/dashboard?date=2026-11-16')
        .set('Authorization', cook.auth)
        .expect(403);
      await http().get(`/v1/admin/deliveries?${q}`).set('Authorization', rider.auth).expect(200);
      await http().get(`/v1/admin/prep-sheet?${q}`).set('Authorization', rider.auth).expect(403);
      await http().get('/v1/admin/customers').set('Authorization', cook.auth).expect(403);
      const csv = await http()
        .get(`/v1/admin/deliveries/export?${q}`)
        .set('Authorization', cook.auth)
        .expect(200);
      expect(csv.headers['content-type']).toMatch(/text\/csv/);
    });
  });
});
