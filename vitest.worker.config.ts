import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      config: "./cloudflare.config.ts",
      miniflare: {
        bindings: {
          ACCESS_TEAM_DOMAIN: "https://local.invalid",
          ACCESS_AUD: "local",
          OWNER_EMAIL: "reader@ocelot.local",
          GITHUB_TOKEN_EXPIRES_AT: "",
          GITHUB_TOKEN: "synthetic-local-credential",
          TEST_MIGRATIONS: await readD1Migrations("./migrations"),
        },
      },
    })),
  ],
  test: {
    allowOnly: false,
    passWithNoTests: false,
    name: "worker",
    include: ["tests/worker/**/*.test.ts"],
    setupFiles: ["tests/worker/setup.ts"],
    fileParallelism: false,
    testTimeout: 15_000,
  },
});
