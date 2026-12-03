import { BadRequestException, Injectable } from '@nestjs/common';
import { PaymentStatus, PlanKind, Prisma, Role, SubStatus } from '@prisma/client';
import {
  type ImportReport,
  type ImportRowResult,
  type IsoDate,
  compareDates,
  earliestStartDate,
  isIsoDate,
  isServiceDay,
  isoDateToDbDate,
  istDateOf,
  phoneSchema,
} from '@way2meal/shared';
import { Clock } from '../../common/clock/clock';
import { parseCsv } from '../../common/csv/parse-csv';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DeliveryService } from '../deliveries/delivery.service';
import { SettingsService } from '../settings/settings.service';

/** Accepted column headers (case-insensitive) → field. */
const COLUMNS: Record<string, keyof Draft> = {
  name: 'name',
  phone: 'phone',
  address: 'line1',
  line1: 'line1',
  landmark: 'landmark',
  area: 'area',
  pincode: 'pincode',
  plan: 'plan',
  meals_remaining: 'mealsRemaining',
  'meals remaining': 'mealsRemaining',
  start_date: 'startDate',
  'start date': 'startDate',
  flavour: 'flavour',
};
const REQUIRED: (keyof Draft)[] = [
  'name',
  'phone',
  'line1',
  'area',
  'pincode',
  'plan',
  'mealsRemaining',
];
/** The CSV header to mention in messages for each field. */
const HEADER: Record<keyof Draft, string> = {
  name: 'name',
  phone: 'phone',
  line1: 'address',
  landmark: 'landmark',
  area: 'area',
  pincode: 'pincode',
  plan: 'plan',
  mealsRemaining: 'meals_remaining',
  startDate: 'start_date',
  flavour: 'flavour',
};
const MAX_ROWS = 2000;

interface Draft {
  name: string;
  phone: string;
  line1: string;
  landmark: string;
  area: string;
  pincode: string;
  plan: string;
  mealsRemaining: string;
  startDate: string;
  flavour: string;
}

interface ValidRow {
  row: number;
  name: string;
  phone: string;
  line1: string;
  landmark: string | null;
  area: string;
  pincode: string;
  plan: { id: string; slot: 'LUNCH' | 'DINNER'; maxSkips: number; validityDays: number };
  meals: number;
  startDate: IsoDate;
  flavourId: string | null;
}

/**
 * Imports existing WhatsApp subscribers: name, phone, address, plan and meals
 * remaining. Each becomes a customer with an ACTIVE plan for the remaining
 * meals (already paid outside the app, recorded as a ₹0 cash payment) and
 * scheduled deliveries. Run with dryRun first to see every row's result.
 */
@Injectable()
export class ImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly deliveries: DeliveryService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  async importCustomers(adminId: string, csv: string, dryRun: boolean): Promise<ImportReport> {
    let table: string[][];
    try {
      table = parseCsv(csv);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    const [header, ...body] = table;
    if (!header || body.length === 0)
      throw new BadRequestException('The file needs a header row and at least one customer');
    if (body.length > MAX_ROWS)
      throw new BadRequestException(`Import at most ${MAX_ROWS} rows at a time`);
    const fields = header.map((h) => COLUMNS[h.trim().toLowerCase()]);
    const missing = REQUIRED.filter((f) => !fields.includes(f));
    if (missing.length > 0) {
      throw new BadRequestException(
        `Missing columns: ${missing.map((f) => HEADER[f]).join(', ')}. Expected: name, phone, address, area, pincode, plan, meals_remaining (optional: landmark, start_date, flavour)`,
      );
    }

    const [plans, flavours, cutoffs, calendar] = await Promise.all([
      this.prisma.plan.findMany({ where: { kind: { in: [PlanKind.WEEKLY, PlanKind.MONTHLY] } } }),
      this.prisma.flavour.findMany({ where: { active: true } }),
      this.settings.get('cutoffs'),
      this.settings.getServiceCalendar(istDateOf(this.clock.now()), null),
    ]);

    const results: ImportRowResult[] = [];
    const valid: ValidRow[] = [];
    const seen = new Set<string>();
    for (const [i, cells] of body.entries()) {
      const rowNo = i + 2; // spreadsheet row number (1 = header)
      const draft = {} as Draft;
      fields.forEach((f, c) => f && (draft[f] = cells[c] ?? ''));
      const error = (message: string, phone: string | null = null) =>
        results.push({ row: rowNo, phone, status: 'ERROR', message });

      const phone = phoneSchema.safeParse(draft.phone ?? '');
      if (!phone.success) {
        error(`Invalid phone "${draft.phone ?? ''}"`);
        continue;
      }
      if (seen.has(phone.data)) {
        error('Phone appears twice in the file', phone.data);
        continue;
      }
      seen.add(phone.data);
      const empty = REQUIRED.find((f) => !(draft[f] ?? '').trim());
      if (empty) {
        error(`Missing ${HEADER[empty]}`, phone.data);
        continue;
      }
      if (!/^\d{6}$/.test(draft.pincode)) {
        error(`Invalid pincode "${draft.pincode}"`, phone.data);
        continue;
      }
      const plan = plans.find((p) => p.name.toLowerCase() === draft.plan.trim().toLowerCase());
      if (!plan) {
        error(
          `Unknown plan "${draft.plan}" (use a weekly/monthly plan name, e.g. "Lunch Monthly")`,
          phone.data,
        );
        continue;
      }
      const meals = Number(draft.mealsRemaining);
      if (!Number.isInteger(meals) || meals < 1 || meals > 60) {
        error(`meals_remaining must be a whole number from 1 to 60`, phone.data);
        continue;
      }
      const earliest = earliestStartDate(this.clock.now(), plan.slot, cutoffs, calendar);
      const startDate = draft.startDate?.trim() || earliest;
      if (
        !isIsoDate(startDate) ||
        compareDates(startDate, earliest) < 0 ||
        !isServiceDay(startDate, plan.slot, calendar)
      ) {
        error(
          `start_date must be a service day from ${earliest} (YYYY-MM-DD), or left empty`,
          phone.data,
        );
        continue;
      }
      let flavourId: string | null = null;
      if (draft.flavour?.trim()) {
        const flavour = flavours.find(
          (f) => f.name.toLowerCase() === draft.flavour.trim().toLowerCase(),
        );
        if (!flavour || plan.slot !== 'DINNER') {
          error(`Unknown flavour "${draft.flavour}" (flavours apply to dinner plans)`, phone.data);
          continue;
        }
        flavourId = flavour.id;
      }
      valid.push({
        row: rowNo,
        name: draft.name.trim(),
        phone: phone.data,
        line1: draft.line1.trim(),
        landmark: draft.landmark?.trim() || null,
        area: draft.area.trim(),
        pincode: draft.pincode,
        plan: {
          id: plan.id,
          slot: plan.slot,
          maxSkips: plan.maxSkips,
          validityDays: plan.validityDays,
        },
        meals,
        startDate,
        flavourId,
      });
    }

    for (const r of valid) {
      const existing = await this.prisma.user.findUnique({
        where: { phone: r.phone },
        include: {
          subscriptions: {
            where: {
              slot: r.plan.slot,
              status: { in: [SubStatus.ACTIVE, SubStatus.PENDING_PAYMENT] },
            },
          },
        },
      });
      if (existing && existing.role !== Role.CUSTOMER) {
        results.push({
          row: r.row,
          phone: r.phone,
          status: 'ERROR',
          message: 'This number belongs to a staff account',
        });
        continue;
      }
      if (existing && existing.subscriptions.length > 0) {
        results.push({
          row: r.row,
          phone: r.phone,
          status: 'SKIPPED',
          message: `Already has a ${r.plan.slot.toLowerCase()} plan in the app`,
        });
        continue;
      }
      if (dryRun) {
        results.push({
          row: r.row,
          phone: r.phone,
          status: 'OK',
          message: `Will import ${r.meals} meals from ${r.startDate}`,
        });
        continue;
      }
      try {
        const dates = await this.prisma.$transaction((tx) => this.createRow(tx, r));
        results.push({
          row: r.row,
          phone: r.phone,
          status: 'OK',
          message: `Imported ${r.meals} meals, ${dates[0]} → ${dates.at(-1)}`,
        });
      } catch (e) {
        results.push({
          row: r.row,
          phone: r.phone,
          status: 'ERROR',
          message: (e as Error).message,
        });
      }
    }

    results.sort((a, b) => a.row - b.row);
    const report: ImportReport = {
      dryRun,
      total: body.length,
      ok: results.filter((r) => r.status === 'OK').length,
      errors: results.filter((r) => r.status === 'ERROR').length,
      skipped: results.filter((r) => r.status === 'SKIPPED').length,
      rows: results,
    };
    if (!dryRun) {
      await this.audit.record({
        actorId: adminId,
        action: 'import.customers',
        entity: 'Import',
        entityId: this.clock.now().toISOString(),
        after: {
          total: report.total,
          ok: report.ok,
          errors: report.errors,
          skipped: report.skipped,
        },
      });
    }
    return report;
  }

  private async createRow(tx: Prisma.TransactionClient, r: ValidRow): Promise<IsoDate[]> {
    const now = this.clock.now();
    const user = await tx.user.upsert({
      where: { phone: r.phone },
      create: { phone: r.phone, name: r.name, role: Role.CUSTOMER, createdAt: now },
      update: {},
    });
    const hasDefault =
      (await tx.address.count({ where: { userId: user.id, archivedAt: null, isDefault: true } })) >
      0;
    const address = await tx.address.create({
      data: {
        userId: user.id,
        label: 'Home',
        line1: r.line1,
        landmark: r.landmark,
        area: r.area,
        pincode: r.pincode,
        isDefault: !hasDefault,
      },
    });
    const sub = await tx.subscription.create({
      data: {
        userId: user.id,
        planId: r.plan.id,
        slot: r.plan.slot,
        status: SubStatus.ACTIVE,
        startDate: isoDateToDbDate(r.startDate),
        mealsTotal: r.meals,
        maxSkips: r.plan.maxSkips,
        validityDays: r.plan.validityDays,
        pricePaise: 0,
        addressId: address.id,
        flavourId: r.flavourId,
        activatedAt: now,
        createdAt: now,
      },
    });
    await tx.payment.create({
      data: {
        userId: user.id,
        subscriptionId: sub.id,
        amountPaise: 0,
        method: 'CASH',
        status: PaymentStatus.PAID,
        verifiedAt: now,
        notes: 'Imported from WhatsApp (paid before the app)',
      },
    });
    return this.deliveries.scheduleSubscription(tx, sub.id);
  }
}
