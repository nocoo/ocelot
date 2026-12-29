import { describe, expect, it, vi } from "bun:test";

import { version } from "../../package.json";
import { publicLive } from "../../worker/app";
import type { Bindings } from "../../worker/github";

function expectLiveHeaders(response: Response): void {
  expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
  expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
}

describe("publicLive", () => {
  it("returns 200 ok with checks and required headers without logging on 200", async () => {
    const first = vi.fn().mockResolvedValue({ ok: 1 });
    const prepare = vi.fn(() => ({ first }));
    const env = {
      DB: { prepare },
      CACHE: {},
    } as unknown as Pick<Bindings, "DB" | "CACHE">;
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await publicLive(env);
      expect(response.status).toBe(200);
      expectLiveHeaders(response);
      expect(prepare).toHaveBeenCalledWith("SELECT 1 AS ok");
      const text = await response.text();
      expect(text.length).toBeLessThanOrEqual(4096);
      expect(JSON.parse(text)).toEqual({
        status: "ok",
        version,
        checks: { db: "ok", cache: "ok" },
      });
      expect(logSpy).not.toHaveBeenCalled();
      expect(infoSpy).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      logSpy.mockRestore();
      infoSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it("returns 503 down when DB or CACHE binding is missing", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const noDb = await publicLive({ CACHE: {} } as unknown as Pick<Bindings, "DB" | "CACHE">);
      expect(noDb.status).toBe(503);
      expectLiveHeaders(noDb);
      expect(await noDb.json()).toEqual({
        status: "down",
        version,
        checks: { db: "error", cache: "ok" },
      });

      const noCache = await publicLive({
        DB: { prepare: vi.fn(() => ({ first: vi.fn().mockResolvedValue({ ok: 1 }) })) },
      } as unknown as Pick<Bindings, "DB" | "CACHE">);
      expect(noCache.status).toBe(503);
      expectLiveHeaders(noCache);
      expect(await noCache.json()).toEqual({
        status: "down",
        version,
        checks: { db: "ok", cache: "error" },
      });
      expect(errorSpy).toHaveBeenCalledWith("live_check_missing_binding", "DB");
      expect(errorSpy).toHaveBeenCalledWith("live_check_missing_binding", "CACHE");
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("returns sanitized 503 down on DB error, unexpected row, or deadline timeout", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const failed = await publicLive({
        DB: {
          prepare: vi.fn(() => ({
            first: vi.fn().mockRejectedValue(new Error("secret internal d1 error")),
          })),
        },
        CACHE: {},
      } as unknown as Pick<Bindings, "DB" | "CACHE">);
      expect(failed.status).toBe(503);
      expectLiveHeaders(failed);
      const text = await failed.text();
      expect(text).not.toContain("secret internal d1 error");
      expect(JSON.parse(text)).toEqual({
        status: "down",
        version,
        checks: { db: "error", cache: "ok" },
      });

      const badRow = await publicLive({
        DB: { prepare: vi.fn(() => ({ first: vi.fn().mockResolvedValue({ ok: 0 }) })) },
        CACHE: {},
      } as unknown as Pick<Bindings, "DB" | "CACHE">);
      expect(badRow.status).toBe(503);

      const never = new Promise<never>(() => {});
      const timedOut = await publicLive(
        {
          DB: { prepare: vi.fn(() => ({ first: vi.fn(() => never) })) },
          CACHE: {},
        } as unknown as Pick<Bindings, "DB" | "CACHE">,
        15,
      );
      expect(timedOut.status).toBe(503);
      expectLiveHeaders(timedOut);
      expect(await timedOut.json()).toEqual({
        status: "down",
        version,
        checks: { db: "error", cache: "ok" },
      });
      expect(errorSpy).toHaveBeenCalledWith("live_check_db_failed", "live_timeout");
    } finally {
      errorSpy.mockRestore();
    }
  });
});
