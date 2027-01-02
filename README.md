# DXICA

DXICA turns a search into a stylable page of real images. Each card is an image that opens the page it came from. You can restyle the page, then publish it at `APP_DOMAIN/name`. Pro adds self-updating and your own domain.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. No keys are required. Search, drafts, styling and publishing work with PGlite in `./.data/pg` and uploaded images on disk in `./.data/uploads`.

With `SERPER_API_KEY`, keyword searches use Google images, news, videos and web results only. Without that key, or when Serper is out of credits or failing, searches use public sources: Wikipedia page images, Wikimedia Commons, Openverse, GDELT, Mastodon, RSS and websites. A free result is kept only when every meaningful word of the search appears in its title, author, description or link. A source that is rate-limited or down is skipped. The page never shows invented results.

```bash
npm test
npm run sources
npm run build
```

`npm run sources` prints each source, whether it worked, how many results it returned, and any missing key.

## Keys

| Key | Where to get it | What it does |
|---|---|---|
| none | | Public image, news and profile sources |
| `SERPER_API_KEY` | https://serper.dev | Google images, news, videos and web results |
| `YOUTUBE_API_KEY` | https://console.cloud.google.com/apis/library/youtube.googleapis.com | Free. Videos of a YouTube channel by name. Without it, a channel is only linked to |
| `GITHUB_TOKEN` | https://github.com/settings/tokens | Higher GitHub rate limit |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY` | https://dashboard.stripe.com | Pro checkout and the customer portal |
| `NETLIFY_AUTH_TOKEN`, `NETLIFY_SITE_ID` | Netlify user settings and site configuration | Add a customer's domain as a site alias |
| `RESEND_API_KEY`, `EMAIL_FROM` | https://resend.com/api-keys | Password reset, reports and alerts |
| `ADMIN_EMAIL` | Your address | Receives reports and can open `/admin/reports` |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 32` | Signs sessions |
| `JOB_SECRET` | A long random string | Protects `/api/jobs` |

Instagram, TikTok, X, Facebook, Threads and Pinterest do not allow automated reading, so their accounts become a card that links to the profile, and the server refuses to open their addresses (`src/config/networks.ts`). One post can be added by its link and plays in the network's own player.

Serper may cost at most $10 a calendar month. Every request is counted before it is sent (`src/server/spend.ts`). Once the budget is used up, the site keeps working with saved results and free sources. Change it with `SCRAPE_MONTHLY_BUDGET_USD`, or `LIMITS.monthlyBudgetUsd` in `src/config/limits.ts`.

Copy `.env.example` to `.env.local` and fill in only the keys you have. Locally, Upgrade switches the plan without Stripe. That switch cannot run when `NODE_ENV` is `production`.

## Deploy to Netlify

1. Create a Netlify site from this repo. The build command is `npm run build` and the Next.js runtime plugin is declared in `netlify.toml`.
2. Enable Netlify Database for the site. The app reads `NETLIFY_DB_URL` or `getConnectionString()`.
3. Set `APP_DOMAIN` to the site host, `APP_URL` to `https://` plus that host, `BETTER_AUTH_SECRET`, `JOB_SECRET` and `ADMIN_EMAIL`.
4. Add `SERPER_API_KEY` if you have it. Add Stripe and Resend keys for paid plans and email.
5. Point the Stripe webhook at `https://YOUR_HOST/api/stripe/webhook`.
6. For customer domains, set `NETLIFY_AUTH_TOKEN` and `NETLIFY_SITE_ID`. DXICA adds the domain as a site alias. The customer then creates the DNS records shown in settings: an apex `ALIAS` or `A` record, or a `CNAME` to the `netlify.app` host.

Scheduled function `due` runs every 15 minutes, lists pages that are due, and starts `refresh-background` for each one. Background jobs stop after 15 minutes and are safe to run twice.

## What the product does

- Search anything, including commas, a URL, or an `@handle`. Commas between plain words stay one search. No signup.
- Style the page while results are still arriving. Layout, Style and Shuffle sit in the dock.
- Publish after you create an account, pick a name, and confirm you have the right to publish the page. The page is free at `/name`.
- Free published pages stay as published. The owner can search again once a day. Pro looks for new cards every week, every two weeks or every month, as the owner chooses, and keeps styles, edits, order and deleted cards.
- `/terms`, `/privacy`, `/remove` and settings are the other screens.
