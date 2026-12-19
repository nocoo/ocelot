import { afterEach, describe, expect, it, vi } from "bun:test";

import type {
  AuthorProfile,
  DocumentContent,
  RecentPage,
  Session,
  Snapshot,
} from "../../src/models/contracts";
import { ApiClient, ApiError } from "../../src/services/api";
import type { BrowserServices } from "../../src/services/browser";
import { ReaderViewModel } from "../../src/viewmodels/reader";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const hash = (char: string) => char.repeat(40);
function snapshot(id = 101, tree = "a", commit = "c"): Snapshot {
  return {
    repository: {
      id,
      owner: "demo",
      name: `garden-${id}`,
      branch: "main",
      private: true,
    },
    treeSha: hash(tree),
    commitSha: hash(commit),
    files: ["README.md", "Second.md", "Third.md", "image.png", "unsafe.svg"].map((path) => ({
      path,
      sha: hash("b"),
      size: 30,
    })),
  };
}
function document(
  path = "README.md",
  tree = "a",
  content = `# ${path}\n\nA paragraph.`,
): DocumentContent {
  return { path, treeSha: hash(tree), content };
}

function setup(local = true) {
  const api = new ApiClient();
  const current = snapshot();
  const session: Session = {
    email: "reader@example.test",
    local,
    connection: { status: "healthy", expiresAt: null, retryAt: 0 },
  };
  vi.spyOn(api, "session").mockImplementation(async () => structuredClone(session));
  vi.spyOn(api, "profile").mockResolvedValue({ name: null, avatar: null });
  vi.spyOn(api, "recent").mockImplementation(async (_id, commit) => ({
    commitSha: commit,
    items: [],
    next: null,
  }));
  vi.spyOn(api, "repositories").mockResolvedValue([current.repository, snapshot(102).repository]);
  vi.spyOn(api, "sync").mockImplementation(async (id) => snapshot(id));
  vi.spyOn(api, "document").mockImplementation(async (_id, tree, path) => ({
    ...document(path),
    treeSha: tree,
  }));
  vi.spyOn(api, "checkConnection").mockResolvedValue(session.connection);
  vi.spyOn(api, "add").mockResolvedValue(snapshot(103));
  vi.spyOn(api, "remove").mockResolvedValue({ removed: true });
  vi.spyOn(api, "local").mockImplementation(async (scenario) => ({
    scenario: scenario ?? "healthy",
    requests: {},
    repositories: ["demo/garden"],
  }));
  const browser: BrowserServices = {
    route: vi.fn(() => ({ repository: 101, path: "README.md", anchor: "" })),
    navigate: vi.fn(),
    visible: vi.fn(() => true),
    listen: vi.fn(() => vi.fn()),
    readScale: vi.fn(() => 1),
    writeScale: vi.fn(),
    readFullWidth: vi.fn(() => false),
    writeFullWidth: vi.fn(),
  };
  const model = new ReaderViewModel(api, browser);
  return { api, model, browser, current, session };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("recent updates state", () => {
  it("returns home through History without duplicating the canonical entry", async () => {
    const { model, browser } = setup();
    await model.start();
    await model.selectRepository(102, "Second.md");
    vi.mocked(browser.navigate).mockClear();
    vi.mocked(browser.route).mockReturnValue({ repository: null, path: null, anchor: "" });
    await model.goHome();
    expect(browser.navigate).toHaveBeenNthCalledWith(1, "/", false);
    expect(browser.navigate).toHaveBeenLastCalledWith("/?repo=101&note=README.md", true);
    expect(browser.navigate).toHaveBeenCalledTimes(2);
    expect(model.getSnapshot().snapshot?.repository.id).toBe(101);
    expect(model.getSnapshot().reading?.path).toBe("README.md");
  });

  it("keeps the empty homepage reachable without a registered repository", async () => {
    const { api, model, browser } = setup();
    vi.mocked(api.repositories).mockResolvedValue([]);
    await model.start();
    await model.goHome();
    expect(browser.navigate).toHaveBeenCalledExactlyOnceWith("/", false);
    expect(api.sync).not.toHaveBeenCalled();
  });

  const note = { path: "Second.md", updatedAt: "2026-09-12T00:00:00.000Z" };
  it("loads the homepage list independently, hides incomplete ranking and shares it with the dialog", async () => {
    const { api, model } = setup();
    const lastPage = deferred<RecentPage>();
    vi.mocked(api.recent)
      .mockResolvedValueOnce({ commitSha: hash("c"), items: [note], next: 100 })
      .mockReturnValueOnce(lastPage.promise);
    expect(model.isHome()).toBe(false);
    await model.loadRecent();
    expect(api.recent).not.toHaveBeenCalled();
    await model.start();
    expect(model.isHome()).toBe(true);
    expect(model.getSnapshot().reading?.path).toBe("README.md");
    expect(model.getSnapshot().recent).toEqual({ items: [], loading: true, error: null });
    model.openDialog("recent");
    await model.loadRecent();
    expect(api.recent).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.recent).mock.calls.map((call) => call.slice(0, 3))).toEqual([
      [101, hash("c"), 0],
      [101, hash("c"), 100],
    ]);
    await model.selectNote("Second.md");
    expect(model.getSnapshot().dialog).toBeNull();
    lastPage.resolve({ commitSha: hash("c"), items: [note], next: null });
    await api.recentNotes(101, hash("c"));
    expect(model.getSnapshot().recent).toEqual({ items: [note], loading: false, error: null });
    await model.loadRecent();
    expect(api.recent).toHaveBeenCalledTimes(2);
    expect(model.isHome()).toBe(false);
  });
  it("keeps a previous repository's preload isolated, reuses it on return and cancels on unmount", async () => {
    const { api, model } = setup();
    const stale = deferred<RecentPage>();
    vi.mocked(api.recent).mockReturnValueOnce(stale.promise);
    await model.start();
    const signal = vi.mocked(api.recent).mock.calls[0][3];
    await model.selectRepository(102);
    expect(signal?.aborted).toBe(false);
    stale.resolve({ commitSha: hash("c"), items: [note], next: null });
    await api.recentNotes(101, hash("c"));
    expect(model.getSnapshot().recent?.items).toEqual([]);
    await model.selectRepository(101);
    expect(model.getSnapshot().recent).toEqual({ items: [note], loading: false, error: null });
    expect(api.recent).toHaveBeenCalledTimes(2);
    const next = setup();
    const pending = deferred<RecentPage>();
    vi.mocked(next.api.recent).mockReturnValueOnce(pending.promise);
    const stop = next.model.mount();
    await vi.waitFor(() => expect(next.api.recent).toHaveBeenCalledOnce());
    stop();
    expect(vi.mocked(next.api.recent).mock.calls[0][3]?.aborted).toBe(true);
    pending.reject(new Error("Disconnected after unmount"));
    await pending.promise.catch(() => {});
    expect(next.model.getSnapshot().recent).toBeNull();
    await next.model.start();
    await next.api.recentNotes(101, hash("c"));
    expect(next.model.getSnapshot().recent).toEqual({ items: [], loading: false, error: null });
    expect(next.api.recent).toHaveBeenCalledTimes(2);
  });
  it.each(["Second.md", "image.png", null])(
    "preloads outside the homepage (%s) and reuses the list through unchanged checks and dialogs",
    async (path) => {
      const { api, model, browser, current } = setup();
      vi.mocked(browser.route).mockReturnValue({ repository: 101, path, anchor: "" });
      if (!path) vi.mocked(api.sync).mockResolvedValue({ ...current, files: [] });
      await model.start();
      expect(model.isHome()).toBe(false);
      expect(model.getSnapshot().reading?.path ?? null).toBe(path);
      expect(model.getSnapshot().recent).toEqual({ items: [], loading: false, error: null });
      await model.check(true);
      model.openDialog("recent");
      model.openDialog(null);
      model.openDialog("recent");
      await model.loadRecent();
      expect(api.recent).toHaveBeenCalledOnce();
    },
  );
  it.each([true, false])(
    "preloads a pending version without changing the current list and reuses it on apply (ready: %s)",
    async (ready) => {
      const { api, model } = setup();
      vi.mocked(api.recent).mockResolvedValueOnce({
        commitSha: hash("c"),
        items: [note],
        next: null,
      });
      await model.start();
      const next = snapshot(101, "d", "e");
      const updated = { ...note, path: "Third.md" };
      const warming = deferred<RecentPage>();
      vi.mocked(api.sync).mockResolvedValue(next);
      vi.mocked(api.recent).mockReturnValueOnce(warming.promise);
      await model.check(true);
      expect(model.getSnapshot().pending).toEqual(next);
      model.openDialog("recent");
      expect(model.getSnapshot().recent?.items).toEqual([note]);
      model.openDialog(null);
      await model.check(true);
      expect(api.recent).toHaveBeenCalledTimes(2);
      if (ready) {
        warming.resolve({ commitSha: next.commitSha, items: [updated], next: null });
        await api.recentNotes(101, next.commitSha);
      }
      expect(model.getSnapshot().recent?.items).toEqual([note]);
      const observed: boolean[] = [];
      const unsubscribe = model.subscribe(() => {
        if (model.getSnapshot().snapshot?.commitSha === next.commitSha)
          observed.push(model.getSnapshot().recent?.loading ?? true);
      });
      await model.applyUpdate();
      if (ready) expect(observed.every((loading) => !loading)).toBe(true);
      else {
        expect(model.getSnapshot().recent).toEqual({ items: [], loading: true, error: null });
        warming.resolve({ commitSha: next.commitSha, items: [updated], next: null });
        await api.recentNotes(101, next.commitSha);
      }
      unsubscribe();
      expect(model.getSnapshot().recent).toEqual({ items: [updated], loading: false, error: null });
      expect(api.recent).toHaveBeenCalledTimes(2);
    },
  );
  it("keeps failed preparation out of the current article and retries when applying the new version", async () => {
    const { api, model } = setup();
    await model.start();
    const next = snapshot(101, "d", "e");
    vi.mocked(api.sync).mockResolvedValue(next);
    vi.mocked(api.recent).mockRejectedValueOnce(new ApiError("github_offline", "合成预加载失败"));
    await model.check(true);
    expect(api.recent).toHaveBeenCalledTimes(2);
    expect(model.getSnapshot().error).toBeNull();
    expect(model.getSnapshot().recent).toEqual({ items: [], loading: false, error: null });
    expect(api.cachedRecent(101, next.commitSha)).toBeUndefined();
    await model.applyUpdate();
    expect(api.recent).toHaveBeenCalledTimes(3);
    expect(model.getSnapshot().recent).toEqual({ items: [], loading: false, error: null });
  });
  it("clears only the removed repository's prepared lists", async () => {
    const { api, model } = setup();
    await model.start();
    await model.selectRepository(102);
    expect(api.cachedRecent(101, hash("c"))).toEqual([]);
    await model.removeRepository(101);
    expect(api.cachedRecent(101, hash("c"))).toBeUndefined();
    expect(api.cachedRecent(102, hash("c"))).toEqual([]);
    model.openDialog("recent");
    expect(model.getSnapshot().recent).toEqual({ items: [], loading: false, error: null });
    expect(api.recent).toHaveBeenCalledTimes(2);
  });
  it("retries list errors without replacing the article or reporting them as document failures", async () => {
    const { api, model } = setup();
    vi.mocked(api.recent)
      .mockRejectedValueOnce(new Error("upstream internals"))
      .mockRejectedValueOnce(new ApiError("github_offline", "请稍后重试"));
    await model.start();
    expect(model.getSnapshot().recent?.error).toBe("暂时无法载入最近更新，请重试。");
    expect(model.getSnapshot().error).toBeNull();
    await model.loadRecent();
    expect(model.getSnapshot().recent?.error).toBe("请稍后重试");
    await model.loadRecent();
    expect(model.getSnapshot().recent).toEqual({ items: [], loading: false, error: null });
    expect(model.getSnapshot().reading?.path).toBe("README.md");
  });
  it.each([
    { commitSha: hash("d"), next: null },
    { commitSha: hash("c"), next: 0 },
    { commitSha: hash("c"), next: 1.5 },
    { commitSha: hash("c"), next: 20_100 },
  ])("rejects mismatched or nonadvancing list responses: %j", async (page) => {
    const { api, model } = setup();
    vi.mocked(api.recent).mockResolvedValueOnce({ ...page, items: [note] });
    await model.start();
    expect(model.getSnapshot().recent).toMatchObject({
      items: [],
      loading: false,
      error: "最近更新列表暂时不可用，请重试。",
    });
  });
  it("refreshes dates on a new commit with the same tree without reloading the article", async () => {
    const { api, model } = setup();
    await model.start();
    const next = snapshot();
    next.commitSha = hash("d");
    vi.mocked(api.sync).mockResolvedValue(next);
    await model.check(true);
    expect(model.getSnapshot().snapshot?.commitSha).toBe(hash("d"));
    expect(model.getSnapshot().pending).toBeNull();
    expect(api.document).toHaveBeenCalledOnce();
    expect(api.recent).toHaveBeenLastCalledWith(101, hash("d"), 0, expect.any(AbortSignal));
    expect(api.sync).toHaveBeenLastCalledWith(101, true, hash("a"), hash("c"));
  });
});

describe("reading state and navigation", () => {
  it("loads the Access profile independently of reading and keeps local identity synthetic", async () => {
    const { api, model } = setup(false);
    const profile = deferred<AuthorProfile>();
    vi.mocked(api.profile).mockReturnValue(profile.promise);
    expect(model.identity().name).toBe("我的私人阅读室");
    await model.start();
    expect(model.getSnapshot().reading?.path).toBe("README.md");
    expect(model.identity()).toMatchObject({
      name: "reader@example.test",
      initial: "R",
      local: false,
    });
    await model.selectNote("Second.md");
    profile.resolve({ name: "读者 Reader", avatar: "/api/avatar" });
    await profile.promise;
    expect(model.identity()).toMatchObject({
      name: "读者 Reader",
      avatar: "/api/avatar",
      initial: "读",
    });
    expect(model.getSnapshot().reading?.path).toBe("Second.md");
    const local = setup();
    await local.model.start();
    expect(local.api.profile).not.toHaveBeenCalled();
    expect(local.model.identity()).toMatchObject({
      name: "我的私人阅读室",
      avatar: undefined,
      local: true,
    });
  });
  it("keeps the email fallback on profile failure and ignores cancelled profile requests", async () => {
    const { api, model } = setup(false);
    vi.mocked(api.profile).mockRejectedValueOnce(new Error("Profile service unavailable"));
    await model.start();
    expect(model.getSnapshot().error).toBeNull();
    expect(model.identity()).toMatchObject({ name: "reader@example.test", avatar: undefined });
    const stale = deferred<AuthorProfile>();
    vi.mocked(api.profile).mockReturnValueOnce(stale.promise);
    await model.start();
    const signal = vi.mocked(api.profile).mock.lastCall?.[0];
    await model.start();
    expect(signal?.aborted).toBe(true);
    stale.resolve({ name: "Stale identity", avatar: "/api/avatar" });
    await stale.promise;
    expect(model.identity().name).toBe("reader@example.test");
    vi.useFakeTimers();
    const pending = deferred<AuthorProfile>();
    vi.mocked(api.profile).mockReturnValueOnce(pending.promise);
    const unmount = model.mount();
    await vi.waitFor(() => expect(api.profile).toHaveBeenCalledTimes(4));
    unmount();
    expect(vi.mocked(api.profile).mock.lastCall?.[0]?.aborted).toBe(true);
    pending.resolve({ name: "Unmounted", avatar: null });
    await pending.promise;
    expect(model.identity().name).toBe("reader@example.test");
  });
  it("opens a deep-linked repository and exposes stable external-store snapshots", async () => {
    const { api, model, browser } = setup();
    const changed = vi.fn();
    const unsubscribe = model.subscribe(changed);
    expect(model.getSnapshot().booting).toBe(true);
    await model.start();
    expect(model.getSnapshot()).toMatchObject({
      booting: false,
      loading: false,
      reading: { path: "README.md", parsed: { title: "README.md" } },
    });
    expect(api.sync).toHaveBeenCalledWith(101);
    expect(browser.navigate).toHaveBeenLastCalledWith("/?repo=101&note=README.md", true);
    expect(changed).toHaveBeenCalled();
    unsubscribe();
    changed.mockClear();
    model.setQuery("Second");
    expect(changed).not.toHaveBeenCalled();
    expect(model.searchResults().map((file) => file.path)).toEqual(["Second.md"]);
    model.openDialog("search");
    expect(model.getSnapshot().query).toBe("");
    model.openDialog(null);
    model.dismissError();
    expect(model.getSnapshot().dialog).toBeNull();
  });
  it("handles an empty account without making source requests", async () => {
    const { api, model } = setup();
    vi.mocked(api.repositories).mockResolvedValue([]);
    await model.selectNote("README.md");
    await model.applyUpdate();
    expect(model.githubDocumentUrl()).toBeNull();
    await model.check();
    expect(model.searchResults()).toEqual([]);
    await model.start();
    expect(api.sync).not.toHaveBeenCalled();
    expect(model.getSnapshot().booting).toBe(false);
  });
  it("reveals only existing directories without replacing the reading or making requests", async () => {
    const { api, model, browser, current } = setup();
    model.revealDirectory("");
    expect(model.getSnapshot().directoryFocus).toBeNull();
    current.files.push({ path: "Folder/子目录/100%.md", sha: hash("d"), size: 30 });
    vi.mocked(api.sync).mockImplementation(async (id) => (id === 101 ? current : snapshot(id)));
    await model.start();
    vi.mocked(api.document).mockClear();
    vi.mocked(api.sync).mockClear();
    vi.mocked(browser.navigate).mockClear();
    const before = model.getSnapshot();
    model.revealDirectory("Folder");
    expect(model.getSnapshot().directoryFocus).toEqual({ path: "Folder" });
    const first = model.getSnapshot().directoryFocus;
    model.revealDirectory("Folder");
    expect(model.getSnapshot().directoryFocus).not.toBe(first);
    for (const path of ["Fold", "Missing", "Folder/", "README.md", "Folder/子目录/100%.md"])
      model.revealDirectory(path);
    expect(model.getSnapshot().directoryFocus).toEqual({ path: "Folder" });
    model.revealDirectory("Folder/子目录");
    expect(model.getSnapshot().directoryFocus).toEqual({ path: "Folder/子目录" });
    model.revealDirectory("");
    expect(model.getSnapshot().directoryFocus).toEqual({ path: "" });
    expect(model.getSnapshot().reading).toBe(before.reading);
    expect(model.getSnapshot().navigation).toBe(before.navigation);
    expect(api.document).not.toHaveBeenCalled();
    expect(api.sync).not.toHaveBeenCalled();
    expect(browser.navigate).not.toHaveBeenCalled();
    await model.selectNote("README.md");
    expect(model.getSnapshot().directoryFocus).toBeNull();
    model.revealDirectory("Folder");
    await model.selectNote("Folder/子目录/100%.md");
    expect(model.getSnapshot().directoryFocus).toBeNull();
    model.revealDirectory("Folder");
    await model.selectRepository(102);
    expect(model.getSnapshot().directoryFocus).toBeNull();
  });
  it("keeps bootstrap errors actionable and ignores superseded starts", async () => {
    const { api, model } = setup();
    vi.mocked(api.session).mockRejectedValueOnce(new ApiError("access_required", "Sign in"));
    await model.start();
    expect(model.getSnapshot().error?.code).toBe("access_required");
    const delayed = deferred<Session>();
    vi.mocked(api.session).mockReturnValueOnce(delayed.promise);
    const older = model.start();
    await model.start();
    delayed.resolve({
      email: "old",
      local: false,
      connection: { status: "invalid", expiresAt: null, retryAt: 0 },
    });
    await older;
    expect(model.getSnapshot().session?.email).toBe("reader@example.test");
    const rejected = deferred<Session>();
    vi.mocked(api.session).mockReturnValueOnce(rejected.promise);
    const failing = model.start();
    await model.start();
    rejected.reject(new Error("old error"));
    await failing;
    expect(model.getSnapshot().error).toBeNull();
  });
  it("preserves the old article until the next one is ready and ignores late responses", async () => {
    const { api, model } = setup();
    await model.start();
    const second = deferred<DocumentContent>();
    const third = deferred<DocumentContent>();
    vi.mocked(api.document).mockReturnValueOnce(second.promise).mockReturnValueOnce(third.promise);
    const openingSecond = model.selectNote("Second.md");
    expect(model.getSnapshot()).toMatchObject({
      loading: true,
      pendingPath: "Second.md",
      reading: { path: "README.md" },
    });
    const signal = vi.mocked(api.document).mock.calls.at(-1)?.[3];
    const openingThird = model.selectNote("Third.md");
    expect(signal?.aborted).toBe(true);
    third.resolve(document("Third.md"));
    await openingThird;
    second.resolve(document("Second.md"));
    await openingSecond;
    expect(model.getSnapshot().reading?.path).toBe("Third.md");
    expect(model.getSnapshot().loading).toBe(false);
  });
  it("navigates anchors without fetching again, including browser history", async () => {
    const { api, model, browser } = setup();
    await model.start();
    vi.mocked(api.document).mockClear();
    await model.selectNote("README.md", "note-part");
    expect(api.document).not.toHaveBeenCalled();
    expect(model.getSnapshot().navigation.anchor).toBe("note-part");
    expect(browser.navigate).toHaveBeenLastCalledWith("/?repo=101&note=README.md#note-part", false);
    await model.selectNote("README.md");
    expect(model.getSnapshot().navigation.preserve).toBe(true);
    vi.mocked(browser.route).mockReturnValue({ repository: 101, path: "Second.md", anchor: "" });
    await model.followLocation();
    expect(browser.navigate).toHaveBeenLastCalledWith("/?repo=101&note=Second.md", true);
    vi.mocked(browser.route).mockReturnValue({ repository: 102, path: null, anchor: "" });
    await model.followLocation();
    expect(model.getSnapshot().snapshot?.repository.id).toBe(102);
  });
  it("falls back for missing deep links and shows empty repositories", async () => {
    const { model, api, browser } = setup();
    vi.mocked(browser.route).mockReturnValue({ repository: 999, path: "Deleted.md", anchor: "" });
    await model.start();
    expect(model.getSnapshot().reading?.path).toBe("README.md");
    vi.mocked(api.sync).mockResolvedValueOnce({ ...snapshot(103), files: [] });
    await model.selectRepository(103);
    expect(model.getSnapshot()).toMatchObject({ reading: null, pending: null, loading: false });
    expect(model.githubDocumentUrl()).toBeNull();
  });
  it("rejects unsupported or absent files without replacing the current article", async () => {
    const { model, api } = setup();
    await model.start();
    await model.selectNote("missing.md");
    expect(model.getSnapshot().error?.code).toBe("file_missing");
    await model.selectNote("unsafe.svg");
    expect(model.getSnapshot().error?.code).toBe("file_unsupported");
    expect(model.getSnapshot().reading?.path).toBe("README.md");
    vi.mocked(api.document).mockClear();
    await model.selectNote("image.png");
    expect(api.document).not.toHaveBeenCalled();
    expect(model.getSnapshot().reading).toMatchObject({
      assetType: "image/png",
      assetUrl: expect.stringContaining("/asset?"),
    });
    expect(model.githubDocumentUrl()).toBeNull();
  });
  it("handles aborted or failed requests and unavailable status refreshes", async () => {
    const { model, api } = setup();
    await model.start();
    vi.mocked(api.document).mockRejectedValueOnce(new DOMException("cancelled", "AbortError"));
    await model.selectNote("Second.md");
    expect(model.getSnapshot().error).toBeNull();
    vi.mocked(api.document).mockRejectedValueOnce(new Error("internal details"));
    vi.mocked(api.session).mockRejectedValueOnce(new Error("offline"));
    await model.selectNote("Third.md");
    expect(model.getSnapshot().error?.message).not.toContain("internal details");
    vi.mocked(api.sync).mockRejectedValueOnce(new ApiError("github_permission", "No access"));
    await model.selectRepository(102);
    expect(model.getSnapshot().reading?.path).toBe("README.md");
    const late = deferred<Snapshot>();
    vi.mocked(api.sync).mockReturnValueOnce(late.promise);
    const old = model.selectRepository(102);
    await model.selectRepository(101);
    late.resolve(snapshot(102));
    await old;
    expect(model.getSnapshot().snapshot?.repository.id).toBe(101);
    const fail = deferred<Snapshot>();
    vi.mocked(api.sync).mockReturnValueOnce(fail.promise);
    const oldFailure = model.selectRepository(102);
    await model.selectRepository(101);
    fail.reject(new Error("stale"));
    await oldFailure;
    expect(model.getSnapshot().error).toBeNull();
  });
  it("previews note embeds from the pinned version without recursively loading them", async () => {
    const { model, api } = setup();
    vi.mocked(api.document).mockResolvedValueOnce(
      document("README.md", "a", "# Garden\n\n![[Second]]\n![[README]]\n![[image.png]]\n"),
    );
    await model.start();
    expect(model.getSnapshot().reading?.embeds.Second).toMatchObject({
      loading: false,
      unavailable: false,
      title: "Second.md",
    });
    expect(model.getSnapshot().reading?.embeds.README.title).toBe("Garden");
    expect(api.document).toHaveBeenCalledTimes(2);
    expect(vi.mocked(api.document).mock.calls[1][1]).toBe(hash("a"));
  });
  it("keeps failed embed previews local and discards stale embed completion", async () => {
    const { model, api } = setup();
    vi.mocked(api.document)
      .mockResolvedValueOnce(document("README.md", "a", "# Garden\n\n![[Second]]"))
      .mockRejectedValueOnce(new ApiError("github_invalid", "Rotate"));
    await model.start();
    expect(model.getSnapshot().reading?.embeds.Second.unavailable).toBe(true);
    const late = deferred<DocumentContent>();
    vi.mocked(api.document)
      .mockResolvedValueOnce(document("Second.md", "a", "# Second\n![[Third]]"))
      .mockReturnValueOnce(late.promise);
    const reading = model.selectNote("Second.md");
    await vi.waitFor(() => expect(model.getSnapshot().reading?.embeds.Third.loading).toBe(true));
    await model.selectNote("README.md");
    late.resolve(document("Third.md"));
    await reading;
    expect(model.getSnapshot().reading?.path).toBe("README.md");
  });
});

describe("version handoff and connection recovery", () => {
  it("retains the directory and article when the server returns only unchanged metadata", async () => {
    const { model, api } = setup();
    await model.start();
    const before = model.getSnapshot();
    const repository = { ...snapshot().repository, name: "garden-refreshed" };
    vi.mocked(api.sync).mockResolvedValueOnce({ unchanged: true, repository });
    await model.check(true);
    expect(api.sync).toHaveBeenLastCalledWith(
      101,
      true,
      before.snapshot?.treeSha,
      before.snapshot?.commitSha,
    );
    expect(model.getSnapshot().snapshot?.files).toBe(before.snapshot?.files);
    expect(model.getSnapshot().reading).toBe(before.reading);
    expect(model.getSnapshot().snapshot?.repository.name).toBe("garden-refreshed");
    expect(model.getSnapshot()).toMatchObject({
      pending: null,
      checking: false,
      notice: "已经是最新版本",
    });
  });
  it("does not let an old check clear the new repository's active check", async () => {
    const { model, api } = setup();
    await model.start();
    const old = deferred<Snapshot>();
    const current = deferred<Snapshot>();
    vi.mocked(api.sync).mockReturnValueOnce(old.promise);
    const checkingOld = model.check();
    await model.selectRepository(102);
    vi.mocked(api.sync).mockReturnValueOnce(current.promise);
    const checkingCurrent = model.check();
    old.resolve(snapshot(101, "d"));
    await checkingOld;
    expect(model.getSnapshot().checking).toBe(true);
    expect(model.getSnapshot().pending).toBeNull();
    current.resolve(snapshot(102, "e"));
    await checkingCurrent;
    expect(model.getSnapshot().checking).toBe(false);
    expect(model.getSnapshot().pending?.repository.id).toBe(102);
  });
  it("announces updates, applies them explicitly and preserves reading position", async () => {
    const { model, api } = setup();
    await model.start();
    const next = snapshot(101, "d");
    next.commitSha = hash("e");
    next.files[0].sha = hash("e");
    next.files.push({ path: "New.md", sha: hash("f"), size: 20 });
    vi.mocked(api.sync).mockResolvedValue(next);
    await model.check(true);
    expect(model.getSnapshot().pending?.treeSha).toBe(hash("d"));
    expect(model.getSnapshot().reading?.treeSha).toBe(hash("a"));
    expect(model.githubDocumentUrl()).toBe(
      `https://github.com/demo/garden-101/blob/${hash("c")}/README.md`,
    );
    await model.applyUpdate();
    expect(model.getSnapshot().pending).toBeNull();
    expect(model.getSnapshot().reading?.treeSha).toBe(hash("d"));
    expect(model.githubDocumentUrl()).toBe(
      `https://github.com/demo/garden-101/blob/${hash("e")}/README.md`,
    );
    expect(model.getSnapshot().navigation.preserve).toBe(true);
    expect(model.getSnapshot().changes).toEqual({ "README.md": "modified", "New.md": "added" });
    await model.check(true);
    expect(model.getSnapshot().notice).toBe("已经是最新版本");
    await model.check();
    expect(model.getSnapshot().notice).toBe("已经是最新版本");
  });
  it("handles a deleted current note and an entirely empty new snapshot", async () => {
    const { model, api } = setup();
    await model.start();
    await model.selectNote("Second.md");
    vi.mocked(api.sync).mockResolvedValueOnce({
      ...snapshot(101, "d"),
      files: snapshot().files.filter((file) => file.path !== "Second.md"),
    });
    await model.check();
    await model.applyUpdate();
    expect(model.getSnapshot().reading?.path).toBe("README.md");
    expect(model.getSnapshot().navigation.preserve).toBe(false);
    vi.mocked(api.sync).mockResolvedValueOnce({ ...snapshot(101, "e"), files: [] });
    await model.check();
    await model.applyUpdate();
    expect(model.getSnapshot()).toMatchObject({ reading: null, pending: null });
  });
  it("coalesces checks and ignores results that belong to a previous navigation", async () => {
    const { model, api } = setup();
    await model.start();
    vi.mocked(api.sync).mockClear();
    const late = deferred<Snapshot>();
    vi.mocked(api.sync).mockReturnValueOnce(late.promise);
    const check = model.check(true);
    await model.check();
    expect(api.sync).toHaveBeenCalledOnce();
    await model.selectNote("Second.md");
    late.resolve(snapshot(101, "d"));
    await check;
    expect(model.getSnapshot().pending).toBeNull();
    expect(model.getSnapshot().checking).toBe(false);
    const rejected = deferred<Snapshot>();
    vi.mocked(api.sync).mockReturnValueOnce(rejected.promise);
    const old = model.check();
    await model.selectNote("Third.md");
    rejected.reject(new ApiError("github_offline", "old"));
    await old;
    expect(model.getSnapshot().error).toBeNull();
  });
  it("respects Retry-After across both periodic and manual requests", async () => {
    vi.useFakeTimers();
    const { model, api, session } = setup();
    await model.start();
    session.connection = { ...session.connection, status: "limited", retryAt: Date.now() + 30_000 };
    vi.mocked(api.sync).mockRejectedValueOnce(
      new ApiError("github_limited", "Wait", session.connection.retryAt),
    );
    await model.check();
    const count = vi.mocked(api.sync).mock.calls.length;
    await model.check(true);
    await model.recheckConnection();
    expect(api.sync).toHaveBeenCalledTimes(count);
    expect(api.checkConnection).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_001);
    session.connection.retryAt = 0;
    await model.recheckConnection();
    expect(api.checkConnection).toHaveBeenCalledOnce();
  });
  it("rechecks a rotated credential once and preserves the article on failure", async () => {
    const { model, api, session } = setup();
    await model.start();
    const check = deferred<Session["connection"]>();
    vi.mocked(api.checkConnection).mockReturnValueOnce(check.promise);
    const checking = model.recheckConnection();
    await model.recheckConnection();
    expect(api.checkConnection).toHaveBeenCalledOnce();
    check.resolve(session.connection);
    await checking;
    expect(model.getSnapshot().checkingConnection).toBe(false);
    session.connection.status = "invalid";
    vi.mocked(api.checkConnection).mockRejectedValueOnce(new ApiError("github_invalid", "Rotate"));
    await model.recheckConnection();
    expect(model.getSnapshot().session?.connection.status).toBe("invalid");
    expect(model.getSnapshot().reading?.path).toBe("README.md");
  });
});

describe("repository and reading preferences", () => {
  it("uses the saved width and switches raw content without fetching or storing a note", async () => {
    const { api, model, browser } = setup();
    expect(model.getSnapshot().fullWidth).toBe(false);
    model.setRaw(true);
    expect(model.getSnapshot().raw).toBe(false);
    await model.start();
    const original = model.getSnapshot().reading;
    const requests = vi.mocked(api.document).mock.calls.length;
    model.setFullWidth(true);
    expect(browser.writeFullWidth).toHaveBeenCalledWith(true);
    expect(model.getSnapshot().fullWidth).toBe(true);
    vi.mocked(browser.readFullWidth).mockReturnValue(true);
    expect(new ReaderViewModel(api, browser).getSnapshot().fullWidth).toBe(true);
    model.setOutlineOpen(true);
    expect(model.getSnapshot().outlineOpen).toBe(true);
    model.openImage("/api/asset", "Synthetic landscape");
    model.setRaw(true);
    expect(model.getSnapshot()).toMatchObject({ raw: true, outlineOpen: false, lightbox: null });
    model.setOutlineOpen(true);
    model.openImage("/api/asset", "Synthetic landscape");
    expect(model.getSnapshot()).toMatchObject({ outlineOpen: false, lightbox: null });
    expect(model.getSnapshot().reading).toBe(original);
    model.setRaw(false);
    model.setOutlineOpen(false);
    expect(model.getSnapshot().raw).toBe(false);
    expect(api.document).toHaveBeenCalledTimes(requests);
    model.setRaw(true);
    await model.selectNote("Second.md");
    expect(model.getSnapshot()).toMatchObject({ raw: false, fullWidth: true });
    model.setRaw(true);
    await model.selectNote("Second.md", "note-anchor");
    expect(model.getSnapshot().raw).toBe(false);
    await model.selectNote("image.png");
    model.setRaw(true);
    expect(model.getSnapshot().raw).toBe(false);
    model.setFullWidth(false);
    expect(browser.writeFullWidth).toHaveBeenLastCalledWith(false);
  });

  it("forwards chapter and top intents without changing the document or fetching content", async () => {
    const { api, model } = setup();
    model.jumpToHeading("note-unknown");
    vi.mocked(api.document).mockResolvedValueOnce(
      document("README.md", "a", "# A note\n\n## 中文 section\n\nText.\n"),
    );
    await model.start();
    const before = model.getSnapshot();
    model.jumpToHeading("note-unknown");
    expect(model.getSnapshot().navigation).toBe(before.navigation);
    model.setRaw(true);
    model.jumpToHeading("note-中文-section");
    expect(model.getSnapshot()).toMatchObject({
      raw: false,
      outlineOpen: false,
      navigation: { anchor: "note-中文-section", preserve: false, smooth: true },
    });
    const version = model.getSnapshot().navigation.version;
    model.scrollToTop();
    expect(model.getSnapshot().navigation).toEqual({
      version: version + 1,
      anchor: "",
      preserve: false,
      smooth: true,
    });
    expect(model.getSnapshot().reading).toBe(before.reading);
    expect(api.document).toHaveBeenCalledOnce();
  });

  it("resets lightbox zoom and failures between images and closes it on navigation or dialogs", async () => {
    const { model } = setup();
    model.openImage("/api/asset", "Image");
    model.toggleImageZoom();
    model.imageFailed();
    expect(model.getSnapshot().lightbox).toBeNull();
    await model.start();
    model.openImage("/api/asset", "Image");
    model.toggleImageZoom();
    model.imageFailed();
    expect(model.getSnapshot().lightbox).toEqual({
      src: "/api/asset",
      alt: "Image",
      zoomed: true,
      failed: true,
    });
    model.toggleImageZoom();
    expect(model.getSnapshot().lightbox?.zoomed).toBe(false);
    model.closeImage();
    expect(model.getSnapshot().lightbox).toBeNull();
    model.openImage("/api/another-asset", "Another image");
    expect(model.getSnapshot().lightbox).toMatchObject({ zoomed: false, failed: false });
    model.openDialog("preferences");
    expect(model.getSnapshot().lightbox).toBeNull();
    model.openImage("/api/asset", "Image");
    await model.selectNote("Second.md");
    expect(model.getSnapshot().lightbox).toBeNull();
  });

  it("registers a late addition without replacing a more recent navigation", async () => {
    const { model, api, browser } = setup();
    await model.start();
    const added = deferred<Snapshot>();
    vi.mocked(api.add).mockReturnValueOnce(added.promise);
    const adding = model.addRepository("demo/third");
    await model.selectNote("Second.md");
    vi.mocked(api.repositories).mockResolvedValue([
      snapshot().repository,
      snapshot(103).repository,
    ]);
    added.resolve(snapshot(103));
    await adding;
    expect(model.getSnapshot().reading?.path).toBe("Second.md");
    expect(model.getSnapshot().repositories.map((repo) => repo.id)).toContain(103);
    expect(model.getSnapshot().adding).toBe(false);
    expect(browser.navigate).toHaveBeenLastCalledWith("/?repo=101&note=Second.md", false);
  });
  it("allows an in-flight note to finish when a repository addition fails", async () => {
    const { model, api } = setup();
    await model.start();
    const note = deferred<DocumentContent>();
    vi.mocked(api.document).mockReturnValueOnce(note.promise);
    const opening = model.selectNote("Second.md");
    const signal = vi.mocked(api.document).mock.calls.at(-1)?.[3];
    vi.mocked(api.add).mockRejectedValueOnce(new ApiError("repository_url", "Invalid"));
    await model.addRepository("bad");
    expect(signal?.aborted).toBe(false);
    note.resolve(document("Second.md"));
    await opening;
    expect(model.getSnapshot()).toMatchObject({ loading: false, reading: { path: "Second.md" } });
  });
  it("adds repositories, protects against duplicate submits and handles empty vaults", async () => {
    const { model, api } = setup();
    await model.start();
    model.setRepositoryInput("demo/new");
    const result = deferred<Snapshot>();
    vi.mocked(api.add).mockReturnValueOnce(result.promise);
    const adding = model.addRepository();
    await model.addRepository();
    expect(api.add).toHaveBeenCalledOnce();
    result.resolve(snapshot(103));
    await adding;
    expect(model.getSnapshot()).toMatchObject({
      adding: false,
      repositoryInput: "",
      snapshot: { repository: { id: 103 } },
    });
    vi.mocked(api.add).mockResolvedValueOnce({ ...snapshot(104), files: [] });
    await model.addRepository("demo/empty");
    expect(model.getSnapshot().reading).toBeNull();
    vi.mocked(api.add).mockRejectedValueOnce(new ApiError("repository_url", "Invalid URL"));
    await model.addRepository("bad");
    expect(model.getSnapshot().error?.code).toBe("repository_url");
  });
  it("removes only local registrations and moves to a remaining repository", async () => {
    const { model, api, browser } = setup();
    await model.start();
    vi.mocked(api.remove).mockRejectedValueOnce(new ApiError("network", "Offline"));
    await model.removeRepository(101);
    expect(model.getSnapshot().repositories).toHaveLength(2);
    const result = deferred<{ removed: boolean }>();
    vi.mocked(api.remove).mockReturnValueOnce(result.promise);
    const removing = model.removeRepository(101);
    await model.removeRepository(101);
    result.resolve({ removed: true });
    await removing;
    expect(api.remove).toHaveBeenCalledTimes(2);
    expect(model.getSnapshot().snapshot?.repository.id).toBe(102);
    await model.removeRepository(102);
    expect(model.getSnapshot().reading).toBeNull();
    expect(browser.navigate).toHaveBeenLastCalledWith("/", true);
  });
  it("can remove an inactive repository without disrupting the current reading", async () => {
    const { model } = setup();
    await model.start();
    await model.removeRepository(102);
    expect(model.getSnapshot().reading?.path).toBe("README.md");
  });
  it("bounds type size without storing note content", async () => {
    const { model, browser } = setup();
    await model.start();
    model.setFontScale(99);
    expect(model.getSnapshot().fontScale).toBe(1.3);
    model.setFontScale(-3);
    expect(model.getSnapshot().fontScale).toBe(0.9);
    model.setFontScale(Number.NaN);
    expect(model.getSnapshot().fontScale).toBe(0.9);
    model.setFontScale(1.15);
    expect(browser.writeScale).toHaveBeenLastCalledWith(1.15);
  });
  it("opens the selected Markdown on GitHub with literal Unicode and reserved path characters", async () => {
    const { model, api, current } = setup();
    const path = "专题/100% #问答?.md";
    current.files.push({ path, sha: hash("d"), size: 30 });
    vi.mocked(api.sync).mockResolvedValueOnce(current);
    await model.start();
    await model.selectNote(path);
    const url = `https://github.com/demo/garden-101/blob/${hash("c")}/%E4%B8%93%E9%A2%98/100%25%20%23%E9%97%AE%E7%AD%94%3F.md`;
    expect(model.githubDocumentUrl()).toBe(url);
    model.setRaw(true);
    expect(model.githubDocumentUrl()).toBe(url);
    await model.selectRepository(102);
    expect(model.githubDocumentUrl()).toBe(
      `https://github.com/demo/garden-102/blob/${hash("c")}/README.md`,
    );
  });
  it("keeps scenario controls local and supports controlled failure paths", async () => {
    const { model, api } = setup();
    await model.start();
    model.openDialog("local");
    await vi.waitFor(() => expect(model.getSnapshot().local?.scenario).toBe("healthy"));
    await model.setScenario("expiring");
    expect(api.local).toHaveBeenLastCalledWith("expiring");
    expect(api.checkConnection).toHaveBeenCalledOnce();
    vi.mocked(api.local).mockRejectedValueOnce(new ApiError("local", "Unavailable"));
    await model.setScenario("offline");
    expect(model.getSnapshot().error?.code).toBe("local");
    vi.mocked(api.local).mockRejectedValueOnce(new ApiError("local", "Unavailable"));
    model.openDialog("local");
    await vi.waitFor(() => expect(model.getSnapshot().error?.code).toBe("local"));
    const remote = setup(false);
    await remote.model.start();
    remote.model.openDialog("local");
    await remote.model.setScenario("healthy");
    expect(remote.api.local).not.toHaveBeenCalled();
  });
  it("checks only while visible and releases listeners and timers on unmount", async () => {
    vi.useFakeTimers();
    const { model, api, browser } = setup();
    const stop = model.mount();
    await vi.advanceTimersByTimeAsync(0);
    const count = vi.mocked(api.sync).mock.calls.length;
    vi.mocked(browser.visible).mockReturnValue(false);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.sync).toHaveBeenCalledTimes(count);
    vi.mocked(browser.visible).mockReturnValue(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.sync).toHaveBeenCalledTimes(count + 1);
    const callbacks = vi.mocked(browser.listen).mock.calls[0];
    callbacks[2]();
    expect(model.getSnapshot().dialog).toBe("search");
    callbacks[1]();
    await vi.advanceTimersByTimeAsync(0);
    vi.mocked(browser.route).mockReturnValue({ repository: 101, path: "Second.md", anchor: "" });
    callbacks[0]();
    await vi.advanceTimersByTimeAsync(0);
    expect(model.getSnapshot().reading?.path).toBe("Second.md");
    stop();
    const stopped = vi.mocked(api.sync).mock.calls.length;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(api.sync).toHaveBeenCalledTimes(stopped);
    expect(vi.mocked(browser.listen).mock.results[0].value).toHaveBeenCalledOnce();
  });
});
