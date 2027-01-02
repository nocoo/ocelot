import {
  AppHeader,
  AppHeaderMenuButton,
  HeaderAction,
  ProjectLinks,
} from "@nocoo/basalt/components/app-header";
import { AppMain, AppShell, AppSkipLink } from "@nocoo/basalt/components/app-shell";
import { Avatar, AvatarFallback, AvatarImage } from "@nocoo/basalt/components/avatar";
import { Badge } from "@nocoo/basalt/components/badge";
import { Button } from "@nocoo/basalt/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@nocoo/basalt/components/dialog";
import { Empty } from "@nocoo/basalt/components/empty";
import { PageHeader } from "@nocoo/basalt/components/page-header";
import {
  ContentIsland,
  Sidebar,
  SidebarBrand,
  SidebarDrawer,
  SidebarFooter,
  SidebarHeader,
  SidebarIconItem,
  SidebarNav,
  SidebarPartition,
  SidebarProvider,
  SidebarSearch,
  SidebarToggle,
  SidebarUser,
} from "@nocoo/basalt/components/sidebar";
import { ThemeToggle } from "@nocoo/basalt/components/theme-toggle";
import { TooltipProvider } from "@nocoo/basalt/components/tooltip";
import {
  ArrowDownToLine,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  CaseSensitive,
  Check,
  ChevronRight,
  ChevronsUpDown,
  CircleHelp,
  Clock3,
  FileCodeCorner,
  FlaskConical,
  FoldHorizontal,
  GitBranch,
  Link2,
  ListTree,
  LoaderCircle,
  LockKeyhole,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UnfoldHorizontal,
  X,
} from "@nocoo/basalt/icons";
import { ThemeProvider } from "@nocoo/basalt/providers/theme";
import {
  type ButtonHTMLAttributes,
  type CSSProperties,
  forwardRef,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { version } from "../../package.json";
import { connectionPresentation } from "../models/connection";
import { changedFiles, fileTitle, isMarkdown } from "../models/vault";
import type { ReaderState, ReaderViewModel } from "../viewmodels/reader";
import { Dialogs } from "./Dialogs";
import { Mark } from "./Mark";
import { Markdown } from "./Markdown";
import { NavigationTree } from "./NavigationTree";
import { useReaderBreadcrumbs } from "./ReaderBreadcrumbs";
import { ImageLightbox } from "./ReaderImage";
import { ReaderOutline } from "./ReaderOutline";
import { RecentNotes } from "./RecentNotes";
import { useResolvedTheme } from "./useResolvedTheme";

const OCELOT_THEME_COLORS = { light: "#f3f5f7", dark: "#12161c" } as const;

export function App({ model }: { model: ReaderViewModel }) {
  useEffect(() => model.mount(), [model]);
  return (
    <ThemeProvider storageKey="ocelot-theme">
      <TooltipProvider delayDuration={350}>
        <Reader model={model} />
      </TooltipProvider>
    </ThemeProvider>
  );
}

const ToolbarButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    title?: string;
    "aria-label": string;
  }
>(function ToolbarButton(
  { title, className = "", children, onClick, "aria-label": ariaLabel, ...props },
  ref,
) {
  return (
    <HeaderAction
      ref={ref}
      label={ariaLabel}
      tooltip={title ?? ariaLabel}
      className={className}
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        onClick?.(event);
      }}
      {...props}
    >
      {children}
    </HeaderAction>
  );
});

function VaultSidebarContent({
  state,
  model,
  drawer,
  railCollapsed,
  treeVisible,
  avatar,
  identity,
  connection,
  onNavigate,
  onExpandDesktop,
  onDismissDrawer,
}: {
  state: ReaderState;
  model: ReaderViewModel;
  drawer: boolean;
  railCollapsed: boolean;
  treeVisible: boolean;
  avatar: ReactNode;
  identity: ReturnType<ReaderViewModel["identity"]>;
  connection: ReturnType<typeof connectionPresentation>;
  onNavigate: (path: string, anchor?: string) => void;
  onExpandDesktop: () => void;
  onDismissDrawer: () => void;
}) {
  const snapshot = state.snapshot;
  const reading = state.reading;
  return (
    <>
      <SidebarHeader className="brand-header">
        <SidebarBrand
          logo={
            <a
              className="brand"
              href="/"
              title={`Ocelot v${version}`}
              onClick={(event) => {
                if (
                  event.button !== 0 ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                )
                  return;
                event.preventDefault();
                if (drawer) onDismissDrawer();
                void model.goHome();
              }}
            >
              <span className="sr-only">Ocelot 首页</span>
              <Mark />
            </a>
          }
          name="ocelot"
          version={`v${version}`}
          action={
            drawer ? (
              <SidebarToggle
                mode="dismiss"
                onDismiss={onDismissDrawer}
                dismissLabel="关闭知识库导航"
              />
            ) : (
              <SidebarToggle expandLabel="展开知识库导航" collapseLabel="收起知识库导航" />
            )
          }
        />
      </SidebarHeader>
      <div className="sidebar-expanded" hidden={railCollapsed}>
        <div className="sidebar-tools">
          <Button
            variant="secondary"
            className="repository-switch min-w-0 shrink whitespace-normal"
            onClick={() => model.openDialog("repositories")}
          >
            <span className="repo-icon">
              <BookOpen size={18} aria-hidden="true" />
            </span>
            <span className="repo-title">
              <strong>{snapshot?.repository.name ?? "我的知识库"}</strong>
              <small>
                {snapshot
                  ? `${snapshot.repository.owner} / ${snapshot.repository.branch}`
                  : "添加一座自己的数字花园"}
              </small>
            </span>
            <ChevronsUpDown size={14} aria-hidden="true" />
          </Button>
          <SidebarSearch onClick={() => model.openDialog("search")} disabled={!snapshot}>
            <span>搜索笔记</span>
          </SidebarSearch>
        </div>
        <SidebarPartition
          className="tree-caption"
          count={
            snapshot
              ? `${snapshot.files.filter((file) => isMarkdown(file.path)).length.toLocaleString()} 篇`
              : undefined
          }
        >
          知识库目录
        </SidebarPartition>
      </div>
      {railCollapsed && (
        <SidebarNav aria-label="知识库快捷导航">
          <SidebarIconItem
            aria-label="展开知识库目录"
            title="展开知识库目录"
            onClick={onExpandDesktop}
          >
            <ListTree size={19} />
          </SidebarIconItem>
          <SidebarIconItem
            aria-label="搜索笔记"
            title="搜索笔记 · ⌘K"
            disabled={!snapshot}
            onClick={() => model.openDialog("search")}
          >
            <Search size={18} />
          </SidebarIconItem>
          <SidebarIconItem
            aria-label="切换知识库"
            title="切换知识库"
            onClick={() => model.openDialog("repositories")}
          >
            <BookOpen size={18} />
          </SidebarIconItem>
        </SidebarNav>
      )}
      <SidebarNav className="navigation-area" aria-label="笔记导航" hidden={railCollapsed}>
        {snapshot ? (
          <NavigationTree
            key={snapshot.repository.id}
            snapshot={snapshot}
            selected={reading?.path}
            changes={state.changes}
            visible={treeVisible}
            reveal={state.directoryFocus}
            onSelect={onNavigate}
          />
        ) : state.booting || state.loading ? (
          <div className="tree-skeleton" aria-hidden="true">
            {[76, 90, 66, 83, 58, 72].map((width, index) => (
              <span
                key={width}
                className="shimmer"
                style={{ width: `${width}%`, marginLeft: index % 2 ? 18 : 0 }}
              />
            ))}
          </div>
        ) : (
          <Empty
            size="sm"
            icon={<BookOpen aria-hidden="true" />}
            title={
              state.error
                ? "目录暂未载入"
                : state.repositories.length
                  ? "选择一个知识库"
                  : "还没有知识库"
            }
            description={
              state.error?.message ??
              (state.repositories.length
                ? "打开已连接的知识库，继续阅读。"
                : "添加 GitHub 仓库后，目录会显示在这里。")
            }
            action={
              <Button variant="outline" size="sm" onClick={() => model.openDialog("repositories")}>
                {state.repositories.length ? "选择知识库" : "添加知识库"}
              </Button>
            }
          />
        )}
      </SidebarNav>
      <SidebarFooter className={`sidebar-bottom ${railCollapsed ? "is-collapsed" : ""}`}>
        {railCollapsed ? (
          <>
            <SidebarIconItem
              className={`connection-shortcut ${connection.tone}`}
              aria-label={`阅读连接：${connection.label}`}
              title={connection.label}
              dot={
                connection.tone === "good"
                  ? "success"
                  : connection.tone === "warning"
                    ? "warning"
                    : "neutral"
              }
              onClick={() => model.openDialog("connection")}
            >
              <Link2 size={18} />
            </SidebarIconItem>
            {avatar}
          </>
        ) : (
          <>
            <Button
              variant="ghost"
              className={`connection-button min-w-0 shrink ${connection.tone}`}
              onClick={() => model.openDialog("connection")}
            >
              <span className="status-dot" />
              <span className="connection-label">{connection.label}</span>
              <ChevronRight size={14} aria-hidden="true" />
            </Button>
            <SidebarUser
              className="space-identity"
              name={identity.name}
              subtitle={identity.subtitle}
              avatar={avatar}
              action={
                <ShieldCheck
                  size={17}
                  aria-label={identity.local ? "本地阅读空间" : "受 Cloudflare Access 保护"}
                />
              }
            />
          </>
        )}
      </SidebarFooter>
    </>
  );
}

function Reader({ model }: { model: ReaderViewModel }) {
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot);
  const { theme, resolvedTheme } = useResolvedTheme();
  const [compact, setCompact] = useState(() => window.matchMedia("(max-width: 767px)").matches);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileNavId = useId();
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);
  const drawerReturnFocusRef = useRef<HTMLElement | null>(null);
  const outlineButton = useRef<HTMLButtonElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ progress: 0, heading: "", scrolled: false });
  const connection = connectionPresentation(state.session?.connection ?? null);
  const identity = model.identity();
  const snapshot = state.snapshot;
  const reading = state.reading;
  const githubDocumentUrl = model.githubDocumentUrl();
  const updateCount = useMemo(
    () =>
      state.pending
        ? Object.keys(changedFiles(snapshot?.files ?? [], state.pending.files)).length
        : 0,
    [snapshot?.files, state.pending],
  );
  const navigate = useCallback(
    (path: string, anchor?: string) => {
      void model.selectNote(path, anchor);
    },
    [model],
  );
  const openImage = useCallback((src: string, alt: string) => model.openImage(src, alt), [model]);
  const jump = useCallback((id: string) => model.jumpToHeading(id), [model]);
  const revealDirectory = useCallback((path: string) => model.revealDirectory(path), [model]);
  const expandDesktop = useCallback(() => setCollapsed(false), []);
  const dismissDrawer = useCallback(() => setMobileOpen(false), []);
  const breadcrumbItems = useReaderBreadcrumbs({
    snapshot,
    path: reading?.path,
    compact,
    onReveal: revealDirectory,
  });

  useEffect(() => {
    const tags = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    if (!tags.length) return;
    if (theme === "system") {
      for (const tag of tags) {
        const savedMedia = tag.dataset.ocelotThemeMedia;
        if (savedMedia !== undefined) {
          if (savedMedia) tag.setAttribute("media", savedMedia);
          else tag.removeAttribute("media");
          delete tag.dataset.ocelotThemeMedia;
        }
        const media = tag.getAttribute("media");
        if (media?.includes("dark")) tag.setAttribute("content", OCELOT_THEME_COLORS.dark);
        else if (media?.includes("light")) tag.setAttribute("content", OCELOT_THEME_COLORS.light);
        else tag.setAttribute("content", OCELOT_THEME_COLORS[resolvedTheme]);
      }
    } else {
      const color = OCELOT_THEME_COLORS[resolvedTheme];
      for (const tag of tags) {
        if (tag.hasAttribute("media") && tag.dataset.ocelotThemeMedia === undefined)
          tag.dataset.ocelotThemeMedia = tag.getAttribute("media") ?? "";
        tag.removeAttribute("media");
        tag.setAttribute("content", color);
      }
    }
  }, [theme, resolvedTheme]);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => {
      setCompact(media.matches);
      if (!media.matches) setMobileOpen(false);
    };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  // Every completed navigation closes the mobile drawer, including same-note anchors.
  useEffect(() => {
    if (compact) setMobileOpen(false);
  }, [compact, state.navigation.version]);
  useEffect(() => {
    if (!state.directoryFocus) return;
    if (compact) {
      drawerReturnFocusRef.current =
        document.activeElement instanceof HTMLElement && document.activeElement !== document.body
          ? document.activeElement
          : mobileTriggerRef.current;
      setMobileOpen(true);
    } else {
      setCollapsed(false);
    }
  }, [compact, state.directoryFocus]);
  useEffect(() => {
    const container = scroller.current;
    if (!container) return;
    const behavior =
      state.navigation.smooth && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "smooth"
        : "instant";
    if (state.navigation.anchor)
      document
        .getElementById(state.navigation.anchor)
        ?.scrollIntoView({ behavior, block: "start" });
    else if (!state.navigation.preserve) {
      if (compact) window.scrollTo({ top: 0, behavior });
      else container.scrollTo({ top: 0, behavior });
    }
  }, [compact, state.navigation]);
  useEffect(() => {
    const container = scroller.current;
    if (!container) return;
    const update = () => {
      if (compact) {
        const viewportHeight = window.innerHeight;
        container.style.setProperty("--reading-height", `${viewportHeight}px`);
        const height = document.documentElement.scrollHeight - viewportHeight;
        const headings = state.raw ? [] : (reading?.parsed.headings ?? []);
        const top = 120;
        let active = headings[0]?.id ?? "";
        for (const heading of headings) {
          const element = document.getElementById(heading.id);
          if (element && element.getBoundingClientRect().top <= top) active = heading.id;
        }
        if (height > 0 && window.scrollY >= height - 2) active = headings.at(-1)?.id ?? "";
        setPosition({
          progress: height <= 0 ? 100 : Math.min(100, Math.round((window.scrollY / height) * 100)),
          heading: active,
          scrolled: window.scrollY > 0,
        });
        return;
      }
      container.style.setProperty("--reading-height", `${container.clientHeight}px`);
      const height = container.scrollHeight - container.clientHeight;
      const headings = state.raw ? [] : (reading?.parsed.headings ?? []);
      const top = container.getBoundingClientRect().top + 100;
      let active = headings[0]?.id ?? "";
      for (const heading of headings) {
        const element = document.getElementById(heading.id);
        if (element && element.getBoundingClientRect().top <= top) active = heading.id;
      }
      if (height > 0 && container.scrollTop >= height - 2) active = headings.at(-1)?.id ?? "";
      setPosition({
        progress:
          height <= 0 ? 100 : Math.min(100, Math.round((container.scrollTop / height) * 100)),
        heading: active,
        scrolled: container.scrollTop > 0,
      });
    };
    update();
    const target: EventTarget = compact ? window : container;
    target.addEventListener("scroll", update, { passive: true });
    if (compact) window.addEventListener("resize", update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(container);
    if (container.firstElementChild) resize.observe(container.firstElementChild);
    return () => {
      target.removeEventListener("scroll", update);
      if (compact) window.removeEventListener("resize", update);
      resize.disconnect();
    };
  }, [compact, reading, state.raw]);
  useEffect(() => {
    document.title = reading ? `${reading.parsed.title} · Ocelot` : "Ocelot · 私人阅读室";
  }, [reading]);

  const avatar = (
    <Avatar className="identity-avatar" title={identity.name}>
      <AvatarImage src={identity.avatar} alt={identity.name} />
      <AvatarFallback className="identity-icon">
        {identity.local ? <LockKeyhole size={16} aria-hidden="true" /> : identity.initial}
      </AvatarFallback>
    </Avatar>
  );
  return (
    <SidebarProvider collapsed={collapsed} onCollapsedChange={setCollapsed} defaultWidth={280}>
      <AppShell className="ocelot-shell">
        <AppSkipLink>跳到正文</AppSkipLink>
        <div className="hidden shrink-0 md:flex">
          <Sidebar id="vault-sidebar" aria-label="知识库导航" className="ocelot-sidebar">
            <VaultSidebarContent
              state={state}
              model={model}
              drawer={false}
              railCollapsed={collapsed}
              treeVisible={!compact && !collapsed}
              avatar={avatar}
              identity={identity}
              connection={connection}
              onNavigate={navigate}
              onExpandDesktop={expandDesktop}
              onDismissDrawer={dismissDrawer}
            />
          </Sidebar>
        </div>
        <SidebarDrawer
          id={mobileNavId}
          open={mobileOpen}
          onOpenChange={setMobileOpen}
          returnFocusRef={drawerReturnFocusRef}
          title="知识库导航"
          description="切换知识库、搜索并浏览笔记目录。"
        >
          <Sidebar
            aria-label="知识库导航"
            resizable={false}
            className="ocelot-sidebar ocelot-sidebar-drawer"
          >
            <VaultSidebarContent
              state={state}
              model={model}
              drawer
              railCollapsed={false}
              treeVisible={mobileOpen}
              avatar={avatar}
              identity={identity}
              connection={connection}
              onNavigate={navigate}
              onExpandDesktop={expandDesktop}
              onDismissDrawer={dismissDrawer}
            />
          </Sidebar>
        </SidebarDrawer>
        <AppMain className="reader-main" tabIndex={-1}>
          <AppHeader
            className="reader-toolbar"
            titleAs="span"
            leading={
              <AppHeaderMenuButton
                ref={mobileTriggerRef}
                className="md:hidden"
                label="切换知识库导航"
                aria-expanded={mobileOpen}
                aria-controls={mobileNavId}
                onClick={(event) => {
                  event.currentTarget.focus({ preventScroll: true });
                  drawerReturnFocusRef.current = mobileTriggerRef.current;
                  setMobileOpen(true);
                }}
              />
            }
            breadcrumbs={breadcrumbItems}
            actions={
              <>
                <fieldset className="reader-options" aria-label="阅读器选项">
                  <ToolbarButton
                    aria-label="全宽阅读"
                    title={state.fullWidth ? "恢复舒适行宽" : "全宽阅读"}
                    aria-pressed={state.fullWidth}
                    disabled={!reading}
                    onClick={() => model.setFullWidth(!state.fullWidth)}
                  >
                    {state.fullWidth ? (
                      <FoldHorizontal aria-hidden="true" />
                    ) : (
                      <UnfoldHorizontal aria-hidden="true" />
                    )}
                  </ToolbarButton>
                  <ToolbarButton
                    aria-label="阅读偏好"
                    aria-haspopup="dialog"
                    onClick={() => model.openDialog("preferences")}
                  >
                    <CaseSensitive aria-hidden="true" />
                  </ToolbarButton>
                  <ToolbarButton
                    aria-label={state.raw ? "返回文章阅读" : "查看 Markdown 原文"}
                    aria-pressed={state.raw}
                    disabled={!reading || !!reading.assetType}
                    onClick={() => model.setRaw(!state.raw)}
                  >
                    {state.raw ? (
                      <BookOpen aria-hidden="true" />
                    ) : (
                      <FileCodeCorner aria-hidden="true" />
                    )}
                  </ToolbarButton>
                  {githubDocumentUrl ? (
                    <HeaderAction
                      label="在 GitHub 打开 Markdown"
                      href={githubDocumentUrl}
                      external
                      newTabLabel="（新标签页打开）"
                      tooltip="在 GitHub 打开 Markdown"
                    >
                      <ArrowUpRight aria-hidden="true" />
                    </HeaderAction>
                  ) : (
                    <ToolbarButton
                      aria-label="在 GitHub 打开 Markdown"
                      title="在 GitHub 打开 Markdown"
                      disabled
                    >
                      <ArrowUpRight aria-hidden="true" />
                    </ToolbarButton>
                  )}
                  <ToolbarButton
                    className="mobile-outline-button"
                    ref={outlineButton}
                    aria-label="文章大纲"
                    aria-expanded={state.outlineOpen}
                    onClick={() => model.setOutlineOpen(!state.outlineOpen)}
                    disabled={state.raw || !reading?.parsed.headings.length}
                  >
                    <ListTree aria-hidden="true" />
                  </ToolbarButton>
                </fieldset>
                <fieldset className="global-actions" aria-label="全局操作">
                  <ToolbarButton
                    aria-label="最近更新"
                    aria-haspopup="dialog"
                    onClick={() => model.openDialog("recent")}
                    disabled={!snapshot}
                  >
                    <Clock3 aria-hidden="true" />
                  </ToolbarButton>
                  <ToolbarButton
                    className={`sync-button ${state.pending ? "update-ready" : ""}`}
                    onClick={() => {
                      if (state.pending) void model.applyUpdate();
                      else void model.check(true);
                    }}
                    disabled={
                      !snapshot ||
                      state.loading ||
                      state.checking ||
                      (state.session?.connection.retryAt ?? 0) > Date.now()
                    }
                    aria-label={state.pending ? `应用更新，${updateCount} 份文件` : "检查更新"}
                    aria-busy={state.checking}
                    title={
                      state.checking
                        ? "正在检查更新"
                        : state.pending
                          ? `${updateCount} 份文件有新版本，点击应用`
                          : "检查更新"
                    }
                  >
                    {state.checking ? (
                      <LoaderCircle className="spin" aria-hidden="true" />
                    ) : state.pending ? (
                      <ArrowDownToLine aria-hidden="true" />
                    ) : (
                      <RefreshCw aria-hidden="true" />
                    )}
                  </ToolbarButton>
                  {state.session?.local && (
                    <ToolbarButton
                      aria-label="本地体验场景"
                      aria-haspopup="dialog"
                      onClick={() => model.openDialog("local")}
                    >
                      <FlaskConical aria-hidden="true" />
                    </ToolbarButton>
                  )}
                  <ProjectLinks
                    github="nocoo/ocelot"
                    hexly="ocelot"
                    name="Ocelot"
                    githubLabel="Ocelot GitHub 仓库"
                    hexlyLabel="Ocelot on hexly.ai"
                    newTabLabel="（新标签页打开）"
                  />
                  <ThemeToggle
                    aria-label="切换主题"
                    labels={{
                      light: "切换到浅色",
                      dark: "切换到深色",
                      system: "使用系统主题",
                    }}
                  />
                </fieldset>
              </>
            }
          />
          {(state.loading || state.booting) && (
            <div className="loading-line" role="status">
              <span className="sr-only">
                {state.pendingPath
                  ? `正在打开 ${fileTitle(state.pendingPath)}`
                  : "正在准备阅读空间"}
              </span>
            </div>
          )}
          {state.error && !state.dialog && (
            <div className="reader-error" role="alert">
              <CircleHelp size={17} aria-hidden="true" />
              <span>{state.error.message}</span>
              {state.error.code === "access_required" ? (
                <a href="/">重新登录</a>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    if (state.session) void model.recheckConnection();
                    else void model.start();
                  }}
                >
                  重试
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                aria-label="收起提醒"
                onClick={() => model.dismissError()}
              >
                <X size={14} />
              </Button>
            </div>
          )}
          <ContentIsland className="reading-island">
            <div className="reading-scroll" ref={scroller}>
              {reading && snapshot ? (
                <div
                  className={`reading-grid ${state.fullWidth ? "is-full-width" : ""} ${state.raw ? "is-raw" : ""}`}
                >
                  <article
                    className="article"
                    aria-labelledby="document-title"
                    style={{ "--reading-scale": state.fontScale } as CSSProperties}
                  >
                    {model.isHome() && !state.raw && (
                      <RecentNotes state={state} model={model} preview />
                    )}
                    <div className="article-eyebrow">
                      <span className="eyebrow-line" />
                      <span>{snapshot.repository.name.toUpperCase()}</span>
                      <span className="eyebrow-dot">·</span>
                      <span>NOTES & CONNECTIONS</span>
                    </div>
                    <div className="article-heading">
                      <PageHeader
                        title={<span id="document-title">{reading.parsed.title}</span>}
                        description={reading.parsed.description}
                      />
                    </div>
                    <div className="article-meta">
                      <span>
                        <Clock3 size={13} aria-hidden="true" />
                        {reading.parsed.minutes} 分钟阅读
                      </span>
                      <span className="meta-divider" />
                      {reading.parsed.tags.map((tag) => (
                        <Badge key={tag}>{tag}</Badge>
                      ))}
                      <span className="read-only">
                        <LockKeyhole size={12} aria-hidden="true" />
                        只读
                      </span>
                    </div>
                    {state.raw ? (
                      // Scrollable raw Markdown viewport needs keyboard focus.
                      <section className="raw-markdown" tabIndex={0} aria-label="Markdown 原文">
                        <pre>
                          <code>{reading.content}</code>
                        </pre>
                      </section>
                    ) : (
                      <div className="prose">
                        <Markdown
                          reading={reading}
                          snapshot={snapshot}
                          onNavigate={navigate}
                          onOpenImage={openImage}
                        />
                      </div>
                    )}
                    <footer className="article-footer">
                      <Mark small />
                      <span>留一点空白，给下一个想法。</span>
                    </footer>
                  </article>
                  {!state.raw && (
                    <aside className="outline-column" aria-label="文章大纲">
                      <div className="reading-progress">
                        <span>阅读进度</span>
                        <span>{position.progress}%</span>
                        <div>
                          <i style={{ width: `${position.progress}%` }} />
                        </div>
                      </div>
                      <ReaderOutline
                        headings={reading.parsed.headings}
                        active={position.heading}
                        onJump={jump}
                      />
                      <div className="quiet-note">
                        <span className="quiet-note-line" />
                        <p>
                          慢慢读，
                          <br />
                          让想法停留片刻。
                        </p>
                      </div>
                    </aside>
                  )}
                </div>
              ) : state.loading || state.booting ? (
                <ReadingSkeleton />
              ) : (
                <div className="empty-reading">
                  <img
                    className="empty-reading-art"
                    src="/logo-presentation-256.webp"
                    srcSet="/logo-presentation-256.webp 256w, /logo-presentation-512.webp 512w"
                    sizes="(max-width: 767px) 144px, 192px"
                    width="192"
                    height="192"
                    alt=""
                    aria-hidden="true"
                  />
                  <p className="section-eyebrow">A SPACE OF YOUR OWN</p>
                  <h1>给你的知识，一处安静的入口。</h1>
                  <p>
                    连接一个 GitHub 上的 Obsidian 知识库，
                    <br />
                    从一份笔记开始，走进自己的数字花园。
                  </p>
                  <Button onClick={() => model.openDialog("repositories")}>
                    <Plus size={16} />
                    添加知识库
                  </Button>
                </div>
              )}
            </div>
            {reading && (
              <Button
                variant="secondary"
                size="icon"
                className="back-to-top"
                aria-label="回到文章顶部"
                title="回到文章顶部"
                disabled={!position.scrolled}
                onClick={() => model.scrollToTop()}
              >
                <ArrowUp size={17} />
              </Button>
            )}
          </ContentIsland>
          <div className="reading-status">
            <span>
              {state.session?.local ? (
                <>
                  <span className="local-dot" />
                  本地体验
                </>
              ) : (
                <>
                  <ShieldCheck size={12} />
                  私人阅读空间
                </>
              )}
            </span>
            <span role="status">
              {state.notice ||
                (state.loading && reading ? (
                  "正在准备下一份笔记…"
                ) : state.pending ? (
                  `${updateCount} 份文件有新版本，可在工具栏应用`
                ) : snapshot ? (
                  <>
                    <GitBranch size={12} />
                    {snapshot.repository.branch}
                    <span className="status-separator">/</span>
                    <code>{snapshot.commitSha.slice(0, 7)}</code>
                    <Check size={12} />
                    阅读版本
                  </>
                ) : (
                  "文字，自有去处。"
                ))}
            </span>
          </div>
        </AppMain>
      </AppShell>
      <Dialog open={state.outlineOpen} onOpenChange={(open) => model.setOutlineOpen(open)}>
        <DialogContent
          className="mobile-outline"
          showCloseButton={false}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            outlineButton.current?.focus({ preventScroll: true });
          }}
        >
          <div className="outline-dialog-header">
            <DialogTitle>文章大纲</DialogTitle>
            <DialogClose asChild>
              <Button size="icon" variant="ghost" aria-label="关闭文章大纲">
                <X size={16} />
              </Button>
            </DialogClose>
          </div>
          <DialogDescription className="sr-only">滚动目录，选择要阅读的章节。</DialogDescription>
          <ReaderOutline
            headings={reading?.parsed.headings ?? []}
            active={position.heading}
            onJump={jump}
          />
        </DialogContent>
      </Dialog>
      <ImageLightbox image={state.lightbox} model={model} />
      <Dialogs state={state} model={model} />
    </SidebarProvider>
  );
}

function ReadingSkeleton() {
  return (
    <div
      className="reading-grid skeleton-layout"
      role="status"
      aria-label="正在准备文章"
      aria-busy="true"
    >
      <div className="article">
        <div className="skeleton-eyebrow shimmer" />
        <div className="skeleton-title shimmer" />
        <div className="skeleton-description shimmer" />
        <div className="skeleton-meta shimmer" />
        <div className="skeleton-paragraph">
          {[100, 94, 71, 99, 85, 55].map((width) => (
            <div key={width} className="shimmer" style={{ width: `${width}%` }} />
          ))}
        </div>
        <div className="skeleton-heading shimmer" />
        <div className="skeleton-paragraph">
          {[100, 97, 81].map((width) => (
            <div key={width} className="shimmer" style={{ width: `${width}%` }} />
          ))}
        </div>
      </div>
      <div className="outline-column skeleton-outline">
        <span className="shimmer" />
        <span className="shimmer" />
        <span className="shimmer" />
      </div>
    </div>
  );
}
