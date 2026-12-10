# Publishing and Search Console

## GitHub Pages

Select **Settings → Pages → Build and deployment → GitHub Actions**. The organization site is served at https://gigyar.github.io/ with no base path. The Pages workflow runs after pushes to main, every six hours around minute 17 UTC, and by manual dispatch. Source checking runs on the scheduled or manual hosted mode. Each run restores the last published catalog, validates, builds the site and runs browser tests before deploying. Publishing uses the GitHub Pages artifact and OIDC permissions. Scheduled collection does not create Git commits, pushes, branches, forks or pull requests.

A separate `gigyar-catalog` artifact contains the validated data, including verification metadata and history. A source failure does not block deployment of the preserved catalog. An artifact transport failure fails the workflow to protect prior published data. The artifacts expire after 90 days. During an extended deployment interruption, recover and validate a preserved catalog locally before the expiration window. Fresh snapshots can be kept in main by a maintainer committing from their own authenticated local toolchain.

For a permitted network in Iran, use the documented CLI on that machine. A maintainer can also dispatch with `iran-self-hosted` after registering a restricted, dedicated Linux runner labeled `gigyar-iran`. The machine needs Python tooling, the GitHub CLI, and access to GitHub Actions and the public operator sources. Never run pull request jobs on this runner. The job uses read-only repository permissions and the subsequent build and Pages deployment run on GitHub-hosted runners.

## Google Search Console

1. Add the URL-prefix property `https://gigyar.github.io/` in [Google Search Console](https://search.google.com/search-console).
2. Download Google's HTML ownership verification file and put it in `public/` with the filename unchanged. Publish it on Pages and follow the [official verification instructions](https://support.google.com/webmasters/answer/9008080).
3. Submit `https://gigyar.github.io/sitemap-index.xml` in the Sitemaps report.
4. Inspect the homepage and a few operator and guide URLs. Check indexing, canonical URLs and Core Web Vitals after Google has measured real visits.
