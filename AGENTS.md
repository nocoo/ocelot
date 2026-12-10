# Ocelot

Single-user read-only GitHub Obsidian vault reader on Cloudflare Workers behind Access.
Docs: [README](README.md) · [Contract](docs/01-product-contract.md) · [Deploy](docs/06-running-and-deployment.md) · [Nav](docs/07-basalt-navigation.md) · [Retrospective](Retrospective.md)

## Commands & Pitfalls

- `bun run dev` runs local migrations + seed (`cf d1 migrations apply 00000000-0000-4000-8000-000000000002 --local --mode local`) and `cf dev --mode local` using synthetic repos (`cloudflare.config.ts` local mode, `worker/local.ts`, `mock/`, `fixtures/`), no PAT/CF account.
- `bun run cf:typegen` (`cf workers types`) writes `.cloudflare/types/index.d.ts` (gitignored); `bun run typecheck` runs `cf workers types && tsc --noEmit`.
- `bun run build` runs `cf build` (Build Output v1 at `.cloudflare/output/v1/workers/default/`); `bun run worker:check` runs `cf deploy --prebuilt --dry-run`; prod D1 migrations use database UUID (`cf d1 migrations apply <DATABASE_UUID>`).
- `bun run test:e2e` needs Chromium (`OCELOT_E2E_SKIP_BUILD=1` reuses `B1` `.cloudflare/output`); release preview: `bun run release -- --dry-run`.

## Invariants

- Vaults stay read-only (prefs/cache never authorize writes); public repo uses synthetic fixtures—no creds/private data.
- Verify Access JWT + `OWNER_EMAIL` on all asset/API/avatar/cache reads except `GET /api/live`; separate Access from GitHub PATs.
- Disable `workers.dev`/previews; prod (`worker/index.ts`, default mode in `cloudflare.config.ts`) never imports `worker/local.ts`, `mock/`, test controls.
- `GITHUB_TOKEN` (+ `GITHUB_TOKEN_EXPIRES_AT`) in Worker Secrets only (`cf workers secrets update GITHUB_TOKEN --worker ocelot`)—never vars/`VITE_*`/storage/assets/logs; missing PAT fails closed.
- Profile lookup sends email SHA-256 decoupled from reading; proxy allowed raster avatar origin only (bounded size + CSP).
- Treat Markdown, HTML, SVG, URLs, paths, diagrams as untrusted; block executable content, validate paths.
- Pin `@nocoo/basalt`, TS, `@pierre/trees`, `cf@1.0.0`, `@cloudflare/vite-plugin@2.0.0`; MVVM (Views render only; auth before cache); sidebar logo 24px left (never center).
- Root `package.json` owns version (`vX.Y.Z` UI, `X.Y.Z` `/api/live`); never move tags; live checks != private-vault UAT.

## Quality Exceptions

Follows `system1-quality` ([quality-slots.yml](.github/workflows/quality-slots.yml)); `main` deploys via `pipeline.yml` (`B1` `.cloudflare/output`, `deploy-cli: cf`).

- `L3 Integration`: `N/A` in CI (API gate `planned`); docs: `manual`; E2E `_test_marker` & pre-push L3/G2: `planned`.
- `L1` >=80% on `src/**` + `scripts/release-model.ts` (no `src/views/**`, `src/main.tsx`, `mock/**`); Views via Playwright/axe.

## Resources & Isolation

- **Dev** (`ocelot.dev.hexly.ai`, `7049`, `.cloudflare/state`): synthetic only; preserve dev server & Caddy.
- **E2E** (`127.0.0.1`, `27049`, `.cloudflare/e2e`): single run only (no parallel); `_test_marker` `planned`.
- **Prod** (`ocelot.hexly.ai`, Access `nocoo`, `cloudflare.config.ts`): read-only unless authorized; no remote `-test`.
