# Deploying the website (way2meal.com)

The website is a Next.js app that needs a server (it keeps the login session in
cookies and forwards requests to the API), so it can't be a static site.

## Vercel (recommended, same as the admin panel)

1. In Vercel, **Add New → Project**, pick this repo, set **Root Directory** to `apps/web`.
   Vercel detects Next.js and pnpm; leave the build command as is.
2. Environment variables (Production):
   - `API_URL` = the Render API, e.g. `https://way2meal-api.onrender.com/v1`
   - `SITE_URL` = `https://way2meal.com`
   - `GATEWAY_SECRET` = a random 32+ character string (`openssl rand -hex 32`).
     Put the **same value** in the API's `GATEWAY_SECRET` on Render.
   - Optional: `NEXT_PUBLIC_ANDROID_APP_URL` = the Play Store link, once the app is listed.
3. Vercel's free Hobby plan is for non-commercial use only. This site sells meals,
   so the team needs Vercel Pro (one Pro team can host the admin panel and the website).
4. On the API (Render) keep a paid, always-on instance: on the free tier the
   first visitor after 15 idle minutes waits about a minute.

## Pointing way2meal.com at the new site

1. Vercel → Project → **Settings → Domains** → add `way2meal.com` and `www.way2meal.com`.
2. Vercel shows the DNS records to set (an `A` record for the apex and a `CNAME`
   for `www`). Change only those two records at the domain registrar.
   **Leave MX/TXT records alone** so email keeps working.
3. HTTPS certificates are issued automatically once DNS has updated (minutes to a few hours).
4. Old WordPress links (`/about-us/`, `/contact-us/`, `/products/`, `/disclaimer/`)
   redirect to the new pages (see `next.config.ts`). Cancel the WordPress hosting
   only after the new site is live.

## Payment screenshots from the browser

The pay page uploads screenshots straight to the storage bucket. If
`STORAGE_DRIVER=s3`, add a CORS rule on the bucket allowing `POST` from
`https://way2meal.com` (and `https://www.way2meal.com`). Without it, customers
can still pay and submit the UPI reference; only the screenshot upload fails.

## Before launch: please review

- `src/app/(site)/privacy` and `src/app/(site)/terms` are plain-language drafts.
- Contact details live in `src/lib/site.ts` (taken from the old site).
- Delivery areas aren't listed anywhere yet; the FAQ asks people to check on WhatsApp.
