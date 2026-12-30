# Decisions

- This prompt replaces the earlier personal-page product. Auth, ownership checks, Stripe webhook idempotency, SSRF guards, rate limits, the signed draft cookie and PGlite stay. The interface, sample data, Vercel hosting and Inngest jobs are gone.
- Pages live at `APP_DOMAIN/name`. Subdomains are not used. `src/proxy.ts` maps a custom domain to that page and blocks app routes on that host.
- Local data uses PGlite in `./.data/pg`. On Netlify the app uses Netlify Database. Images use Netlify Blobs when that runtime is present, and files in `./.data/uploads` otherwise.
- Jobs run from a local interval outside production. On Netlify, the scheduled function lists due pages and starts a background function for each page. `/api/jobs` requires `x-dxica-job`.
- Anonymous drafts use the existing signed HttpOnly cookie. Unclaimed drafts older than 7 days are deleted. Publishing claims the draft onto the new account.
- With no keys, Wikimedia Commons search and GDELT were rate-limited on 30 December 2026. Wikipedia page images are used as another keyless public source so "ocean" and "Lisbon food" can still fill with real pictures. Mastodon status search returned no public results without a token, so a keyword search falls back to the public hashtag timeline for the first word. Failed sources are skipped and logged. Nothing is invented.
- Social thumbnails are copied to storage as WebP when the fetch succeeds. If the copy fails, the original image URL stays.
- Own domains go through `DomainProvider`. Netlify replaces the whole alias list, so reads and writes run under a process lock. The alias list stops at 45 and emails `ADMIN_EMAIL`. Locally, DNS checks are simulated.
- Without Stripe keys, Upgrade switches the plan locally. That path throws in production. Only a verified Stripe webhook changes the plan in production, and a repeated event id does nothing.
- Google sign-in stays available when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. Email and password remain the required account path.
- The style panel opens on the right. On a narrow screen it sits at the bottom, matching the reference layout.
- A user-typed website is fetched with `robots.txt`, public DNS checks, and size and time limits. Public APIs are called from the server with the same address checks.
- Search results are saved as each source answers, then reordered so sources mix. A refresh updates found fields and leaves styles, edits, order and hidden cards alone. An empty or failed refresh removes nothing.
