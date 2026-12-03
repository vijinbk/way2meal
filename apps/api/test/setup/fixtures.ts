import { DeliveryStatus, Role } from '@prisma/client';
import { CREDIT_CONSUMING_STATUSES, type IsoDate, dbDateToIsoDate } from '@way2meal/shared';
import { seed } from '../../prisma/seed';
import { PaymentsService } from '../../src/modules/payments/payments.service';
import { SubscriptionsService } from '../../src/modules/subscriptions/subscriptions.service';
import { userWithRole } from './auth-helpers';
import { type TestApp, resetDb } from './test-app';

export interface Kitchen {
  admin: { id: string; auth: string };
  customer: { id: string; auth: string; addressId: string };
}

/** Fresh database with seed data, an admin, and a customer with a home address. */
export async function freshKitchen(t: TestApp): Promise<Kitchen> {
  await resetDb(t.prisma);
  await seed(t.prisma);
  const admin = await userWithRole(t, Role.ADMIN);
  const customer = await userWithRole(t, Role.CUSTOMER);
  const address = await t.prisma.address.create({
    data: {
      userId: customer.id,
      label: 'Home',
      line1: '12 MG Road',
      area: 'Kakkanad',
      pincode: '682030',
      isDefault: true,
    },
  });
  return { admin, customer: { ...customer, addressId: address.id } };
}

export async function planId(t: TestApp, name: string): Promise<string> {
  return (await t.prisma.plan.findFirstOrThrow({ where: { name } })).id;
}

/** Buys a plan as the customer and has the admin approve its payment. Returns the subscription id. */
export async function buyAndActivate(
  t: TestApp,
  k: Kitchen,
  plan: string,
  startDate: IsoDate,
  opts: { approveAt?: string } = {},
): Promise<string> {
  const subs = t.app.get(SubscriptionsService);
  const payments = t.app.get(PaymentsService);
  const sub = await subs.create(k.customer.id, {
    planId: await planId(t, plan),
    startDate,
    addressId: k.customer.addressId,
  });
  if (opts.approveAt) t.clock.set(opts.approveAt);
  await payments.approve(k.admin.id, sub.openPayment!.id);
  return sub.id;
}

/** Non-cancelled deliveries of a subscription as "date:STATUS" strings, in date order. */
export async function calendar(t: TestApp, subscriptionId: string): Promise<string[]> {
  const rows = await t.prisma.delivery.findMany({
    where: { subscriptionId, status: { not: DeliveryStatus.CANCELLED } },
    orderBy: { date: 'asc' },
  });
  return rows.map((d) => `${dbDateToIsoDate(d.date)}:${d.status}`);
}

export async function deliveryOn(t: TestApp, subscriptionId: string, date: IsoDate) {
  return t.prisma.delivery.findFirstOrThrow({
    where: {
      subscriptionId,
      date: new Date(`${date}T00:00:00Z`),
      status: { not: DeliveryStatus.CANCELLED },
    },
  });
}

/** The core invariant: credit-consuming deliveries = mealsTotal + extraCredits, and skipsUsed = skipped rows. */
export async function expectInvariants(t: TestApp, subscriptionId: string): Promise<void> {
  const sub = await t.prisma.subscription.findUniqueOrThrow({ where: { id: subscriptionId } });
  const credits = await t.prisma.delivery.count({
    where: { subscriptionId, status: { in: CREDIT_CONSUMING_STATUSES as DeliveryStatus[] } },
  });
  const skipped = await t.prisma.delivery.count({
    where: { subscriptionId, status: DeliveryStatus.SKIPPED },
  });
  const last = await t.prisma.delivery.findFirst({
    where: { subscriptionId, status: { in: CREDIT_CONSUMING_STATUSES as DeliveryStatus[] } },
    orderBy: { date: 'desc' },
  });
  expect(credits).toBe(sub.mealsTotal + sub.extraCredits);
  expect(sub.skipsUsed).toBe(skipped);
  expect(sub.endDate && dbDateToIsoDate(sub.endDate)).toBe(last && dbDateToIsoDate(last.date));
}
