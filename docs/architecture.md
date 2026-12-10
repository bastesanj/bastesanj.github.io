# Architecture

Astro generates static pages with route-specific SEO and HTML tables. React is limited to the quiz and interactive calculators and comparison. Native form controls and a small CSS layer use the Tailwind pipeline. Vazirmatn ships from the repository's locked dependency build and Lucide icons are bundled. GitHub Pages serves the site and the static JSON API. User inputs and calculations stay in the browser. The repository has no backend, database, analytics or advertising integration.

```text
operator pages → Python collectors → validated catalog + history
                                            ↓
                                  Astro static HTML and JSON
                                            ↓
                          React quiz → worker + pure TS optimizer
                                            ↓
                               cost, purchase timeline, exports
```

## Optimizer

The optimizer takes an assumed monthly volume and an interval up to 365 days. It converts demand into megabytes at 1,024 MB per GB, scales by days / 30 and splits demand into Tehran-time intervals at the configured access-window boundaries. Within a selected time window, demand is uniform. The scheduled profile allocates a user-specified amount to 02:00–07:00. Morning is 06:00–12:00, evening 12:00–24:00, and the nighttime profile is 02:00–07:00. Half-price eligible domestic traffic is represented as a separate traffic stream.

The bounded dynamic search tracks time, unmet traffic, active quota buckets, activation and expiry, repeat limits and accumulated cost and purchases. At a deficit it branches on eligible purchases, and at scheduled-use opportunities it also considers adding a restricted bundle before unrestricted stock runs out. It advances each state through consumption events until the next decision. Usage goes to eligible restricted allocations first, then follows catalog priority and earliest expiry. A fixed beam retains low-cost and low-purchase paths. The search may miss a globally optimal schedule, particularly on long or heavy profiles. Plans record the number of purchase transitions considered and whether pruning occurred.

Public packages can only be bought for supported SIMs. Operator mixing is opt-in for already available lines. An operator-neutral run compares separate single-operator plans. Personal offers require local confirmation and default to one purchase with unknown overlap and reservation. Documented reservation can be flagged as an option, while the core schedule activates each package when needed. Keep track of whether the operator will auto-renew before switching plans. Reduced-speed traffic beyond a fair-use cap receives no coverage credit in the current model. An indefinite throttled package can prevent assuming normal-speed traffic on the same eligible line until expiry.

The most economical and fewest-purchases plans must have a real cost/convenience trade-off. A third plan appears only when it saves purchases over the cheapest plan and costs less than the fewest-purchases plan. The comparison starts with the cheapest feasible single ordinary public purchase for the entire modeled need and period, if one exists. Otherwise, the baseline is the cheapest feasible repeat of one ordinary public SKU. A higher-cost plan or a missing comparable baseline yields no savings claim.

Assumptions include a new plan without an active package balance, constant catalog prices and purchase availability across the period, and sequential activation at the planned time. Model output is an estimate, and hour-level consumption, purchase channel, price changes, signal quality, conditional promotions, and real offer eligibility can change the outcome. The budget calculator searches amount intervals under the same model and returns a feasible estimate. Flexible duration evaluates a fixed 90-day horizon so costs remain comparable.
