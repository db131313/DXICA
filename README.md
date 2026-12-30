# DXICA

Type keywords, get a page you can style, then publish it. No account is needed until Publish.

## Run locally

```bash
npm install
npm run dev
```

The app is served on the host in `APP_DOMAIN`, including a public hostname with no custom port. When `APP_DOMAIN` is unset or still `localhost:3000`, a deployment host that is not a page host also serves the app. Pages are `handle.localhost:3000`. Local development seeds a demo account and prints its password to the server console at startup. Production does not create that login.

With no API keys, `npm run dev` starts Next.js and the Inngest dev server, stores data in `./.data/pg`, and uses local stand-ins:

- Keyword search and sources without keys return sample data, labelled in the editor.
- Upgrade switches the plan locally.
- Custom domains step from Waiting for DNS to Verifying to Live when you check them.
- Emails print to the console.

```bash
npm test
npm run typecheck
npm run lint
npm run build
npm run scrape -- <handle-or-url>
```

Copy `.env.example` to `.env.local` when you add keys. Never commit `.env`.

## Keys

| Key | Unlocks |
|---|---|
| `DATABASE_URL` | Postgres instead of local PGlite |
| `BETTER_AUTH_SECRET` | Session signing in production |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google sign-in |
| `FIRECRAWL_API_KEY` | Live keyword search and JavaScript page fallback |
| `YOUTUBE_API_KEY` | YouTube channel uploads |
| `APIFY_TOKEN` | Instagram and TikTok |
| `X_BEARER_TOKEN` | X posts, Pro only |
| `GITHUB_TOKEN` | Higher GitHub API limit |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` / `STRIPE_PRICE_MONTHLY` / `STRIPE_PRICE_YEARLY` | Pro checkout and the billing portal |
| `VERCEL_TOKEN` / `VERCEL_PROJECT_ID` / `VERCEL_TEAM_ID` | Custom domains |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob image storage |
| `RESEND_API_KEY` / `EMAIL_FROM` | Outbound email |
| `INNGEST_EVENT_KEY` / `INNGEST_SIGNING_KEY` | Hosted Inngest |
| `ADMIN_EMAIL` | Report list, budget alerts |
| `SCRAPE_MONTHLY_BUDGET_USD` | Paid scrape budget, default 50 |

In production, local billing and local domains cannot turn on. A missing key hides that feature and logs an error at startup. A no-key preview can still return sample search results.

## Deploy on Vercel

1. Create a Vercel project from this repo. Set `APP_DOMAIN` to the app host and `PAGES_DOMAIN` to the pages host.
2. Add a wildcard domain `*.PAGES_DOMAIN` on the project so `handle.PAGES_DOMAIN` reaches the app. Point the pages domain DNS at Vercel. Keep the app and pages on separate hosts so page cookies stay apart from account cookies.
3. Set `DATABASE_URL`, `BETTER_AUTH_SECRET`, `APP_URL`, and the keys for the features you want.
4. In Stripe, create monthly and yearly prices, set the price IDs, and add a webhook to `https://APP_DOMAIN/api/stripe/webhook` for `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, and `invoice.payment_failed`. Set `STRIPE_WEBHOOK_SECRET` to that endpoint secret.
5. Create an Inngest app for this deployment and set the Inngest keys. The app serves Inngest at `/api/inngest`. Schedules refresh due sources, check domains, expire the Pro grace period, and delete unclaimed drafts.
6. For custom domains, create a Vercel token and set `VERCEL_TOKEN` and `VERCEL_PROJECT_ID`.
7. Deploy. Published pages are served from the pages host. Direct `/sites/*` requests on the app host return 404.
