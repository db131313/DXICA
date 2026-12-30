# Decisions

- This prompt replaces the earlier personal-page product. Auth, ownership checks, Stripe webhook idempotency, SSRF guards, rate limits, the signed draft cookie and PGlite stay. The interface, sample data, Vercel hosting and Inngest jobs are gone.
- Pages live at `APP_DOMAIN/name`. Subdomains are not used. `src/proxy.ts` maps a custom domain to that page and blocks app routes on that host.
- Local data uses PGlite in `./.data/pg`. On Netlify the app uses Netlify Database. Images use Netlify Blobs when that runtime is present, and files in `./.data/uploads` otherwise.
- Jobs run from a local interval outside production. On Netlify, the scheduled function lists due pages and starts a background function for each page. `/api/jobs` requires `x-dxica-job`.
- Anonymous drafts use the existing signed HttpOnly cookie. Unclaimed drafts older than 7 days are deleted. Publishing claims the draft onto the new account.
- Keyword searches use Serper when `SERPER_API_KEY` is present and the monthly budget allows it. Google images stay first in Google's order, then news, videos and web are spread between them. Wikimedia, Wikipedia, Openverse, GDELT, Mastodon and GitHub stay out of those keyword searches.
- When Serper is missing, out of credits, or failing, keyword searches use the free sources and keep a result only when every meaningful word appears in its title, author, description or link. Mastodon keyword search does not fall back to the first-word hashtag timeline. GitHub is not used for keyword searches. The status line says when Google search is off.
- Commas between plain words stay one search. A comma splits only when a part is an @handle or a link.
- Keyword image searches ask Serper for 100 results, prefer Google's large-image filter when the returned sizes confirm it, and rank by Google order plus real pixel size. Images under 800px on the long side are dropped unless fewer than 20 cards would remain. Full-size originals are measured and stored as WebP copies at 640, 1280 and 2048px, quality 85, without enlarging. Cards use srcset and never swap back to a smaller copy. The search cache key includes this image version so older low-resolution results are not reused.
- Search results appear in two steps. Google originals whose reported long side is at least 800px show at once. News, video, web and smaller results wait until their picture has been checked, so Google's small previews never show first. When a search runs out of time, the cards that are ready stay and the search finishes normally.
- 3D cards are drawn larger in a few fixed steps, never multiplied by the screen density, because the browser already does that. Cards keep their layout size: they are not shrunk to match a picture's pixels.
- Own domains go through `DomainProvider`. Netlify replaces the whole alias list, so reads and writes run under a process lock. The alias list stops at 45 and emails `ADMIN_EMAIL`. Locally, DNS checks are simulated.
- Without Stripe keys, Upgrade switches the plan locally. That path throws in production. Only a verified Stripe webhook changes the plan in production, and a repeated event id does nothing.
- Google sign-in stays available when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. Email and password remain the required account path.
- The style panel opens on the right. On a narrow screen it sits at the bottom, matching the reference layout.
- A user-typed website is fetched with `robots.txt`, public DNS checks, and size and time limits. Public APIs are called from the server with the same address checks.
- Search results are saved as each source answers, then reordered so sources mix. A refresh updates found fields and leaves styles, edits, order and hidden cards alone. An empty or failed refresh removes nothing.
