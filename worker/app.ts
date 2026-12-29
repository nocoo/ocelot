import { version } from "../package.json";
import { type Bindings, GitHub, type Transport } from "./github";
import { HttpError, json, readJson, requireSameOrigin, securityHeaders } from "./http";
import { authorAvatar, authorProfile } from "./profile";
import { connection, VaultStore } from "./store";

const LIVE_TIMEOUT_MS = 2_000;

// Limits handler wait time against a shared deadline; does not cancel in-flight D1 queries.
async function withDeadline<T>(promise: Promise<T>, deadline: number): Promise<T> {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new Error("live_timeout");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("live_timeout")), remaining);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function isPublicLive(request: Request): boolean {
  return request.method === "GET" && new URL(request.url).pathname === "/api/live";
}

function logLiveError(code: string, detail: string): void {
  // eslint-disable-next-line no-console
  console.error(code, detail);
}

export async function publicLive(
  env: Pick<Bindings, "DB" | "CACHE">,
  timeoutMs = LIVE_TIMEOUT_MS,
): Promise<Response> {
  const deadline = Date.now() + timeoutMs;
  const checks: Record<string, "ok" | "error"> = {};
  let healthy = true;

  if (!env?.DB) {
    checks.db = "error";
    healthy = false;
    logLiveError("live_check_missing_binding", "DB");
  } else {
    try {
      const row = await withDeadline(
        env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>(),
        deadline,
      );
      if (row?.ok !== 1) throw new Error("unexpected_result");
      checks.db = "ok";
    } catch (err) {
      checks.db = "error";
      healthy = false;
      logLiveError("live_check_db_failed", err instanceof Error ? err.message : String(err));
    }
  }

  if (!env?.CACHE) {
    checks.cache = "error";
    healthy = false;
    logLiveError("live_check_missing_binding", "CACHE");
  } else {
    checks.cache = "ok";
  }

  const response = securityHeaders(
    Response.json(
      { status: healthy ? "ok" : "down", version, checks },
      { status: healthy ? 200 : 503 },
    ),
  );
  response.headers.set("Content-Type", "application/json; charset=utf-8");
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex");
  return response;
}

export async function handleApi(
  request: Request,
  env: Bindings,
  email: string,
  local = false,
  transport?: Transport,
): Promise<Response> {
  requireSameOrigin(request);
  const url = new URL(request.url);
  const github = new GitHub(env, transport);
  const store = new VaultStore(env, github);
  if (url.pathname === "/api/session" && request.method === "GET")
    return json({ email, local, connection: await connection(env) });
  if (url.pathname === "/api/profile" && request.method === "GET") {
    const profile = local ? { name: null, avatar: null } : await authorProfile(email);
    return json({ name: profile.name, avatar: profile.avatar ? "/api/avatar" : null });
  }
  if (url.pathname === "/api/avatar" && request.method === "GET" && !local)
    return authorAvatar(email);
  if (url.pathname === "/api/connection/check" && request.method === "POST") {
    const response = await github.request("/user");
    await response.body?.cancel();
    await env.DB.prepare("UPDATE repositories SET authorized_at = 0").run();
    return json(await connection(env));
  }
  if (url.pathname === "/api/repositories") {
    if (request.method === "GET") return json(await store.repositories());
    if (request.method === "POST") {
      let body: { repository?: unknown };
      try {
        body = await readJson(request, 2048);
      } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(400, "input_invalid", "请输入有效的 GitHub 仓库地址。");
      }
      if (!body || typeof body.repository !== "string")
        throw new HttpError(400, "input_invalid", "请输入有效的 GitHub 仓库地址。");
      return json(await store.add(body.repository), 201);
    }
  }
  const match = url.pathname.match(
    /^\/api\/repositories\/([1-9]\d{0,15})(?:\/(snapshot|sync|document|asset|recent))?$/u,
  );
  if (match && Number.isSafeInteger(Number(match[1]))) {
    const id = Number(match[1]);
    const action = match[2];
    if (!action && request.method === "DELETE") {
      await store.remove(id);
      return json({ removed: true });
    }
    if (action === "sync" && request.method === "POST") {
      const snapshot = await store.sync(id, url.searchParams.get("force") === "1");
      return json(
        url.searchParams.get("known") === snapshot.treeSha &&
          (!url.searchParams.has("knownCommit") ||
            url.searchParams.get("knownCommit") === snapshot.commitSha)
          ? { unchanged: true, repository: snapshot.repository }
          : snapshot,
      );
    }
    if (action === "snapshot" && request.method === "GET")
      return json(await store.snapshot(id, url.searchParams.get("tree") ?? undefined));
    if (action === "recent" && request.method === "GET")
      return json(
        await store.recent(
          id,
          url.searchParams.get("commit") ?? "",
          Number(url.searchParams.get("cursor") ?? 0),
        ),
      );
    if ((action === "document" || action === "asset") && request.method === "GET")
      return store.content(
        id,
        url.searchParams.get("tree") ?? "",
        url.searchParams.get("path") ?? "",
        action === "asset",
      );
  }
  throw new HttpError(404, "route_missing", "找不到这个页面。");
}
