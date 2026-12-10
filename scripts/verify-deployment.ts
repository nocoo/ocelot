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
  | { deployments?: unknown[] }
  | unknown[];
const latest = Array.isArray(deployments) ? deployments[0] : deployments?.deployments?.[0];
const id = deploymentVersion(latest);
assertDeploymentTag(
  cfJson("workers", "versions", "get", id, "--worker", "ocelot"),
  `v${version}-${revision}`,
);
await verifyAccessDomain();
console.info(
  `Verified Ocelot v${version}, Git ${revision}, Worker ${id}, and the Access login boundary.`,
);
