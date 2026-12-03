import { Role } from '@prisma/client';
import request from 'supertest';
import { bearerFor, userWithRole } from './setup/auth-helpers';
import { type Kitchen, buyAndActivate, deliveryOn, freshKitchen, planId } from './setup/fixtures';
import { type TestApp, createTestApp } from './setup/test-app';

const IST = (dateTime: string) => `${dateTime}+05:30`;

describe('Subscriptions, payments and addresses over HTTP', () => {
  let t: TestApp;
  let k: Kitchen;
  const http = () => request(t.app.getHttpServer());
  const as = (auth: string) => ({
    get: (url: string) => http().get(url).set('Authorization', auth),
    post: (url: string, body?: object) => http().post(url).set('Authorization', auth).send(body),
    patch: (url: string, body: object) => http().patch(url).set('Authorization', auth).send(body),
    put: (url: string, body: object) => http().put(url).set('Authorization', auth).send(body),
    del: (url: string) => http().delete(url).set('Authorization', auth),
  });

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(async () => {
    t.clock.set(IST('2026-11-12T10:30:00')); // Thursday
    k = await freshKitchen(t);
  });

  /** Buys a plan as the customer and asserts the HTTP status. */
  const buy = async (status: number, plan = 'Lunch Weekly', startDate = '2026-11-16') =>
    as(k.customer.auth)
      .post('/v1/subscriptions', {
        planId: await planId(t, plan),
        startDate,
        addressId: k.customer.addressId,
      })
      .expect(status);

  describe('purchase', () => {
    it('creates a pending plan with UPI instructions once the kitchen has set its UPI ID', async () => {
      const first = await buy(201);
      expect(first.body).toMatchObject({
        status: 'PENDING_PAYMENT',
        pricePaise: 99_000,
        mealsTotal: 6,
        mealsRemaining: 6,
        deliveries: [],
        paymentInstructions: null, // no UPI ID configured yet
        openPayment: { status: 'PENDING', amountPaise: 99_000 },
      });

      await as(k.admin.auth)
        .put('/v1/admin/settings/upi', {
          value: { vpa: 'way2meal@okaxis', payeeName: 'Way2meal', qrImageUrl: null },
        })
        .expect(200);
      const detail = await as(k.customer.auth)
        .get(`/v1/subscriptions/${first.body.id}`)
        .expect(200);
      expect(detail.body.paymentInstructions).toMatchObject({
        vpa: 'way2meal@okaxis',
        amountPaise: 99_000,
      });
      expect(detail.body.paymentInstructions.upiUri).toContain('am=990.00');
    });

    it('validates the start date, plan type, address and flavour', async () => {
      const lunch = await planId(t, 'Lunch Weekly');
      const post = (body: object) =>
        as(k.customer.auth).post('/v1/subscriptions', {
          planId: lunch,
          startDate: '2026-11-16',
          addressId: k.customer.addressId,
          ...body,
        });

      expect((await post({ startDate: '2026-11-12' }).expect(400)).body.message).toBe(
        'The earliest start date is 2026-11-13',
      );
      expect((await post({ startDate: '2026-11-15' }).expect(400)).body.message).toMatch(
        /kitchen is open/,
      );
      expect((await post({ startDate: '2026-11-25' }).expect(400)).body.message).toMatch(
        /at most 7 days ahead/,
      );
      await post({ planId: await planId(t, 'Lunch Trial') }).expect(400);
      await post({ addressId: 'someone-elses' }).expect(400);
      const flavour = await t.prisma.flavour.findFirstOrThrow();
      expect((await post({ flavourId: flavour.id }).expect(400)).body.message).toBe(
        'Flavour choice is only for dinner',
      );
    });

    it('dinner plans default to the profile flavour', async () => {
      const flavour = await t.prisma.flavour.findFirstOrThrow({ where: { name: 'Flavour 4' } });
      await as(k.customer.auth).patch('/v1/me', { defaultFlavourId: flavour.id }).expect(200);
      const res = await buy(201, 'Dinner Weekly');
      expect(res.body.flavourId).toBe(flavour.id);
    });

    it('allows only one plan awaiting payment per slot, and the customer can cancel it', async () => {
      const first = await buy(201);
      expect((await buy(409)).body.message).toMatch(/already have a lunch plan awaiting payment/);
      await buy(201, 'Dinner Weekly');

      await as(k.customer.auth).post(`/v1/subscriptions/${first.body.id}/cancel`).expect(200);
      await buy(201);
      const list = await as(k.customer.auth).get('/v1/subscriptions').expect(200);
      expect(list.body).toHaveLength(2); // cancelled plans are hidden
    });
  });

  describe('payments', () => {
    it('customer submits the UTR, admin sees it and approves, meals appear in the calendar', async () => {
      const sub = (await buy(201)).body;
      const paymentId = sub.openPayment.id;

      await as(k.customer.auth)
        .post(`/v1/payments/${paymentId}/submit`, { utr: 'ab 12' })
        .expect(400);
      const submitted = await as(k.customer.auth)
        .post(`/v1/payments/${paymentId}/submit`, { utr: '612345678901' })
        .expect(200);
      expect(submitted.body).toMatchObject({
        status: 'SUBMITTED',
        utr: '612345678901',
        hasScreenshot: false,
      });

      const queue = await as(k.admin.auth).get('/v1/admin/payments').expect(200);
      expect(queue.body[0]).toMatchObject({
        id: paymentId,
        utr: '612345678901',
        customer: { id: k.customer.id },
        plan: { name: 'Lunch Weekly' },
        subscriptionStatus: 'PENDING_PAYMENT',
      });

      await as(k.admin.auth).post(`/v1/admin/payments/${paymentId}/approve`).expect(200);
      await as(k.admin.auth).post(`/v1/admin/payments/${paymentId}/approve`).expect(409);

      const meals = await as(k.customer.auth)
        .get('/v1/deliveries?from=2026-11-16&to=2026-11-22')
        .expect(200);
      expect(meals.body.map((d: { date: string }) => d.date)).toEqual([
        '2026-11-16',
        '2026-11-17',
        '2026-11-18',
        '2026-11-19',
        '2026-11-20',
        '2026-11-21',
      ]);
      expect(meals.body.every((d: { editable: boolean }) => d.editable)).toBe(true);
      const audit = await t.prisma.auditLog.findMany({
        where: { actorId: k.admin.id },
        orderBy: { createdAt: 'asc' },
      });
      expect(audit.map((a) => a.action)).toEqual(
        expect.arrayContaining(['payment.approve', 'subscription.activate']),
      );
    });

    it('rejection shows the reason; the customer can resubmit', async () => {
      const paymentId = (await buy(201)).body.openPayment.id;
      await as(k.customer.auth)
        .post(`/v1/payments/${paymentId}/submit`, { utr: '612345678901' })
        .expect(200);
      await as(k.admin.auth)
        .post(`/v1/admin/payments/${paymentId}/reject`, { reason: 'No payment received' })
        .expect(200);

      const mine = await as(k.customer.auth).get('/v1/payments').expect(200);
      expect(mine.body[0]).toMatchObject({
        status: 'REJECTED',
        rejectionReason: 'No payment received',
      });
      await as(k.customer.auth)
        .post(`/v1/payments/${paymentId}/submit`, { utr: '612345678999' })
        .expect(200);
    });

    it('a UPI reference can only be used once', async () => {
      const other = await userWithRole(t, Role.CUSTOMER);
      const otherAddress = await t.prisma.address.create({
        data: { userId: other.id, label: 'Home', line1: 'x', area: 'Kakkanad', pincode: '682030' },
      });
      const mine = (await buy(201)).body.openPayment.id;
      const theirs = (
        await as(other.auth)
          .post('/v1/subscriptions', {
            planId: await planId(t, 'Lunch Weekly'),
            startDate: '2026-11-16',
            addressId: otherAddress.id,
          })
          .expect(201)
      ).body.openPayment.id;

      await as(k.customer.auth)
        .post(`/v1/payments/${mine}/submit`, { utr: '612345678901' })
        .expect(200);
      const res = await as(other.auth)
        .post(`/v1/payments/${theirs}/submit`, { utr: '612345678901' })
        .expect(409);
      expect(res.body.message).toMatch(/already used/);
    });

    it("screenshots must be the customer's own upload; uploads are unavailable without storage", async () => {
      const paymentId = (await buy(201)).body.openPayment.id;
      await as(k.customer.auth)
        .post(`/v1/payments/${paymentId}/submit`, {
          utr: '612345678901',
          screenshotKey: `payments/${k.admin.id}/00000000-0000-0000-0000-000000000000.jpg`,
        })
        .expect(400);
      const upload = await as(k.customer.auth)
        .post('/v1/uploads', { purpose: 'PAYMENT_SCREENSHOT', contentType: 'image/jpeg' })
        .expect(503);
      expect(upload.body.message).toMatch(/without a screenshot/);
    });

    it('admin can record a cash payment, which activates the plan', async () => {
      const sub = (await buy(201)).body;
      const res = await as(k.admin.auth)
        .post('/v1/admin/payments/cash', { subscriptionId: sub.id, notes: 'Paid at counter' })
        .expect(201);
      expect(res.body).toMatchObject({ status: 'PAID', method: 'CASH' });
      const detail = await as(k.customer.auth).get(`/v1/subscriptions/${sub.id}`).expect(200);
      expect(detail.body).toMatchObject({
        status: 'ACTIVE',
        mealsRemaining: 6,
        openPayment: null,
        paymentInstructions: null,
      });
      expect(detail.body.deliveries).toHaveLength(6);
    });

    it('payment admin routes are ADMIN-only', async () => {
      await as(k.customer.auth).get('/v1/admin/payments').expect(403);
      const kitchen = await userWithRole(t, Role.KITCHEN);
      await as(kitchen.auth).get('/v1/admin/payments').expect(403);
    });
  });

  describe('skip over HTTP', () => {
    it('returns 409 with a machine-readable code and the limit in the message', async () => {
      const subId = await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16');
      t.clock.set(IST('2026-11-16T08:00:00'));
      k.customer.auth = await bearerFor(t, k.customer.id);
      for (const date of ['2026-11-16', '2026-11-17']) {
        const d = await deliveryOn(t, subId, date);
        await as(k.customer.auth).post(`/v1/deliveries/${d.id}/skip`).expect(200);
      }
      const third = await deliveryOn(t, subId, '2026-11-18');
      const res = await as(k.customer.auth).post(`/v1/deliveries/${third.id}/skip`).expect(409);
      expect(res.body).toEqual({
        statusCode: 409,
        error: 'Conflict',
        code: 'SKIP_LIMIT',
        message: "You've used all 2 skips allowed on this plan.",
      });

      const detail = await as(k.customer.auth).get(`/v1/subscriptions/${subId}`).expect(200);
      expect(detail.body).toMatchObject({
        skipsUsed: 2,
        maxSkips: 2,
        endDate: '2026-11-24',
        validUntil: '2026-11-29',
        mealsRemaining: 6,
      });
    });

    it("other customers' meals are invisible", async () => {
      const subId = await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16');
      const d = await deliveryOn(t, subId, '2026-11-17');
      const other = await userWithRole(t, Role.CUSTOMER);
      await as(other.auth).post(`/v1/deliveries/${d.id}/skip`).expect(404);
      await as(other.auth).get(`/v1/subscriptions/${subId}`).expect(404);
    });

    it('bulk skip via skip-range', async () => {
      const subId = await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16');
      const res = await as(k.customer.auth)
        .post(`/v1/subscriptions/${subId}/skip-range`, { from: '2026-11-17', to: '2026-11-18' })
        .expect(200);
      expect(res.body).toMatchObject({ skipsUsed: 2, endDate: '2026-11-24' });
    });
  });

  describe('addresses', () => {
    it('lists, adds, edits and archives addresses; the first or chosen one becomes default', async () => {
      const added = await as(k.customer.auth)
        .post('/v1/me/addresses', {
          label: 'Office',
          line1: 'Infopark Phase 1',
          area: 'Kakkanad',
          pincode: '682042',
          isDefault: true,
        })
        .expect(201);
      let list = (await as(k.customer.auth).get('/v1/me/addresses').expect(200)).body;
      expect(
        list.map((a: { label: string; isDefault: boolean }) => `${a.label}:${a.isDefault}`),
      ).toEqual(['Office:true', 'Home:false']);

      await as(k.customer.auth)
        .patch(`/v1/me/addresses/${added.body.id}`, { landmark: 'Near TCS' })
        .expect(200);
      await as(k.customer.auth).del(`/v1/me/addresses/${added.body.id}`).expect(204);
      list = (await as(k.customer.auth).get('/v1/me/addresses').expect(200)).body;
      expect(
        list.map((a: { label: string; isDefault: boolean }) => `${a.label}:${a.isDefault}`),
      ).toEqual(['Home:true']);
    });

    it('refuses pincodes outside the delivery areas once they are configured', async () => {
      await as(k.admin.auth)
        .put('/v1/admin/settings/deliveryAreas', {
          value: [{ name: 'Kakkanad', pincodes: ['682030'] }],
        })
        .expect(200);
      const res = await as(k.customer.auth)
        .post('/v1/me/addresses', { label: 'Mum', line1: 'x', area: 'Aluva', pincode: '683101' })
        .expect(400);
      expect(res.body.message).toBe("Sorry, we don't deliver to 683101 yet.");
    });

    it('an address with upcoming meals cannot be removed', async () => {
      await buyAndActivate(t, k, 'Lunch Weekly', '2026-11-16');
      const res = await as(k.customer.auth)
        .del(`/v1/me/addresses/${k.customer.addressId}`)
        .expect(400);
      expect(res.body.message).toMatch(/6 upcoming meal/);
    });
  });
});
