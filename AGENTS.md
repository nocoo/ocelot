# Ocelot

Single-user read-only GitHub Obsidian vault reader on Cloudflare Workers behind Access.
Docs: [README](README.md) · [Contract](docs/01-product-contract.md) · [Deploy](docs/06-running-and-deployment.md) · [Nav](docs/07-basalt-navigation.md) · [Retrospective](Retrospective.md)

## Commands & Pitfalls

- `bun run dev` uses synthetic repos (`wrangler.local.jsonc`, `mock/`, `fixtures/`), no PAT/CF account.
- `bun run types` reads tracked-empty `.dev.vars.example` (never deployed); never hand-edit `worker/worker-configuration.d.ts` (CI 0 diff).
- `bun run test:e2e` needs Chromium (`OCELOT_E2E_SKIP_BUILD=1` reuses `B1`); release preview: `bun run release -- --dry-run`.

## Invariants

- Vaults stay read-only (prefs/cache never authorize writes); public repo uses synthetic fixtures—no creds/private data.
- Verify Access JWT + `OWNER_EMAIL` on all asset/API/avatar/cache reads except `GET /api/live`; separate Access from GitHub PATs.
- Disable `workers.dev`/previews; prod (`worker/index.ts`, `wrangler.jsonc`) never imports `worker/local.ts`, `mock/`, test controls.
- `GITHUB_TOKEN` (+ `GITHUB_TOKEN_EXPIRES_AT`) in Worker Secrets only—never vars/`VITE_*`/storage/assets/logs; missing PAT fails closed.
- Profile lookup sends email SHA-256 decoupled from reading; proxy allowed raster avatar origin only (bounded size + CSP).
- Treat Markdown, HTML, SVG, URLs, paths, diagrams as untrusted; block executable content, validate paths.
- Pin `@nocoo/basalt`, TS, `@pierre/trees`; MVVM (Views render only; auth before cache); sidebar logo 24px left (never center).
- Root `package.json` owns version (`vX.Y.Z` UI, `X.Y.Z` `/api/live`); never move tags; live checks != private-vault UAT.

## Quality Exceptions

Follows `system1-quality` ([quality-slots.yml](.github/workflows/quality-slots.yml)); `main` deploys via `pipeline.yml` (`B1`).

- `L3 Integration`: `N/A` in CI (API gate `planned`); docs: `manual`; E2E `_test_marker` & pre-push L3/G2: `planned`.
- `L1` >=80% on `src/**` + `scripts/release-model.ts` (no `src/views/**`, `src/main.tsx`, `mock/**`); Views via Playwright/axe.

## Resources & Isolation

- **Dev** (`ocelot.dev.hexly.ai`, `7049/37049/38049`, `.wrangler/state`): synthetic only; preserve dev server & Caddy.
- **E2E** (`127.0.0.1`, `27049/17049/18049`, `.wrangler/e2e`): single run only (no parallel); `_test_marker` `planned`.
- **Prod** (`ocelot.hexly.ai`, Access `nocoo`, `wrangler.jsonc`): read-only unless authorized; no remote `-test`.
