import { bindings, defineConfig, triggers } from "cf/config";

export const PRODUCTION_ACCOUNT_ID = "d51a8fde361e4be31db17d8c56737c1f";
export const PRODUCTION_OWNER_EMAIL = "architie@gmail.com";

export default defineConfig((ctx) => {
  if (ctx.mode === "local" || ctx.mode === "test") {
    return {
      worker: {
        name: "ocelot-local",
        compatibilityDate: "2026-09-11",
        compatibilityFlags: ["nodejs_compat"],
        entrypoint: "worker/local.ts",
        assets: {
          notFoundHandling: "single-page-application",
          runWorkerFirst: ["/api/*"],
        },
        env: {
          ACCESS_TEAM_DOMAIN: bindings.text("https://local.invalid"),
          ACCESS_AUD: bindings.text("local"),
          OWNER_EMAIL: bindings.text("reader@ocelot.local"),
          GITHUB_TOKEN_EXPIRES_AT: bindings.text(""),
          GITHUB_TOKEN: bindings.text("synthetic-local-credential"),
          DB: bindings.d1({
            name: "ocelot-local",
            id: "00000000-0000-4000-8000-000000000002",
          }),
          CACHE: bindings.r2({
            name: "ocelot-local-cache",
          }),
          ASSETS: bindings.assets(),
        },
      },
    };
  }

  return {
    accountId: PRODUCTION_ACCOUNT_ID,
    worker: {
      name: "ocelot",
      compatibilityDate: "2026-09-11",
      compatibilityFlags: ["nodejs_compat"],
      entrypoint: "worker/index.ts",
      workersDev: false,
      previewUrls: false,
      observability: {
        enabled: true,
        headSamplingRate: 0.1,
      },
      assets: {
        notFoundHandling: "single-page-application",
        runWorkerFirst: true,
      },
      domains: ["ocelot.hexly.ai"],
      triggers: [
        triggers.scheduled({
          schedule: "17 3 * * *",
        }),
      ],
      env: {
        ACCESS_TEAM_DOMAIN: bindings.text("https://nocoo.cloudflareaccess.com"),
        ACCESS_AUD: bindings.text(
          "9ae6de1c823b3d81d5332533d40024ddee04eb692b9e33b068c4071c64154798",
        ),
        OWNER_EMAIL: bindings.text(PRODUCTION_OWNER_EMAIL),
        GITHUB_TOKEN_EXPIRES_AT: bindings.text(""),
        GITHUB_TOKEN: bindings.secret(),
        DB: bindings.d1({
          name: "ocelot",
        }),
        CACHE: bindings.r2({
          name: "ocelot-private-cache",
        }),
        ASSETS: bindings.assets(),
      },
    },
  };
});
