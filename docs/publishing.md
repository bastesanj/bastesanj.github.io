# Publishing and Search Console

## GitHub Pages

Select **Settings → Pages → Build and deployment → GitHub Actions**. The organization site is served at https://bastesanj.github.io/ with no base path. The Pages workflow runs after pushes to main, every six hours around minute 17 UTC, and by manual dispatch. Source checking runs on the schedule or on a manual hosted or self-hosted run. Each run restores the last published catalog, validates, builds the site and runs browser tests before deploying. Publishing uses the GitHub Pages artifact and OIDC permissions. Scheduled collection does not create Git commits, pushes, branches, forks or pull requests.

A separate `bastesanj-catalog` artifact contains the validated data, including verification metadata and history. A source failure does not block deployment of the preserved catalog. An artifact transport failure fails the workflow to protect prior published data. The artifacts expire after 90 days. During an extended deployment interruption, recover and validate a preserved catalog locally before the expiration window. Fresh snapshots can be kept in main by a maintainer committing from their own authenticated local toolchain.

The [local review and import](catalog.md) path can run from a permitted network in Iran independently of GitHub Actions. For a targeted GitHub-hosted check:

```sh
gh workflow run pages.yml --ref main -f collector=hosted -f operator=rightel
```

The `iran-self-hosted` choice requires a dedicated Linux runner already visible to the repository with the labels `self-hosted`, `linux`, and `bastesanj-iran`. It needs Python tooling, the GitHub CLI, and connectivity to GitHub Actions and the official source. Use an isolated, ephemeral runner restricted to this workflow on `main` if the organization chooses to provide one. GitHub recommends avoiding general-purpose self-hosted runners on public repositories. The job uses read-only repository permissions and the subsequent build and Pages deployment run on GitHub-hosted runners. [GitHub runner security](https://docs.github.com/en/actions/reference/security/secure-use#hardening-for-self-hosted-runners)

## Google Search Console

1. Add the URL-prefix property `https://bastesanj.github.io/` in [Google Search Console](https://search.google.com/search-console).
2. Download Google's HTML ownership verification file and put it in `public/` with the filename unchanged. Publish it on Pages and follow the [official verification instructions](https://support.google.com/webmasters/answer/9008080).
3. Submit `https://bastesanj.github.io/sitemap-index.xml` in the Sitemaps report.
4. Inspect the homepage and a few operator and guide URLs. Check indexing, canonical URLs and Core Web Vitals after Google has measured real visits.
