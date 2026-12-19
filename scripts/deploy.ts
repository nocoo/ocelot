import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { version } from "../package.json";

process.chdir(resolve(import.meta.dirname, ".."));
const workerConfig = JSON.parse(
  readFileSync(".cloudflare/output/v1/workers/default/worker.config.json", "utf8"),
) as { env?: { OWNER_EMAIL?: { value?: string } } };
const ownerEmail = workerConfig.env?.OWNER_EMAIL?.value ?? "";
if (!ownerEmail.includes("@"))
  throw new Error("Configure the single Access OWNER_EMAIL before deploying.");

const configSource = readFileSync("cloudflare.config.ts", "utf8");
const accountMatch =
  configSource.match(/accountId:\s*"([^"]+)"/u) ??
  configSource.match(/PRODUCTION_ACCOUNT_ID\s*=\s*"([^"]+)"/u);
if (
  process.env.CLOUDFLARE_ACCOUNT_ID &&
  accountMatch &&
  process.env.CLOUDFLARE_ACCOUNT_ID !== accountMatch[1]
)
  throw new Error("CLOUDFLARE_ACCOUNT_ID must match cloudflare.config.ts.");

const revision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
function cfJson(...args: string[]): unknown {
  return JSON.parse(execFileSync("bun", ["x", "cf", "-q", ...args], { encoding: "utf8" }));
}
function cf(...args: string[]) {
  execFileSync("bun", ["x", "cf", ...args], { stdio: "inherit" });
}
const databases = cfJson("d1", "list") as { name: string; uuid: string }[];
let database = databases.find((entry) => entry.name === "ocelot");
if (!database) {
  database = cfJson("d1", "create", "--name", "ocelot", "--primary-location-hint", "apac") as {
    name: string;
    uuid: string;
  };
}
// Migrate before any new code receives traffic; cf CLI requires the D1 database UUID.
cf("d1", "migrations", "apply", database.uuid);
// Allow CI upload to override dashboard-modified state (cf 1.1.0 aborts strict CI diffs on D1 name-vs-id and observability defaults).
cf(
  "deploy",
  "--prebuilt",
  "--force",
  "--tag",
  `v${version}-${revision}`,
  "--message",
  `Ocelot v${version} (${revision})`,
);
