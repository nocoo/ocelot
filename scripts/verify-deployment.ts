import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

import { version } from "../package.json";
import { assertDeploymentTag, deploymentVersion, verifyAccessDomain } from "./release-model.ts";

process.chdir(resolve(import.meta.dirname, ".."));
const revision =
  process.argv[2] ?? execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
if (!/^[a-f0-9]{40}$/u.test(revision)) throw new Error("Expected a full Git revision.");
function cfJson(...args: string[]): unknown {
  return JSON.parse(execFileSync("bun", ["x", "cf", "-q", ...args], { encoding: "utf8" }));
}
const deployments = cfJson("workers", "deployments", "list", "--worker", "ocelot") as
  { deployments?: unknown[] } | unknown[];
const latest = Array.isArray(deployments) ? deployments[0] : deployments?.deployments?.[0];
const id = deploymentVersion(latest);
assertDeploymentTag(
  cfJson("workers", "versions", "get", id, "--worker", "ocelot"),
  `v${version}-${revision}`,
);
await verifyAccessDomain();
const live = await fetch("https://ocelot.hexly.ai/api/live", {
  redirect: "manual",
  signal: AbortSignal.timeout(10_000),
});
if (
  live.status !== 200 ||
  live.headers.get("content-type")?.toLowerCase() !== "application/json; charset=utf-8" ||
  live.headers.get("cache-control") !== "no-store" ||
  live.headers.get("x-robots-tag") !== "noindex" ||
  live.headers.get("x-content-type-options") !== "nosniff"
) {
  throw new Error("Production /api/live must return uncached HTTP 200 with required headers.");
}
const liveBody = (await live.json()) as {
  status?: string;
  version?: string;
  checks?: { db?: string; cache?: string };
};
if (
  liveBody.status !== "ok" ||
  liveBody.version !== version ||
  liveBody.checks?.db !== "ok" ||
  liveBody.checks?.cache !== "ok"
) {
  throw new Error("Production /api/live body does not match expected healthy contract.");
}
console.info(
  `Verified Ocelot v${version}, Git ${revision}, Worker ${id}, /api/live health, and the Access login boundary.`,
);
