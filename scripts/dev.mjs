import { spawn, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";

const LOCAL_DB_ID = "00000000-0000-4000-8000-000000000002";
const test = process.argv.includes("--test");
const seedOnly = process.argv.includes("--seed-only");
const mode = test ? "test" : "local";
const persist = test ? ".cloudflare/e2e" : ".cloudflare/state";
const webPort = test ? "27049" : "7049";
const environment = {
  ...process.env,
  CI: "1",
  OCELOT_PERSIST_STATE: persist,
  OCELOT_WEB_PORT: webPort,
};

if (test) rmSync(persist, { recursive: true, force: true });

for (const args of [
  ["d1", "migrations", "apply", LOCAL_DB_ID, "--local", "--mode", mode, "--persist-to", persist],
  [
    "d1",
    "migrations",
    "apply",
    LOCAL_DB_ID,
    "--local",
    "--mode",
    mode,
    "--persist-to",
    persist,
    "--dir",
    "fixtures",
    "--pattern",
    "fixtures/seed.sql",
    "--table",
    "d1_seed_migrations",
  ],
]) {
  const result = spawnSync("bun", ["x", "cf", ...args], {
    stdio: ["ignore", "inherit", "inherit"],
    env: environment,
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (seedOnly) process.exit(0);

const child = spawn(
  "bun",
  [
    "x",
    "cf",
    "dev",
    "--mode",
    mode,
    "--",
    "--host",
    "127.0.0.1",
    "--port",
    webPort,
    "--strictPort",
  ],
  { stdio: "inherit", env: environment },
);
if (!test) console.info("Local reader: https://ocelot.dev.hexly.ai/");

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  child.kill("SIGTERM");
  process.exitCode = code;
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
child.on("error", (error) => {
  console.error(error.message);
  stop(1);
});
child.on("exit", (code) => stop(code ?? 0));
