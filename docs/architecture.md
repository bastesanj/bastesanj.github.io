# Architecture

Astro generates static pages with route-specific SEO and HTML tables. React is limited to the quiz and interactive calculators and comparison. Native form controls and a small CSS layer use the Tailwind pipeline. Vazirmatn ships from the repository's locked dependency build and Lucide icons are bundled. GitHub Pages serves the site and the static JSON API. User inputs and calculations stay in the browser. The repository has no backend, database, analytics or advertising integration.

```text
operator pages → Python collectors → validated catalog + history
                                            ↓
                                  Astro static HTML and JSON
                                            ↓
                          React quiz → worker + pure TS planner  
                                            ↓
                               cost, purchase timeline, exports
```

## Planner

The planner (`src/lib/planner/`) takes a monthly volume, a period of 7 to 365 days, the SIM type per operator and the share of usage at 02:00–07:00 (night) and 07:00–12:00 (morning). Demand is converted to megabytes at 1,024 MB per GB and split into three daily streams: general, night and morning. A quota serves a stream only when its hours cover the whole stream window. Traffic to discounted domestic destinations is modeled through each quota's `domesticPermille`.

Each operator is planned separately. Packages the SIM can buy become offers. Two offers with the same validity can be bought together as one bundle (for example 15 GB plus 5 GB at once), unless one is a fair-use package or forbids overlap. An event simulation gives the days each bundle lasts for the demand: restricted-hour quotas are used first, and the bundle ends when any stream with demand can no longer be served. Bundles not on the Pareto front of (longer lifetime, lower price) are dropped.

A backward dynamic program over a time grid of 3 hours (6 hours above 120 days) then finds the cheapest sequence of bundles that covers the period: `V[s] = min(price + λ + V[s + lifetime])`. Non-repeatable offers are tracked exactly with a small mixed-radix state. Night-only and morning-only packs run as separate re-purchase tracks next to the main sequence, and every combination of tracks is evaluated. `λ` is the money one purchase occasion is worth:

- **ارزان‌ترین (cheapest)**: `λ ≈ 0`, the exact minimum cost.
- **پیشنهاد بسته‌سنج (recommended)**: `λ` is 5% of the cheapest monthly cost, clamped to 3,000–25,000 toman. The plan is also shaped as a routine (one bundle bought repeatedly, then the best tail) when that costs at most 1% more.
- **کم‌دردسرترین (fewest purchases)**: `λ` doubles until the plan stops getting simpler or costs more than 25% above the cheapest plan.

Only plans that differ meaningfully are shown. The cheapest plan is shown next to the recommendation only when it saves at least 2% (and 5,000 toman). Savings are reported against the obvious choice: the cheapest 30-day (7-day for short periods) package that covers the usage on its own, bought every month.

Every package is also judged on its own: the average cost per day if it were the only package you ever bought, plus `λ` per purchase. This steady rate keeps long packages from looking expensive just because they outlast the chosen period. Packages beaten in volume, hours and validity by a cheaper package of the same operator, and fitting-size packages that cost far more per month than the best one, are listed under «این بسته‌ها را برای مصرفت نخر». Packages that also carry calls, SMS or fixed-line volume are judged on data only and are never listed there.

The budget calculator bisects the monthly usage whose cheapest plan fits a monthly budget, per operator. Unused volume left after the period is reported separately from volume that expires unused inside it. Assumptions include no active balance at the start, constant prices and availability over the period, and uniform daily usage. Output is an estimate; fair-use throttling, conditional promotions and real eligibility can change the outcome.

## Installable app and offline use

`public/manifest.webmanifest` and the icons in `public/app/` let browsers install the site as an app; `node scripts/app-icons.mjs` renders the icons again from `public/icon.svg`, and `node scripts/social-image.mjs` renders `public/social.png`, the preview shown when a page is shared. Both scripts also write the GitHub images in `docs/brand/`: the organization's profile picture (`avatar.png`) and the repository's social preview (`github-social-preview.png`), which are uploaded by hand in GitHub's settings. Chrome, Edge and Samsung Internet hand over their install prompt, so the header's install button and the one on `/install/` open it directly. Elsewhere the button is a link to `/install/`, which opens the steps for the visitor's device (Safari has no prompt, so iPhone and iPad users add the site from the share sheet). The header button shows on phones and tablets, and on desktop only once the browser offers to install; inside the installed app it is hidden.

`public/sw.js` keeps the pages a visitor has opened available offline, for example when their package has just run out. It caches only what the visitor's own browser loaded, plus the planner worker, which pages that can plan hand over as soon as they open, so a quiz opened once can still compute plans offline. Nothing else is downloaded ahead of time.

- Pages and JSON come from the network first. If the request fails, or gives no answer in 6 seconds (a line without credit often leaves requests hanging), the copy from the last visit is shown and the fresh copy is stored when it arrives. Prices are therefore never older than the visitor's last visit. A page never opened shows a short offline notice.
- Files under `/_astro/` have content hashes in their names, never change, and come from the cache first.
- Each cache keeps its most recent entries (80 pages, 150 assets). Renaming a cache in `sw.js` drops the old one when the new worker activates.

The worker is registered only in production builds, so `npm run dev` never serves cached pages.
