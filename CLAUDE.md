# Way2meal — Phase 1

Diet-food delivery for a single cloud kitchen: an Android customer app, a public website with the same customer features (for iPhone and non-app users), a web admin panel, and one API. **The source of truth is `docs/REQUIREMENTS.md`.** Read it before changing behaviour. Build one milestone at a time (M1 → M5). At the start of a milestone, write a short plan; at the end, run lint, type-check and tests and report the results.

## Stack

| Part | Tech |
| --- | --- |
| API (`apps/api`) | Node 22+/24 LTS, NestJS 11, Prisma 6, PostgreSQL 16, Zod 4 (`nestjs-zod` DTOs + OpenAPI at `/docs`) |
| Customer app (`apps/mobile`) | Expo SDK 58, React Native 0.88, Expo Router (native tabs, `Stack.Protected`), TanStack Query, Zustand, expo-secure-store |
| Website (`apps/web`) | Next.js 16 (Cache Components), Tailwind 4, TanStack Query; same stack and session pattern as admin |
| Admin panel (`apps/admin`) | Next.js 16 App Router (Cache Components on), Tailwind 4, TanStack Query; shadcn-style components hand-written in `components/ui` |
| Shared (`packages/shared`) | Enums, Zod schemas, IST date/cutoff/service-calendar helpers, paise helpers |
| Tooling | pnpm workspaces, Turborepo, ESLint 9 (flat), Prettier, Jest + Supertest, Testcontainers |

## Layout

```text
apps/api/
  prisma/schema.prisma        # data model (conventions in the header comment)
  prisma/migrations/          # *_invariants holds CHECKs + partial unique index
  prisma/seed-data.ts         # the ONLY place seed business values live
  src/config/env.ts           # Zod-validated env → AppConfig (never read process.env elsewhere)
  src/common/clock/           # Clock (inject everywhere), SystemClock, FixedClock for tests
  src/common/auth/            # @Public, @Roles, @CurrentUser, JwtAuthGuard, RolesGuard (global)
  src/modules/auth/           # OTP login, TokenService, otp/ (OtpProvider, MockOtpProvider, OtpOutbox)
  src/modules/payments/       # PaymentProvider, ManualPaymentProvider
  src/modules/settings/       # SettingsService (DB-backed, schema-validated)
  src/modules/audit/          # AuditService.record(..., tx)
  src/modules/menu/           # MenuService.resolve (override → template, closures), admin menu CRUD
  src/modules/catalogue/      # public /plans /addons /flavours /config + admin CRUD
  src/modules/settings/       # also HolidayService + admin settings/holidays routes
  src/modules/{me,admin,health}/
  src/common/http/            # PrismaExceptionFilter (P2002/P2003 → 409, P2025 → 404), assertRange
  test/                       # *.int-spec.ts against a real Postgres (Testcontainers)
apps/admin/                   # READ apps/admin/AGENTS.md: Next 16 differs from older versions
  src/proxy.ts                # Next 16 "middleware": sends visitors without a session to /login
  src/lib/server/session.ts   # tokens in httpOnly cookies; apiFetch with deduped refresh
  src/app/api/v1/[...path]/   # same-origin gateway to the API (requires x-w2m-csrf on writes)
  src/app/(panel)/            # admin pages (client components, inside a Suspense boundary)
  src/components/             # EntityManager (generic CRUD), MealEditor, WeekPreview, ui/
apps/mobile/                  # READ apps/mobile/AGENTS.md: check Expo SDK 58 docs, use `expo install`
  src/app/                    # routes: login, onboarding, (tabs)/{index,menu,plan,orders,profile}
  src/lib/                    # api (deduped refresh), auth-store (SecureStore), queries
  src/i18n/                   # t('key') + en.ts; add ml.ts with the same keys for Malayalam
apps/web/                     # READ apps/web/AGENTS.md and apps/web/DEPLOY.md. Hosted at way2meal.com
  src/app/(site)/             # public pages: home, menu, plans, about, contact, privacy, terms (server, cached)
  src/lib/server/public-data.ts # 'use cache' fetches of /menu /plans /addons /config; null on failure, never throws
  src/app/app/                # customer pages at /app/* (client): app parity: today, menu, plan, checkout, pay, book, orders…
  src/app/login/              # OTP sign-in; src/proxy.ts sends /app/* without a session here
  src/app/api/                # same-origin gateway + auth routes; cookies w2m_web_access/refresh (httpOnly)
  src/i18n/                   # copy of the app's strings + web.* keys
  public/photos/              # PLACEHOLDER photos (hero, kitchen, lunch-1..6, dinner-1..6); see its README
packages/shared/src/          # enums, schemas/ (incl. admin input schemas), time/, money/
docs/REQUIREMENTS.md
docker-compose.yml            # postgres:16 + SeaweedFS (S3-compatible; MinIO no longer ships free images)
infra/seaweedfs/s3.json       # local-only S3 credentials
```

M3 modules: `deliveries` (`DeliveryService` — all skip/carry-forward rules), `subscriptions` (purchase, views, `/deliveries` routes), `payments` (`PaymentsService`: submit/approve/reject/cash), `holidays` (holiday → reschedule), `storage` (`StorageProvider`: S3 or disabled), `me/addresses`.
M4 modules: `orders` (`OrdersService`: trial/daily bookings, `/orders`), `addons` (`AddOnService`: pricing, stock, extras on meals, order sync).
M5 modules: `kitchen` (`KitchenService`: dashboard, prep sheet, delivery list/CSV, staff status flow), `customers` (search/detail, refunds, staff, notes), `import` (CSV of WhatsApp subscribers), `notifications` (inbox, broadcast), `jobs` (`JobsService` crons).

## Commands

The `packageManager` field pins pnpm 10. If pnpm isn't installed, use `npx pnpm@10.34.9 <cmd>`.

```bash
pnpm install
cp .env.example apps/api/.env
pnpm db:up                 # docker compose: postgres + s3 (SeaweedFS on :8333)
pnpm --filter @way2meal/api storage:init   # create the bucket (when STORAGE_DRIVER=s3)
pnpm db:migrate            # prisma migrate dev
pnpm db:seed               # idempotent; never overwrites admin edits
pnpm dev:api               # http://localhost:3000/v1, docs at /docs
pnpm dev:admin             # http://localhost:3001 (cp apps/admin/.env.example apps/admin/.env.local)
pnpm dev:web               # http://localhost:3002 (cp apps/web/.env.example apps/web/.env.local)
pnpm dev:mobile            # Expo dev server (cp apps/mobile/.env.example apps/mobile/.env; set your LAN IP)

pnpm lint | pnpm typecheck | pnpm test        # all workspaces via turbo
pnpm build                                     # API, shared, admin (catches Next prerender errors)
pnpm --filter @way2meal/mobile bundle:android  # Metro bundle (catches resolution errors)
# CI runs: format:check, lint, typecheck, build, bundle:android, test
pnpm test:unit                                 # no Docker needed
pnpm --filter @way2meal/api test:integration   # needs Docker
```

With Colima instead of Docker Desktop, Testcontainers needs:
`export DOCKER_HOST=unix://$HOME/.colima/default/docker.sock TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE=/var/run/docker.sock`

## Non-negotiable conventions

- **Money** is integer paise (`*Paise`), INR only. Convert with `rupeesToPaise` and display with `formatPaise`. Never use floats.
- **Time**: store instants as UTC `DateTime`. Service days are IST calendar dates: the `IsoDate` string `YYYY-MM-DD` in code, and `@db.Date` in the DB (convert with `isoDateToDbDate`/`dbDateToIsoDate`). Use the helpers in `packages/shared/src/time`. Never call `new Date().getDay()` or similar host-timezone APIs for business logic.
- **Clock**: never call `new Date()`/`Date.now()` for business logic. Inject `Clock`. Tests use `FixedClock('2026-11-09T09:59:00+05:30')`.
- **No hard-coded business data**: menu, prices, meal counts, skip limits, validity, cutoffs, weekdays, capacity and UPI details come from the DB (`Plan`, `AddOn`, `Setting` via `SettingsService`, …). Seed values live only in `prisma/seed-data.ts`. Subscriptions snapshot plan terms (`mealsTotal`, `maxSkips`, `validityDays`, `pricePaise`) at purchase.
- **Providers**: all OTP sending goes through `OtpProvider` (`OTP_PROVIDER` token) and all money goes through `PaymentProvider` (`PAYMENT_PROVIDER` token). Phase 1 implements only `MockOtpProvider` and `ManualPaymentProvider`. Callers never branch on the concrete provider. Phase 2 adds implementations in the module factories.
- **Rules live on the server**: cutoff, skip limits and carry-forward are enforced in the API (`DeliveryService`, M3) and never only in the app. Every acceptance criterion in REQUIREMENTS.md gets an automated test.
- **Admin login (Phase 1)**: the mock provider shows codes only on the admin panel, so ADMIN accounts can instead enter a static 8–12 digit code whose scrypt hash is in `ADMIN_STATIC_OTP_HASH` (generate it with `pnpm --filter @way2meal/api admin:login-code`). It still needs a live OTP request, so rate limits, attempts and expiry apply. It works only while `OTP_PROVIDER=mock`.
- **Auth**: every route needs a JWT unless it is `@Public()`. `/v1/admin/*` routes need `@Roles(...)`; `RolesGuard` fails closed if one is missing. OTP codes are stored only as HMACs. Refresh tokens are opaque, hashed, rotated, and reuse revokes all of the user's sessions.
- **Audit**: every admin change to menus, prices, credits or payments calls `AuditService.record` inside the same transaction.
- **Paid services**: ask the user before adding any paid third-party service.
- **Website parity**: a customer feature added to `apps/mobile` gets the same page or control in `apps/web/src/app/app`, and new strings go in both `en.ts` files.
- **Gateway rate limit**: the website calls `/auth` for every customer from one server, so it sends `x-w2m-gateway-key` (= `GATEWAY_SECRET`) and `x-w2m-client-ip`; the API's throttler counts that IP only when the secret matches (`gateway-tracker.ts`).

## Business rules (summary of REQUIREMENTS.md → "Business rules")

**Service days and time**
- All dates and cutoffs are in IST (Asia/Kolkata). Timestamps are stored in UTC.
- Service days are the admin-configured weekday set (default Mon–Sat; Sunday off). Admin holidays (for one slot or both) are not service days.
- Meals scheduled on a holiday move automatically to the end of the plan.

**Cutoff**
- Each slot has its own cutoff on the delivery day (default 10:00 for both, e.g. Dinner could be 14:00).
- Before cutoff a customer can book, cancel, skip, unskip or add extras for that day. From the cutoff instant onwards the day is locked for customers; only the admin can change it. `isBeforeCutoff` is strict: 09:59:59 is open and 10:00:00 is locked.
- Future bookings are allowed up to `bookingDaysAhead` days (default 7).

**Subscription scheduling**
1. When payment is confirmed (admin approval), create one `Delivery` per meal on the next N **free** service days from the start date. "Free" means the customer has no other meal in that slot (e.g. from an overlapping renewal); see `scheduleDates`.
2. The earliest start is today if before the slot's cutoff, else tomorrow, rolled forward to a service day (`earliestStartDate`). If approval comes after the chosen start, scheduling starts at the earliest open date instead.
3. `endDate` is the date of the last scheduled delivery.
4. Invariant: the number of deliveries in SCHEDULED/PREPARING/OUT_FOR_DELIVERY/DELIVERED/MISSED equals `mealsTotal + extraCredits`.

**Skip and carry forward** (skip, unskip and carry-forward always run in one DB transaction)
1. A skip before cutoff marks the delivery `SKIPPED` and appends a `SCHEDULED` carry-forward (`isCarryForward`, `carriedFromId`) on the next free service day after the current last delivery. `endDate` moves out.
2. Unskip before cutoff restores the original delivery and removes the most recently appended carry-forward row (relinking `carriedFromId`). Skipped carry days left beyond the new end are cancelled. The meal count stays constant. `skipsUsed` is always recomputed as the count of SKIPPED rows.
3. A bulk skip over a date range (`skip-range`) applies rule 1 to each date, all or nothing. "Pause plan" (optional in the doc) is not built; bulk skip covers travel.
4. Limits come from the plan snapshot: `maxSkips` (seed: weekly 2, monthly 8) and `validityDays` (seed: 14 / 60). Validity check: the plan's meals + skips must fit into service days on or before `startDate + validityDays − 1`. Days taken by the customer's *other* plans don't count against it. When a limit is hit the API returns **409** `{ code, message }`, with the limit in the message.
5. Error codes (`DELIVERY_ERROR_CODES`): `CUTOFF_PASSED`, `SKIP_LIMIT`, `VALIDITY_EXCEEDED`, `CARRY_FORWARD_DISABLED`, `NOT_SKIPPABLE`, `NOT_SKIPPED`, `DATE_TAKEN`, `PLAN_NOT_ACTIVE`. If the `carryForwardEnabled` setting is off, skips are refused.
6. Holidays: creating one moves affected SCHEDULED/PREPARING subscription meals to the end of their plans in the same transaction. This isn't counted as a skip. Deleting a holiday doesn't move meals back.
7. Admins may act after cutoff (`Actor` kind `admin`, audited). The admin endpoints for this arrive in M5.
8. The admin can grant extra credits (`extraCredits`), and can refund unused credits (recorded manually; M5).
9. An add-on on a skipped day is cancelled, not carried forward.
10. The DB guarantees at most one non-cancelled delivery per subscription per date (partial unique index) and one open (PENDING/SUBMITTED) payment per subscription.

**Trial and daily bookings** (`OrdersService`)
- The customer picks a date and slot, sees that date's menu, adds extras and orders.
- A booking creates the Order (`PENDING_PAYMENT`), its Delivery (`orderId`) and a Payment straight away, so the delivery holds its place in capacity. Approval or cash sets the order to `CONFIRMED`.
- Capacity is a max number of meals per slot per day (`capacity` setting; null = unlimited). It counts every credit-consuming delivery that day and slot, subscriptions included. It's serialised with an advisory lock per date+slot. Errors: `CAPACITY_FULL`, `CUTOFF_PASSED`. Subscription scheduling and carry-forward ignore capacity, because those meals are already committed.
- A trial can be bought once per phone (`Plan.oncePerUser`): one non-cancelled order per trial plan, else `TRIAL_USED`. Cancelling frees it.
- A customer gets one meal per slot per day, so a booking on a plan day is refused with `DATE_TAKEN`.
- Cancel before cutoff (`NOT_CANCELLABLE` after). Unpaid payments are closed. Money already submitted or paid stays recorded and shows as **refund due** in admin payments. Recording refunds comes in M5.
- Unpaid bookings keep their place until cutoff. Auto-cancelling them is M5 (scheduled jobs).

**Add-ons** (`AddOnService`)
- Add-ons come from an admin catalogue with a price, slots, an active flag and optional daily stock. An add-on is only sellable when active and priced above ₹0 (`ADDON_UNAVAILABLE` otherwise).
- Daily stock counts active lines across both slots for that date, under an advisory lock per add-on+date (`ADDON_SOLD_OUT`).
- Every `DeliveryAddOn` line belongs to the order that bills it (`orderId`), and its price is snapshotted. Bookings carry their extras in the same order and payment (total = `mealPaise` + active extras). Subscribers attach extras to a scheduled day before cutoff; each attach creates an ADDON order and payment.
- When extras are removed, or their day is skipped or cancelled, `syncOrders` recomputes totals. An empty ADDON order is cancelled, and an unpaid payment follows the new total.

**Menu**
- The menu for a date is the date+slot override if one exists, else the weekday template.
- Dinner has 6 chicken flavours. The flavour is set per delivery, falls back to the profile default, then to "Kitchen's choice".

**Payments (manual)**
- An order or plan starts as `PENDING_PAYMENT`. The app shows the UPI ID/QR and amount from settings.
- The customer submits a UTR and an optional screenshot. The screenshot goes to storage via a presigned POST (5 MB, image types; keys are namespaced `payments/<userId>/…`). A UTR can be used only once.
- The admin approves through `PaymentProvider.verify`, which sets `PAID`, activates the plan and schedules deliveries in one transaction. Reject keeps the plan pending with a reason the customer sees, and the customer can resubmit. Admins can also record cash payments.
- One plan awaiting payment per slot. The customer may cancel it until they've submitted a UTR.
- Without UPI details in settings, the purchase still succeeds and the app tells the customer to pay the kitchen directly.

**Delivery status flow**
- `SCHEDULED → SKIPPED | PREPARING → OUT_FOR_DELIVERY → DELIVERED | MISSED`. Staff moves are limited to the `TRANSITIONS` map in `KitchenService`. OUT/DELIVERED/MISSED are only allowed for today or earlier.
- Roles: KITCHEN sees the prep sheet and every delivery and can assign. DELIVERY sees only deliveries assigned to them and can only do OUT/DELIVERED/MISSED. ADMIN can do everything. A role change revokes that user's refresh tokens.
- The admin can re-credit a MISSED plan meal once (`recreditMissed`, audited); it becomes an extra meal at the end of the plan. Missed bookings are settled with a refund instead.
- Admin plan actions (`DeliveryService`): grant credits (meals appended, not marked carry-forward, ignore validity), extend validity, cancel a plan (upcoming SCHEDULED meals cancelled; returns unused meals and a suggested refund). Admin skip/unskip ignore cutoff but respect limits.

**Scheduled jobs** (`JobsService`, IST, single instance; `JOBS_ENABLED=false` disables the cron triggers and tests call the methods directly)
- Every minute, `lockAtCutoff`: once a slot's cutoff passes today, unpaid bookings without a submitted payment are cancelled (with a notification), then the remaining SCHEDULED meals become PREPARING. Idempotent.
- 20:00, `eveningReminders`: "2 meals left" (dedupe `expiring:<subId>`, once per plan) and a next-day cutoff reminder (dedupe `cutoff:<userId>:<date>`).
- 00:05, `completeFinished`: ACTIVE plans with no live meals become COMPLETED; CONFIRMED bookings whose meal is done and in the past become COMPLETED.

**Notifications**
- In-app inbox only (no push yet). Broadcasts fan out to one row per recipient.
- Events: PAYMENT_CONFIRMED, PAYMENT_REJECTED, ORDER_CANCELLED, PLAN_EXPIRING, CUTOFF_REMINDER, BROADCAST. `dedupeKey` (unique) makes scheduled sends idempotent.

**Refunds and import**
- Refunds are paid outside the app and recorded with `POST /admin/refunds` (no more than paid minus already refunded). A fully refunded payment becomes REFUNDED.
- CSV import (`name, phone, address, area, pincode, plan, meals_remaining[, start_date, landmark, flavour]`): `dryRun` reports per-row OK/ERROR/SKIPPED. Committing creates the customer, address, an ACTIVE plan for the remaining meals (₹0, already paid) and its deliveries. Customers who already have a plan in that slot are skipped.

## Status

- **M1 (foundation)**: done. Monorepo, Postgres, schema + migrations, seed, mock-OTP auth, providers, CI.
- **M2 (menu & catalogue)**: done. Public menu/catalogue/config API, audited admin CRUD, admin panel, mobile login + onboarding + Home + Menu.
- **M3 (subscriptions & skip)**: done. Purchase, manual payments (submit/approve/reject/cash), `DeliveryService`, holiday rescheduling, addresses, S3 uploads, admin payments queue, mobile plans → checkout → pay → My Plan calendar.
- **M4 (bookings & add-ons)**: done. Trial/daily bookings with capacity, cutoff and trial-once; extras on bookings and plan days with stock; order payments (approve, cash, refund due); mobile booking flow, Orders tab, extras on My Plan days; pay screen keyed by payment id (`GET /payments/:id`).
- **M5 (kitchen ops)**: done. Dashboard, prep sheet, delivery list + CSV, staff roles in the panel, customer admin actions, refunds, CSV import, notifications, scheduled jobs. APK: `apps/mobile/eas.json` + `apps/mobile/RELEASE.md`; running EAS Build needs the owner's Expo account.
- **Website**: done. `apps/web` replaces the WordPress site at way2meal.com: marketing pages with live menu and prices, plus every customer feature of the app at `/app`. Old WordPress URLs redirect (next.config.ts). Public pages are dark (night tokens, Barlow Condensed headings, yellow accents); signed-in /app pages keep a light content area with a dark header.
- **Phase 2**: `RazorpayPaymentProvider`, a real `OtpProvider` (MSG91/Twilio + DLT template), Play Store, WhatsApp/push notifications.
- Catalogue rows (plans, add-ons, flavours, menu items) are deactivated, never deleted. Plan `kind`/`slot` can't change after creation.
- Open kitchen questions (REQUIREMENTS.md) are seeded as placeholders: add-on prices are ₹0 and inactive, DAILY plans are inactive, flavours are "Flavour 1–6", capacity is unlimited, the UPI VPA is empty (payments are refused until it is set).
