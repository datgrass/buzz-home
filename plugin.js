// Buzz Home: API v1 plugin, hand-written plain JS. Only the cube bundle at the
// end of this file is generated (from cube/, see cube/build.mjs).
export const inject = ["react", "pages", "navigation", "relay", "agents", "conversation", "host"];

const PLUGIN_ID = "datgrass.buzz-home";
const HOME_PAGE = "home";
// Sidebar icon: Tabler's "home" outline (MIT), the icon set Buzz's own rows
// use. It paints with currentColor, so Buzz 1.0.14 draws it as a mask in the
// row's text colour at its usual size and stroke (app/shell/PageIcon.tsx).
const HOME_ICON =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M5 12l-2 0l9 -9l9 9l-2 0"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7"/><path d="M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6"/></svg>',
  );

// ---------------------------------------------------------------------------
// Widget kinds. API v1 loads one file, so each kind is its own section here: a
// `create<Name>Widget(React, …)` factory that returns a kind
// `{ type, title, defaultSize, minSize, pin?, single?, Component }` (sizes in
// 24px grid cells; `single: true` allows one instance on the canvas).
// `Component({ instance, onUpdateState, navigation })` draws only the
// content; `navigation` is the Home page's visit.
// `onUpdateState(state)` replaces the instance's state and returns false when
// storage refused the save.
// To add a kind, write its factory and add it to `createKinds` below.
// ---------------------------------------------------------------------------

// Same thresholds as Berd's Home greeting (src/features/home/ui/HomeScreen.tsx).
function greetingFor(hour) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function createClockWidget(React) {
  const h = React.createElement;
  return {
    type: "clock",
    title: "Clock",
    defaultSize: { w: 12, h: 6 },
    // Berd's minimums (widgets/catalog.ts sizeBounds) in whole cells: clock
    // from the digital clock 198×78, sticky note 184×156, checklist 200×160;
    // workspaces and agents have no Berd twin and take the checklist's.
    minSize: { w: 9, h: 4 },
    Component: function ClockWidget() {
      const [now, setNow] = React.useState(() => new Date());
      // Re-render on each minute boundary.
      React.useEffect(() => {
        let timer;
        const tick = () => {
          const next = new Date();
          setNow(next);
          timer = setTimeout(tick, 60_000 - (next.getTime() % 60_000));
        };
        timer = setTimeout(tick, 60_000 - (Date.now() % 60_000));
        return () => clearTimeout(timer);
      }, []);

      const parts = new Intl.DateTimeFormat(undefined, {
        hour: "numeric",
        minute: "2-digit",
      }).formatToParts(now);
      const time = parts
        .filter((p) => p.type !== "dayPeriod")
        .map((p) => p.value)
        .join("")
        .trim();
      const dayPeriod = parts.find((p) => p.type === "dayPeriod")?.value;

      // Berd's clock (widgets/ClockWidget.tsx) centers its face in the box
      // and scales its text by min(width / default width, height / default
      // height). Here the box is a size container, and 1em is that scale
      // times 16px: 16px over the default 12×6 cell content box (256×112 after
      // the frame's 16px padding) is 6.25cqw or 14.2857cqh. No clamp: the
      // minimum size bounds it below and the kind has no maximum.
      return h(
        "div",
        {
          "data-clock-box": "",
          style: { containerType: "size", width: "100%", height: "100%", overflow: "hidden" },
        },
        h(
          "div",
          {
            role: "timer",
            "aria-live": "off",
            style: {
              height: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              fontSize: "min(6.25cqw, 14.2857cqh)",
              whiteSpace: "nowrap",
            },
          },
          h(
            "div",
            { style: { display: "flex", alignItems: "baseline", gap: "0.375em" } },
            h(
              "span",
              {
                style: {
                  fontSize: "3.75em",
                  lineHeight: 1,
                  letterSpacing: "-0.025em",
                  fontVariantNumeric: "tabular-nums",
                  color: "var(--text-primary)",
                },
              },
              time,
            ),
            dayPeriod
              ? h("span", { style: { fontSize: "1.125em", color: "var(--text-secondary)" } }, dayPeriod)
              : null,
          ),
          h(
            "p",
            {
              style: {
                margin: "0.4em 0 0",
                fontSize: "1.25em",
                lineHeight: 1.4,
                color: "var(--text-secondary)",
              },
            },
            greetingFor(now.getHours()),
          ),
        ),
      );
    },
  };
}

// Workspaces and their recent chats, read from the selected community's relay
// session the way Buzz 1.0.14's sidebar does (bundled/channels/SoloInventory.tsx
// and SoloWorkspaces.tsx). That read model is not a stable plugin API.
const RECENT_CHATS = 5;

// Same order as the sidebar's recentAt/compareRecent (bundled/channels/sidebar-sections.ts).
function recentAt(channel) {
  return channel.lastActivityAt !== undefined && channel.createdAt !== undefined
    ? Math.max(channel.lastActivityAt, channel.createdAt)
    : (channel.lastActivityAt ?? channel.createdAt);
}

function compareRecent(a, b) {
  const at = recentAt(a);
  const bt = recentAt(b);
  if (at !== undefined && bt !== undefined && at !== bt) return bt - at;
  if (at !== undefined && bt === undefined) return -1;
  if (at === undefined && bt !== undefined) return 1;
  const an = a.name.toLowerCase();
  const bn = b.name.toLowerCase();
  return an < bn ? -1 : an > bn ? 1 : a.id.localeCompare(b.id);
}

// The sidebar's Solo inventory filter (features/solo/labels.ts eligibleSolo).
function eligibleSolo(channel, viewer) {
  if (channel.archived || channel.channelType !== "solo") return false;
  if (!channel.readOnly) return true;
  if (viewer && channel.creator === viewer) return true;
  const membership = channel.viewerMembership;
  const member = membership
    ? membership.pubkey === viewer && membership.joined
    : !!channel.members?.includes(viewer);
  return !!viewer && channel.viewerRole === "guest" && member;
}

// Workspaces in sidebar order: those in the saved section order first, then
// any added since, in saved order (features/relay/sidebar-preferences.ts).
function orderedWorkspaces(data) {
  const sections = data?.sections ?? [];
  if (!data?.sectionOrder?.length) return sections;
  const byKey = new Map(sections.map((section) => [`group:${section.id}`, section]));
  const ordered = data.sectionOrder.flatMap((key) => {
    const section = byKey.get(key);
    if (!section) return [];
    byKey.delete(key);
    return [section];
  });
  return [...ordered, ...byKey.values()];
}

function relativeTime(seconds, now) {
  if (seconds === undefined) return "";
  const diff = Math.round(seconds - now / 1000);
  const units = [
    ["year", 31_536_000],
    ["month", 2_592_000],
    ["week", 604_800],
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  for (const [unit, size] of units)
    if (Math.abs(diff) >= size) return format.format(Math.round(diff / size), unit);
  return "now";
}

function createWorkspacesWidget(React, relay, navigation) {
  const h = React.createElement;
  const noop = () => () => {};
  const muted = { color: "var(--text-secondary)" };

  function useStore(store) {
    const read = () => store?.snapshot();
    return React.useSyncExternalStore(store?.subscribe ?? noop, read, read);
  }

  return {
    type: "workspaces",
    title: "Workspaces",
    defaultSize: { w: 12, h: 16 },
    minSize: { w: 9, h: 7 },
    Component: function WorkspacesWidget() {
      const relaySnapshot = useStore(relay);
      const session = relaySnapshot.session;
      const preferences = useStore(session.sidebarPreferences);
      const list = React.useSyncExternalStore(
        session.channels.subscribeList,
        session.channels.list,
        session.channels.list,
      );
      React.useEffect(() => {
        if (list.status === "ready") void session.sidebarPreferences.ensure();
      }, [session, list.status]);

      const viewer = relaySnapshot.viewer;
      const origin = relaySnapshot.origin;
      const now = Date.now();
      const assignments = preferences?.data?.assignments ?? {};
      const chats = list.channels
        .filter((channel) => eligibleSolo(channel, viewer))
        .sort(compareRecent);
      const workspaces = orderedWorkspaces(preferences?.data).map((workspace) => ({
        ...workspace,
        chats: chats
          .filter((chat) => assignments[chat.id] === workspace.id)
          .slice(0, RECENT_CHATS),
      }));

      const open = (channelId) =>
        void navigation.open({
          version: 1,
          kind: "conversation",
          scope: { viewer, communityOrigin: origin },
          channelId,
        });

      const heading = h(
        "h2",
        { style: { margin: "0 0 var(--space-3)", fontSize: "1rem", fontWeight: 600 } },
        "Workspaces",
      );
      const status = (text) => h("div", null, heading, h("p", { style: { ...muted, margin: 0 } }, text));
      if (list.status === "error" || preferences?.status === "error")
        return status("Workspaces couldn’t load.");
      if (list.status !== "ready" || preferences?.status !== "ready")
        return status("Loading workspaces…");
      if (!workspaces.length) return status("No workspaces yet.");

      return h(
        "div",
        null,
        heading,
        workspaces.map((workspace) =>
          h(
            "section",
            {
              key: workspace.id,
              "aria-label": workspace.name,
              style: { marginTop: "var(--space-3)" },
            },
            h(
              "h3",
              {
                style: {
                  margin: "0 0 var(--space-1)",
                  fontSize: "0.8125rem",
                  fontWeight: 600,
                  ...muted,
                },
              },
              workspace.name,
            ),
            workspace.chats.length
              ? h(
                  "ul",
                  { style: { listStyle: "none", margin: 0, padding: 0 } },
                  workspace.chats.map((chat) =>
                    h(
                      "li",
                      { key: chat.id },
                      h(
                        "button",
                        {
                          type: "button",
                          onClick: () => open(chat.id),
                          style: {
                            display: "flex",
                            width: "100%",
                            gap: "var(--space-2)",
                            alignItems: "baseline",
                            padding: "var(--space-1) 0",
                            border: 0,
                            background: "none",
                            color: "var(--text-primary)",
                            font: "inherit",
                            textAlign: "left",
                            cursor: "pointer",
                          },
                        },
                        h(
                          "span",
                          {
                            style: {
                              flex: 1,
                              minWidth: 0,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            },
                          },
                          chat.name.trim() || chat.id.slice(0, 8),
                        ),
                        h(
                          "span",
                          { style: { ...muted, fontSize: "0.75rem", flexShrink: 0 } },
                          relativeTime(recentAt(chat), now),
                        ),
                      ),
                    ),
                  ),
                )
              : h("p", { style: { ...muted, margin: 0, fontSize: "0.8125rem" } }, "No chats yet."),
          ),
        ),
      );
    },
  };
}

// One workspace as Berd's project tile (berd widgets/ProjectArtifactWidget.tsx
// with the static ProjectArtifactPreview tile from projects/artifact/): a
// square hit target holding a rounded card with Berd's cube glyph. Berd
// shows the name in a pill on hover; here it's always shown at the top.
// The card shows Berd's animated glass cube (the generated cube
// bundle at the end of this file, built from cube/), and Berd's static glyph
// card where WebGL isn't available. Buzz workspaces have no color, so both
// take Berd's default project color (olive). Buzz 1.0.14 has no public
// target that opens a workspace, so a click opens its newest chat.
// Double-clicking the name renames the tile (saved as `state.name`).
const BERD_OLIVE = "#cdcda1";
// Berd's olive as the cube's glass tint (artifact/deriveProjectArtifactState.ts).
const BERD_OLIVE_ACCENT = "#d9ddb0";

let cubeBundle;
function cubeModule() {
  if (cubeBundle === undefined) {
    try {
      cubeBundle = loadCubeBundle();
    } catch (error) {
      console.warn("Buzz Home: cube bundle failed to load; tiles use the static card.", error);
      cubeBundle = null;
    }
  }
  return cubeBundle;
}

// ProjectArtifactWidget's pointer wobble: clamp each impulse, boosted by speed.
function clampPointerImpulse(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-0.3, Math.min(0.3, value));
}

function pointerVelocityBoost(deltaX, deltaY, elapsedMs) {
  const seconds = Math.max(Number.isFinite(elapsedMs) ? elapsedMs : 8, 8) / 1000;
  return Math.max(0.9, Math.min(3.1, 1 + (Math.hypot(deltaX, deltaY) / seconds) * 0.22));
}

function createWorkspaceTileWidget(React, ctx) {
  const { relay } = ctx;
  const h = React.createElement;
  const AgentWindow = createAgentWindow(React, ctx);
  const noop = () => () => {};

  function useStore(store) {
    const read = () => store?.snapshot();
    return React.useSyncExternalStore(store?.subscribe ?? noop, read, read);
  }

  function listWorkspaces() {
    const preferences = relay.snapshot()?.session?.sidebarPreferences;
    if (!preferences) return [];
    const current = preferences.snapshot();
    if (current?.status !== "ready") {
      void preferences.ensure?.();
      return [];
    }
    return orderedWorkspaces(current.data).map((workspace) => ({
      key: workspace.id,
      label: workspace.name,
      state: { workspaceId: workspace.id },
    }));
  }

  // Berd's cube glyph (projects/ui/DefaultProjectGlyphIcon.tsx), faces filled
  // with the project color, fold lines in the page background color.
  function Glyph() {
    const fold = {
      fill: "none",
      stroke: "var(--surface-base, #fff)",
      strokeWidth: 0.75,
      strokeLinecap: "round",
      strokeLinejoin: "round",
    };
    return h(
      "svg",
      { viewBox: "0 0 13 15", fill: "none", "aria-hidden": true, focusable: "false", style: { width: "80%", height: "80%", color: BERD_OLIVE } },
      h("path", {
        d: "M10.9998 9.52576V5.3592C10.9996 5.17654 10.9513 4.99713 10.8599 4.83899C10.7685 4.68084 10.6371 4.54952 10.4789 4.45818L6.8332 2.3749C6.67485 2.28348 6.49522 2.23535 6.31238 2.23535C6.12953 2.23535 5.94991 2.28348 5.79156 2.3749L2.14582 4.45818C1.98763 4.54952 1.85623 4.68084 1.76482 4.83899C1.67341 4.99713 1.62519 5.17654 1.625 5.3592V9.52576C1.62519 9.70843 1.67341 9.88783 1.76482 10.046C1.85623 10.2041 1.98763 10.3354 2.14582 10.4268L5.79156 12.5101C5.94991 12.6015 6.12953 12.6496 6.31238 12.6496C6.49522 12.6496 6.67485 12.6015 6.8332 12.5101L10.4789 10.4268C10.6371 10.3354 10.7685 10.2041 10.8599 10.046C10.9513 9.88783 10.9996 9.70843 10.9998 9.52576Z",
        fill: "currentColor",
      }),
      h("path", { d: "M1.76562 4.81738L6.31238 7.44752L10.8591 4.81738", ...fold }),
      h("path", { d: "M6.3125 12.6922V7.44238", ...fold }),
    );
  }

  // Berd's animated cube, its images and content mode picked from the workspace
  // id and name as Berd picks them per project; the static glyph card while
  // loading, until the cube's images are ready, or without WebGL.
  function TileArt({ cubeRef, seedId, seedName }) {
    const host = React.useRef(null);
    const [live, setLive] = React.useState(false);
    React.useEffect(() => {
      if (seedName === null) return undefined;
      const bundle = cubeModule();
      if (!bundle?.webglAvailable() || !host.current) return undefined;
      let cube = null;
      try {
        cube = bundle.mountTileCube(host.current, {
          accentColor: BERD_OLIVE_ACCENT,
          projectId: seedId,
          name: seedName,
          onReady: () => setLive(true),
          onLost: () => setLive(false),
        });
      } catch (error) {
        console.warn("Buzz Home: cube failed to start; tile uses the static card.", error);
      }
      if (!cube) return undefined;
      cubeRef.current = cube;
      return () => {
        cubeRef.current = null;
        cube.dispose();
        setLive(false);
      };
    }, [cubeRef, seedId, seedName]);

    return h(
      "div",
      { style: { position: "relative", display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center" } },
      h("div", {
        ref: host,
        "aria-hidden": true,
        "data-workspace-cube": live ? "live" : "",
        style: { position: "absolute", inset: 0, pointerEvents: "none", visibility: live ? "visible" : "hidden" },
      }),
      live
        ? null
        : h(
            "div",
            {
              "aria-hidden": true,
              style: {
                display: "flex",
                aspectRatio: "1 / 1",
                width: "44%",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: "22%",
                border: "1px solid color-mix(in srgb, var(--border-standard) 35%, transparent)",
                background: "color-mix(in srgb, var(--surface-base) 90%, transparent)",
                boxShadow: "0 1px 2px rgb(0 0 0 / 0.05)",
              },
            },
            h(Glyph),
          ),
    );
  }

  return {
    type: "workspace",
    title: "Workspace",
    // Berd's 220×220 tile and 140×140 minimum, in whole cells.
    defaultSize: { w: 9, h: 9 },
    minSize: { w: 6, h: 6 },
    pin: { menu: "Workspace", list: listWorkspaces },
    // Right-click → Switch workspace while the tile's workspace is listed.
    switchLabel: "Switch workspace",
    switchable: (instance) => {
      const current = relay.snapshot()?.session?.sidebarPreferences?.snapshot();
      return current?.status === "ready" && (current.data?.sections ?? []).some((section) => section.id === instance.state?.workspaceId);
    },
    Component: function WorkspaceTile({ instance, onUpdateState, navigation: visit, pins, switching, onSwitchDone }) {
      const relaySnapshot = useStore(relay);
      const session = relaySnapshot.session;
      const preferences = useStore(session.sidebarPreferences);
      const list = React.useSyncExternalStore(
        session.channels.subscribeList,
        session.channels.list,
        session.channels.list,
      );
      React.useEffect(() => {
        if (list.status === "ready") void session.sidebarPreferences.ensure();
      }, [session, list.status]);
      const press = React.useRef(null);
      const cubeRef = React.useRef(null);
      const lastPointer = React.useRef(null);

      const workspaceId = instance.state?.workspaceId;
      const workspace = (preferences?.data?.sections ?? []).find((section) => section.id === workspaceId);
      const [windowOpen, setWindowOpen] = React.useState(false);
      const loading = list.status !== "ready" || preferences?.status !== "ready";
      const workspaceName = workspace?.name ?? (loading ? "Loading…" : "Workspace unavailable");
      const customName = typeof instance.state?.name === "string" && instance.state.name.trim() ? instance.state.name : null;
      const label = workspace && customName ? customName : workspaceName;
      const enabled = !!workspace;

      // Inline rename, like the checklist's fields: click the shown
      // name; Enter or blur saves, Escape cancels, an empty name (or the
      // workspace's own) goes back to the workspace's name.
      const [editing, setEditing] = React.useState(null);
      const field = React.useRef(null);
      React.useEffect(() => {
        if (editing === null || !field.current || document.activeElement === field.current) return;
        field.current.focus();
        field.current.select?.();
      }, [editing !== null]);
      // One finish per edit: the field's blur can follow Escape or Enter.
      const editOpen = React.useRef(false);
      const finishEdit = (save) => {
        if (editing === null || !editOpen.current) return;
        editOpen.current = false;
        const next = editing.trim();
        setEditing(null);
        if (!save) return;
        const { name: _old, ...rest } = instance.state ?? {};
        onUpdateState(next && next !== workspace?.name ? { ...rest, name: next } : rest);
      };
      const startEdit = (event) => {
        event.preventDefault();
        event.stopPropagation();
        window.clearTimeout(titleOpen.current);
        if (!workspace) return;
        editOpen.current = true;
        setEditing(label);
      };
      // A double-click on the title renames; a single click anywhere
      // opens its chats window. A single click on the title waits out the
      // double-click window first (the chat pin's delay); clicks elsewhere open at once.
      const titleOpen = React.useRef(0);
      React.useEffect(() => () => window.clearTimeout(titleOpen.current), []);

      // The agent card's See chats window, for this workspace's chats.
      const open = () => {
        if (workspace) setWindowOpen(true);
      };

      // A div, not a button: the canvas starts a drag only outside controls.
      // As Berd's useWidgetActivationGuard does, a press that moved is a drag,
      // not a click. The window is beside the tile, not in it, so its
      // clicks don't reach the tile's.
      const tile = h(
        "div",
        {
          // Not "button": the canvas doesn't drag from buttons (INTERACTIVE).
          role: "link",
          tabIndex: enabled ? 0 : -1,
          "aria-disabled": enabled ? undefined : true,
          "aria-label": workspace ? `Chats in ${workspace.name}` : label,
          "data-workspace-tile": workspaceId ?? "",
          onPointerDown: (event) => {
            press.current = { x: event.clientX, y: event.clientY };
            lastPointer.current = { time: event.timeStamp, x: event.clientX, y: event.clientY };
          },
          // Berd's wobble: pointer moves spin the cube. Skipped while a button
          // is held (a canvas drag), as Berd skips during canvas gestures.
          onPointerMove: (event) => {
            if (!workspace || event.buttons !== 0) {
              lastPointer.current = null;
              return;
            }
            const current = { time: event.timeStamp, x: event.clientX, y: event.clientY };
            const previous = lastPointer.current;
            lastPointer.current = current;
            if (!previous) return;
            const rect = event.currentTarget.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return;
            const deltaX = event.clientX - previous.x;
            const deltaY = event.clientY - previous.y;
            if (Math.abs(deltaX) < 0.5 && Math.abs(deltaY) < 0.5) return;
            const nx = deltaX / rect.width;
            const ny = deltaY / rect.height;
            const boost = pointerVelocityBoost(nx, ny, current.time - previous.time);
            cubeRef.current?.impulse(clampPointerImpulse(nx * boost), clampPointerImpulse(ny * boost));
          },
          onClick: (event) => {
            const start = press.current;
            press.current = null;
            if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) >= DRAG_THRESHOLD) return;
            if (workspace && event.target.closest?.("[data-workspace-label]")) {
              window.clearTimeout(titleOpen.current);
              if (event.detail < 2) titleOpen.current = window.setTimeout(open, NAME_CLICK_DELAY_MS);
              return;
            }
            open();
          },
          // F2 renames from the keyboard, since the title is no longer a control.
          onKeyDown: (event) => {
            if (event.key === "F2") return startEdit(event);
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            open();
          },
          onPointerEnter: (event) => {
            lastPointer.current = { time: event.timeStamp, x: event.clientX, y: event.clientY };
          },
          onPointerLeave: () => {
            lastPointer.current = null;
          },
          // A column of name (top, always shown), then the cube's
          // square in the space left.
          style: {
            position: "relative",
            display: "flex",
            flexDirection: "column",
            gap: 4,
            width: "100%",
            height: "100%",
            alignItems: "center",
            color: "var(--text-primary)",
            cursor: enabled ? "pointer" : "not-allowed",
            opacity: workspace || loading ? 1 : 0.7,
            overflow: "hidden",
          },
        },
        h(
          "span",
          {
            "data-workspace-label": "",
            "aria-hidden": workspace ? undefined : true,
            title: workspace && editing === null ? "Double-click to rename" : undefined,
            onClick: editing === null ? undefined : (event) => event.stopPropagation(),
            onDoubleClick: editing === null ? startEdit : undefined,
            style: {
              flexShrink: 0,
              maxWidth: "100%",
              boxSizing: "border-box",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              textAlign: "center",
              fontSize: "0.8125rem",
              lineHeight: "1.25rem",
              fontWeight: 500,
              width: editing !== null ? "100%" : undefined,
              pointerEvents: workspace ? "auto" : "none",
            },
          },
          editing !== null
            ? h("input", {
                ref: field,
                "aria-label": "Workspace tile name",
                "data-workspace-name-field": "",
                value: editing,
                placeholder: workspace?.name,
                onChange: (event) => setEditing(event.target.value),
                onBlur: () => finishEdit(true),
                onPointerDown: (event) => event.stopPropagation(),
                onKeyDown: (event) => {
                  event.stopPropagation();
                  if (event.key === "Enter") {
                    event.preventDefault();
                    finishEdit(true);
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    finishEdit(false);
                  }
                },
                style: { ...plainField, width: "100%", textAlign: "center", fontWeight: 500 },
              })
            : label,
        ),
        // The square fits the space left by the rows, so the frame never scrolls.
        h(
          "div",
          {
            "data-workspace-art": "",
            style: {
              display: "flex",
              flex: "1 1 0",
              minHeight: 0,
              width: "100%",
              containerType: "size",
              alignItems: "center",
              justifyContent: "center",
            },
          },
          h(
            "div",
            {
              style: {
                display: "flex",
                flexShrink: 0,
                width: "min(96cqw, 100cqh)",
                height: "min(96cqw, 100cqh)",
                alignItems: "center",
                justifyContent: "center",
              },
            },
            // The cube is seeded by the workspace's own name, so a rename keeps its look.
            h(TileArt, { cubeRef, seedId: workspaceId ?? "", seedName: loading ? null : workspaceName }),
          ),
        ),
      );
      return h(
        React.Fragment,
        null,
        tile,
        windowOpen && workspace
          ? h(AgentWindow, { workspace: { id: workspace.id, name: workspace.name }, visit, pins, onClose: () => setWindowOpen(false) })
          : null,
        // Switch: point this tile at another workspace in place. The new
        // state is just the workspace, so a custom name goes.
        switching && workspace
          ? h(AgentWindow.Pick, {
              title: "Switch workspace",
              options: orderedWorkspaces(preferences.data).map((item) => ({ key: item.id, label: item.name, current: item.id === workspace.id })),
              onPick: (id) => {
                onUpdateState({ workspaceId: id });
                onSwitchDone?.();
                showHomeToast("Pin switched");
              },
              onClose: () => onSwitchDone?.(),
            })
          : null,
      );
    },
  };
}

// Agents and whether each is working now. The agent list is
// `ctx.agents.snapshot().agents`, the agents Buzz shows in the selected
// community. Working follows Buzz's own sidebar evidence
// (bundled/channels/working-agents.ts, useWorkingAgents.ts) across every
// channel: this device's work queued or running, a reported turn still
// working, or a working typing signal.
function workingAgentKeys(session) {
  const activity = session.agentActivity.snapshot();
  const keys = new Set();
  for (const row of activity.local ?? [])
    if (row.state === "waiting" || row.state === "working") keys.add(row.agent);
  if (activity.status === "listening") {
    for (const turn of activity.turns) if (turn.state === "working") keys.add(turn.agent);
    for (const entry of activity.typing) if (entry.working) keys.add(entry.agent);
  }
  for (const entry of session.typing?.snapshot() ?? []) keys.add(entry.pubkey);
  return [...keys].sort().join(",");
}

// The agents list order. Working now first; then by the newest activity
// in the viewer's Solo chats with that agent (the agent window's chats:
// eligibleSolo + membership, recentAt), newest first; agents with no such
// chat last, by name.
function latestChatByAgent(list, viewer) {
  const latest = new Map();
  if (list.status !== "ready") return latest;
  for (const channel of list.channels) {
    if (!eligibleSolo(channel, viewer)) continue;
    const at = recentAt(channel);
    if (at === undefined) continue;
    for (const member of channel.members ?? [])
      if (!(latest.get(member) >= at)) latest.set(member, at);
  }
  return latest;
}

function sortAgentsByActivity(agentList, working, latest) {
  const byName = (a, b) => {
    const an = a.name.toLowerCase();
    const bn = b.name.toLowerCase();
    return an < bn ? -1 : an > bn ? 1 : a.pubkey.localeCompare(b.pubkey);
  };
  return [...agentList].sort((a, b) => {
    const w = working.has(b.pubkey) - working.has(a.pubkey);
    if (w) return w;
    const at = latest.get(a.pubkey);
    const bt = latest.get(b.pubkey);
    if (at !== undefined && bt !== undefined && at !== bt) return bt - at;
    if (at !== undefined && bt === undefined) return -1;
    if (at === undefined && bt !== undefined) return 1;
    return byName(a, b);
  });
}

// "Chat with N" opens Messages' New message page addressed to the
// selected agents (Buzz 1.0.14 channel-navigation/new-message-route.ts
// newMessageTarget: one person as a key, several as a list, at most 8, with
// `at` newer than any earlier choice). The route isn't in the plugin guide;
// if Buzz refuses it, open a plain New message page instead.
const GROUP_CHAT_MAX = 8;
function messageIntentAt() {
  let last = 0;
  try {
    last = Number(localStorage.getItem("buzz-message-intent.v1")) || 0;
  } catch {
    /* No storage: the clock alone orders it. */
  }
  return Math.max(Date.now(), last + 1);
}
async function openGroupDraft(navigation, scope, to) {
  const target = (params) => ({ version: 1, kind: "page", pluginId: "buzz.channels", pageId: "channels", scope, route: { version: 1, params } });
  const people = to.length === 1 ? to[0] : [...to];
  const result = await navigation.open(target({ kind: "new-message", to: people, at: messageIntentAt() }));
  if (result?.status !== "failed") return result;
  console.warn(`[buzz-home] New message with agents refused (${result.reason ?? "no reason"}); opening a plain New message.`);
  return navigation.open(target({ kind: "new-message", at: messageIntentAt() }));
}

function createAgentsWidget(React, ctx) {
  const { relay, agents } = ctx;
  const h = React.createElement;
  const muted = { color: "var(--text-secondary)" };
  const AgentWindow = createAgentWindow(React, ctx);

  // A row is a plain element with Berd's click guard, not a button, so the
  // frame can still drag from it; a click (not a drag) opens the window.
  // Hover or keyboard focus draws a grey border (Berd's `border-border`) so
  // it's clear which row a click opens.
  // A checkbox shows before the avatar on hover or focus, and on every
  // row while any agent is selected. Ticking it selects the
  // agent and never opens the window.
  function AgentRow({ agent, onOpen, avatar, selected, selecting, canSelect, onToggle, children }) {
    const guard = useClickGuard(React, onOpen);
    const [hovered, setHovered] = React.useState(false);
    const [focused, setFocused] = React.useState(false);
    const showBox = selected || selecting || hovered || focused;
    const stop = (event) => event.stopPropagation();
    // The checkbox has its own slot before the avatar, always reserved,
    // so it never covers the picture and the row doesn't shift when it shows.
    // The slot, not the input, stops clicks and keys, so even a disabled
    // checkbox's click never reaches the row and opens the window.
    const lead = h(
      "span",
      { "data-agent-lead": "", style: { display: "flex", alignItems: "center", gap: "var(--space-2)", flexShrink: 0 } },
      h(
        "span",
        {
          "data-agent-select-slot": "",
          ...(showBox ? { onClick: stop, onKeyDown: stop } : {}),
          style: { width: 16, height: 24, flexShrink: 0, display: "grid", placeItems: "center" },
        },
        showBox
          ? h("input", {
              type: "checkbox",
              "data-agent-select": agent.pubkey,
              "aria-label": `Select ${agent.name}`,
              checked: selected,
              disabled: !selected && !canSelect,
              onChange: () => onToggle(agent.pubkey),
              style: { margin: 0, width: 16, height: 16, cursor: !selected && !canSelect ? "not-allowed" : "pointer" },
            })
          : null,
      ),
      avatar,
    );
    return h(
      "li",
      {
        ...guard,
        tabIndex: 0,
        "aria-label": `Open ${agent.name}: chats and New chat`,
        "data-agent": agent.pubkey,
        "data-highlighted": hovered || focused ? "true" : undefined,
        onPointerEnter: () => setHovered(true),
        onPointerLeave: () => setHovered(false),
        onFocus: () => setFocused(true),
        onBlur: () => setFocused(false),
        style: {
          display: "flex",
          alignItems: "center",
          gap: "var(--space-2)",
          margin: 0,
          padding: "var(--space-1) var(--space-2)",
          border: "1px solid",
          borderColor: hovered || focused ? "var(--border-standard)" : "transparent",
          borderRadius: 8,
          outline: "none",
          cursor: "pointer",
        },
      },
      lead,
      children,
    );
  }

  return {
    type: "agents",
    title: "Agents",
    defaultSize: { w: 12, h: 10 },
    minSize: { w: 9, h: 7 },
    Component: function AgentsWidget({ pins }) {
      const [openAgent, setOpenAgent] = React.useState(null);
      const [picked, setPicked] = React.useState([]);
      const readAgents = () => agents.snapshot();
      const snapshot = React.useSyncExternalStore(agents.subscribe, readAgents, readAgents);
      const readRelay = () => relay.snapshot();
      const relaySnapshot = React.useSyncExternalStore(relay.subscribe, readRelay, readRelay);
      const session = relaySnapshot.session;
      const list = React.useSyncExternalStore(
        session.channels.subscribeList,
        session.channels.list,
        session.channels.list,
      );
      const subscribeWorking = React.useCallback(
        (listener) => {
          const stopActivity = session.agentActivity.subscribe(listener);
          const stopTyping = session.typing?.subscribe(listener) ?? (() => {});
          return () => {
            stopActivity();
            stopTyping();
          };
        },
        [session],
      );
      const readWorking = () => workingAgentKeys(session);
      const working = new Set(
        React.useSyncExternalStore(subscribeWorking, readWorking, readWorking)
          .split(",")
          .filter(Boolean),
      );

      const heading = h(
        "h2",
        { style: { margin: "0 0 var(--space-3)", fontSize: "1rem", fontWeight: 600 } },
        "Agents",
      );
      const status = (text) => h("div", null, heading, h("p", { style: { ...muted, margin: 0 } }, text));
      if (snapshot.status === "error") return status("Agents couldn’t load.");
      if (snapshot.status !== "ready") return status("Loading agents…");
      if (!snapshot.agents.length) return status("No agents yet.");
      const shown = openAgent ? snapshot.agents.find((agent) => agent.pubkey === openAgent) : undefined;
      // Only agents still listed count as selected.
      const selected = picked.filter((key) => snapshot.agents.some((agent) => agent.pubkey === key));
      const full = selected.length >= GROUP_CHAT_MAX;
      const toggle = (key) =>
        setPicked((keys) =>
          keys.includes(key) ? keys.filter((k) => k !== key) : keys.length >= GROUP_CHAT_MAX ? keys : [...keys, key],
        );
      const viewer = relaySnapshot.viewer;
      const origin = relaySnapshot.origin;
      const chatWith = () => {
        const to = selected;
        setPicked([]);
        void openGroupDraft(ctx.navigation, { viewer, communityOrigin: origin }, to);
      };
      const selectionBar = selected.length
        ? h(
            "div",
            {
              "data-agents-selection": "",
              style: { display: "flex", alignItems: "center", gap: "var(--space-2)", paddingTop: "var(--space-2)", flexShrink: 0, flexWrap: "wrap" },
            },
            viewer && origin
              ? h("button", { type: "button", "data-agents-chat-with": "", onClick: chatWith }, `Chat with ${selected.length}`)
              : null,
            h("button", { type: "button", "data-agents-clear": "", onClick: () => setPicked([]) }, "Clear"),
            full
              ? h("span", { "data-agents-limit": "", style: { ...muted, fontSize: "0.75rem" } }, `Up to ${GROUP_CHAT_MAX} agents per chat.`)
              : null,
          )
        : null;

      // The widget fills the frame exactly, so the frame never scrolls; the
      // list scrolls itself, vertically only, when its rows overflow.
      return h(
        "div",
        { style: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0, overflow: "hidden" } },
        heading,
        h(
          "ul",
          // Right padding keeps the Working/Idle status clear of the scrollbar.
          {
            "data-agents-list": "",
            style: {
              listStyle: "none",
              margin: 0,
              padding: 0,
              paddingRight: "var(--space-2)",
              flex: "1 1 auto",
              minHeight: 0,
              overflowX: "hidden",
              overflowY: "auto",
            },
          },
          sortAgentsByActivity(snapshot.agents, working, latestChatByAgent(list, relaySnapshot.viewer)).map((agent) => {
            const isWorking = working.has(agent.pubkey);
            const avatar = agent.picture
                ? h("img", {
                    src: agent.picture,
                    alt: "",
                    width: 24,
                    height: 24,
                    style: { borderRadius: 6, objectFit: "cover", flexShrink: 0 },
                  })
                : h(
                    "span",
                    {
                      "aria-hidden": true,
                      style: {
                        width: 24,
                        height: 24,
                        borderRadius: 6,
                        flexShrink: 0,
                        display: "grid",
                        placeItems: "center",
                        fontSize: "0.75rem",
                        background: "var(--surface-categorical-blue)",
                        color: "var(--text-primary)",
                      },
                    },
                    agent.name.trim().charAt(0).toUpperCase() || "?",
                  );
            return h(
              AgentRow,
              {
                key: agent.pubkey,
                agent,
                onOpen: () => setOpenAgent(agent.pubkey),
                avatar,
                selected: selected.includes(agent.pubkey),
                selecting: selected.length > 0,
                canSelect: !full,
                onToggle: toggle,
              },
              h(
                "span",
                {
                  style: {
                    flex: 1,
                    minWidth: 0,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    color: "var(--text-primary)",
                  },
                },
                agent.name,
              ),
              h(
                "span",
                {
                  "data-status": isWorking ? "working" : "idle",
                  style: {
                    display: "flex",
                    alignItems: "center",
                    gap: "0.375rem",
                    fontSize: "0.75rem",
                    flexShrink: 0,
                    ...muted,
                  },
                },
                h("span", {
                  "aria-hidden": true,
                  style: {
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: isWorking ? "var(--icon-success)" : "var(--border-standard)",
                  },
                }),
                isWorking ? "Working" : "Idle",
              ),
            );
          }),
        ),
        selectionBar,
        shown
          ? h(AgentWindow, {
              agent: shown,
              isWorking: working.has(shown.pubkey),
              pins,
              onClose: () => setOpenAgent(null),
            })
          : null,
      );
    },
  };
}

// Agent window: clicking an agent row opens Buzz's own Dialog
// (`ui.Dialog`, which owns the portal, focus, Escape and outside clicks),
// titled with the agent's name and working/idle state. It lists the Solo chats
// the agent is a member of (the relay's signed roster, `channel.members`),
// from the same reads as the workspaces widget: chats it's working in now
// first and marked, then newest first, up to 8. Clicking one opens it. New
// chat opens Messages' New chat page with the agent picked. Berd has no agent window, so
// the rows copy the workspaces widget's.
const AGENT_WINDOW_CHATS = 8;
const AGENT_WINDOW_CSS =
  "[data-agent-window-row] { transition: border-color 150ms ease; } [data-agent-window-row]:hover, [data-agent-window-row]:has(:focus-visible) { border-color: var(--border-prominent, var(--text-secondary)); } [data-agent-window-chat]:focus-visible { outline: none; } [data-agent-window-photo][data-initial]::before { content: attr(data-initial); }" +
  // New chat and Edit agent are Home's pills (inversePill, and the
  // outline pill), in CSS rather than inline so hover and keyboard focus can
  // light them: the pin menu's 85% fill on the black pill, an inset fill on
  // the outline one, and the grey focus ring both use.
  " [data-agent-window-action] { display: inline-flex; align-items: center; height: 32px; padding: 0 1rem; border-radius: 9999px; font: inherit; font-size: 0.875rem; line-height: 1.25rem; cursor: pointer; outline: 1px solid transparent; outline-offset: 2px; transition: background-color 150ms ease, outline-color 150ms ease, transform 75ms ease; }" +
  " [data-agent-window-new-chat] { border: 0; background: var(--surface-inverse); color: var(--text-inverse); }" +
  " [data-agent-window-new-chat]:hover, [data-agent-window-new-chat]:focus-visible { background: color-mix(in srgb, var(--surface-inverse) 85%, transparent); }" +
  " [data-agent-window-edit] { border: 1px solid var(--border-standard); background: transparent; color: var(--text-primary); }" +
  " [data-agent-window-edit]:hover, [data-agent-window-edit]:focus-visible { background: var(--surface-inset, rgb(0 0 0 / 0.06)); }" +
  " [data-agent-window-action]:hover, [data-agent-window-action]:focus-visible { outline-color: var(--border-standard); }" +
  " [data-agent-window-action]:active { transform: scale(0.97); }";

// A short confirmation at the bottom of the screen ("Conversation pinned").
// Buzz 1.0.14 gives plugins no toast API, so it's a fixed element on
// document.body (outside the Home camera's transform), gone after 2 s.
function showHomeToast(text) {
  if (typeof document === "undefined") return;
  document.querySelector("[data-home-toast]")?.remove();
  const toast = document.createElement("div");
  toast.setAttribute("data-home-toast", "");
  toast.setAttribute("role", "status");
  toast.textContent = text;
  Object.assign(toast.style, {
    position: "fixed", left: "50%", bottom: "24px", transform: "translateX(-50%)", zIndex: "2147483647",
    padding: "0.5rem 1rem", borderRadius: "9999px", background: "var(--surface-inverse, #111)", color: "var(--text-inverse, #fff)",
    fontSize: "0.875rem", lineHeight: "1.25rem", boxShadow: "0 4px 16px rgb(0 0 0 / 0.2)", pointerEvents: "none",
    opacity: "0", transition: "opacity 150ms ease",
  });
  document.body.appendChild(toast);
  const raf = globalThis.requestAnimationFrame ?? ((fn) => setTimeout(fn, 0));
  raf(() => (toast.style.opacity = "1"));
  setTimeout(() => {
    toast.style.opacity = "0";
    setTimeout(() => toast.remove(), 200);
  }, 2000);
}

// The threads an agent replied in, for its See chats window. A thread
// with an agent is a thread in a channel the viewer is in where that agent
// posted a reply. Buzz 1.0.14 has no thread list, so this is
// one bounded relay read of the agent's newest messages through the session's
// public `read` (RelaySnapshot.session, as bundled plugins read: an `authors`
// read of chat kinds keeps only channels the viewer can see), grouped by
// thread root (NIP-10 markers, relay/thread-reference.ts), then one read of
// those roots by id for their text. Newest agent reply first.
const THREAD_KINDS = [9, 40002, 40008];
const AGENT_THREAD_READ = 100;
const THREAD_NAME_CHARS = 120;

// relay/thread-reference.ts readReference: the last marked root/reply wins; a
// lone root is not a reply.
function threadReferenceOf(tags) {
  let root;
  let reply;
  for (const [name, value, , marker] of tags ?? []) {
    if (name !== "e" || !value || !/^[0-9a-f]{64}$/i.test(value)) continue;
    if (marker === "root") root = value.toLowerCase();
    if (marker === "reply") reply = value.toLowerCase();
  }
  return reply ? { rootId: root ?? reply } : undefined;
}

// Whether the viewer is in this channel (eligibleSolo's membership rule).
function viewerIn(channel, viewer) {
  if (!channel || channel.archived || !viewer) return false;
  const membership = channel.viewerMembership;
  return membership ? membership.pubkey === viewer && membership.joined : !!channel.members?.includes(viewer);
}

// Reads at most `limit` events; halves `limit` while the relay says the
// answer is over its read budget, as Buzz's own catalog reads do.
async function boundedRead(session, filter, limit, signal) {
  for (;;) {
    try {
      return await session.read([{ ...filter, limit }], { signal });
    } catch (error) {
      if (/read budget/.test(error?.message ?? "") && limit > 1) {
        limit = Math.floor(limit / 2);
        continue;
      }
      throw error;
    }
  }
}

// `{ status: "loading" | "ready" | "error", threads }`; each thread is
// `{ rootId, channelId, lastAt, name, createdAt }` (name "" when the root
// couldn't be read). Off (`enabled` false): ready with none.
// With `channelIds` (ids joined by ","; a workspace's chats) it reads the
// newest messages in those chats instead (`#h`), any author, the same way.
function useAgentThreads(React, session, agent, enabled, channelIds) {
  const [state, setState] = React.useState(() => ({ status: enabled ? "loading" : "ready", threads: [] }));
  React.useEffect(() => {
    const inChats = channelIds === undefined ? null : new Set(channelIds.split(",").filter(Boolean));
    if (!enabled || (inChats ? !inChats.size : !agent) || typeof session?.read !== "function") {
      setState({ status: "ready", threads: [] });
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    setState({ status: "loading", threads: [] });
    (async () => {
      const filter = inChats ? { kinds: THREAD_KINDS, "#h": [...inChats] } : { kinds: THREAD_KINDS, authors: [agent] };
      const replies = await boundedRead(session, filter, AGENT_THREAD_READ, signal);
      const byRoot = new Map();
      for (const event of replies ?? []) {
        if (!inChats && event.pubkey !== agent) continue;
        const ref = threadReferenceOf(event.tags);
        const channels = (event.tags ?? []).filter(([name]) => name === "h");
        if (!ref || channels.length !== 1 || !channels[0][1]) continue;
        if (inChats && !inChats.has(channels[0][1])) continue;
        const current = byRoot.get(ref.rootId);
        if (!current || event.created_at > current.lastAt)
          byRoot.set(ref.rootId, { rootId: ref.rootId, channelId: channels[0][1], lastAt: event.created_at });
      }
      const ids = [...byRoot.keys()];
      let roots = [];
      if (ids.length)
        try {
          roots = await session.read([{ ids, kinds: THREAD_KINDS, limit: ids.length }], { signal });
        } catch (error) {
          if (signal.aborted) throw error;
          roots = []; // names fall back to "Thread"
        }
      const rootById = new Map((roots ?? []).map((event) => [event.id, event]));
      const threads = [...byRoot.values()].map((thread) => {
        const root = rootById.get(thread.rootId);
        return {
          ...thread,
          name: (root?.content ?? "").replace(/\s+/g, " ").trim().slice(0, THREAD_NAME_CHARS),
          createdAt: root?.created_at,
        };
      });
      if (!signal.aborted) setState({ status: "ready", threads });
    })().catch((error) => {
      if (signal.aborted) return;
      console.warn("[buzz-home] Could not list threads:", error);
      setState({ status: "error", threads: [] });
    });
    return () => controller.abort();
  }, [session, agent, enabled, channelIds]);
  return state;
}

// The viewer's chats with `agent`: Solo chats it's a member of (eligibleSolo)
// and unarchived DMs it's in (ChannelSummary.participants).
function chatWithAgent(channel, viewer, agent) {
  if (eligibleSolo(channel, viewer) && channel.members?.includes(agent)) return true;
  return channel.channelType === "dm" && !channel.archived && (channel.participants ?? channel.members ?? []).includes(agent);
}

// The channels where `agent` is working now, from the same evidence as
// workingAgentKeys, keyed by channel.
function agentWorkingChannels(session, agent) {
  const activity = session.agentActivity.snapshot();
  const ids = new Set();
  for (const row of activity.local ?? [])
    if (row.agent === agent && (row.state === "waiting" || row.state === "working") && row.channelId)
      ids.add(row.channelId);
  if (activity.status === "listening") {
    for (const turn of activity.turns)
      if (turn.agent === agent && turn.state === "working" && turn.channelId) ids.add(turn.channelId);
    for (const entry of activity.typing)
      if (entry.agent === agent && entry.working && entry.channelId) ids.add(entry.channelId);
  }
  for (const entry of session.typing?.snapshot() ?? [])
    if (entry.pubkey === agent && entry.channelId) ids.add(entry.channelId);
  return [...ids].sort().join(",");
}

function createAgentWindow(React, ctx) {
  const h = React.createElement;
  const muted = { color: "var(--text-secondary)" };
  const ui = ctx.reflect?.get?.("ui");
  const stop = (event) => event.stopPropagation();

  // Without the host's Dialog: a plain card over the page that closes on
  // Escape or a pointer-down outside it.
  function PlainDialog({ title, children, onOpenChange }) {
    const ref = React.useRef(null);
    useDismiss(React, ref, React.useCallback(() => onOpenChange(false), [onOpenChange]));
    return h(
      "div",
      {
        ref,
        role: "dialog",
        "aria-modal": true,
        "aria-label": typeof title === "string" ? title : undefined,
        className: "ui-card",
        style: {
          position: "fixed",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          zIndex: 60,
          width: 420,
          maxWidth: "calc(100% - 48px)",
          maxHeight: "calc(100% - 48px)",
          overflow: "auto",
          padding: "var(--space-panel-inset, 16px)",
          boxShadow: "0 8px 24px rgb(0 0 0 / 0.18)",
        },
      },
      h("h2", { style: { margin: "0 0 var(--space-3)", fontSize: "1rem", fontWeight: 600 } }, title),
      children,
    );
  }
  const Dialog = ui?.Dialog ?? PlainDialog;

  // A pinned row's pin fills solid.
  const pinIcon = (filled) => h(
    "svg",
    { "aria-hidden": true, width: 14, height: 14, viewBox: "0 0 24 24", fill: filled ? "currentColor" : "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
    // Lucide's Pin.
    h("path", { d: "M12 17v5" }),
    h("path", { d: "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" }),
  );

  // A thread row's channel, named as its pins name it: `#name` for a
  // channel, a Solo chat's own name, else the chat's members.
  function ThreadChannel({ session, viewer, chat }) {
    const details = useChatDetails(React, session, viewer, chat, false);
    const stream = chat.channelType !== "dm" && chat.channelType !== "solo";
    return h("span", { "data-thread-channel": "" }, stream ? `#${chatName(chat)}` : soloTitle(chat) || details.defaultName);
  }

  // A chat row is a mini chat pin, in Home's card (`ui-card`): the
  // chat pin's own face (chatPinFace, useChatDetails, useUnreadCount,
  // chatPinFooter) with Working beside the badge, and the row's pin button
  // to its right. The card already has Buzz's standard border, so hover or
  // keyboard focus darkens it to Buzz's prominent border.
  function ChatRow({ session, viewer, chat, preferences, busy, onOpen, pinButton, idle }) {
    const details = useChatDetails(React, session, viewer, chat, true);
    const count = useUnreadCount(React, session, { kind: "channel", channelId: chat.id });
    return h(
      "li",
      {
        "data-agent-window-row": chat.id,
        className: "ui-card",
        style: { display: "flex", alignItems: "flex-start", minWidth: 0, margin: 0, padding: 0, overflow: "hidden" },
      },
      h(
        "button",
        {
          type: "button",
          "data-agent-window-chat": chat.id,
          "data-working": busy ? "true" : undefined,
          onClick: onOpen,
          style: {
            flex: 1,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            gap: 4,
            margin: 0,
            padding: "var(--space-3)",
            border: 0,
            borderRadius: 0,
            background: "none",
            color: "var(--text-primary)",
            font: "inherit",
            textAlign: "left",
            cursor: idle ? "default" : "pointer",
          },
        },
        ...chatPinFace(React, {
          name: h("span", { "data-chat-title": "", style: { ...pinLine, flex: 1, fontSize: "0.875rem", fontWeight: 500, lineHeight: "1.25rem" } }, soloTitle(chat) || details.defaultName), // a Solo chat shows its own name
          count,
          status: busy
            ? h(
                "span",
                { style: { display: "inline-flex", alignItems: "center", gap: "0.375rem", fontSize: "0.75rem", flexShrink: 0, color: "var(--text-success, var(--text-secondary))" } },
                h("span", { "aria-hidden": true, style: { width: 8, height: 8, borderRadius: "50%", background: "var(--icon-success)" } }),
                "Working",
              )
            : null,
          last: details.last,
          clamp: blurbClamp({}), // two lines, as a default-size chat pin
          footer: chatPinFooter(chat, details.last, preferences),
          roster: details.roster,
        }),
      ),
      pinButton,
    );
  }

  // `pins` (from the widget frame) adds a chat pin widget for a chat row;
  // without it the rows have no pin button. `isWorking` defaults to whether
  // the agent is working in any chat.
  // `switchPin` (a chat or message pin's Switch) lists DMs too and
  // turns each row's pin, chat or thread, into "Pin here":
  // `{ chatId?, threadId?, set(type, state), members? }` (see switchWindowFor).
  // With `members` (a DM pin: its other members' keys, sorted and joined by
  // ",") the rows are the chats with exactly those members. `agent.person`
  // (no agent among them) hides Working/Idle, New chat and Edit agent.
  // `workspace` (`{ id, name }`, a workspace tile; no `agent`) lists that
  // workspace's chats and the threads in them, newest first, with New chat
  // filed there: Buzz's New chat editor (`visit`, the page's navigation)
  // with the workspace picked, else Messages' New chat page with it.
  function AgentWindow({ agent, workspace, visit, isWorking: working, pins, switchPin, allChats, onClose }) {
    const read = () => ctx.relay.snapshot();
    const relaySnapshot = React.useSyncExternalStore(ctx.relay.subscribe, read, read);
    const session = relaySnapshot.session;
    const list = React.useSyncExternalStore(
      session.channels.subscribeList,
      session.channels.list,
      session.channels.list,
    );
    const subscribeWorking = React.useCallback(
      (listener) => {
        const stopActivity = session.agentActivity.subscribe(listener);
        const stopTyping = session.typing?.subscribe?.(listener) ?? (() => {});
        return () => {
          stopActivity();
          stopTyping();
        };
      },
      [session],
    );
    const readWorking = () => (workspace ? "" : agentWorkingChannels(session, agent.pubkey));
    const workingIn = new Set(
      React.useSyncExternalStore(subscribeWorking, readWorking, readWorking)
        .split(",")
        .filter(Boolean),
    );

    const prefsStore = session.sidebarPreferences;
    const readPrefs = () => prefsStore?.snapshot?.();
    const preferences = React.useSyncExternalStore(prefsStore?.subscribe ?? noStore, readPrefs, readPrefs);
    React.useEffect(() => {
      if (list.status === "ready") void Promise.resolve(prefsStore?.ensure?.()).catch(() => {});
    }, [prefsStore, list.status]);

    const isWorking = working ?? workingIn.size > 0;
    const viewer = relaySnapshot.viewer;
    const origin = relaySnapshot.origin;
    const now = Date.now();
    const chats =
      list.status === "ready"
        ? list.channels
            .filter((channel) =>
              workspace
                ? eligibleSolo(channel, viewer) && preferences?.data?.assignments?.[channel.id] === workspace.id
                : switchPin?.members
                ? (eligibleSolo(channel, viewer) || (channel.channelType === "dm" && !channel.archived)) &&
                  chatOthers(channel, viewer).sort().join(",") === switchPin.members
                : allChats || switchPin
                ? chatWithAgent(channel, viewer, agent.pubkey)
                : eligibleSolo(channel, viewer) && channel.members?.includes(agent.pubkey),
            )
            .sort((a, b) => workingIn.has(b.id) - workingIn.has(a.id) || compareRecent(a, b))
        : [];

    // The agent's threads beside its chats, with All · Chats · Threads
    // tabs (All by default). Not for a pin whose chat has no agent
    // (switchPin.members).
    const withThreads = !switchPin?.members;
    const [tab, setTab] = React.useState("all");
    const threadList = useAgentThreads(
      React,
      session,
      agent?.pubkey,
      withThreads,
      workspace ? chats.map((chat) => chat.id).sort().join(",") : undefined,
    );
    const NewChat = ctx.conversation?.ui?.NewChat;
    const [composing, setComposing] = React.useState(false);
    const channelOf = new Map(list.status === "ready" ? list.channels.map((channel) => [channel.id, channel]) : []);
    const threads = threadList.threads
      .filter((thread) => viewerIn(channelOf.get(thread.channelId), viewer))
      .sort((a, b) => b.lastAt - a.lastAt || a.rootId.localeCompare(b.rootId));
    const chatItems = chats.map((chat) => ({ key: chat.id, chat }));
    const threadItems = threads.map((thread) => ({ key: thread.rootId, thread, chat: channelOf.get(thread.channelId) }));
    // All: chats it's working in first (as before), then newest first.
    const itemAt = (item) => (item.thread ? item.thread.lastAt : recentAt(item.chat) ?? 0);
    const shownTab = withThreads ? tab : "chats";
    const items = (
      shownTab === "chats"
        ? chatItems
        : shownTab === "threads"
          ? threadItems
          : [...chatItems, ...threadItems].sort(
              (a, b) => (!b.thread && workingIn.has(b.chat.id)) - (!a.thread && workingIn.has(a.chat.id)) || itemAt(b) - itemAt(a),
            )
    ).slice(0, AGENT_WINDOW_CHATS);

    // Opening a row reads it, as a chat pin click does (markPinRead).
    const open = (channelId) => {
      onClose();
      markPinRead(session, { kind: "channel", channelId });
      void ctx.navigation.open({
        version: 1,
        kind: "conversation",
        scope: { viewer, communityOrigin: origin },
        channelId,
      });
    };

    // The agent's photo (its still picture: a pack avatar's poster),
    // name and Working/Idle.
    const photo = agent?.picture ? avatarAnimation(agent.picture)?.poster ?? agent.picture : null;
    const title = workspace ? h("span", { "data-workspace-window-title": "" }, workspace.name) : h(
      "span",
      { style: { display: "inline-flex", alignItems: "center", gap: "var(--space-3)", minWidth: 0 } },
      photo
        ? h("img", { "data-agent-window-photo": "", src: photo, alt: "", draggable: false, style: { width: 36, height: 36, borderRadius: 8, objectFit: "cover", flexShrink: 0 } })
        : h(
            "span",
            // The initial comes from CSS (AGENT_WINDOW_CSS), so the title's
            // text stays the agent's name and state.
            { "data-agent-window-photo": "", "data-initial": agent.name?.trim().charAt(0).toUpperCase() || "?", "aria-hidden": true, style: { width: 36, height: 36, borderRadius: 8, flexShrink: 0, display: "grid", placeItems: "center", fontSize: "1rem", fontWeight: 500, background: "var(--surface-categorical-blue)", color: "var(--text-primary)" } },
          ),
      h("span", { style: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, agent.name),
      agent.person ? null : h(
        "span",
        {
          "data-agent-window-status": isWorking ? "working" : "idle",
          style: { display: "inline-flex", alignItems: "center", gap: "0.375rem", fontSize: "0.75rem", fontWeight: 400, ...muted },
        },
        h("span", {
          "aria-hidden": true,
          style: {
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: isWorking ? "var(--icon-success)" : "var(--border-standard)",
          },
        }),
        isWorking ? "Working" : "Idle",
      ),
    );

    // No public 1.0.14 API creates a Solo chat before its first message, so
    // New chat opens Messages' own New chat page with this agent picked (the
    // plugin guide's `solo-draft` route; Buzz channel-navigation/routes.ts
    // soloDraftTarget). Its first Send creates the chat.
    const newChat = () => {
      if (workspace && NewChat && visit) return setComposing(true);
      onClose();
      void ctx.navigation.open({
        version: 1,
        kind: "page",
        pluginId: "buzz.channels",
        pageId: "channels",
        scope: { viewer, communityOrigin: origin },
        route: { version: 1, params: workspace ? { kind: "solo-draft", project: workspace.id } : { kind: "solo-draft", agent: agent.pubkey } },
      });
    };
    // Edit agent: 1.0.14's Agents page has no edit-only route (bundled/agents/
    // routes.ts takes agent, team, card, provider or revision), so it opens
    // the agent's own page there (routes.ts agentTarget).
    const editAgent = () => {
      onClose();
      void ctx.navigation.open({
        version: 1,
        kind: "page",
        pluginId: "buzz.agents",
        pageId: "agents",
        route: { version: 1, params: { agent: agent.pubkey } },
      });
    };
    const actions = agent?.person ? null : h(
      "div",
      { style: { display: "flex", gap: "var(--space-2)", marginBottom: "var(--space-3)" } },
      viewer && origin
        ? h("button", { type: "button", "data-agent-window-new-chat": "", "data-agent-window-action": "", onClick: newChat }, "New chat")
        : null,
      workspace ? null : h("button", { type: "button", "data-agent-window-edit": "", "data-agent-window-action": "", onClick: editAgent }, "Edit agent"),
    );
    const rowPinStyle = (pinned) => ({
      flexShrink: 0,
      width: 24,
      height: 24,
      margin: "var(--space-2) var(--space-2) 0 0",
      padding: 0,
      border: 0,
      borderRadius: 6,
      background: "none",
      display: "grid",
      placeItems: "center",
      color: pinned ? "var(--text-primary)" : "var(--text-secondary)",
      cursor: pinned ? "default" : "pointer",
    });

    // A thread row opens the thread at its root, as a message pin does;
    // its pin adds a message pin for the root (the pinned-thread widget).
    const openThread = (thread) => {
      onClose();
      markPinRead(session, { kind: "thread", channelId: thread.channelId, rootId: thread.rootId });
      void ctx.navigation.open({
        version: 1,
        kind: "conversation",
        scope: { viewer, communityOrigin: origin },
        channelId: thread.channelId,
        messageId: thread.rootId,
        threadRootId: thread.rootId,
      });
    };
    const threadRow = (thread, chat) => {
      const name = thread.name || "Thread";
      const pinState = { channelId: thread.channelId, messageId: thread.rootId };
      const pinned = switchPin ? switchPin.threadId === thread.rootId : !!pins?.has(MESSAGE_KIND, pinState);
      // The agent goes with the pin, so its Switch opens this window again.
      const threadState = {
        ...pinState,
        channelName: chat ? chatName(chat) : "",
        preview: thread.name.slice(0, MESSAGE_PREVIEW_CHARS) || "Thread",
        ...(Number.isFinite(thread.createdAt) ? { createdAt: thread.createdAt } : {}),
        ...(!agent || agent.person ? {} : { agentPubkey: agent.pubkey }),
      };
      // In a Switch, the row itself switches the pin (as its pin button
      // does); the current pin's row does nothing.
      const switchHere = () => {
        if (pinned) return;
        switchPin.set(MESSAGE_KIND, threadState);
        onClose();
        showHomeToast("Pin switched");
      };
      return h(
        "li",
        { key: thread.rootId, "data-agent-window-row": thread.rootId, className: "ui-card", style: { display: "flex", alignItems: "flex-start", minWidth: 0, margin: 0, padding: 0, overflow: "hidden" } },
        h(
          "button",
          {
            type: "button",
            "data-agent-window-thread": thread.rootId,
            onClick: switchPin ? switchHere : () => openThread(thread),
            style: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4, margin: 0, padding: "var(--space-3)", border: 0, borderRadius: 0, background: "none", color: "var(--text-primary)", font: "inherit", textAlign: "left", cursor: switchPin && pinned ? "default" : "pointer" },
          },
          h(
            "span",
            { style: { display: "flex", alignItems: "center", gap: 8, minWidth: 0 } },
            h("span", { "aria-hidden": true, style: { color: "var(--text-secondary)", fontSize: "0.875rem" } }, "🧵"),
            h("span", { "data-thread-title": "", title: name, style: { ...pinLine, flex: 1, fontSize: "0.875rem", fontWeight: 500, lineHeight: "1.25rem" } }, name),
          ),
          h(
            "span",
            { "data-thread-footer": "", style: { ...pinLine, fontSize: "0.6875rem", color: "var(--text-tertiary, var(--text-secondary))" } },
            chat ? h(ThreadChannel, { session, viewer, chat }) : null,
            chat ? " · " : "",
            relativeTime(thread.lastAt, now),
          ),
        ),
        switchPin || pins
          ? h(
              "button",
              {
                type: "button",
                "data-agent-window-pin": thread.rootId,
                "aria-label": switchPin
                  ? pinned ? `Thread ${name} is pinned here` : `Pin thread ${name} here`
                  : pinned ? `Thread ${name} is pinned to Home` : `Pin thread ${name} to Home`,
                title: switchPin ? (pinned ? "Pinned here" : "Pin here") : pinned ? "Pinned to Home" : "Pin to Home",
                disabled: pinned,
                onClick: () => {
                  if (switchPin) return switchHere();
                  pins.add(MESSAGE_KIND, threadState);
                  showHomeToast("Conversation pinned");
                },
                style: rowPinStyle(pinned),
              },
              pinIcon(pinned),
            )
          : null,
      );
    };
    const tabs = withThreads
      ? h(
          "div",
          { role: "tablist", "aria-label": "Show", "data-agent-window-tabs": "", style: { display: "flex", gap: "var(--space-2)", marginBottom: "var(--space-3)" } },
          [["all", "All"], ["chats", "💬 Chats"], ["threads", "🧵 Threads"]].map(([id, label]) =>
            h(
              "button",
              {
                key: id,
                type: "button",
                role: "tab",
                "aria-selected": tab === id,
                "data-agent-window-tab": id,
                onClick: () => setTab(id),
                style: {
                  height: 28,
                  padding: "0 0.75rem",
                  borderRadius: 9999,
                  border: tab === id ? "1px solid transparent" : "1px solid var(--border-standard)",
                  background: tab === id ? "var(--surface-inverse)" : "transparent",
                  color: tab === id ? "var(--text-inverse)" : "var(--text-primary)",
                  font: "inherit",
                  fontSize: "0.8125rem",
                  cursor: "pointer",
                },
              },
              label,
            ),
          ),
        )
      : null;
    // While threads load or if they fail, a line under the list (not on Chats).
    const threadNote =
      withThreads && shownTab !== "chats" && threadList.status !== "ready"
        ? h(
            "p",
            { "data-agent-window-threads-note": threadList.status, style: { ...muted, margin: "var(--space-2) 0 0", fontSize: "0.8125rem" } },
            threadList.status === "error" ? "Threads couldn’t load." : "Loading threads…",
          )
        : null;

    let body;
    // New chat in a workspace: Buzz's editor in place of the list. Once
    // the chat exists, it opens when it's filed (openCreatedChat).
    if (composing)
      body = h(
        "div",
        { "data-workspace-window-new-chat": "", style: { userSelect: "text" } },
        h(NewChat, {
          visit,
          initialWorkspaceId: workspace.id,
          onCreated: (result) => {
            onClose();
            openCreatedChat(ctx, result);
          },
        }),
      );
    else if (list.status === "error") body = h("p", { style: { ...muted, margin: 0 } }, "Chats couldn’t load.");
    else if (list.status !== "ready") body = h("p", { style: { ...muted, margin: 0 } }, "Loading chats…");
    else
      // New chat and Edit agent sit above the list.
      body = h(
        "div",
        null,
        actions,
        tabs,
        items.length
          ? h(
              "ul",
              { "data-agent-window-chats": "", style: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "var(--space-2)", minWidth: 0 } },
              items.map(({ chat, thread }) => {
                if (thread) return threadRow(thread, chat);
                const busy = workingIn.has(chat.id);
                const pinState = { channelId: chat.id };
                const pinned = switchPin ? switchPin.chatId === chat.id : !!pins?.has("chat", pinState);
                const pinLabel = switchPin
                  ? pinned
                    ? `${chatName(chat)} is pinned here`
                    : `Pin ${chatName(chat)} here`
                  : pinned
                    ? `${chatName(chat)} is pinned to Home`
                    : `Pin ${chatName(chat)} to Home`;
                // In a Switch, the row itself switches the pin; the current
                // pin's row does nothing.
                const switchHere = () => {
                  if (pinned) return;
                  switchPin.set("chat", { channelId: chat.id });
                  onClose();
                  showHomeToast("Pin switched");
                };
                return h(ChatRow, {
                  key: chat.id,
                  session,
                  viewer,
                  chat,
                  preferences,
                  busy,
                  onOpen: switchPin ? switchHere : () => open(chat.id),
                  idle: !!switchPin && pinned,
                  pinButton:
                    switchPin || pins
                      ? h(
                          "button",
                          {
                            type: "button",
                            "data-agent-window-pin": chat.id,
                            "aria-label": pinLabel,
                            title: switchPin ? (pinned ? "Pinned here" : "Pin here") : pinned ? "Pinned to Home" : "Pin to Home",
                            disabled: pinned,
                            onClick: () => {
                              if (switchPin) return switchHere();
                              pins.add("chat", pinState);
                              showHomeToast("Conversation pinned");
                            },
                            style: rowPinStyle(pinned),
                          },
                          pinIcon(pinned),
                        )
                      : null,
                });
              }),
            )
          : threadNote
            ? null
            : h(
                "p",
                { "data-agent-window-empty": "", style: { ...muted, margin: 0 } },
                workspace
                  ? shownTab === "threads" ? `No threads in ${workspace.name} yet.` : `No chats in ${workspace.name} yet.`
                  : shownTab === "threads" ? `No threads with ${agent.name} yet.` : `No chats with ${agent.name} yet.`,
              ),
        threadNote,
      );

    // The dialog renders in a portal, but React events still bubble to the
    // widget frame and the canvas; stop presses and right-clicks here so they
    // don't start a drag or open the Pin menu.
    return h(
      "span",
      { "data-agent-window": workspace ? "" : agent.pubkey, "data-workspace-window": workspace?.id, onPointerDown: stop, onContextMenu: stop },
      h("style", null, AGENT_WINDOW_CSS),
      h(Dialog, { open: true, onOpenChange: (next) => !next && onClose(), title }, body),
    );
  }

  // Switch on a workspace tile or an agent card: the same window with one
  // row per choice (`options`: `{ key, label, current }`). A row is "Pin
  // here"; the pin's own choice shows "Pinned here", disabled.
  function PickWindow({ title, options, empty, onPick, onClose }) {
    return h(
      "span",
      { "data-switch-window": "", onPointerDown: stop, onContextMenu: stop },
      h("style", null, AGENT_WINDOW_CSS),
      h(
        Dialog,
        { open: true, onOpenChange: (next) => !next && onClose(), title },
        options.length
          ? h(
              "ul",
              { style: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "var(--space-2)", minWidth: 0 } },
              options.map((option) =>
                h(
                  "li",
                  { key: option.key, "data-agent-window-row": option.key, className: "ui-card", style: { display: "flex", minWidth: 0, margin: 0, padding: 0, overflow: "hidden" } },
                  h(
                    "button",
                    {
                      type: "button",
                      "data-switch-option": option.key,
                      "aria-label": option.current ? `${option.label} is pinned here` : `Pin ${option.label} here`,
                      title: option.current ? "Pinned here" : "Pin here",
                      disabled: option.current,
                      onClick: () => onPick(option.key),
                      style: { flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 8, margin: 0, padding: "var(--space-3)", border: 0, borderRadius: 0, background: "none", color: "var(--text-primary)", font: "inherit", textAlign: "left", cursor: option.current ? "default" : "pointer" },
                    },
                    h("span", { style: { ...pinLine, flex: 1, fontSize: "0.875rem", fontWeight: 500, lineHeight: "1.25rem" } }, option.label),
                    h("span", { style: { display: "grid", placeItems: "center", color: option.current ? "var(--text-primary)" : "var(--text-secondary)" } }, pinIcon(option.current)),
                  ),
                ),
              ),
            )
          : h("p", { style: { ...muted, margin: 0 } }, empty),
      ),
    );
  }
  AgentWindow.Pick = PickWindow;
  return AgentWindow;
}

// Agent pin: one agent as its own animated Buzz character, its name below
// (berd widgets/AgentPinWidget.tsx). A pack avatar's picture is its CDN
// poster, `…/poster/<pack>/<id>.png`; its animation is the same path under
// `webm/` (`.webm`) or `hevc/` (`.mp4`) on that host (Buzz 1.0.14
// src/features/agents/avatar-packs/catalog.json). It plays as Buzz's
// PackedAgentAvatar does: looping, muted, the poster until the first frame,
// alpha HEVC first on Apple WebKit, and the still picture under reduced
// motion or when playback fails. Any other picture shows still. Clicking the
// character opens a menu: New chat, See chats (the agent's chats window) and
// Agent settings. A drag opens nothing, as Berd's activation guard.
// The agent pin's hidden menu trigger: a 1px point, so the menu opens at it.
const AGENT_MENU_CSS =
  "[data-agent-menu-anchor] button { width: 1px !important; height: 1px !important; min-width: 0 !important; min-height: 0 !important; padding: 0 !important; border: 0 !important; overflow: hidden !important; }";
const AVATAR_CDN = "https://dwwgwmfqqjotj.cloudfront.net";
const POSTER_PATH = /^(\/.*)?\/poster\/([^/]+)\/([^/]+)\.png$/;

function avatarAnimation(picture) {
  let url;
  try {
    url = new URL(picture);
  } catch {
    return null;
  }
  const match = url.origin === AVATAR_CDN && POSTER_PATH.exec(url.pathname);
  if (!match) return null;
  const [, base = "", pack, id] = match;
  return {
    poster: `${AVATAR_CDN}${url.pathname}`,
    webm: `${AVATAR_CDN}${base}/webm/${pack}/${id}.webm`,
    hevc: `${AVATAR_CDN}${base}/hevc/${pack}/${id}.mp4`,
  };
}

function createAgentPinWidget(React, ctx) {
  const { agents, navigation, relay } = ctx;
  const h = React.createElement;
  const AgentWindow = createAgentWindow(React, ctx);
  const ui = ctx.reflect?.get?.("ui");
  const fill = { width: "100%", height: "100%", objectFit: "contain", pointerEvents: "none" };

  function Character({ agent }) {
    const media = agent.picture ? avatarAnimation(agent.picture) : null;
    const video = React.useRef(null);
    const [ready, setReady] = React.useState(false);
    const [failed, setFailed] = React.useState(false);
    const reducedMotion = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    React.useEffect(() => {
      setReady(false);
      setFailed(false);
    }, [agent.picture]);
    React.useEffect(() => {
      const element = video.current;
      if (!element) return;
      element.muted = true;
      element.defaultMuted = true;
      void element.play?.()?.catch?.(() => {});
    }, [media?.webm, failed, reducedMotion]);

    if (!agent.picture)
      return h(
        "span",
        {
          "aria-hidden": true,
          style: {
            width: "70%",
            aspectRatio: "1",
            borderRadius: "24%",
            display: "grid",
            placeItems: "center",
            fontSize: "2rem",
            background: "var(--surface-categorical-blue)",
            color: "var(--text-primary)",
          },
        },
        agent.name.trim().charAt(0).toUpperCase() || "?",
      );
    if (!media || failed || reducedMotion)
      return h("img", { src: media?.poster ?? agent.picture, alt: "", draggable: false, "data-agent-still": true, style: fill });

    const appleWebkit =
      /^(Mac|iPhone|iPad|iPod)/.test(navigator.platform) &&
      /AppleWebKit/.test(navigator.userAgent) &&
      !/Chrome|Chromium|Edg/.test(navigator.userAgent);
    const webm = { src: media.webm, type: "video/webm" };
    const hevc = { src: media.hevc, type: 'video/mp4; codecs="hvc1"' };
    const sources = appleWebkit ? [hevc, webm] : [webm, hevc];
    return h(
      "div",
      { style: { position: "relative", width: "100%", height: "100%" } },
      ready ? null : h("img", { src: media.poster, alt: "", draggable: false, "data-agent-poster": true, style: { ...fill, position: "absolute", inset: 0 } }),
      h(
        "video",
        {
          ref: video,
          key: media.webm,
          muted: true,
          loop: true,
          autoPlay: true,
          playsInline: true,
          disablePictureInPicture: true,
          controls: false,
          preload: "auto",
          poster: media.poster,
          onLoadedData: () => setReady(true),
          onError: () => setFailed(true),
          style: { ...fill, opacity: ready ? 1 : 0 },
        },
        sources.map((source, index) =>
          h("source", {
            key: source.type,
            ...source,
            onError: index === sources.length - 1 ? () => setFailed(true) : undefined,
          }),
        ),
      ),
    );
  }

  return {
    type: "agent",
    title: "Agent",
    // Berd's agentPin is 200×220px, at least 120×132px (widgets/catalog.ts).
    defaultSize: { w: 8, h: 9 },
    minSize: { w: 5, h: 6 },
    pin: {
      menu: "Agent",
      list: () => {
        const snapshot = agents.snapshot();
        if (snapshot.status !== "ready") return [];
        return snapshot.agents.map((agent) => ({
          key: agent.pubkey,
          label: agent.name,
          state: { agentPubkey: agent.pubkey },
        }));
      },
    },
    // Right-click → Switch agent while the card's agent is listed.
    switchLabel: "Switch agent",
    switchable: (instance) => {
      const snapshot = agents.snapshot();
      return snapshot.status === "ready" && snapshot.agents.some((agent) => agent.pubkey === instance.state?.agentPubkey);
    },
    Component: function AgentPinWidget({ instance, onUpdateState, pins, switching, onSwitchDone }) {
      const readAgents = () => agents.snapshot();
      const snapshot = React.useSyncExternalStore(agents.subscribe, readAgents, readAgents);
      const readRelay = () => relay.snapshot();
      const relaySnapshot = React.useSyncExternalStore(relay.subscribe, readRelay, readRelay);
      const session = relaySnapshot.session;
      const list = React.useSyncExternalStore(
        session.channels.subscribeList,
        session.channels.list,
        session.channels.list,
      );
      const press = React.useRef(null);
      const anchor = React.useRef(null);
      const wasOpen = React.useRef(false);
      const [windowOpen, setWindowOpen] = React.useState(false);
      const [focused, setFocused] = React.useState(false);
      // The name pill highlights only while the card is hovered or has
      // keyboard focus, so it never stays lit after a click or a window close.
      const [hovered, setHovered] = React.useState(false);
      const card = React.useRef(null);
      const hover = (event) => setHovered(event.pointerType !== "touch" && !!card.current?.contains(event.target));
      const focusVisible = (event) => {
        try {
          return event.target.matches(":focus-visible");
        } catch {
          return true;
        }
      };
      // Buzz's menu closes on any pointer-down outside it, before the card's
      // own handlers run, so the card's click would open it again. This
      // listener is added at mount, so it runs before the menu's (added when
      // it opens) and still sees whether a press on the card found it open.
      const pin = React.useRef(null);
      React.useEffect(() => {
        const down = (event) => {
          if (!pin.current?.contains(event.target)) return;
          const trigger = anchor.current?.querySelector("button");
          wasOpen.current = trigger?.getAttribute("aria-expanded") === "true";
        };
        document.addEventListener("pointerdown", down, true);
        return () => document.removeEventListener("pointerdown", down, true);
      }, []);

      const pubkey = instance.state?.agentPubkey;
      const agent = snapshot.status === "ready" ? snapshot.agents.find((item) => item.pubkey === pubkey) : undefined;
      const center = { display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--text-secondary)", fontSize: "0.875rem", textAlign: "center" };
      if (snapshot.status === "error") return h("p", { style: { ...center, margin: 0 } }, "Agents couldn’t load.");
      if (snapshot.status !== "ready") return h("p", { style: { ...center, margin: 0 } }, "Loading…");
      if (!agent) return h("p", { style: { ...center, margin: 0 } }, "Agent not found.");

      const viewer = relaySnapshot.viewer;
      const origin = relaySnapshot.origin;
      const scope = { viewer, communityOrigin: origin };
      // New chat: Messages' solo-draft route, as the chats window's New chat.
      const newChat = () =>
        void navigation.open({
          version: 1,
          kind: "page",
          pluginId: "buzz.channels",
          pageId: "channels",
          scope,
          route: { version: 1, params: { kind: "solo-draft", agent: agent.pubkey } },
        });
      // Agent settings: 1.0.14's Agents page has no edit-only route (bundled/
      // agents/routes.ts takes agent, team, card, provider or revision), so it
      // opens the agent's own page there (routes.ts agentTarget).
      const settings = () =>
        void navigation.open({
          version: 1,
          kind: "page",
          pluginId: "buzz.agents",
          pageId: "agents",
          route: { version: 1, params: { agent: agent.pubkey } },
        });
      const items = [
        ...(viewer && origin ? [{ label: "New chat", onSelect: newChat }] : []),
        // Pinning a chat is the pin button on a See chats row, which adds a
        // chat pin to Home.
        { label: "See chats", onSelect: () => setWindowOpen(true) },
        { label: "Agent settings", onSelect: settings },
      ];

      // A click (not a drag) on the character opens Buzz's own menu
      // (`ui.Menu`). Its trigger is the host's button, which can't hold the
      // character and still let the frame drag it, so the trigger sits
      // hidden, shrunk to a point (AGENT_MENU_CSS) and clipped so it never
      // makes the card scroll. The card moves it to the click point (the
      // card's top for a key) and clicks it, so the menu opens right there.
      // Without `ui.Menu` (older hosts) a click opens See chats, which has
      // New chat and Edit agent too.
      const openMenu = (at) => {
        const trigger = anchor.current?.querySelector("button");
        if (!trigger) return setWindowOpen(true);
        const box = card.current?.getBoundingClientRect();
        // The card is drawn scaled by the Home camera's zoom: screen px
        // over that scale are the card's own px.
        const scale = box && card.current.offsetWidth > 0 ? box.width / card.current.offsetWidth : 1;
        const spot = at && box ? { x: (at.x - box.left) / scale, y: (at.y - box.top) / scale } : { x: (card.current?.offsetWidth ?? 0) / 2, y: 0 };
        anchor.current.style.left = `${Math.round(spot.x)}px`;
        anchor.current.style.top = `${Math.round(spot.y)}px`;
        trigger.click();
      };
      // Not a <button>: the frame doesn't start a drag on buttons, and Berd
      // drags a pin by its character. A press that moved is a drag, not a click.
      return h(
        "div",
        {
          "data-agent-pin": agent.pubkey,
          ref: card,
          // React passes the menu's and window's portal events up here too;
          // only a pointer over the card's own DOM counts, so neither leaves
          // the card lit when it closes.
          onPointerEnter: hover,
          onPointerMove: hover,
          onPointerLeave: () => setHovered(false),
          style: { position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: 6, height: "100%", minHeight: 0, overflow: "hidden" },
        },
        ui?.Menu ? h("style", null, AGENT_MENU_CSS) : null,
        h(
          "div",
          {
            ref: pin,
            "data-agent-open": agent.pubkey,
            // With ui.Menu, its hidden trigger is the keyboard stop instead.
            tabIndex: ui?.Menu ? undefined : 0,
            role: ui?.Menu ? undefined : "link",
            "aria-label": ui?.Menu ? undefined : `${agent.name}: chats`,
            onFocus: ui?.Menu ? undefined : (event) => setFocused(focusVisible(event)),
            onBlur: ui?.Menu ? undefined : () => setFocused(false),
            title: agent.name,
            onPointerDown: (event) => {
              press.current = { x: event.clientX, y: event.clientY };
            },
            onClick: (event) => {
              const start = press.current;
              press.current = null;
              const closing = wasOpen.current;
              wasOpen.current = false;
              if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) >= DRAG_THRESHOLD) return;
              // The press closed the open menu: leave it closed.
              if (closing) return;
              openMenu({ x: event.clientX, y: event.clientY });
            },
            onKeyDown: (event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              openMenu();
            },
            style: {
              flex: 1,
              minHeight: 0,
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              borderRadius: 12,
              outline: focused ? "2px solid var(--border-standard)" : "none",
            },
          },
          h(Character, { agent }),
        ),
        ui?.Menu
          ? h(
              "div",
              {
                ref: anchor,
                "data-agent-menu-anchor": "",
                // Only keyboard focus marks the card, not focus coming back after a click.
                onFocus: (event) => setFocused(focusVisible(event)),
                onBlur: () => setFocused(false),
                // left/top are set on open (openMenu), outside React's style.
                style: { position: "absolute", width: 1, height: 1, overflow: "hidden", opacity: 0, pointerEvents: "none" },
              },
              h(ui.Menu, { "aria-label": `${agent.name} menu`, items }),
            )
          : null,
        windowOpen
          ? h(AgentWindow, { agent, pins, allChats: true, onClose: () => {
                setWindowOpen(false);
                setHovered(false);
              },
            })
          : null,
        // Switch: point this card at another agent in place. The new state
        // is just the agent, so anything kept for the old one goes with it.
        switching
          ? h(AgentWindow.Pick, {
              title: "Switch agent",
              options: snapshot.agents.map((item) => ({ key: item.pubkey, label: item.name, current: item.pubkey === agent.pubkey })),
              onPick: (key) => {
                onUpdateState({ agentPubkey: key });
                onSwitchDone?.();
                setHovered(false);
                showHomeToast("Pin switched");
              },
              onClose: () => {
                onSwitchDone?.();
                setHovered(false);
              },
            })
          : null,
        h(
          "span",
          {
            "data-agent-name": true,
            "data-highlighted": hovered || focused ? "" : undefined,
            style: {
              maxWidth: "100%",
              padding: "0.25rem 0.625rem",
              borderRadius: 999,
              background: hovered || focused ? "var(--surface-base)" : "transparent",
              color: "var(--text-primary)",
              fontSize: "0.75rem",
              fontWeight: 500,
              flexShrink: 0,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            },
          },
          agent.name,
        ),
      );
    },
  };
}

// Sticky note and checklist, in Berd's warm note style (berd widgets/
// StickyNoteWidget.tsx, ChecklistWidget.tsx). Each instance keeps its content
// in its own `state`, saved with the canvas on every change. The keys below
// held the single note and checklist before Phase 3; the canvas copies them
// into the first instances once (see readInstances).
const NOTE_KEY = "buzz-home:sticky-note:v1";
const CHECKLIST_KEY = "buzz-home:checklist:v1";

function readStored(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

// True when the value was saved. A full or missing storage returns false;
// the content then lasts only until the page unmounts.
function writeStored(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (cause) {
    console.warn(`[buzz-home] Could not save ${key}.`, cause);
    return false;
  }
}

const noteSurface = {
  boxSizing: "border-box",
  height: "100%",
  padding: "var(--space-3)",
  borderRadius: 8,
  background: "var(--surface-categorical-amber)",
  color: "var(--text-primary)",
};
const plainField = {
  border: 0,
  background: "transparent",
  color: "inherit",
  font: "inherit",
  outline: "none",
  padding: 0,
};

function createStickyNoteWidget(React) {
  const h = React.createElement;
  return {
    type: "sticky-note",
    title: "Sticky note",
    defaultSize: { w: 10, h: 8 },
    minSize: { w: 8, h: 7 },
    Component: function StickyNoteWidget({ instance, onUpdateState }) {
      const [text, setText] = React.useState(() =>
        typeof instance.state?.text === "string" ? instance.state.text : "",
      );
      return h(
        "div",
        { style: noteSurface },
        h("textarea", {
          "aria-label": "Sticky note",
          placeholder: "Write a note…",
          value: text,
          onChange: (event) => {
            setText(event.target.value);
            onUpdateState({ ...instance.state, text: event.target.value });
          },
          style: { ...plainField, width: "100%", height: "100%", resize: "none" },
        }),
      );
    },
  };
}

function normalChecklist(saved) {
  const items = Array.isArray(saved?.items)
    ? saved.items.filter(
        (item) => typeof item?.id === "string" && typeof item.text === "string",
      )
    : [];
  return {
    title: typeof saved?.title === "string" ? saved.title : "",
    items: items.map((item) => ({ id: item.id, text: item.text, done: item.done === true })),
  };
}

function createChecklistWidget(React) {
  const h = React.createElement;
  return {
    type: "checklist",
    title: "Checklist",
    defaultSize: { w: 10, h: 11 },
    minSize: { w: 9, h: 7 },
    Component: function ChecklistWidget({ instance, onUpdateState }) {
      const [list, setList] = React.useState(() => normalChecklist(instance.state));
      const [draft, setDraft] = React.useState("");
      const save = (next) => {
        setList(next);
        onUpdateState(next);
      };
      // Item text edits in place, as in Berd: each item's text is a field
      // that grows with its wrapped text. Enter adds an item below it,
      // Backspace in an empty item removes it, and Escape puts back the text
      // it had when editing started (Berd has no Escape).
      const fields = React.useRef(new Map());
      const newItemField = React.useRef(null);
      const focusNext = React.useRef(null);
      const editStart = React.useRef("");
      const listRef = React.useRef(null);
      const fit = (field) => {
        field.style.height = "auto";
        field.style.height = `${field.scrollHeight}px`;
      };
      React.useLayoutEffect(() => {
        fields.current.forEach(fit);
      });
      React.useLayoutEffect(() => {
        const element = listRef.current;
        if (!element || typeof ResizeObserver !== "function") return;
        let width = 0;
        const observer = new ResizeObserver((entries) => {
          const next = entries[0]?.contentRect.width ?? 0;
          if (next === width) return;
          width = next;
          fields.current.forEach(fit);
        });
        observer.observe(element);
        return () => observer.disconnect();
      }, []);
      React.useEffect(() => {
        const target = focusNext.current;
        if (!target) return;
        focusNext.current = null;
        const field = target === "new" ? newItemField.current : fields.current.get(target);
        if (!field) return;
        field.focus();
        field.setSelectionRange?.(field.value.length, field.value.length);
      });
      const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const setItemText = (id, text) =>
        save({ ...list, items: list.items.map((other) => (other.id === id ? { ...other, text } : other)) });
      const itemKeyDown = (item) => (event) => {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          const id = newId();
          const at = list.items.findIndex((other) => other.id === item.id) + 1;
          const items = [...list.items];
          items.splice(at, 0, { id, text: "", done: false });
          focusNext.current = id;
          save({ ...list, items });
        } else if (event.key === "Backspace" && item.text.length === 0) {
          event.preventDefault();
          const at = list.items.findIndex((other) => other.id === item.id);
          focusNext.current = at > 0 ? list.items[at - 1].id : "new";
          save({ ...list, items: list.items.filter((other) => other.id !== item.id) });
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          if (item.text !== editStart.current) setItemText(item.id, editStart.current);
          event.currentTarget.blur();
        }
      };
      const add = () => {
        const text = draft.trim();
        if (!text) return;
        save({ ...list, items: [...list.items, { id: newId(), text, done: false }] });
        setDraft("");
      };
      return h(
        "div",
        { style: { ...noteSurface, display: "flex", flexDirection: "column", gap: "var(--space-2)" } },
        h("input", {
          "aria-label": "Checklist title",
          placeholder: "Checklist",
          value: list.title,
          onChange: (event) => save({ ...list, title: event.target.value }),
          // Enter in the title moves to adding items (Berd moves to the first
          // item instead). The title is already saved.
          onKeyDown: (event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            newItemField.current?.focus();
          },
          style: { ...plainField, fontWeight: 600 },
        }),
        h(
          "ul",
          { ref: listRef, style: { listStyle: "none", margin: 0, padding: 0, flex: 1, minHeight: 0, overflowY: "auto" } },
          list.items.map((item) =>
            h(
              "li",
              {
                key: item.id,
                "data-item": item.id,
                style: { display: "flex", alignItems: "flex-start", gap: "var(--space-2)", padding: "2px 0" },
              },
              h("input", {
                type: "checkbox",
                "aria-label": item.text,
                checked: item.done,
                onChange: () =>
                  save({
                    ...list,
                    items: list.items.map((other) =>
                      other.id === item.id ? { ...other, done: !other.done } : other,
                    ),
                  }),
                style: { marginTop: 3, flexShrink: 0 },
              }),
              h("textarea", {
                ref: (field) => (field ? fields.current.set(item.id, field) : fields.current.delete(item.id)),
                rows: 1,
                "aria-label": "List item",
                placeholder: "List item",
                "data-item-text": "",
                value: item.text,
                onFocus: () => (editStart.current = item.text),
                onChange: (event) => setItemText(item.id, event.target.value),
                onKeyDown: itemKeyDown(item),
                style: {
                  ...plainField,
                  flex: 1,
                  minWidth: 0,
                  margin: 0,
                  resize: "none",
                  overflow: "hidden",
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                  textDecoration: item.done ? "line-through" : undefined,
                  color: item.done ? "var(--text-secondary)" : "inherit",
                },
              }),
              h(
                "button",
                {
                  type: "button",
                  "aria-label": `Remove ${item.text}`,
                  onClick: () =>
                    save({ ...list, items: list.items.filter((other) => other.id !== item.id) }),
                  style: { ...plainField, cursor: "pointer", color: "var(--text-secondary)", lineHeight: 1 },
                },
                "×",
              ),
            ),
          ),
        ),
        h(
          "form",
          {
            onSubmit: (event) => {
              event.preventDefault();
              add();
            },
          },
          h("input", {
            ref: newItemField,
            "aria-label": "New item",
            placeholder: "Add an item",
            value: draft,
            onChange: (event) => setDraft(event.target.value),
            style: { ...plainField, width: "100%" },
          }),
        ),
      );
    },
  };
}

// Photo: Berd's widgets/PhotoWidget.tsx. Plugins get no native file dialog or
// path (Berd uses Tauri's dialog + convertFileSrc), so the picked image is
// shrunk on a canvas and kept as a data URL in the instance's state (a list
// of them), which lives in localStorage with the rest of the layout.
const PHOTO_MAX_EDGE = 1024;
// localStorage holds a few MB in all; past this a PNG is re-encoded as JPEG.
const PHOTO_MAX_CHARS = 1_500_000;
// Berd's accepted types (the dialog's extensions filter).
const PHOTO_EXTENSIONS = ["avif", "gif", "jpeg", "jpg", "png", "webp"];
const PHOTO_TYPES = ["image/avif", "image/gif", "image/jpeg", "image/png", "image/webp"];
const PHOTO_ACCEPT = [...PHOTO_TYPES, ...PHOTO_EXTENSIONS.map((ext) => `.${ext}`)].join(",");
const PHOTO_SHAPES = ["original", "square", "circle"];
const PHOTO_SHAPE_NAMES = { original: "Original", square: "Square", circle: "Circle" };
// Berd's strings (src/shared/i18n/locales/en/home.json, widgets.photo).
const PHOTO_ERRORS = {
  importFailed: "The photo could not be added.",
  unsupportedType: "Choose a PNG, JPEG, WebP, GIF, or AVIF image.",
  notSaved: "The photo could not be saved: Home’s storage is full. Try a smaller photo.",
};

// A pick waits here, by instance id, until a mounted widget takes it. Buzz
// can remount Home while the file dialog is open (a plugin reload does), and
// React drops a change event from an input it no longer shows, so the pick
// did nothing. The input's own listener still runs, so it
// leaves the result here and the widget now on screen applies it. On `window`
// so a reloaded copy of the plugin sees it too.
const PHOTO_PICKED_EVENT = "buzz-home:photo-picked";
const photoPicks = () => (window.__buzzHomePhotoPicks ??= new Map());

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The image could not be read."));
    image.src = src;
  });
}

const isPhotoFile = (file) =>
  PHOTO_TYPES.includes(file.type) ||
  PHOTO_EXTENSIONS.includes(String(file.name).split(".").pop().toLowerCase());

// The picked file as a data URL no larger than PHOTO_MAX_EDGE on its long
// side. JPEG stays JPEG; other types become PNG to keep transparency.
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!(width > 0 && height > 0)) throw new Error("The image is empty.");
    const scale = Math.min(1, PHOTO_MAX_EDGE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    let src =
      file.type === "image/jpeg"
        ? canvas.toDataURL("image/jpeg", 0.85)
        : canvas.toDataURL("image/png");
    if (src.length > PHOTO_MAX_CHARS) src = canvas.toDataURL("image/jpeg", 0.8);
    return { src, aspectRatio: width / height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// The input's change, outside React: check and shrink every picked file, then
// hand them over. A file that can't be used is skipped and named in the
// error; the others are still added.
async function takePhotoFiles(input, id, onBusy) {
  const files = [...(input.files ?? [])];
  input.value = "";
  if (!files.length) return;
  const photos = [];
  let error = null;
  onBusy(true);
  try {
    for (const file of files) {
      if (!isPhotoFile(file)) {
        error ??= PHOTO_ERRORS.unsupportedType;
        continue;
      }
      try {
        photos.push(await shrinkPhoto(file));
      } catch (cause) {
        console.warn("[buzz-home] Photo could not be added.", cause);
        error ??= PHOTO_ERRORS.importFailed;
      }
    }
  } finally {
    onBusy(false);
  }
  photoPicks().set(id, { photos, error });
  window.dispatchEvent(new window.CustomEvent(PHOTO_PICKED_EVENT, { detail: id }));
}

// Rotation (Skylight-style): each photo
// shows for `interval` seconds, in the order added, looping, with a cross-fade.
// One photo never changes.
const PHOTO_INTERVALS = [5, 10, 30, 60];
const PHOTO_DEFAULT_INTERVAL = 10;
const PHOTO_FADE_MS = 1000;
const isPhotoSrc = (src) => typeof src === "string" && src.startsWith("data:image/");
// The photos in the order added. An older widget kept its one photo
// in state.src; it reads as a list of one and is written as a list next time.
const photosOf = (state) => {
  if (Array.isArray(state?.photos)) return state.photos.filter((photo) => isPhotoSrc(photo?.src));
  return isPhotoSrc(state?.src) ? [{ src: state.src, aspectRatio: state.aspectRatio }] : [];
};
const withPhotos = (state, photos) => {
  const { src, aspectRatio, ...rest } = state ?? {};
  return { ...rest, photos };
};
const photoIntervalOf = (state) => (PHOTO_INTERVALS.includes(state?.interval) ? state.interval : PHOTO_DEFAULT_INTERVAL);
const photoShapeOf = (state) => (PHOTO_SHAPES.includes(state?.shape) ? state.shape : "original");
const nextPhotoShape = (shape) => PHOTO_SHAPES[(PHOTO_SHAPES.indexOf(shape) + 1) % PHOTO_SHAPES.length];
// The card around the photo: on unless turned off (Berd has no such option).
const photoFramedOf = (state) => state?.frame !== false;

function createPhotoWidget(React) {
  const h = React.createElement;
  const pickBox = {
    display: "flex",
    boxSizing: "border-box",
    width: "100%",
    height: "100%",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: "var(--space-3)",
    border: "1px dashed var(--border-standard)",
    borderRadius: 6,
    background: "none",
    color: "var(--text-primary)",
    font: "inherit",
    textAlign: "center",
    cursor: "pointer",
  };
  const errorText = { color: "var(--text-danger, #c62828)" };
  const toolbarPill = {
    padding: "2px 10px",
    border: "1px solid var(--border-standard)",
    borderRadius: 999,
    background: "color-mix(in srgb, var(--surface-popover) 85%, transparent)",
    color: "var(--text-primary)",
    font: "inherit",
    fontSize: "0.75rem",
    cursor: "pointer",
    transition: "opacity 150ms",
    pointerEvents: "auto",
  };
  const pressedPill = { border: "1px solid var(--surface-inverse)", background: "var(--surface-inverse)", color: "var(--text-inverse)" };
  return {
    type: "photo",
    title: "Photo",
    // Berd's catalog: 280×210 default, 168×168 minimum, in whole cells.
    defaultSize: { w: 12, h: 9 },
    minSize: { w: 7, h: 7 },
    // The canvas draws no card (background, border, shadow, padding) when this is true.
    frameless: (instance) => !photoFramedOf(instance.state),
    Component: function PhotoWidget({ instance, onUpdateState }) {
      const input = React.useRef(null);
      const [selecting, setSelecting] = React.useState(false);
      const [error, setError] = React.useState(null);
      const [hovered, setHovered] = React.useState(false);
      const [managing, setManaging] = React.useState(false);
      // Photos whose image won't load (Berd's "unavailable"): skipped in the rotation.
      const [failed, setFailed] = React.useState(() => new Set());
      const [shown, setShown] = React.useState(0);
      const photos = photosOf(instance.state);
      const available = photos.map((photo, index) => ({ photo, index })).filter(({ photo }) => !failed.has(photo.src));
      const count = available.length;
      const current = count ? shown % count : 0;
      const interval = photoIntervalOf(instance.state);
      const shape = photoShapeOf(instance.state);
      const framed = photoFramedOf(instance.state);
      const unavailable = photos.length > 0 && count === 0;

      // Only with two or more photos does a timer run.
      React.useEffect(() => {
        if (count < 2) return undefined;
        const timer = window.setInterval(() => setShown((i) => ((i % count) + 1) % count), interval * 1000);
        return () => window.clearInterval(timer);
      }, [count, interval]);

      // The latest state and save, for a pick that lands after a re-render.
      const latest = React.useRef(null);
      latest.current = { state: instance.state, onUpdateState, failed };
      // Picked photos are added after the others (Berd's "Choose another
      // photo" replaces them when none of them loads). They're saved one at
      // a time, so a full storage keeps the ones that fit.
      const apply = (pick) => {
        const { state, onUpdateState: saveState, failed: broken } = latest.current;
        setError(pick.error ?? null);
        if (!pick.photos?.length) return;
        const before = photosOf(state);
        const replace = before.length > 0 && before.every((photo) => broken.has(photo.src));
        let kept = replace ? [] : before;
        let added = 0;
        for (const photo of pick.photos) {
          if (saveState(withPhotos(state, [...kept, photo])) === false) break;
          kept = [...kept, photo];
          added++;
        }
        if (replace && added) setFailed(new Set());
        if (added < pick.photos.length) {
          // Keep the screen in step with what a reload will show.
          saveState(added ? withPhotos(state, kept) : state);
          setError(added ? `${added} of ${pick.photos.length} photos added: Home’s storage is full.` : PHOTO_ERRORS.notSaved);
        }
      };
      React.useEffect(() => {
        const take = () => {
          const pick = photoPicks().get(instance.id);
          if (!pick) return;
          photoPicks().delete(instance.id);
          apply(pick);
        };
        take();
        window.addEventListener(PHOTO_PICKED_EVENT, take);
        return () => window.removeEventListener(PHOTO_PICKED_EVENT, take);
      }, [instance.id]);
      // Each input gets a native listener, kept after unmount on purpose (see
      // photoPicks). The empty and photo views each draw their own input.
      const bindInput = (element) => {
        input.current = element;
        if (!element || element.__buzzHomePhoto) return;
        element.__buzzHomePhoto = true;
        element.addEventListener("change", () => void takePhotoFiles(element, instance.id, setSelecting));
      };

      const choose = () => {
        if (!selecting) input.current?.click();
      };
      const saveOr = (next) => {
        if (latest.current.onUpdateState(next) === false) setError(PHOTO_ERRORS.notSaved);
      };
      const cycleShape = () => {
        const { state } = latest.current;
        saveOr({ ...state, shape: nextPhotoShape(photoShapeOf(state)) });
      };
      const toggleFrame = () => {
        const { state } = latest.current;
        saveOr({ ...state, frame: !photoFramedOf(state) });
      };
      const setRotation = (seconds) => {
        const { state } = latest.current;
        saveOr({ ...state, interval: seconds });
      };
      const removePhoto = (index) => {
        const { state } = latest.current;
        const next = photosOf(state).filter((_, i) => i !== index);
        if (!next.length) setManaging(false);
        saveOr(withPhotos(state, next));
      };
      // The frame takes pointer capture to drag, so the browser sends the
      // release and the click to the frame, not to the photo. Watch the
      // release on window instead: a press that moved is a drag (Berd's
      // activation guard), one that didn't changes the shape.
      const cycle = {
        onPointerDown: (event) => {
          if (event.button !== 0) return;
          const start = { x: event.clientX, y: event.clientY };
          const release = (up) => {
            window.removeEventListener("pointerup", release, true);
            window.removeEventListener("pointercancel", release, true);
            if (up.type === "pointerup" && Math.hypot(up.clientX - start.x, up.clientY - start.y) < DRAG_THRESHOLD) cycleShape();
          };
          window.addEventListener("pointerup", release, true);
          window.addEventListener("pointercancel", release, true);
        },
        onKeyDown: (event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          cycleShape();
        },
      };
      const fileInput = h("input", {
        ref: bindInput,
        type: "file",
        accept: PHOTO_ACCEPT,
        multiple: true,
        "aria-hidden": true,
        tabIndex: -1,
        style: { display: "none" },
      });

      // Empty, and Berd's "unavailable" state when no photo will load.
      if (!photos.length || unavailable)
        return h(
          "div",
          { style: { height: "100%" } },
          fileInput,
          h(
            "button",
            { type: "button", "data-photo-pick": "", onClick: choose, disabled: selecting, style: { ...pickBox, opacity: selecting ? 0.6 : 1, cursor: selecting ? "wait" : "pointer" } },
            h("span", { "aria-hidden": true, style: { fontSize: "1.5rem", lineHeight: 1 } }, "🖼"),
            h(
              "span",
              null,
              h(
                "span",
                { style: { display: "block", fontSize: "0.875rem", fontWeight: 500 } },
                unavailable ? "This photo is unavailable" : selecting ? "Choosing photo…" : "Add a photo",
              ),
              h(
                "span",
                { role: error ? "alert" : undefined, style: { display: "block", marginTop: 4, fontSize: "0.75rem", color: "var(--text-secondary)", ...(error ? errorText : {}) } },
                error ?? (unavailable ? (selecting ? "Choosing photo…" : "Choose another photo") : "Choose an image from your computer"),
              ),
            ),
          ),
        );

      // Click the photo to cycle its shape (Berd: original → square → circle).
      // Not a <button>: the frame doesn't start a drag on buttons, and Berd
      // drags a photo by the photo. Square and circle fill the largest
      // centered square in the frame. Every photo is a layer; the one showing
      // is opaque, and opacity fades between them.
      const round = shape === "circle";
      const manager = managing
        ? h(
            "div",
            {
              "data-photo-manager": "",
              role: "dialog",
              "aria-label": "Manage photos",
              // A list, not a drag handle.
              onPointerDown: (event) => event.stopPropagation(),
              onKeyDown: (event) => {
                if (event.key === "Escape") setManaging(false);
              },
              style: { position: "absolute", inset: 0, zIndex: 1, display: "flex", flexDirection: "column", gap: 8, boxSizing: "border-box", padding: 8, overflow: "auto", border: "1px solid var(--border-standard)", borderRadius: 6, background: "var(--surface-popover)", color: "var(--text-primary)", fontSize: "0.75rem" },
            },
            h(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 } },
              h("span", { style: { fontWeight: 500 } }, photos.length === 1 ? "1 photo" : `${photos.length} photos`),
              h("button", { type: "button", "data-photo-manage-done": "", onClick: () => setManaging(false), style: toolbarPill }, "Done"),
            ),
            h(
              "div",
              { role: "group", "aria-label": "Show each photo for", style: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4 } },
              h("span", { style: { marginRight: 4, color: "var(--text-secondary)" } }, "Each photo"),
              PHOTO_INTERVALS.map((seconds) =>
                h(
                  "button",
                  {
                    key: seconds,
                    type: "button",
                    "data-photo-interval": seconds,
                    "aria-pressed": seconds === interval,
                    onClick: () => setRotation(seconds),
                    style: { ...toolbarPill, ...(seconds === interval ? pressedPill : {}) },
                  },
                  `${seconds} s`,
                ),
              ),
            ),
            h(
              "ul",
              { style: { display: "flex", flexDirection: "column", gap: 4, margin: 0, padding: 0, listStyle: "none" } },
              photos.map((photo, index) =>
                h(
                  "li",
                  { key: index, "data-photo-item": index, style: { display: "flex", alignItems: "center", gap: 8 } },
                  h("img", { src: photo.src, alt: "", draggable: false, style: { width: 32, height: 32, flexShrink: 0, borderRadius: 4, objectFit: "cover" } }),
                  h("span", { style: { flex: 1, minWidth: 0 } }, failed.has(photo.src) ? `Photo ${index + 1} (unavailable)` : `Photo ${index + 1}`),
                  h("button", { type: "button", "data-photo-remove": index, "aria-label": `Remove photo ${index + 1}`, onClick: () => removePhoto(index), style: toolbarPill }, "Remove"),
                ),
              ),
            ),
          )
        : null;
      return h(
        "div",
        {
          onPointerEnter: () => setHovered(true),
          onPointerLeave: () => setHovered(false),
          onFocus: () => setHovered(true),
          onBlur: () => setHovered(false),
          style: { position: "relative", display: "flex", alignItems: "center", justifyContent: "center", height: "100%" },
        },
        fileInput,
        h(
          "div",
          {
            ...cycle,
            "data-photo-shape": shape,
            "data-photo-showing": available[current].index,
            tabIndex: 0,
            "aria-label": `Photo shape: ${PHOTO_SHAPE_NAMES[shape]}. Activate to change to ${PHOTO_SHAPE_NAMES[nextPhotoShape(shape)]}.`,
            title: "Click to change shape",
            style: {
              position: "relative",
              overflow: "hidden",
              cursor: "pointer",
              borderRadius: round ? "50%" : 6,
              background: framed ? "var(--surface-inset)" : "none",
              ...(shape === "original" ? { width: "100%", height: "100%" } : { height: "100%", maxWidth: "100%", aspectRatio: "1 / 1" }),
            },
          },
          available.map(({ photo, index }, i) =>
            h("img", {
              key: index,
              src: photo.src,
              alt: "Pinned photo",
              draggable: false,
              "data-photo-layer": index,
              "aria-hidden": i === current ? undefined : true,
              onError: () => setFailed((set) => new Set(set).add(photo.src)),
              style: {
                position: "absolute",
                inset: 0,
                display: "block",
                width: "100%",
                height: "100%",
                objectFit: shape === "original" ? "contain" : "cover",
                opacity: i === current ? 1 : 0,
                transition: count > 1 ? `opacity ${PHOTO_FADE_MS}ms ease-in-out` : undefined,
                pointerEvents: "none",
                userSelect: "none",
              },
            }),
          ),
        ),
        // Berd's hover toolbar over the photo while the pointer or focus is on
        // it: "Add photos" (was Berd's "Change"), Manage, and Frame on/off.
        managing
          ? manager
          : h(
              "div",
              { style: { position: "absolute", top: 8, left: 8, right: 8, display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 4, pointerEvents: "none" } },
              h(
                "button",
                {
                  type: "button",
                  "data-photo-add": "",
                  onClick: choose,
                  disabled: selecting,
                  style: { ...toolbarPill, opacity: hovered || selecting ? 1 : 0 },
                },
                selecting ? "Choosing…" : "Add photos",
              ),
              h(
                "button",
                {
                  type: "button",
                  "data-photo-manage": "",
                  onClick: () => setManaging(true),
                  style: { ...toolbarPill, opacity: hovered ? 1 : 0 },
                },
                "Manage",
              ),
              h(
                "button",
                {
                  type: "button",
                  "data-photo-frame": framed ? "on" : "off",
                  "aria-pressed": framed,
                  title: framed ? "Hide the card around the photo" : "Show the card around the photo",
                  onClick: toggleFrame,
                  style: { ...toolbarPill, opacity: hovered ? 1 : 0 },
                },
                framed ? "Frame: On" : "Frame: Off",
              ),
            ),
        error
          ? h(
              "p",
              {
                role: "alert",
                "data-photo-error": "",
                style: { position: "absolute", left: 8, right: 8, bottom: 8, zIndex: 2, margin: 0, padding: "4px 8px", borderRadius: 6, background: "color-mix(in srgb, var(--surface-popover) 90%, transparent)", fontSize: "0.75rem", textAlign: "center", ...errorText },
              },
              error,
            )
          : null,
      );
    },
  };
}

// Pinned chat: Berd's widgets/ChatPinWidget.tsx, a card with the chat's
// title, its last message and "workspace · time". Clicking opens the chat.
// Chats come from the same relay reads as the workspaces widget.
// A Solo chat's own name, as the sidebar shows it; "" for DMs and for a
// Solo chat still named Buzz's placeholder "DM", which read as their members.
const soloTitle = (channel) => {
  const name = channel?.channelType === "solo" ? channel.name?.trim() ?? "" : "";
  return name && name !== "DM" ? name : "";
};
const chatName = (channel) => channel.name.trim() || channel.id.slice(0, 8);

// A click that ends a drag isn't a click (Berd's useWidgetActivationGuard).
// The body is a plain element, not a button, so the frame can still drag it.
function useClickGuard(React, onActivate) {
  const down = React.useRef(null);
  return {
    onPointerDown: (event) => {
      down.current = { x: event.clientX, y: event.clientY };
    },
    onClick: (event) => {
      const start = down.current;
      down.current = null;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 4) return;
      onActivate(event);
    },
    onKeyDown: (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      onActivate();
    },
  };
}

// Chat and message pins show who's in the chat and what was said last,
// and can be renamed. All of it comes from the relay session Buzz hands
// plugins (`ctx.relay.snapshot().session`, 1.0.14 relay/contracts.ts):
// - the chat's roster from `channels.list()`: a DM's `participants` (the
//   other members), any other chat's `members` minus the viewer;
// - names and pictures from `profiles` (`snapshot`, `subscribe`, `ensure`);
// - the last message from the chat's history window (`ensure`, `window`,
//   `subscribeWindow`), picked the way Buzz picks the sidebar preview
//   (relay/membership.ts messagePreview: the newest row that isn't a
//   membership change or a huddle). Live messages move the window and the
//   list's `preview`; while the window has no matching row yet, the card
//   shows the list's `preview` and time without an author.
const CHAT_PIN_NAMES = 3;
const CHAT_PIN_AVATARS = 5;
const NO_PROFILES = new Map();
const noStore = () => () => {};
const nameOrder = new Intl.Collator(undefined, { sensitivity: "base" });

function chatOthers(chat, viewer) {
  if (!chat) return [];
  const keys = chat.channelType === "dm" ? chat.participants ?? chat.members : chat.members;
  return [...new Set((keys ?? []).filter((key) => key !== viewer))];
}

const profileName = (profiles, key) => profiles.get(key)?.name?.trim() || key.slice(0, 8);

// Buzz's DM label recipe (bundled/inbox/dm-label.ts): sorted names, three
// shown, "+N" for the rest. Channels keep their own name; so does a chat
// whose roster isn't known or holds only the viewer.
function chatPinDefaultName(chat, others, profiles) {
  if (!chat) return "";
  if ((chat.channelType !== "dm" && chat.channelType !== "solo") || !others.length) return chatName(chat);
  const names = others.map((key) => profileName(profiles, key)).sort(nameOrder.compare);
  return names.slice(0, CHAT_PIN_NAMES).join(", ") + (names.length > CHAT_PIN_NAMES ? ` +${names.length - CHAT_PIN_NAMES}` : "");
}

function lastChatRow(window) {
  const rows = window?.rows ?? [];
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const row = rows[i];
    if (row && !row.membership && !row.huddle) return row;
  }
  return null;
}

const oneLine = (text) => (typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "");

// Roster, name and last message for one chat. `withLast` reads its history.
function useChatDetails(React, session, viewer, chat, withLast) {
  const profilesStore = session?.profiles;
  const profiles = React.useSyncExternalStore(
    profilesStore?.subscribe ?? noStore,
    () => profilesStore?.snapshot?.() ?? NO_PROFILES,
    () => profilesStore?.snapshot?.() ?? NO_PROFILES,
  );
  const generation = profilesStore?.generation?.() ?? 0;
  const channels = session?.channels;
  const channelId = withLast && chat && channels?.window && channels.subscribeWindow ? chat.id : null;
  const subscribe = React.useCallback(
    (listener) => (channelId ? channels.subscribeWindow(channelId, listener) : () => {}),
    [channels, channelId],
  );
  // The row, not the window: rows are kept, an idle window may be new each read.
  const readLast = React.useCallback(() => (channelId ? lastChatRow(channels.window(channelId)) : null), [channels, channelId]);
  const last = React.useSyncExternalStore(subscribe, readLast, readLast);
  React.useEffect(() => {
    if (!channelId || !channels.ensure) return undefined;
    const release = channels.ensure(channelId);
    return typeof release === "function" ? release : undefined;
  }, [channels, channelId]);

  const others = chatOthers(chat, viewer);
  const wanted = [...others, ...(last && last.authorId !== viewer ? [last.authorId] : [])];
  const wantedKey = [...new Set(wanted)].sort().join(",");
  React.useEffect(() => {
    if (!wantedKey || !profilesStore?.ensure) return;
    void Promise.resolve(profilesStore.ensure(wantedKey.split(","), "background")).catch(() => {});
  }, [profilesStore, wantedKey, generation]);

  const roster = others
    .map((key) => ({ key, name: profileName(profiles, key), picture: profiles.get(key)?.picture }))
    .sort((a, b) => nameOrder.compare(a.name, b.name));
  let lastLine = null;
  if (withLast && chat) {
    const listed = oneLine(chat.preview);
    const fromRow = last ? oneLine(last.diff ? `Diff: ${last.diff.filePath || "patch"}` : last.content) : "";
    if (last && (!listed || listed === fromRow || chat.preview === undefined))
      lastLine = {
        text: fromRow || (last.attachments?.length ? "Attachment" : ""),
        author: last.authorId === viewer ? "You" : profileName(profiles, last.authorId),
        at: last.createdAt,
      };
    else if (listed) lastLine = { text: listed, author: null, at: recentAt(chat) };
  }
  return { profiles, roster, defaultName: chatPinDefaultName(chat, others, profiles), last: lastLine };
}

// The pin's name: the custom name when set, else `fallback`. A single click
// on it opens the chat like the rest of the card; a
// double-click edits it in place like the checklist title: Enter or leaving
// saves, Escape cancels, an empty name goes back to the default.
// `onEditStart` lets the card drop the open that the double-click's first
// click scheduled (see `usePinOpen`).
function PinName({ React, value, fallback, onRename, onEditStart, dataAttr }) {
  const h = React.createElement;
  const [draft, setDraft] = React.useState(null);
  const field = React.useRef(null);
  const cancelled = React.useRef(false);
  React.useEffect(() => {
    if (draft === null) return;
    field.current?.focus();
    field.current?.select();
  }, [draft === null]);
  const shown = value || fallback;
  const title = { minWidth: 0, flex: 1, fontSize: "0.875rem", fontWeight: 500, lineHeight: "1.25rem", color: "var(--text-primary)" };
  const stop = (event) => event.stopPropagation();
  if (draft !== null)
    return h("input", {
      ref: field,
      "aria-label": "Pin name",
      "data-pin-name-input": "",
      value: draft,
      placeholder: fallback,
      onChange: (event) => setDraft(event.target.value),
      onClick: stop,
      onDoubleClick: stop,
      onKeyDown: (event) => {
        event.stopPropagation();
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === "Escape") {
          event.preventDefault();
          cancelled.current = true;
          event.currentTarget.blur();
        }
      },
      onBlur: () => {
        const next = draft.trim();
        if (!cancelled.current && next !== (value ?? "")) onRename(next);
        cancelled.current = false;
        setDraft(null);
      },
      style: { ...plainField, ...title, width: "100%" },
    });
  return h(
    "span",
    {
      [dataAttr]: "",
      "data-pin-name": "",
      title: "Double-click to rename",
      onDoubleClick: (event) => {
        event.stopPropagation();
        onEditStart?.();
        setDraft(value || shown);
      },
      style: { ...title, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
    },
    shown,
  );
}

// A click on the name waits a moment before opening, so a
// double-click can rename instead; anywhere else on the card opens at once.
const NAME_CLICK_DELAY_MS = 300;
function usePinOpen(React, open) {
  const timer = React.useRef(null);
  const latest = React.useRef(open);
  latest.current = open;
  const cancel = () => {
    clearTimeout(timer.current);
    timer.current = null;
  };
  React.useEffect(() => cancel, []);
  const activate = (event) => {
    if (event?.type === "click" && event.target?.closest?.("[data-pin-name]")) {
      cancel();
      if (event.detail > 1) return; // the second click of a double-click
      timer.current = setTimeout(() => {
        timer.current = null;
        latest.current();
      }, NAME_CLICK_DELAY_MS);
      return;
    }
    latest.current();
  };
  return { activate, cancel };
}

// Small member avatars, up to five, then "+N", beside the footer.
function PinRoster({ React, roster }) {
  const h = React.createElement;
  if (!roster.length) return null;
  const size = 20;
  const shown = roster.slice(0, CHAT_PIN_AVATARS);
  const rest = roster.length - shown.length;
  const face = { width: size, height: size, borderRadius: 6, flexShrink: 0, marginLeft: -4, boxShadow: "0 0 0 2px var(--surface-popover)" };
  return h(
    "span",
    { "data-pin-roster": "", "aria-label": roster.map((member) => member.name).join(", "), style: { display: "flex", alignItems: "center", paddingLeft: 4, minHeight: size } },
    shown.map((member) =>
      member.picture
        ? h("img", { key: member.key, "data-pin-avatar": member.key, src: member.picture, alt: "", title: member.name, draggable: false, style: { ...face, objectFit: "cover" } })
        : h(
            "span",
            {
              key: member.key,
              "data-pin-avatar": member.key,
              "aria-hidden": true,
              title: member.name,
              style: { ...face, display: "grid", placeItems: "center", fontSize: "0.6875rem", background: "var(--surface-categorical-blue)", color: "var(--text-primary)" },
            },
            member.name.charAt(0).toUpperCase() || "?",
          ),
    ),
    rest > 0
      ? h("span", { "data-pin-roster-more": "", style: { marginLeft: 4, fontSize: "0.6875rem", color: "var(--text-secondary)" } }, `+${rest}`)
      : null,
  );
}

// Two lines at most, cut with an ellipsis; one line on a card under five
// cells tall, where two don't fit above the footer.
const blurbClamp = (instance) => ({
  display: "-webkit-box",
  WebkitLineClamp: (instance.h ?? 5) >= 5 ? 2 : 1,
  WebkitBoxOrient: "vertical",
  overflow: "hidden",
  overflowWrap: "anywhere",
  flexShrink: 0,
});

// A count of new messages on chat and message pins, from Buzz's own
// unread state (`session.unread`, 1.0.14 relay/unread.ts UnreadCapability,
// exported in the author types): `snapshot(target)` and `subscribe(target)`.
// A chat pin counts what the chat's sidebar row counts (the snapshot's `row`,
// else the whole channel); a message pin counts its thread's unread replies
// (a `thread` target on the message's root). Buzz marks them read when the
// chat or thread is seen, from the pin or anywhere else (a pin click reads it,
// see markPinRead), which clears the badge. Own messages are never unread.
// Unknown evidence counts as 0.
const UNREAD_SHOWN = 9;
function useUnreadCount(React, session, target) {
  const unread = session?.unread;
  const key = target ? `${target.kind}:${target.channelId}:${target.rootId ?? ""}` : "";
  const ok = !!(unread?.snapshot && unread.subscribe && target);
  const subscribe = React.useCallback(
    (listener) => {
      if (!ok) return () => {};
      try {
        return unread.subscribe(target, listener);
      } catch {
        return () => {};
      }
    },
    [unread, key, ok],
  );
  // A number, not the snapshot, so a fresh object never re-renders.
  const read = React.useCallback(() => {
    if (!ok) return 0;
    try {
      const snapshot = unread.snapshot(target);
      const count = target.kind === "channel" ? (snapshot.row ?? snapshot).observedCount : snapshot.observedCount;
      return Number.isFinite(count) && count > 0 ? count : 0;
    } catch {
      return 0; // Buzz refuses ids it can't read (targetKey).
    }
  }, [unread, key, ok]);
  return React.useSyncExternalStore(subscribe, read, read);
}

// Opening a pin doesn't read what it counts. Buzz reads a reply only
// once its row has been on screen (or the reader dwelt at the bottom), and a
// message pin opens its thread at the pinned root, so a long thread's replies
// stay unread. A click is an explicit read: move Buzz's read mark through the
// newest unread message the badge counts (a thread's newest reply; a chat's
// newest top-level message). Buzz saves it, so it holds across Home and
// reloads, and a later message is unread again.
function markPinRead(session, target) {
  const unread = session?.unread;
  if (!target || typeof unread?.messages !== "function" || typeof unread.markThrough !== "function") return;
  try {
    const items = unread.messages(target.channelId, 500)?.items ?? [];
    const newest = items.find((item) => (target.kind === "thread" ? item.rootId === target.rootId : !item.rootId));
    if (newest) void Promise.resolve(unread.markThrough(target, newest.id)).catch(() => {});
  } catch {
    // Buzz refuses targets it can't read; the badge then stays as Buzz says.
  }
}

// Buzz's corner count look (CountBadge `placement="corner"`: the accent fill),
// drawn here because CountBadge caps at "99+" and the pin caps at "9+".
function PinBadge({ React, count }) {
  if (!count) return null;
  return React.createElement(
    "span",
    {
      "data-pin-unread": String(count),
      role: "img",
      "aria-label": `${count} new ${count === 1 ? "message" : "messages"}`,
      style: {
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
        minWidth: 18,
        height: 18,
        padding: "0 5px",
        boxSizing: "border-box",
        borderRadius: 999,
        background: "var(--surface-corner-count, var(--accent-9, #2f6fed))",
        color: "var(--text-corner-count, #fff)",
        fontSize: "0.6875rem",
        fontWeight: 600,
        lineHeight: 1,
        fontVariantNumeric: "tabular-nums",
      },
    },
    count > UNREAD_SHOWN ? `${UNREAD_SHOWN}+` : String(count),
  );
}

// Working/Idle on chat and message pins (T42), in the unread badge's spot:
// shown only while nothing is unread, and only when the chat has an agent
// member (one of Buzz's listed agents, or a profile Buzz marks `isAgent`).
// Evidence is agentWorkingChannels's, for this chat. A chat pin counts work
// anywhere in the chat, threads included. A message pin counts only its
// thread, as Buzz's own thread view does (agents/thread-working.ts): local
// work whose thread is the root, reported turns in it or with a request in
// it, and typing in it.
function chatAgentKeys(chat, viewer, agentList, profiles) {
  const known = new Set(agentList?.status === "ready" ? agentList.agents.map((agent) => agent.pubkey) : []);
  return chatOthers(chat, viewer).filter((key) => known.has(key) || profiles?.get?.(key)?.isAgent === true);
}

function pinWorking(session, channelId, agentKeys, rootId) {
  const agentsHere = new Set(agentKeys);
  const inThread = (root) => rootId === undefined || root === rootId;
  const activity = session.agentActivity?.snapshot?.() ?? {};
  for (const row of activity.local ?? [])
    if (row.channelId === channelId && (row.state === "waiting" || row.state === "working"))
      if (rootId === undefined || row.threadRootId === rootId || row.physicalThreadRootId === rootId) return true;
  if (activity.status === "listening") {
    for (const turn of activity.turns ?? [])
      if (turn.channelId === channelId && turn.state === "working")
        if (inThread(turn.threadRootId) || (turn.requests ?? []).some((request) => request.threadRootId === rootId)) return true;
    for (const entry of activity.typing ?? [])
      if (entry.channelId === channelId && entry.working && inThread(entry.threadRootId)) return true;
  }
  // Session typing includes people; count agents only.
  for (const entry of session.typing?.snapshot?.() ?? [])
    if (entry.channelId === channelId && agentsHere.has(entry.pubkey) && inThread(entry.threadRootId)) return true;
  return false;
}

// "working", "idle", or "" (no agent member: no status).
function usePinStatus(React, session, chat, agentKeys, rootId) {
  const keys = agentKeys.join(",");
  const subscribe = React.useCallback(
    (listener) => {
      const stopActivity = session?.agentActivity?.subscribe?.(listener) ?? (() => {});
      const stopTyping = session?.typing?.subscribe?.(listener) ?? (() => {});
      return () => {
        stopActivity();
        stopTyping();
      };
    },
    [session],
  );
  const chatId = chat?.id;
  const read = React.useCallback(() => {
    if (!chatId || !keys || !session) return "";
    return pinWorking(session, chatId, keys.split(","), rootId) ? "working" : "idle";
  }, [session, chatId, keys, rootId]);
  return React.useSyncExternalStore(subscribe, read, read);
}

// The Agents widget's row status look: a green or grey dot and the word.
function PinStatus({ React, status }) {
  if (!status) return null;
  const h = React.createElement;
  const working = status === "working";
  return h(
    "span",
    {
      "data-status": status,
      style: { display: "flex", alignItems: "center", gap: "0.375rem", fontSize: "0.75rem", flexShrink: 0, color: "var(--text-secondary)" },
    },
    h("span", {
      "aria-hidden": true,
      style: { width: 8, height: 8, borderRadius: "50%", background: working ? "var(--icon-success)" : "var(--border-standard)" },
    }),
    working ? "Working" : "Idle",
  );
}

const renamed = (state, name) => {
  const next = { ...(state ?? {}) };
  if (name) next.customName = name;
  else delete next.customName;
  return next;
};

const pinLine = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };

// A chat pin's footer: the chat's workspace (sidebar preferences) and when
// its last message was sent.
function chatPinFooter(chat, last, preferences) {
  const workspaceId = preferences?.data?.assignments?.[chat.id];
  const workspace = preferences?.data?.sections?.find((section) => section.id === workspaceId);
  return [workspace?.name, relativeTime(last?.at ?? recentAt(chat), Date.now())].filter(Boolean).join(" · ");
}

// What a chat pin shows, top to bottom: 💬, the name, the unread badge (and
// `status`, e.g. Working); the last message; the footer and the roster. Shared
// by the chat pin widget and the agent window's chat rows, each inside
// its own flex column. Spread the result into the column's children.
function chatPinFace(React, { name, count, status, last, clamp, footer, roster }) {
  const h = React.createElement;
  return [
    h(
      "span",
      { style: { display: "flex", alignItems: "center", gap: 8, minWidth: 0 } },
      h("span", { "aria-hidden": true, style: { color: "var(--text-secondary)", fontSize: "0.875rem" } }, "💬"),
      name,
      h(PinBadge, { React, count }),
      status ?? null,
    ),
    last?.text
      ? h(
          "span",
          { "data-chat-message": "", style: { ...clamp, fontSize: "0.8125rem", lineHeight: "1.125rem", color: "var(--text-secondary)" } },
          last.author ? h("span", { "data-chat-author": "", style: { color: "var(--text-primary)", fontWeight: 500 } }, `${last.author}: `) : null,
          last.text,
        )
      : null,
    h(
      "span",
      { style: { display: "flex", alignItems: "center", gap: 8, minWidth: 0, marginTop: "auto" } },
      h("span", { "data-chat-footer": "", style: { ...pinLine, flex: 1, fontSize: "0.6875rem", color: "var(--text-tertiary, var(--text-secondary))" } }, footer),
      h(PinRoster, { React, roster }),
    ),
  ];
}

// Switch on a chat or message pin: the See chats window for the
// pin's agent: the agent it was pinned from (`agentPubkey`, a thread pinned
// from See chats), else its chat's agent (a Solo chat's agent member, or a
// DM's one agent). For a DM with no agent, or a Solo chat with no known
// agent, the chats with the same members, without threads. "Pin here" on a
// row points this pin at that chat or thread in place: same id, place and
// size; the widget's kind changes when a chat pin becomes a thread pin or
// back (`onSwitchTo(type, state)`), and the custom name goes. `current`
// marks this pin's own row: `{ chatId }` or `{ threadId }`.
function pinAgent(chat, viewer, agentList, agentPubkey) {
  const known = agentList?.status === "ready" ? agentList.agents : [];
  if (agentPubkey) return known.find((item) => item.pubkey === agentPubkey) ?? { pubkey: agentPubkey };
  const others = chatOthers(chat, viewer);
  if (chat.channelType === "solo") return others.map((key) => known.find((item) => item.pubkey === key)).find(Boolean);
  return chat.channelType === "dm" && others.length === 1 ? known.find((item) => item.pubkey === others[0]) : undefined;
}

function switchWindowFor(React, AgentWindow, { chat, viewer, agentList, details, agentPubkey, current, onSwitchTo, onDone }) {
  const others = chatOthers(chat, viewer);
  const agent = pinAgent(chat, viewer, agentList, agentPubkey);
  return React.createElement(AgentWindow, {
    agent: agent
      ? { ...agent, name: agent.name ?? profileName(details.profiles, agent.pubkey) }
      : { pubkey: others[0], name: details.defaultName, picture: others.length === 1 ? details.roster[0]?.picture : undefined, person: true },
    switchPin: { ...current, set: (type, state) => onSwitchTo?.(type, state), members: agent ? undefined : [...others].sort().join(",") },
    onClose: onDone,
  });
}

function createChatPinWidget(React, ctx) {
  const { relay, navigation, agents } = ctx;
  const h = React.createElement;
  const AgentWindow = createAgentWindow(React, ctx);
  const noop = () => () => {};
  const useStore = (store) => {
    const read = () => store?.snapshot();
    return React.useSyncExternalStore(store?.subscribe ?? noop, read, read);
  };

  return {
    type: "chat",
    title: "Chat",
    // Berd's catalog: 188×80 default, 168×72 minimum, plus room for the
    // roster, two lines of last message and the frame's padding.
    defaultSize: { w: 9, h: 5 },
    minSize: { w: 7, h: 4 },
    pin: {
      menu: "Chat",
      // Recent chats, newest first, as the sidebar orders them.
      list: () => {
        const snapshot = relay.snapshot();
        const list = snapshot?.session?.channels?.list();
        if (list?.status !== "ready") return [];
        return list.channels
          .filter((channel) => eligibleSolo(channel, snapshot.viewer))
          .sort(compareRecent)
          .map((channel) => ({ key: channel.id, label: chatName(channel), state: { channelId: channel.id } }));
      },
    },
    // The pin's right-click menu offers Switch chat while its chat is
    // listed (the window needs the chat's members).
    switchable: (instance) => {
      const list = relay.snapshot()?.session?.channels?.list();
      return list?.status === "ready" && list.channels.some((channel) => channel.id === instance.state?.channelId);
    },
    Component: function ChatPinWidget({ instance, onUpdateState, switching, onSwitchDone, onSwitchTo }) {
      const relaySnapshot = useStore(relay);
      const session = relaySnapshot.session;
      const preferences = useStore(session.sidebarPreferences);
      const list = React.useSyncExternalStore(
        session.channels.subscribeList,
        session.channels.list,
        session.channels.list,
      );
      React.useEffect(() => {
        if (list.status === "ready") void session.sidebarPreferences.ensure();
      }, [session, list.status]);

      const channelId = typeof instance.state?.channelId === "string" ? instance.state.channelId : null;
      const chat = channelId ? list.channels.find((channel) => channel.id === channelId) : undefined;
      const details = useChatDetails(React, session, relaySnapshot.viewer, chat, true);
      const unreadCount = useUnreadCount(React, session, chat ? { kind: "channel", channelId: chat.id } : null);
      const customName = typeof instance.state?.customName === "string" ? instance.state.customName : "";
      const open = () => {
        if (!chat) return;
        markPinRead(session, { kind: "channel", channelId: chat.id });
        void navigation.open({
          version: 1,
          kind: "conversation",
          scope: { viewer: relaySnapshot.viewer, communityOrigin: relaySnapshot.origin },
          channelId: chat.id,
        });
      };
      const pinOpen = usePinOpen(React, open);
      const guard = useClickGuard(React, pinOpen.activate);

      // Switch: See chats for this chat's agent (switchWindowFor).
      const readAgents = () => agents?.snapshot?.();
      const agentList = React.useSyncExternalStore(agents?.subscribe ?? noop, readAgents, readAgents);
      const status = usePinStatus(React, session, chat, chatAgentKeys(chat, relaySnapshot.viewer, agentList, details.profiles));
      React.useEffect(() => {
        if (switching && list.status === "ready" && !chat) onSwitchDone?.();
      }, [switching, list.status, chat]);
      const switchWindow =
        switching && chat
          ? switchWindowFor(React, AgentWindow, {
              chat,
              viewer: relaySnapshot.viewer,
              agentList,
              details,
              current: { chatId: chat.id },
              onSwitchTo,
              onDone: () => onSwitchDone?.(),
            })
          : null;

      let title = "Pinned chat";
      let footer = "Pinned chat unavailable";
      if (chat) {
        title = soloTitle(chat) || details.defaultName; // as in See chats
        footer = chatPinFooter(chat, details.last, preferences);
      } else if (channelId && list.status !== "ready" && list.status !== "error") footer = "Loading pinned chat…";
      const shownName = customName || title;

      // The window is beside the card, not in it, so its clicks don't open the chat.
      return h(
        React.Fragment,
        null,
        h(
        "div",
        {
          ...(chat ? { ...guard, role: "link", tabIndex: 0, "aria-label": `Open chat: ${shownName}` } : {}),
          "data-chat-pin": channelId ?? "",
          style: {
            display: "flex",
            height: "100%",
            flexDirection: "column",
            gap: 4,
            minHeight: 0,
            overflow: "hidden",
            color: "var(--text-primary)",
            cursor: chat ? "pointer" : "default",
          },
        },
        ...chatPinFace(React, {
          name:
            chat || customName
              ? h(PinName, { React, value: customName, fallback: title, dataAttr: "data-chat-title", onEditStart: pinOpen.cancel, onRename: (name) => onUpdateState(renamed(instance.state, name)) })
              : h("span", { "data-chat-title": "", style: { ...pinLine, fontSize: "0.875rem", fontWeight: 500 } }, title),
          count: unreadCount,
          status: unreadCount ? null : h(PinStatus, { React, status }),
          last: chat ? details.last : null,
          clamp: blurbClamp(instance),
          footer,
          roster: details.roster,
        }),
        ),
        switchWindow,
      );
    },
  };
}

// ---------------------------------------------------------------------------
// Message pins (not in Berd): added from a message's ⋯ menu, "Pin to Home"
// (see `pinMessageToHome`). The card looks like a chat pin: the chat's name
// and roster, a preview of the message and when it was sent. Clicking
// opens that message in its thread with Buzz's own message-link target:
// `conversation` with `messageId` and `threadRootId` (the message's root, or
// the message itself when it is a root). `menu: false` keeps it out of the
// Pin menu. Its text stays the pinned message, not the chat's latest.
// ---------------------------------------------------------------------------

const MESSAGE_KIND = "message";
const MESSAGE_PREVIEW_CHARS = 200;

function createMessagePinWidget(React, ctx) {
  const { relay, navigation, agents } = ctx;
  const h = React.createElement;
  const AgentWindow = createAgentWindow(React, ctx);
  const noop = () => () => {};
  const useStore = (store) => {
    const read = () => store?.snapshot();
    return React.useSyncExternalStore(store?.subscribe ?? noop, read, read);
  };
  const line = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };

  return {
    type: MESSAGE_KIND,
    title: "Message",
    // The chat pin's sizes.
    defaultSize: { w: 9, h: 5 },
    minSize: { w: 7, h: 4 },
    menu: false,
    // Switch while its chat is listed and has an agent to list from.
    switchable: (instance) => {
      const snapshot = relay.snapshot();
      const list = snapshot?.session?.channels?.list();
      const chat = list?.status === "ready" ? list.channels.find((channel) => channel.id === instance.state?.channelId) : undefined;
      if (!chat || typeof instance.state?.messageId !== "string") return false;
      const agentPubkey = typeof instance.state.agentPubkey === "string" ? instance.state.agentPubkey : undefined;
      return !!agentPubkey || chat.channelType === "solo" || chat.channelType === "dm";
    },
    Component: function MessagePinWidget({ instance, onUpdateState, switching, onSwitchDone, onSwitchTo }) {
      const relaySnapshot = useStore(relay);
      const session = relaySnapshot.session;
      const list = React.useSyncExternalStore(
        session.channels.subscribeList,
        session.channels.list,
        session.channels.list,
      );
      const state = instance.state ?? {};
      const valid = typeof state.channelId === "string" && typeof state.messageId === "string";
      const chat = valid && list.status === "ready" ? list.channels.find((channel) => channel.id === state.channelId) : undefined;
      const details = useChatDetails(React, session, relaySnapshot.viewer, chat, false);
      const rootId = typeof state.threadRootId === "string" ? state.threadRootId : state.messageId;
      const unreadCount = useUnreadCount(React, session, chat ? { kind: "thread", channelId: chat.id, rootId } : null);
      const customName = typeof state.customName === "string" ? state.customName : "";
      const open = () => {
        if (!valid) return;
        if (chat) markPinRead(session, { kind: "thread", channelId: chat.id, rootId });
        void navigation.open({
          version: 1,
          kind: "conversation",
          scope: { viewer: relaySnapshot.viewer, communityOrigin: relaySnapshot.origin },
          channelId: state.channelId,
          messageId: state.messageId,
          threadRootId: typeof state.threadRootId === "string" ? state.threadRootId : state.messageId,
        });
      };
      const pinOpen = usePinOpen(React, open);
      const guard = useClickGuard(React, pinOpen.activate);

      const readAgents = () => agents?.snapshot?.();
      const agentList = React.useSyncExternalStore(agents?.subscribe ?? noop, readAgents, readAgents);
      const status = usePinStatus(React, session, chat, chatAgentKeys(chat, relaySnapshot.viewer, agentList, details.profiles), rootId);
      React.useEffect(() => {
        if (switching && list.status === "ready" && !chat) onSwitchDone?.();
      }, [switching, list.status, chat]);
      const switchWindow =
        switching && chat
          ? switchWindowFor(React, AgentWindow, {
              chat,
              viewer: relaySnapshot.viewer,
              agentList,
              details,
              agentPubkey: typeof state.agentPubkey === "string" ? state.agentPubkey : undefined,
              // Its own row only when it pins the thread's root.
              current: rootId === state.messageId ? { threadId: rootId } : {},
              onSwitchTo,
              onDone: () => onSwitchDone?.(),
            })
          : null;

      const title = chat ? soloTitle(chat) || details.defaultName : state.channelName || "Pinned message";
      const shownName = customName || title;
      const preview = typeof state.preview === "string" && state.preview ? state.preview : "Message";
      const footer = valid
        ? relativeTime(Number.isFinite(state.createdAt) ? state.createdAt : undefined, Date.now())
        : "Pinned message unavailable";

      // The window is beside the card, not in it, so its clicks don't open the message.
      return h(
        React.Fragment,
        null,
        h(
        "div",
        {
          ...(valid ? { ...guard, role: "link", tabIndex: 0, "aria-label": `Open message in ${shownName}` } : {}),
          "data-message-pin": valid ? state.messageId : "",
          style: {
            display: "flex",
            height: "100%",
            flexDirection: "column",
            gap: 4,
            minHeight: 0,
            overflow: "hidden",
            color: "var(--text-primary)",
            cursor: valid ? "pointer" : "default",
          },
        },
        h(
          "span",
          { style: { display: "flex", alignItems: "center", gap: 8, minWidth: 0 } },
          h("span", { "aria-hidden": true, style: { color: "var(--text-secondary)", fontSize: "0.875rem" } }, "📌"),
          h(PinName, { React, value: customName, fallback: title, dataAttr: "data-message-title", onEditStart: pinOpen.cancel, onRename: (name) => onUpdateState(renamed(state, name)) }),
          h(PinBadge, { React, count: unreadCount }),
          unreadCount ? null : h(PinStatus, { React, status }),
        ),
        h("span", { "data-message-preview": "", style: { ...blurbClamp(instance), fontSize: "0.8125rem", lineHeight: "1.125rem", color: "var(--text-secondary)" } }, preview),
        h(
          "span",
          { style: { display: "flex", alignItems: "center", gap: 8, minWidth: 0, marginTop: "auto" } },
          footer ? h("span", { "data-message-footer": "", style: { ...line, flex: 1, fontSize: "0.6875rem", color: "var(--text-tertiary, var(--text-secondary))" } }, footer) : null,
          h(PinRoster, { React, roster: details.roster }),
        ),
        ),
        switchWindow,
      );
    },
  };
}

// ---------------------------------------------------------------------------
// Skill pins: Berd's SkillPinWidget (widgets/SkillPinWidget.tsx), a pastel
// pill with the skill's name. Skills are the SKILL.md files in the folders
// Buzz 1.0.14's own agent types scan (src/bundled/*/index.ts `skillFolders`:
// goose and pi `~/.agents/skills`, Claude Code `~/.claude/skills`, Codex
// `$CODEX_HOME/skills` and `~/.agents/skills`). A plugin can't read
// CODEX_HOME, so Codex's folder is its default `~/.codex/skills`. Like Buzz
// (src-tauri/src/local_skills.rs) only `<folder>/<skill>/SKILL.md` counts,
// with a `name` in its front matter, and the first folder to name a skill wins.
// Needs `host.files`. Display only: Buzz 1.0.14 has no public API to tag a
// skill in the composer, which is what Berd's click does.
// ---------------------------------------------------------------------------

const SKILL_FOLDERS = ["~/.agents/skills", "~/.claude/skills", "~/.codex/skills"];
const SKILL_HEAD_BYTES = 16 * 1024;
// Berd's pill tones (globals.css --color-pill-*), picked by a DJB2 hash of the
// name (features/skills/lib/resolveSkillPillTone.ts).
const SKILL_PILL_TONES = ["#eec2ea", "#cdcda1", "#bcc6f4", "#d6c8f0", "#c4d8b8", "#b8e0d2", "#f6cdb2"];

function skillPillTone(name) {
  let hash = 5381;
  for (let i = 0; i < name.length; i += 1) hash = ((hash << 5) + hash + name.charCodeAt(i)) | 0;
  return SKILL_PILL_TONES[Math.abs(hash) % SKILL_PILL_TONES.length];
}

// `name` and `description` from leading `---` front matter, as Buzz reads them.
function skillFrontMatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines.shift()?.trimEnd() !== "---") return null;
  let name = null;
  let description = "";
  let block = false;
  for (const line of lines) {
    if (line.trimEnd() === "---") return name ? { name, description } : null;
    if (block && /^[ \t]/.test(line)) {
      description += (description ? " " : "") + line.trim();
      continue;
    }
    block = false;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon);
    const value = line.slice(colon + 1).trim();
    const quoted = /^(["'])(.*)\1$/.exec(value);
    const unquoted = quoted ? quoted[2] : value;
    if (key === "name" && unquoted) name = unquoted;
    else if (key === "description") {
      block = /^[>|]/.test(value);
      description = block ? "" : unquoted;
    }
  }
  return null;
}

async function listSkills(host) {
  const found = new Map();
  for (const folder of SKILL_FOLDERS) {
    // listEntries + readFile, not listFiles: listFiles skips linked folders,
    // and Buzz follows them (most of ~/.agents/skills is links).
    let names;
    try {
      names = await host.listEntries(folder);
    } catch {
      continue;
    }
    for (const entry of names) {
      const path = `${folder}/${entry}/SKILL.md`;
      let skill;
      try {
        const bytes = await host.readFile(path);
        skill = skillFrontMatter(new TextDecoder().decode(bytes.subarray(0, SKILL_HEAD_BYTES)));
      } catch {
        continue;
      }
      if (skill && !found.has(skill.name)) found.set(skill.name, { ...skill, path });
    }
  }
  return [...found.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

function createSkillWidget(React, ctx) {
  const h = React.createElement;
  // The Pin menu calls `list()` as it draws, so skills load at start and
  // refresh in the background each time the menu asks.
  let skills = null;
  let loading = null;
  const listeners = new Set();
  const load = () => {
    if (loading || !ctx.host?.listEntries || !ctx.host?.readFile) return;
    loading = listSkills(ctx.host)
      .then((next) => {
        skills = next;
        listeners.forEach((listener) => listener());
      })
      .catch((error) => console.warn("[buzz-home] Could not list skills:", error))
      .finally(() => {
        loading = null;
      });
  };
  ctx.effect(() => {
    load();
  });
  const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const snapshot = () => skills;

  return {
    type: "skill",
    title: "Skill",
    // Berd's skillPin size (widgets/catalog.ts, 240×56, min 112×40) in whole cells.
    defaultSize: { w: 10, h: 3 },
    minSize: { w: 5, h: 2 },
    pin: {
      menu: "Skill",
      list: () => {
        load();
        return (skills ?? []).map((skill) => ({ key: skill.path, label: skill.name, state: { name: skill.name, path: skill.path } }));
      },
    },
    Component: function SkillWidget({ instance }) {
      const current = React.useSyncExternalStore(subscribe, snapshot, snapshot);
      const pinned = instance.state ?? {};
      const skill = current?.find((item) => item.path === pinned.path);
      const name = skill?.name ?? pinned.name ?? "";
      const missing = current && !skill;
      return h(
        "div",
        {
          "data-skill-pin": pinned.path ?? "",
          role: "img",
          "aria-label": missing ? `${name || "Skill"} (unavailable)` : name,
          title: missing ? "This skill is no longer in your skill folders." : undefined,
          style: {
            display: "flex",
            height: "100%",
            width: "100%",
            boxSizing: "border-box",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 9999,
            padding: "0 0.75rem",
            background: missing || !name ? "var(--surface-inset)" : skillPillTone(name),
            color: missing || !name ? "var(--text-secondary)" : "#1a1a1a",
            containerType: "size",
          },
        },
        h(
          "span",
          {
            style: {
              maxWidth: "100%",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              lineHeight: 1.2,
              fontSize: "clamp(0.875rem, 42cqh, 3.5rem)",
              letterSpacing: "-0.015em",
            },
          },
          name || "Unavailable",
        ),
      );
    },
  };
}

// Every widget kind. The first five are also the starting layout, in order.
function createKinds(React, ctx) {
  return [createClockWidget(React), createWorkspacesWidget(React, ctx.relay, ctx.navigation), createAgentsWidget(React, ctx), createStickyNoteWidget(React), createChecklistWidget(React), createPhotoWidget(React), createChatPinWidget(React, ctx), createWorkspaceTileWidget(React, ctx), createSkillWidget(React, ctx), createAgentPinWidget(React, ctx), createComposerWidget(React, ctx), createMessagePinWidget(React, ctx)].filter(Boolean);
}

// ---------------------------------------------------------------------------
// Widget registry: lets other plugins add widget kinds to Home (REGISTRY.md).
// Buzz 1.0.14 has no plugin-to-plugin API, but plugins share one JS runtime,
// so the registry is a versioned object on `globalThis`. Whichever plugin
// loads first creates it with the same code below; providers copy it. It
// only stores kinds and tells subscribers; Home checks each kind itself.
// ---------------------------------------------------------------------------

const REGISTRY_KEY = "__buzzHomeWidgetRegistry";
const REGISTRY_VERSION = 1;

function homeWidgetRegistry() {
  const existing = globalThis[REGISTRY_KEY];
  if (existing) return existing.version === REGISTRY_VERSION ? existing : null;
  const entries = new Map();
  const listeners = new Set();
  const notify = () => {
    for (const listener of [...listeners])
      try {
        listener();
      } catch (error) {
        console.error(error);
      }
  };
  const registry = {
    version: REGISTRY_VERSION,
    // The last registration of a type wins; its unregister removes only itself.
    register(kind) {
      const type = kind?.type;
      if (typeof type !== "string") return () => {};
      const entry = { kind };
      entries.set(type, entry);
      notify();
      return () => {
        if (entries.get(type) !== entry) return;
        entries.delete(type);
        notify();
      };
    },
    list: () => [...entries.values()].map((entry) => entry.kind),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  globalThis[REGISTRY_KEY] = registry;
  return registry;
}

// A registered kind's type is "<plugin id>:<name>", so it never clashes with
// a built-in, and a saved instance of one is known to come from a plugin.
const REGISTERED_TYPE = /^[a-z][a-z0-9.-]*:[a-z0-9][a-z0-9._-]*$/;
const isRegisteredType = (type) => REGISTERED_TYPE.test(type);
const REGISTERED_FALLBACK_SIZE = { w: 12, h: 6 };
const isSize = (size) => isCells(size?.w) && isCells(size?.h);

// The registry's kinds Home can draw, in a fresh copy with only the fields it
// reads: Widgets menu only (no `pin`, `frameless` or `menu`). A kind with a
// bad shape is skipped with a warning; its saved widgets show unavailable.
function registeredKinds(registry) {
  let listed = [];
  try {
    listed = registry?.list?.() ?? [];
  } catch (error) {
    console.error("[buzz-home] widget registry list failed", error);
  }
  const kinds = [];
  for (const kind of Array.isArray(listed) ? listed : []) {
    const ok =
      kind &&
      typeof kind.type === "string" &&
      isRegisteredType(kind.type) &&
      typeof kind.title === "string" &&
      kind.title.trim() &&
      isSize(kind.defaultSize) &&
      (kind.minSize === undefined || isSize(kind.minSize)) &&
      (typeof kind.Component === "function" || (typeof kind.Component === "object" && kind.Component !== null));
    if (!ok) {
      console.warn("[buzz-home] skipped a registered widget kind with a bad shape", kind?.type);
      continue;
    }
    kinds.push({
      type: kind.type,
      title: kind.title,
      defaultSize: { w: kind.defaultSize.w, h: kind.defaultSize.h },
      minSize: kind.minSize ? { w: kind.minSize.w, h: kind.minSize.h } : undefined,
      single: kind.single === true,
      Component: kind.Component,
      registered: true,
    });
  }
  return kinds;
}

// Stands in for a saved widget whose plugin isn't registering it (disabled,
// not installed or not loaded yet), so its spot and size are kept. It moves,
// resizes and removes like any widget; it isn't offered in the Pin menu.
function createUnavailableKind(React, type) {
  const h = React.createElement;
  return {
    type,
    title: "Unavailable widget",
    defaultSize: REGISTERED_FALLBACK_SIZE,
    menu: false,
    registered: true,
    Component: function UnavailableWidget() {
      return h(
        "p",
        { "data-home-widget-unavailable": "", style: { margin: 0, fontSize: "0.875rem", lineHeight: "1.25rem", color: "var(--text-secondary)" } },
        "This widget is unavailable. Its plugin isn't running.",
      );
    },
  };
}

// Keeps a registered kind's render errors inside its own widget.
function createWidgetBoundary(React) {
  const h = React.createElement;
  return class WidgetBoundary extends React.Component {
    constructor(props) {
      super(props);
      this.state = { failed: false, component: props.component };
    }
    // A new Component (the plugin reloaded) gets a fresh try.
    static getDerivedStateFromProps(props, state) {
      return props.component === state.component ? null : { failed: false, component: props.component };
    }
    static getDerivedStateFromError() {
      return { failed: true };
    }
    componentDidCatch(error) {
      console.error(`[buzz-home] widget "${this.props.type}" failed`, error);
    }
    render() {
      if (!this.state.failed) return this.props.children;
      return h(
        "p",
        { "data-home-widget-failed": "", style: { margin: 0, fontSize: "0.875rem", lineHeight: "1.25rem", color: "var(--text-secondary)" } },
        "This widget stopped working.",
      );
    }
  };
}

// ---------------------------------------------------------------------------
// Start a conversation widget: Buzz's own New chat
// (`ctx.conversation.ui.NewChat`) in the shared widget frame. It picks the
// bestie by default and has its own agent picker. Sending creates the chat;
// we then open it. One at a time (`single`). Without NewChat there's no kind.
// ---------------------------------------------------------------------------

const COMPOSER_KIND = "composer";
// Set once Home has added the first Start a conversation widget, so removing
// it later sticks.
const COMPOSER_ADDED_KEY = "buzz-home:composer-added:v1";

const FILING_WAIT_MS = 3000;

// The plugin guide says to wait for the chat and any requested filing
// before opening it. `onCreated` fires once the chat exists; Buzz files it
// in the workspace picked at Send, so wait for that (at most 3 s).
function openCreatedChat(ctx, { channelId, requestedWorkspaceId }) {
  const { session, viewer, origin } = ctx.relay.snapshot();
  const open = () =>
    void ctx.navigation.open({
      version: 1,
      kind: "conversation",
      scope: { viewer, communityOrigin: origin },
      channelId,
    });
  const preferences = session?.sidebarPreferences;
  const filed = () =>
    preferences.snapshot()?.data?.assignments?.[channelId] === requestedWorkspaceId;
  if (!requestedWorkspaceId || !preferences || filed()) return open();
  let finished = false;
  let timer;
  let stop = () => {};
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    stop();
    open();
  };
  stop = preferences.subscribe(() => {
    if (filed()) finish();
  });
  timer = setTimeout(finish, FILING_WAIT_MS);
}

function createComposerWidget(React, ctx) {
  const NewChat = ctx.conversation?.ui?.NewChat;
  if (!NewChat) return null;
  const h = React.createElement;
  const openCreated = (result) => openCreatedChat(ctx, result);
  return {
    type: COMPOSER_KIND,
    title: "Start a conversation",
    // 480px wide, about the docked box's 482px. The minimum keeps New chat's
    // header, one-line editor and tool row in view (estimated from Buzz
    // 1.0.14's Solo.module.css and Messages.module.css .composer). A smaller
    // minimum let the widget shrink until nothing showed.
    defaultSize: { w: 20, h: 10 },
    minSize: { w: 16, h: 9 },
    single: true,
    Component({ navigation }) {
      if (!navigation) return null;
      // No height on the wrapper: New chat's section is height 100% and pins
      // its composer to the bottom (Solo.module.css .startContent
      // margin-top: auto), which left an empty band under its header.
      // Sized by its content, it sits at the top of the frame.
      return h(
        "div",
        { "data-home-start-conversation": "", style: { userSelect: "text" } },
        h(NewChat, { visit: navigation, onCreated: openCreated }),
      );
    },
  };
}

// ---------------------------------------------------------------------------
// Canvas: Berd's dotted grid (berd src/shared/styles/globals.css .bg-dot-grid,
// 1px dots every 24px). The canvas holds widget instances (berd widgets/
// types.ts WidgetInstance, simplified): `{ id, type, x, y, w, h, state }`,
// x/y in px, w/h in grid cells, saved in localStorage. Each instance drags,
// snaps to the grid (berd lib/snapToGrid.ts), resizes and can be removed.
// Right-clicking empty canvas opens Berd's Pin menu to add a new instance of
// any kind at that spot.
// ---------------------------------------------------------------------------

const GRID_SIZE = 24;
const GAP_CELLS = 1;
const DRAG_THRESHOLD = 4;
const INSTANCES_KEY = "buzz-home:instances:v1";
// Before Phase 3 the canvas saved spots by widget id and a list of removed
// ids. They're read once to build the first instances and never written.
const LAYOUT_KEY = "buzz-home:layout:v1";
const REMOVED_KEY = "buzz-home:removed:v1";
const STARTING_KINDS = ["clock", "workspaces", "agents", "sticky-note", "checklist"];
const FALLBACK_COLUMNS = 48;
const FALLBACK_MIN_SIZE = { w: 4, h: 4 };

const snapTo = (value) => Math.round(value / GRID_SIZE) * GRID_SIZE;
const isCells = (value) => Number.isInteger(value) && value > 0;

// ---------------------------------------------------------------------------
// Berd's Home camera, ported from berd src/features/home:
// lib/layoutCamera.ts, lib/homeCanvasVisibility.ts, ui/useHomeCanvasViewport.ts,
// ui/WidgetCanvas.tsx (DEFAULT_CONSTRAINTS, zoom limits, Recenter control) and
// ui/HomeView.tsx (handleRecenter, widgetCenterOfGravity). Widgets keep their
// canvas ("world") spots; the camera is a saved center point and zoom, and the
// viewport is where world (0, 0) lands on screen and at what zoom. A window
// resize keeps the camera's center in the middle of the screen.
// ---------------------------------------------------------------------------

const CAMERA_KEY = "buzz-home:camera:v1";
const CAMERA_CONSTRAINTS = { minCenter: -100_000, maxCenter: 100_000, minZoomBps: 5_000, maxZoomBps: 20_000 };
const ZOOM_BPS_SCALE = 10_000;
const WHEEL_ZOOM_SENSITIVITY = 0.002;
const CAMERA_SAVE_DELAY_MS = 150;
const RECENTER_VISIBILITY_INSET_PX = 50;
const RECENTER_CONTROL_EXIT_MS = 180;
const LAYOUT_MOTION_MS = 280;

const clampTo = (value, min, max) => Math.min(Math.max(min, value), max);
const zoomBpsToViewportZoom = (zoomBps) => zoomBps / ZOOM_BPS_SCALE;
const viewportZoomToZoomBps = (zoom) => Math.round(zoom * ZOOM_BPS_SCALE);
const isPositiveFinite = (value) => Number.isFinite(value) && value > 0;

function snapCanvasPointToDevicePixels(point, devicePixelRatio) {
  const ratio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return { x: Math.round(point.x * ratio) / ratio, y: Math.round(point.y * ratio) / ratio };
}

function clampLayoutCamera(camera, constraints = CAMERA_CONSTRAINTS) {
  return {
    centerX: clampTo(camera.centerX, constraints.minCenter, constraints.maxCenter),
    centerY: clampTo(camera.centerY, constraints.minCenter, constraints.maxCenter),
    zoomBps: clampTo(camera.zoomBps, constraints.minZoomBps, constraints.maxZoomBps),
  };
}

function layoutCameraToCanvasViewport(camera, viewportSize, constraints = CAMERA_CONSTRAINTS) {
  const clamped = clampLayoutCamera(camera, constraints);
  const zoom = zoomBpsToViewportZoom(clamped.zoomBps);
  return {
    x: viewportSize.width / 2 - clamped.centerX * zoom,
    y: viewportSize.height / 2 - clamped.centerY * zoom,
    zoom,
  };
}

function canvasViewportToLayoutCamera(viewport, viewportSize, constraints = CAMERA_CONSTRAINTS) {
  return clampLayoutCamera(
    {
      centerX: (viewportSize.width / 2 - viewport.x) / viewport.zoom,
      centerY: (viewportSize.height / 2 - viewport.y) / viewport.zoom,
      zoomBps: viewportZoomToZoomBps(viewport.zoom),
    },
    constraints,
  );
}

const screenToWorld = (point, viewport) => ({
  x: (point.x - viewport.x) / viewport.zoom,
  y: (point.y - viewport.y) / viewport.zoom,
});

const panCanvasViewport = (startViewport, startClient, currentClient) => ({
  ...startViewport,
  x: startViewport.x + currentClient.x - startClient.x,
  y: startViewport.y + currentClient.y - startClient.y,
});

const panCanvasViewportByDelta = (viewport, delta) => ({ ...viewport, x: viewport.x - delta.x, y: viewport.y - delta.y });

function zoomCanvasViewportByScaleAtPoint(viewport, screenPoint, zoomFactor, constraints = CAMERA_CONSTRAINTS) {
  const nextZoom = clampTo(
    viewport.zoom * zoomFactor,
    zoomBpsToViewportZoom(constraints.minZoomBps),
    zoomBpsToViewportZoom(constraints.maxZoomBps),
  );
  const worldPoint = screenToWorld(screenPoint, viewport);
  return { zoom: nextZoom, x: screenPoint.x - worldPoint.x * nextZoom, y: screenPoint.y - worldPoint.y * nextZoom };
}

const zoomCanvasViewportAtPoint = (viewport, screenPoint, deltaY, constraints) =>
  zoomCanvasViewportByScaleAtPoint(viewport, screenPoint, Math.exp(-deltaY * WHEEL_ZOOM_SENSITIVITY), constraints);

// Whether a wheel over `target` belongs to a widget that scrolls: an element between the target and its widget frame that can scroll
// in the wheel's direction. Then that widget scrolls and the camera never
// moves, even once the widget hits its end.
// A widget's scroll never chains to Buzz's page or the Home camera.
const WIDGET_SCROLL_CSS = "[data-home-widget], [data-home-widget] * { overscroll-behavior: contain; }";

function wheelInScrollableWidget(target, event) {
  let element = target instanceof Element ? target : target?.parentElement;
  // The Pin menu scrolls its own rows, as Berd's WidgetPicker stops the wheel.
  if (element?.closest?.("[data-home-pin-menu]")) return true;
  const frame = element?.closest?.("[data-home-widget]");
  if (!frame) return false;
  const vertical = Math.abs(event.deltaY) >= Math.abs(event.deltaX);
  for (; element && element !== frame.parentElement; element = element.parentElement) {
    const style = getComputedStyle(element);
    const overflow = vertical ? style.overflowY : style.overflowX;
    if (overflow !== "auto" && overflow !== "scroll") continue;
    if (vertical ? element.scrollHeight > element.clientHeight : element.scrollWidth > element.clientWidth) return true;
  }
  return false;
}

function wheelDeltaPixels(event, viewport) {
  const multiplier = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.height : 1;
  return { x: (event.deltaX ?? 0) * multiplier, y: (event.deltaY ?? 0) * multiplier };
}

// The world rect on screen, `insetPx` in from each edge (Berd's viewportWorldRect,
// without its left occlusion: Buzz draws no panel over the canvas).
function viewportWorldRect(viewport, viewportSize, insetPx = 0) {
  if (!isPositiveFinite(viewport.zoom) || !isPositiveFinite(viewportSize.width) || !isPositiveFinite(viewportSize.height))
    return null;
  const inset = Number.isFinite(insetPx) && insetPx > 0 ? Math.min(insetPx, viewportSize.width / 2, viewportSize.height / 2) : 0;
  return {
    minX: (inset - viewport.x) / viewport.zoom,
    minY: (inset - viewport.y) / viewport.zoom,
    maxX: (viewportSize.width - inset - viewport.x) / viewport.zoom,
    maxY: (viewportSize.height - inset - viewport.y) / viewport.zoom,
  };
}

// `rect` is a widget's world { x, y, width, height }.
function isHomeCanvasWidgetVisible(viewport, viewportSize, rect, insetPx) {
  const visible = viewportWorldRect(viewport, viewportSize, insetPx);
  if (!visible) return false;
  return (
    rect.x < visible.maxX && rect.x + rect.width > visible.minX && rect.y < visible.maxY && rect.y + rect.height > visible.minY
  );
}

function isHomeCanvasPointInsideViewport(viewport, viewportSize, point, insetPx) {
  const visible = viewportWorldRect(viewport, viewportSize, insetPx);
  if (!visible) return false;
  return point.x >= visible.minX && point.x <= visible.maxX && point.y >= visible.minY && point.y <= visible.maxY;
}

function widgetCenterOfGravity(rects) {
  if (!rects.length) return null;
  const total = rects.reduce((sum, rect) => ({ x: sum.x + rect.x + rect.width / 2, y: sum.y + rect.y + rect.height / 2 }), { x: 0, y: 0 });
  return { x: total.x / rects.length, y: total.y / rects.length };
}

function readCamera() {
  const saved = readStored(CAMERA_KEY, null);
  if (!saved || ![saved.centerX, saved.centerY, saved.zoomBps].every(Number.isFinite)) return null;
  return clampLayoutCamera(saved);
}

function readOldLayout() {
  const saved = readStored(LAYOUT_KEY, {});
  const layout = {};
  if (saved && typeof saved === "object")
    for (const [id, spot] of Object.entries(saved))
      if (Number.isFinite(spot?.x) && Number.isFinite(spot?.y)) layout[id] = spot;
  return layout;
}

function cleanInstance(item) {
  if (typeof item?.id !== "string" || typeof item.type !== "string") return null;
  const placed = Number.isFinite(item.x) && Number.isFinite(item.y);
  return {
    id: item.id,
    type: item.type,
    x: placed ? item.x : null,
    y: placed ? item.y : null,
    w: isCells(item.w) ? item.w : null,
    h: isCells(item.h) ? item.h : null,
    state: item.state && typeof item.state === "object" ? item.state : {},
  };
}

// Saved instances, or on first load the five starting widgets carried over
// from the old keys: their spots, sizes, removals and note/checklist content.
function readInstances(kindsByType) {
  const saved = readStored(INSTANCES_KEY, null);
  if (Array.isArray(saved)) return { instances: saved.map(cleanInstance).filter(Boolean), fresh: false };
  const layout = readOldLayout();
  const removed = readStored(REMOVED_KEY, []);
  const instances = STARTING_KINDS.filter(
    (type) => kindsByType.has(type) && !(Array.isArray(removed) && removed.includes(type)),
  ).map((type) => {
    const spot = layout[type];
    const kind = kindsByType.get(type);
    let state = {};
    if (type === "sticky-note") {
      const text = readStored(NOTE_KEY, "");
      state = { text: typeof text === "string" ? text : "" };
    }
    if (type === "checklist") state = normalChecklist(readStored(CHECKLIST_KEY, null));
    return cleanInstance({
      id: type,
      type,
      x: spot?.x,
      y: spot?.y,
      w: isCells(spot?.w) ? spot.w : kind.defaultSize.w,
      h: isCells(spot?.h) ? spot.h : kind.defaultSize.h,
      state,
    });
  });
  return { instances, fresh: true };
}

// An instance's size in px: its own size, never below its kind's minimum.
function sizeOf(kind, instance) {
  const min = kind.minSize ?? FALLBACK_MIN_SIZE;
  const w = instance?.w ?? kind.defaultSize.w;
  const h = Math.max(instance?.h ?? kind.defaultSize.h, min.h);
  return { width: Math.max(w, min.w) * GRID_SIZE, height: h * GRID_SIZE };
}

function overlaps(a, b) {
  const gap = GAP_CELLS * GRID_SIZE;
  return (
    a.x < b.x + b.width + gap &&
    b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap &&
    b.y < a.y + a.height + gap
  );
}

const rectOf = (kind, instance) => ({ x: instance.x, y: instance.y, ...sizeOf(kind, instance) });

// The first free spot, row by row from the top left.
function firstFreeSpot(size, placed, columns) {
  const lastColumn = Math.max(0, columns - size.width / GRID_SIZE);
  for (let row = 0; ; row++)
    for (let column = 0; column <= lastColumn; column++) {
      const rect = { x: column * GRID_SIZE, y: row * GRID_SIZE, ...size };
      if (!placed.some((other) => overlaps(rect, other))) return { x: rect.x, y: rect.y };
    }
}

// Placed instances keep their spot; each one without a spot takes the first
// free spot that overlaps nothing placed so far.
function placeInstances(instances, kindsByType, columns) {
  const placed = [];
  for (const instance of instances)
    if (instance.x !== null && kindsByType.has(instance.type))
      placed.push(rectOf(kindsByType.get(instance.type), instance));
  return instances.map((instance) => {
    const kind = kindsByType.get(instance.type);
    if (instance.x !== null || !kind) return instance;
    const size = sizeOf(kind, instance);
    const spot = firstFreeSpot(size, placed, columns);
    placed.push({ ...spot, ...size });
    return { ...instance, ...spot };
  });
}

// A picked widget goes centred on the click, snapped. If that overlaps, try
// Berd's spiral of nearby spots (hooks/usePinToHomeWidget.ts
// chooseOpenPlacementTopLeft: 36 tries, rings 72px apart, golden-angle
// steps), then the first free spot.
const PLACEMENT_STEP = 72;
const PLACEMENT_ATTEMPTS = 36;
function pickSpot(point, size, placed, columns) {
  const topLeft = (center) => ({
    // No floor at 0: with the camera the canvas reaches left and up too,
    // as Berd's placedTopLeft clamps only to the camera's ±100,000 bounds.
    x: clampTo(snapTo(center.x - size.width / 2), CAMERA_CONSTRAINTS.minCenter, CAMERA_CONSTRAINTS.maxCenter),
    y: clampTo(snapTo(center.y - size.height / 2), CAMERA_CONSTRAINTS.minCenter, CAMERA_CONSTRAINTS.maxCenter),
  });
  const free = (spot) => !placed.some((other) => overlaps({ ...spot, ...size }, other));
  const first = topLeft(point);
  if (free(first)) return first;
  const angleStep = Math.PI * (3 - Math.sqrt(5));
  for (let attempt = 0; attempt < PLACEMENT_ATTEMPTS; attempt++) {
    const radius = (Math.floor(attempt / 8) + 1) * PLACEMENT_STEP;
    const angle = attempt * angleStep;
    const spot = topLeft({ x: point.x + Math.cos(angle) * radius, y: point.y + Math.sin(angle) * radius });
    if (free(spot)) return spot;
  }
  return firstFreeSpot(size, placed, columns);
}

const newInstanceId = (type) =>
  `${type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// Adds a message pin to the saved instances, from outside Home (a message's
// ⋯ menu), so it shows next time Home opens. Returns "added", "already" (on
// Home already) or false (couldn't save). No spot: Home gives it the first
// free one, as it does every instance without a spot. A message already
// pinned isn't added again, like a pinned row in the Pin menu. Home, if it's
// mounted, rereads the instances on INSTANCES_EVENT (this window) or a
// `storage` event (another window).
const INSTANCES_EVENT = "buzz-home:instances-changed";
function pinToHome(kindsByType, type, state, isPinned) {
  const kind = kindsByType.get(type);
  if (!kind) return false;
  const { instances } = readInstances(kindsByType);
  if (instances.some((instance) => instance.type === type && isPinned(instance.state ?? {}))) return "already";
  const instance = cleanInstance({ id: newInstanceId(type), type, w: kind.defaultSize.w, h: kind.defaultSize.h, state });
  if (!writeStored(INSTANCES_KEY, [...instances, instance])) return false;
  window.dispatchEvent(new Event(INSTANCES_EVENT));
  return "added";
}
const pinMessageToHome = (kindsByType, state) =>
  pinToHome(kindsByType, MESSAGE_KIND, state, (pinned) => pinned.messageId === state.messageId);
// A chat pin, the same `{ channelId }` state the Pin → Chat menu gives; a
// chat already pinned (renamed or not) isn't added again.
const CHAT_KIND = "chat";
const pinChatToHome = (kindsByType, channelId) =>
  pinToHome(kindsByType, CHAT_KIND, { channelId }, (pinned) => pinned.channelId === channelId);

// Whether instance state `a` holds what option state `b` names: `b`'s keys
// only, so a renamed chat pin (`customName`) still counts as that chat.
const sameState = (a, b) => {
  const want = b ?? {};
  const have = a ?? {};
  const keys = Object.keys(want);
  if (!keys.length) return !Object.keys(have).length;
  return keys.every((key) => JSON.stringify(have[key]) === JSON.stringify(want[key]));
};
// `state`'s values for `like`'s keys, so the Pin menu sees a pin whose state
// has extra keys as already pinned.
const stateFor = (state, like) => Object.fromEntries(Object.keys(like ?? {}).map((key) => [key, state?.[key]]));
// A `single` kind already on the canvas can't be added again.
const isFull = (kind, instances) =>
  !!kind.single && instances.some((instance) => instance.type === kind.type);

// Pointer-downs on controls inside a widget stay with the control.
const INTERACTIVE = "button, a, input, textarea, select, label, [contenteditable], [role='button']";

// Pin menu submenus in Berd's order, with "Project" read as "Workspace".
const PIN_MENUS = ["Workspace", "Skill", "Agent", "Chat"];
const WIDGETS_MENU = "Widgets";
const PICKER_WIDTH = 280;
const pinTitle = (menu) =>
  menu === WIDGETS_MENU ? "Pin a Widget" : `Pin ${/^[AEIOU]/.test(menu) ? "an" : "a"} ${menu}`;

// Closes on Escape or a pointer-down outside `ref`, like Berd's UnpinPill and
// WidgetPicker popover.
// Berd's picker look (ui/WidgetPicker.tsx and shared/ui/popover.tsx): the
// popover's open motion (fade in, zoom from 95%, slide in from the left, 150ms
// ease), pill hover and press, and rows with a divider under all but the last.
// Changing stage swaps the content in place, as Berd's does.
// Every selectable row, pill and the Unpin pill also shows the agent rows'
// grey border on hover or keyboard focus (not on disabled rows). The row
// border sits 8px outside the text, in room the row list makes with a
// negative margin, so nothing moves.
const PIN_MENU_CSS = `
[data-home-pin-menu] { animation: buzz-home-pin-in 150ms ease; transform-origin: 0 0; }
@keyframes buzz-home-pin-in { from { opacity: 0; transform: translateX(-0.5rem) scale(0.95); } }
[data-home-pin-menu] [data-pin-menu] { transition: transform 200ms ease-out, background-color 200ms ease-out, opacity 200ms ease-out; }
[data-home-pin-menu] [data-pin-menu]:hover { transform: scale(1.03); background: color-mix(in srgb, var(--surface-inverse) 85%, transparent); }
[data-home-pin-menu] [data-pin-menu]:active { transform: scale(0.97); transition-duration: 75ms; }
[data-home-pin-back] { display: flex; border: 0; border-radius: 12px; background: none; padding: 4px; color: inherit; cursor: pointer; transition: opacity 150ms cubic-bezier(0.4, 0, 0.2, 1); }
[data-home-pin-back]:hover { opacity: 0.7; }
[data-home-pin-row] { display: flex; width: 100%; align-items: center; gap: 12px; padding: 12px 0; border: 0; border-bottom: 1px solid color-mix(in srgb, var(--border-standard) 80%, transparent); border-radius: 0; background: none; color: var(--text-primary); font: inherit; font-size: 0.875rem; line-height: 1.25rem; text-align: left; cursor: pointer; transition: color 150ms cubic-bezier(0.4, 0, 0.2, 1); }
[data-home-pin-row]:last-child { border-bottom: 0; }
[data-home-pin-row]:hover { color: var(--text-secondary); }
[data-home-pin-row]:disabled { cursor: not-allowed; opacity: 0.5; pointer-events: none; }
[data-home-pin-rows] { margin: 0 -8px; padding: 0 8px; }
[data-home-pin-row] { position: relative; }
[data-home-pin-row]::before { content: ""; position: absolute; inset: 4px -8px; border: 1px solid transparent; border-radius: 8px; pointer-events: none; }
[data-home-pin-row]:not(:disabled):hover::before, [data-home-pin-row]:not(:disabled):focus-visible::before { border-color: var(--border-standard); }
[data-home-pin-row]:focus-visible { outline: none; }
[data-home-pin-menu] [data-pin-menu], [data-home-unpin] { outline: 1px solid transparent; outline-offset: 2px; }
[data-home-pin-menu] [data-pin-menu]:hover, [data-home-pin-menu] [data-pin-menu]:focus-visible, [data-home-unpin]:hover, [data-home-unpin]:focus-visible { outline-color: var(--border-standard); }
`;

// Lucide's ArrowLeft and Search, as Berd uses.
const ARROW_LEFT_ICON = ["m12 19-7-7 7-7", "M19 12H5"];
const SEARCH_ICON = ["m21 21-4.34-4.34", { cx: 11, cy: 11, r: 8 }];
// Lucide's Crosshair, Berd's Recenter icon.
const CROSSHAIR_ICON = [{ cx: 12, cy: 12, r: 10 }, "M22 12h-4", "M6 12H2", "M12 6V2", "M12 22v-4"];

function useDismiss(React, ref, onClose) {
  React.useEffect(() => {
    const pointerDown = (event) => {
      if (!ref.current?.contains(event.target)) onClose();
    };
    const keyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", pointerDown, true);
    document.addEventListener("keydown", keyDown);
    return () => {
      document.removeEventListener("pointerdown", pointerDown, true);
      document.removeEventListener("keydown", keyDown);
    };
  }, [onClose]);
}

const inversePill = {
  border: 0,
  borderRadius: 9999,
  background: "var(--surface-inverse)",
  color: "var(--text-inverse)",
  cursor: "pointer",
  font: "inherit",
};

function createHomePage(React, builtinKinds, registry) {
  const h = React.createElement;
  const builtinByType = new Map(builtinKinds.map((kind) => [kind.type, kind]));
  const WidgetBoundary = createWidgetBoundary(React);
  const unavailableKinds = new Map();
  const unavailableKind = (type) => {
    if (!unavailableKinds.has(type)) unavailableKinds.set(type, createUnavailableKind(React, type));
    return unavailableKinds.get(type);
  };
  const icon = (shapes) =>
    h(
      "svg",
      { "aria-hidden": true, width: 16, height: 16, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", style: { flexShrink: 0 } },
      shapes.map((shape, i) => (typeof shape === "string" ? h("path", { key: i, d: shape }) : h("circle", { key: i, ...shape }))),
    );

  function WidgetFrame({ kind, instance, spot, size, zoom = 1, animate = false, dragging, resizing, navigation, pins, switching, onSwitchDone, onSwitchTo, onPointerDown, onContextMenu, onRemove, onResizeStart, onUpdateState }) {
    const [hovered, setHovered] = React.useState(false);
    const [handleFocused, setHandleFocused] = React.useState(false);
    // A kind may turn the card off per instance (the photo's Frame option).
    const frameless = kind.frameless?.(instance) === true;
    return h(
      "section",
      {
        className: frameless ? undefined : "ui-card",
        "data-home-frameless": frameless ? "" : undefined,
        "aria-label": kind.title,
        "aria-keyshortcuts": "Delete Backspace",
        "data-home-widget": instance.id,
        "data-home-kind": kind.type,
        tabIndex: 0,
        onPointerDown,
        onPointerEnter: () => setHovered(true),
        onPointerLeave: () => setHovered(false),
        onContextMenu,
        // Berd's WidgetFrame: Delete or Backspace on the focused frame removes it.
        onKeyDown: (event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key !== "Delete" && event.key !== "Backspace") return;
          event.preventDefault();
          event.stopPropagation();
          onRemove();
        },
        // `spot` is on screen; the frame keeps its canvas size and is
        // scaled by the zoom from its top left, as Berd's
        // renderedWidgetContentStyle does.
        style: {
          position: "absolute",
          left: spot.x,
          top: spot.y,
          width: size.width,
          height: size.height,
          transform: zoom === 1 ? undefined : `scale(${zoom})`,
          transformOrigin: "top left",
          transition: animate ? "left 260ms ease-out, top 260ms ease-out" : undefined,
          boxSizing: "border-box",
          padding: frameless ? 0 : kind.framePadding ?? "var(--space-4)",
          touchAction: "none",
          userSelect: "none",
          cursor: dragging ? "grabbing" : "grab",
          zIndex: dragging || resizing ? 2 : 1,
          boxShadow: frameless ? "none" : dragging || resizing ? "0 8px 24px rgb(0 0 0 / 0.18)" : undefined,
        },
      },
      // Content scrolls inside the frame at any size; the frame itself stays
      // unclipped so the corner handle can sit just outside it.
      h(
        "div",
        { style: { height: "100%", minWidth: 0, overflow: "auto" } },
        kind.registered
          ? h(WidgetBoundary, { type: kind.type, component: kind.Component }, h(kind.Component, { instance, onUpdateState, navigation }))
          : h(kind.Component, { instance, onUpdateState, navigation, pins, switching, onSwitchDone, onSwitchTo }),
      ),
      // Berd's resize handle (WidgetCanvas.tsx): a 28px corner button just
      // past the bottom-right edge, showing a 16px dot on hover or focus.
      h(
        "button",
        {
          type: "button",
          "aria-label": `Resize ${kind.title}`,
          "data-home-resize": instance.id,
          draggable: false,
          onPointerDown: onResizeStart,
          onClick: (event) => {
            event.preventDefault();
            event.stopPropagation();
          },
          onFocus: () => setHandleFocused(true),
          onBlur: () => setHandleFocused(false),
          style: {
            position: "absolute",
            right: -12,
            bottom: -12,
            zIndex: 20,
            width: 28,
            height: 28,
            padding: 0,
            border: 0,
            background: "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "nwse-resize",
            touchAction: "none",
            opacity: hovered || handleFocused || resizing ? 1 : 0,
          },
        },
        h("span", {
          "aria-hidden": true,
          style: {
            width: 16,
            height: 16,
            boxSizing: "border-box",
            borderRadius: "50%",
            border: "1px solid var(--border-prominent)",
            background: "var(--surface-base)",
            boxShadow: "0 1px 2px rgb(0 0 0 / 0.12)",
          },
        }),
      ),
    );
  }

  // Berd's UnpinPill: one black "Unpin" pill just below the cursor. Any
  // pointer-down outside it or Escape closes it. It sits in the page, placed
  // from the page's own box, so no host transform can offset it. A chat or
  // message pin also gets a "Switch" pill above it (`onSwitch`).
  function UnpinPill({ x, y, onUnpin, onSwitch, switchLabel = "Switch", onClose }) {
    const pill = React.useRef(null);
    useDismiss(React, pill, onClose);
    return h(
      "div",
      { ref: pill, style: { position: "absolute", left: x, top: y + 4, zIndex: 50, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4 } },
      onSwitch
        ? h(
            "button",
            {
              type: "button",
              "data-home-switch-chat": "",
              onPointerDownCapture: (event) => event.stopPropagation(),
              onClick: () => {
                onClose();
                onSwitch();
              },
              style: { ...inversePill, padding: "0.5rem 1rem", fontSize: "0.875rem" },
            },
            switchLabel,
          )
        : null,
      h(
        "button",
        {
          type: "button",
          "data-home-unpin": "",
          onPointerDownCapture: (event) => event.stopPropagation(),
          onClick: () => {
            onUnpin();
            onClose();
          },
          style: { ...inversePill, padding: "0.5rem 1rem", fontSize: "0.875rem" },
        },
        "Unpin",
      ),
      h("style", null, PIN_MENU_CSS),
    );
  }

  // Berd's WidgetPicker: stage one is "📌 Pin" over a column of black pills,
  // one per submenu that has a kind; stage two is a back arrow, a title and a
  // card with search and rows. Entities already pinned show disabled, as in
  // Berd; plain widgets can be added any number of times.
  function PinMenu({ x, y, kinds, instances, onPick, onClose }) {
    const menu = React.useRef(null);
    const search = React.useRef(null);
    const [panel, setPanel] = React.useState(null);
    const [query, setQuery] = React.useState("");
    useDismiss(React, menu, onClose);
    React.useEffect(() => {
      if (panel && panel !== WIDGETS_MENU) search.current?.focus();
    }, [panel]);

    const pinKinds = (name) => kinds.filter((kind) => kind.pin?.menu === name);
    const plainKinds = kinds.filter((kind) => !kind.pin && kind.menu !== false);
    const menus = [
      ...PIN_MENUS.filter((name) => pinKinds(name).length),
      ...(plainKinds.length ? [WIDGETS_MENU] : []),
    ];

    // Berd's rows: one list inside the card, a divider under each row but the last.
    const row = (key, label, disabled, onSelect) =>
      h(
        "button",
        {
          key,
          type: "button",
          role: "menuitem",
          "data-home-pin-row": "",
          disabled,
          "aria-disabled": disabled || undefined,
          onClick: onSelect,
        },
        h("span", { style: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, label),
      );

    let body;
    if (!panel) {
      body = h(
        "div",
        { style: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6 } },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 8, color: "var(--text-primary)" } },
          h("span", { "aria-hidden": true, style: { fontSize: "1rem", lineHeight: 1 } }, "📌"),
          h("span", { style: { fontSize: "0.875rem", lineHeight: "1.25rem", fontWeight: 500 } }, "Pin"),
        ),
        menus.map((name) =>
          h(
            "button",
            {
              key: name,
              type: "button",
              "data-pin-menu": name,
              onClick: () => {
                setPanel(name);
                setQuery("");
              },
              style: { ...inversePill, display: "inline-flex", alignItems: "center", height: 30, padding: "0 0.75rem", fontSize: "0.875rem", lineHeight: "1.25rem" },
            },
            name,
          ),
        ),
      );
    } else {
      let content;
      if (panel === WIDGETS_MENU) {
        content = h(
          "div",
          { "data-home-pin-rows": "" },
          plainKinds.map((kind) =>
            row(kind.type, kind.title, isFull(kind, instances), () => onPick(kind, {})),
          ),
        );
      } else {
        const needle = query.trim().toLowerCase();
        const options = pinKinds(panel).flatMap((kind) =>
          (kind.pin.list() ?? []).map((option) => ({ kind, ...option })),
        );
        const shown = options.filter((option) => !needle || option.label.toLowerCase().includes(needle));
        content = [
          h(
            "label",
            {
              key: "search",
              style: { display: "flex", height: 36, alignItems: "center", gap: 8, padding: "0 4px", borderBottom: "1px solid var(--border-standard)", color: "var(--text-secondary)" },
            },
            icon(SEARCH_ICON),
            h("input", {
              ref: search,
              "aria-label": "Search",
              placeholder: "Search",
              value: query,
              onChange: (event) => setQuery(event.target.value),
              style: { flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent", color: "var(--text-primary)", font: "inherit", fontSize: "0.875rem", lineHeight: "1.25rem", padding: 0 },
            }),
          ),
          h(
            "div",
            { key: "rows", "data-home-pin-rows": "", style: { maxHeight: 260, overflowY: "auto" } },
            shown.length
              ? shown.map((option) => {
                  const pinned = instances.some(
                    (instance) => instance.type === option.kind.type && sameState(stateFor(instance.state, option.state), option.state),
                  );
                  return row(`${option.kind.type}:${option.key}`, option.label, pinned, () =>
                    onPick(option.kind, option.state),
                  );
                })
              : h("p", { style: { margin: 0, padding: "0.75rem 0", fontSize: "0.875rem", lineHeight: "1.25rem", color: "var(--text-secondary)" } }, "Nothing to pin"),
          ),
        ];
      }
      body = h(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: 8, width: PICKER_WIDTH } },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 8, color: "var(--text-primary)" } },
          h(
            "button",
            {
              type: "button",
              "aria-label": "Back",
              "data-home-pin-back": "",
              onClick: () => {
                setPanel(null);
                setQuery("");
              },
            },
            icon(ARROW_LEFT_ICON),
          ),
          h("span", { style: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "0.875rem", lineHeight: "1.25rem", fontWeight: 500 } }, pinTitle(panel)),
        ),
        h(
          "div",
          { role: "menu", style: { borderRadius: 18, background: "var(--surface-popover)", padding: 12 } },
          content,
        ),
      );
    }
    // data-buzz-ui opts the menu out of Buzz's default button and paragraph
    // styles, which drew each row as its own rounded card.
    return h(
      "div",
      {
        ref: menu,
        "data-home-pin-menu": "",
        "data-buzz-ui": "",
        onContextMenu: (event) => {
          event.preventDefault();
          event.stopPropagation();
        },
        onPointerDownCapture: (event) => event.stopPropagation(),
        style: { position: "absolute", left: x + 10, top: y, zIndex: 50 },
      },
      body,
      h("style", null, PIN_MENU_CSS),
    );
  }

  return function Home({ navigation } = {}) {
    const page = React.useRef(null);
    const canvas = React.useRef(null);
    const [columns, setColumns] = React.useState(FALLBACK_COLUMNS);
    const [loaded] = React.useState(() => readInstances(builtinByType));
    const [stored, setStored] = React.useState(loaded.instances);
    // Built-ins, then kinds other plugins registered, then stand-ins for
    // saved widgets of plugins not registering.
    const [registered, setRegistered] = React.useState(() => registeredKinds(registry));
    React.useEffect(() => {
      if (!registry) return;
      const reread = () => setRegistered(registeredKinds(registry));
      reread();
      return registry.subscribe(reread);
    }, []);
    const kinds = React.useMemo(
      () => [...builtinKinds, ...registered],
      [registered],
    );
    const kindsByType = React.useMemo(() => {
      const map = new Map(kinds.map((kind) => [kind.type, kind]));
      for (const instance of stored)
        if (!map.has(instance.type) && isRegisteredType(instance.type)) map.set(instance.type, unavailableKind(instance.type));
      return map;
    }, [kinds, stored]);
    const [drag, setDrag] = React.useState(null);
    const [resize, setResize] = React.useState(null);
    const [pill, setPill] = React.useState(null);
    // The chat or message pin whose Switch window is open.
    const [switching, setSwitching] = React.useState(null);
    const [picker, setPicker] = React.useState(null);
    const instances = React.useMemo(
      () => placeInstances(stored, kindsByType, columns),
      [stored, kindsByType, columns],
    );
    // Returns false when storage refused the write (see writeStored).
    const save = (next) => {
      setStored(next);
      return writeStored(INSTANCES_KEY, next);
    };

    // Berd's camera (ui/useHomeCanvasViewport.ts). `camera` is what's
    // saved; `viewport` is what's drawn, and runs ahead of `camera` during a
    // pan or zoom until the camera is saved.
    const [camera, setCamera] = React.useState(readCamera);
    const [canvasSize, setCanvasSize] = React.useState({ width: 0, height: 0 });
    const [viewport, setViewport] = React.useState(() =>
      camera ? layoutCameraToCanvasViewport(camera, { width: 0, height: 0 }) : { x: GRID_SIZE, y: GRID_SIZE, zoom: 1 },
    );
    const viewportRef = React.useRef(viewport);
    viewportRef.current = viewport;
    const panRef = React.useRef(null);
    const gestureScaleRef = React.useRef(null);
    const cameraSaveTimer = React.useRef(null);
    const [layoutMotion, setLayoutMotion] = React.useState(false);
    const pageSize = () => {
      const rect = page.current?.getBoundingClientRect();
      return { width: rect?.width ?? 0, height: rect?.height ?? 0 };
    };
    const saveCamera = (next) => {
      setCamera(next);
      writeStored(CAMERA_KEY, next);
    };
    const clearScheduledCameraSave = () => {
      if (cameraSaveTimer.current !== null) window.clearTimeout(cameraSaveTimer.current);
      cameraSaveTimer.current = null;
    };
    const commitCamera = (next) => {
      clearScheduledCameraSave();
      saveCamera(canvasViewportToLayoutCamera(next, pageSize()));
    };
    const scheduleCameraSave = (next) => {
      clearScheduledCameraSave();
      cameraSaveTimer.current = window.setTimeout(() => {
        cameraSaveTimer.current = null;
        commitCamera(next);
      }, CAMERA_SAVE_DELAY_MS);
    };
    React.useEffect(() => clearScheduledCameraSave, []);
    // A window resize keeps the camera's center in the middle of the screen
    // (Berd's syncViewportToCamera). With no saved camera yet, the first one
    // puts the canvas's top left one grid cell in from the page's, at zoom
    // 1, as Home looked before the camera, and saves it.
    const syncViewportToCamera = () => {
      const size = pageSize();
      setCanvasSize((current) => (current.width === size.width && current.height === size.height ? current : size));
      if (size.width <= 0 || size.height <= 0) return;
      if (!camera) return saveCamera(canvasViewportToLayoutCamera({ x: GRID_SIZE, y: GRID_SIZE, zoom: 1 }, size));
      setViewport(layoutCameraToCanvasViewport(camera, size));
    };
    React.useLayoutEffect(() => {
      syncViewportToCamera();
      const element = page.current;
      if (!element) return;
      if (typeof ResizeObserver !== "function") {
        window.addEventListener("resize", syncViewportToCamera);
        return () => window.removeEventListener("resize", syncViewportToCamera);
      }
      const observer = new ResizeObserver(() => syncViewportToCamera());
      observer.observe(element);
      return () => observer.disconnect();
    }, [camera]);
    React.useEffect(() => {
      if (!layoutMotion) return;
      const timer = window.setTimeout(() => setLayoutMotion(false), LAYOUT_MOTION_MS);
      return () => window.clearTimeout(timer);
    }, [layoutMotion]);

    // Panning starts on empty canvas only: not on a widget, a menu or the
    // Recenter button, and not in a portal (a widget's dialog) whose events
    // React passes up here.
    const onCanvas = (target) =>
      !!page.current?.contains(target) &&
      !target.closest?.("[data-home-widget], [data-home-pin-menu], [data-home-unpin], [data-home-recenter]");
    const beginPan = (event) => {
      if (event.button !== 0 || !onCanvas(event.target)) return;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      panRef.current = {
        pointerId: event.pointerId,
        startClient: { x: event.clientX, y: event.clientY },
        startViewport: viewportRef.current,
      };
    };
    const movePan = (event) => {
      const pan = panRef.current;
      if (!pan || pan.pointerId !== event.pointerId) return;
      setViewport(panCanvasViewport(pan.startViewport, pan.startClient, { x: event.clientX, y: event.clientY }));
    };
    const finishPan = (event) => {
      const pan = panRef.current;
      if (!pan || pan.pointerId !== event.pointerId) return;
      panRef.current = null;
      if (event.currentTarget.hasPointerCapture?.(event.pointerId) !== false)
        event.currentTarget.releasePointerCapture?.(event.pointerId);
      if (event.type === "pointercancel") return setViewport(pan.startViewport);
      const client = { x: event.clientX, y: event.clientY };
      if (client.x === pan.startClient.x && client.y === pan.startClient.y) return;
      const next = panCanvasViewport(pan.startViewport, pan.startClient, client);
      setViewport(next);
      commitCamera(next);
    };
    // A wheel pans; with Ctrl or Cmd (a trackpad pinch in Chromium) it zooms
    // at the pointer.
    const handleWheel = (event) => {
      if (!page.current?.contains(event.target)) return;
      const zoom = event.ctrlKey || event.metaKey;
      if (!zoom && wheelInScrollableWidget(event.target, event)) return;
      event.preventDefault();
      const rect = page.current.getBoundingClientRect();
      const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      const delta = wheelDeltaPixels(event, rect);
      const deltaY = event.deltaY;
      setViewport((current) => {
        const next = zoom ? zoomCanvasViewportAtPoint(current, point, deltaY) : panCanvasViewportByDelta(current, delta);
        scheduleCameraSave(next);
        return next;
      });
    };
    // WebKit's trackpad pinch (gesture events).
    React.useEffect(() => {
      const element = page.current;
      if (!element) return;
      const start = (event) => {
        event.preventDefault();
        gestureScaleRef.current = event.scale ?? 1;
      };
      const change = (event) => {
        event.preventDefault();
        const rect = element.getBoundingClientRect();
        const currentScale = event.scale ?? gestureScaleRef.current ?? 1;
        const previousScale = gestureScaleRef.current ?? 1;
        gestureScaleRef.current = currentScale;
        if (currentScale <= 0 || previousScale <= 0) return;
        const point = {
          x: (event.clientX ?? rect.left + rect.width / 2) - rect.left,
          y: (event.clientY ?? rect.top + rect.height / 2) - rect.top,
        };
        setViewport((current) => {
          const next = zoomCanvasViewportByScaleAtPoint(current, point, currentScale / previousScale);
          scheduleCameraSave(next);
          return next;
        });
      };
      const end = () => {
        gestureScaleRef.current = null;
      };
      element.addEventListener("gesturestart", start);
      element.addEventListener("gesturechange", change);
      element.addEventListener("gestureend", end);
      return () => {
        element.removeEventListener("gesturestart", start);
        element.removeEventListener("gesturechange", change);
        element.removeEventListener("gestureend", end);
      };
    }, []);

    // A pin added outside Home (pinMessageToHome) while Home is mounted.
    React.useEffect(() => {
      const reread = (event) => {
        if (event.type === "storage" && event.key !== INSTANCES_KEY) return;
        setStored(readInstances(builtinByType).instances);
      };
      window.addEventListener(INSTANCES_EVENT, reread);
      window.addEventListener("storage", reread);
      return () => {
        window.removeEventListener(INSTANCES_EVENT, reread);
        window.removeEventListener("storage", reread);
      };
    }, []);

    // Save the first load's carried-over instances and the spots given to
    // new ones, so a narrower window later doesn't move them.
    React.useEffect(() => {
      if (!loaded.fresh && instances.every((instance, i) => instance === stored[i])) return;
      loaded.fresh = false;
      save(instances);
    }, [instances, stored]);

    const update = (id, change) =>
      save(instances.map((instance) => (instance.id === id ? { ...instance, ...change } : instance)));
    const remove = (id) => {
      save(instances.filter((instance) => instance.id !== id));
      setPill(null);
    };

    // The page box gives menu spots; the canvas box gives widget spots.
    const pagePoint = (event) => {
      const box = page.current.getBoundingClientRect();
      return {
        x: event.clientX - box.left + page.current.scrollLeft,
        y: event.clientY - box.top + page.current.scrollTop,
      };
    };
    const closePill = React.useCallback(() => setPill(null), []);
    const closePicker = React.useCallback(() => setPicker(null), []);
    const openPill = (instance) => (event) => {
      event.preventDefault();
      event.stopPropagation();
      setPicker(null);
      setPill({ id: instance.id, ...pagePoint(event) });
    };
    const openPicker = (event) => {
      event.preventDefault();
      const box = page.current.getBoundingClientRect();
      setPill(null);
      setPicker({
        ...pagePoint(event),
        at: screenToWorld({ x: event.clientX - box.left, y: event.clientY - box.top }, viewportRef.current),
      });
    };
    // Lets a widget pin something (the agent chats window's per-chat pin):
    // `has` says whether it's already on Home; `add` places a new instance
    // just right of the widget, or the nearest free spot (pickSpot).
    const pinsFrom = (source) => ({
      has: (type, state) => instances.some((other) => other.type === type && sameState(other.state, state)),
      add: (type, state) => {
        const kind = kindsByType.get(type);
        if (!kind || isFull(kind, instances)) return;
        if (instances.some((other) => other.type === type && sameState(other.state, state))) return;
        const instance = { id: newInstanceId(type), type, w: kind.defaultSize.w, h: kind.defaultSize.h, state: state ?? {} };
        const size = sizeOf(kind, instance);
        const from = rectOf(kindsByType.get(source.type), source);
        const placed = instances
          .filter((other) => kindsByType.has(other.type))
          .map((other) => rectOf(kindsByType.get(other.type), other));
        const at = { x: from.x + from.width + GAP_CELLS * GRID_SIZE + size.width / 2, y: from.y + size.height / 2 };
        save([...instances, { ...instance, ...pickSpot(at, size, placed, columns) }]);
      },
    });
    const pick = (kind, state) => {
      if (isFull(kind, instances)) return setPicker(null);
      const instance = { id: newInstanceId(kind.type), type: kind.type, w: kind.defaultSize.w, h: kind.defaultSize.h, state: state ?? {} };
      const placed = instances
        .filter((other) => kindsByType.has(other.type))
        .map((other) => rectOf(kindsByType.get(other.type), other));
      const spot = pickSpot(picker.at, sizeOf(kind, instance), placed, columns);
      save([...instances, { ...instance, ...spot }]);
      setPicker(null);
    };

    // The canvas width that new widgets fill, row by row: the page less a
    // grid cell each side, as before the camera.
    const canvasWidth = () => (page.current?.clientWidth || 0) - 2 * GRID_SIZE;
    React.useLayoutEffect(() => {
      const element = page.current;
      if (!element) return;
      const measure = () => {
        const width = canvasWidth();
        if (width > 0) setColumns(Math.floor(width / GRID_SIZE));
      };
      measure();
      if (typeof ResizeObserver !== "function") return;
      const observer = new ResizeObserver(measure);
      observer.observe(element);
      return () => observer.disconnect();
    }, []);

    // First load with the composer kind: add one Start a conversation widget
    // where the old docked box sat, at the bottom right of what's on screen,
    // or below every widget if they reach further down. Only once, so a
    // removed one stays removed. A passive effect, so it runs after the
    // first-load save above and isn't overwritten by it.
    React.useEffect(() => {
      const kind = kindsByType.get(COMPOSER_KIND);
      if (!kind || readStored(COMPOSER_ADDED_KEY, false) === true) return;
      if (!instances.some((instance) => instance.type === COMPOSER_KIND)) {
        const instance = { id: newInstanceId(COMPOSER_KIND), type: COMPOSER_KIND, w: kind.defaultSize.w, h: kind.defaultSize.h, state: {} };
        const size = sizeOf(kind, instance);
        const width = canvasWidth() > 0 ? canvasWidth() : FALLBACK_COLUMNS * GRID_SIZE;
        const visible = (page.current?.clientHeight || 0) - 2 * GRID_SIZE;
        const bottom = instances
          .filter((other) => kindsByType.has(other.type))
          .reduce((most, other) => Math.max(most, other.y + sizeOf(kindsByType.get(other.type), other).height), 0);
        const below = bottom ? Math.ceil((bottom + GAP_CELLS * GRID_SIZE) / GRID_SIZE) * GRID_SIZE : 0;
        const x = Math.max(0, (Math.floor(width / GRID_SIZE) - instance.w) * GRID_SIZE);
        const y = Math.max(below, Math.floor((visible - size.height) / GRID_SIZE) * GRID_SIZE);
        save([...instances, { ...instance, x, y }]);
      }
      writeStored(COMPOSER_ADDED_KEY, true);
    }, []);

    const startDrag = (instance) => (event) => {
      if (event.button !== 0 || event.target.closest?.(INTERACTIVE)) return;
      const origin = { x: instance.x, y: instance.y };
      const startX = event.clientX;
      const startY = event.clientY;
      let moved = false;
      const frame = event.currentTarget;
      // Pointer px are screen px; the spot moves by them over the zoom
      // (Berd's widgetPositionFromOffset).
      const zoom = viewportRef.current.zoom;
      // Capture the pointer only once a real drag starts: capturing on
      // pointerdown retargets the click to the frame in WebKit, so rows and
      // cards inside a widget (agent rows, chat pins) never got their click.
      const pointerId = event.pointerId;
      const spotFor = (moveEvent) => ({
        x: origin.x + (moveEvent.clientX - startX) / zoom,
        y: origin.y + (moveEvent.clientY - startY) / zoom,
      });
      const move = (moveEvent) => {
        // No button down any more: the release went somewhere we never
        // heard it (outside the window, or swallowed by an overlay). End the
        // drag here instead of letting the card follow a free pointer.
        if (moveEvent.pointerId !== pointerId) return;
        if (moveEvent.pointerType && moveEvent.buttons === 0) return end(moveEvent, true);
        if (
          !moved &&
          Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < DRAG_THRESHOLD
        )
          return;
        if (!moved) frame.setPointerCapture?.(pointerId);
        moved = true;
        setDrag({ id: instance.id, spot: spotFor(moveEvent) });
      };
      // Listen on the window, not the frame: before the pointer is captured
      // (under DRAG_THRESHOLD) a release outside the frame never reached it,
      // and the leftover listeners later dragged the card with no button
      // down. Any release, cancel, lost capture or window blur ends it.
      let ended = false;
      const end = (upEvent, lost = false) => {
        if (ended || (upEvent.pointerId !== undefined && upEvent.pointerId !== pointerId)) return;
        ended = true;
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", end, true);
        window.removeEventListener("pointercancel", end, true);
        window.removeEventListener("blur", cancel);
        frame.removeEventListener("lostpointercapture", cancel);
        setDrag(null);
        if (!moved || lost || upEvent.type !== "pointerup") return;
        const spot = spotFor(upEvent);
        update(instance.id, { x: snapTo(spot.x), y: snapTo(spot.y) });
      };
      const cancel = (cancelEvent) => end(cancelEvent, true);
      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", end, true);
      window.addEventListener("pointercancel", end, true);
      window.addEventListener("blur", cancel);
      frame.addEventListener("lostpointercapture", cancel);
    };

    // Drag the corner handle: the frame follows the pointer (never below the
    // kind's minimum), and on release the size snaps to whole grid cells
    // (berd lib/homeWidgetResize.ts).
    const startResize = (kind, instance) => (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const start = sizeOf(kind, instance);
      const min = kind.minSize ?? FALLBACK_MIN_SIZE;
      const minHeight = min.h * GRID_SIZE;
      const startX = event.clientX;
      const startY = event.clientY;
      const handle = event.currentTarget;
      handle.setPointerCapture?.(event.pointerId);
      const zoom = viewportRef.current.zoom;
      const sizeFor = (moveEvent) => ({
        width: Math.max(min.w * GRID_SIZE, start.width + (moveEvent.clientX - startX) / zoom),
        height: Math.max(minHeight, start.height + (moveEvent.clientY - startY) / zoom),
      });
      const move = (moveEvent) => setResize({ id: instance.id, size: sizeFor(moveEvent) });
      const end = (upEvent) => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", end);
        handle.removeEventListener("pointercancel", end);
        setResize(null);
        if (upEvent.type === "pointercancel") return;
        const size = sizeFor(upEvent);
        const w = Math.max(min.w, Math.round(size.width / GRID_SIZE));
        const h = Math.max(min.h, Math.round(size.height / GRID_SIZE));
        const next = sizeOf(kind, { w, h });
        if (next.width === start.width && next.height === start.height) return;
        update(instance.id, { w, h });
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", end);
      handle.addEventListener("pointercancel", end);
    };

    // Instances of a kind this build doesn't have stay saved but aren't drawn.
    const frames = instances
      .filter((instance) => kindsByType.has(instance.type))
      .map((instance) => {
        const kind = kindsByType.get(instance.type);
        const spot = drag?.id === instance.id ? drag.spot : instance;
        return {
          kind,
          instance,
          spot,
          size: resize?.id === instance.id ? resize.size : sizeOf(kind, instance),
        };
      });
    // Recenter (Berd's WidgetCanvas + HomeView): shown when no widget is in
    // view (50px in from the edges) and their center of gravity is off screen
    // too; it moves the camera there at the same zoom.
    const placedRects = instances
      .filter((instance) => kindsByType.has(instance.type))
      .map((instance) => ({ x: instance.x, y: instance.y, ...sizeOf(kindsByType.get(instance.type), instance) }));
    const recenterTarget = widgetCenterOfGravity(placedRects);
    const hasVisibleWidget = frames.some(({ spot, size }) =>
      isHomeCanvasWidgetVisible(viewport, canvasSize, { ...spot, ...size }, RECENTER_VISIBILITY_INSET_PX),
    );
    const showRecenter =
      !!recenterTarget &&
      canvasSize.width > 0 &&
      canvasSize.height > 0 &&
      !hasVisibleWidget &&
      !isHomeCanvasPointInsideViewport(viewport, canvasSize, recenterTarget, RECENTER_VISIBILITY_INSET_PX);
    const [renderRecenter, setRenderRecenter] = React.useState(showRecenter);
    React.useEffect(() => {
      if (showRecenter) return setRenderRecenter(true);
      if (!renderRecenter) return;
      const timer = window.setTimeout(() => setRenderRecenter(false), RECENTER_CONTROL_EXIT_MS);
      return () => window.clearTimeout(timer);
    }, [renderRecenter, showRecenter]);
    const recenter = () => {
      if (!camera || !recenterTarget) return;
      setLayoutMotion(true);
      saveCamera(clampLayoutCamera({ centerX: recenterTarget.x, centerY: recenterTarget.y, zoomBps: camera.zoomBps }));
    };
    // Berd draws each widget at viewport + spot × zoom, snapped to device
    // pixels. Here the widget layer sits at the viewport's point and each
    // frame at spot × zoom inside it: the same screen spot, and at zoom 1 a
    // frame's left/top is still its saved spot.
    const devicePixelRatio = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
    const layerSpot = snapCanvasPointToDevicePixels(viewport, devicePixelRatio);
    const screenSpot = (spot) =>
      snapCanvasPointToDevicePixels({ x: spot.x * viewport.zoom, y: spot.y * viewport.zoom }, devicePixelRatio);

    return h(
      "div",
      {
        ref: page,
        "data-home-canvas": "",
        onContextMenu: openPicker,
        onPointerDown: beginPan,
        onPointerMove: movePan,
        onPointerUp: finishPan,
        onPointerCancel: finishPan,
        onWheel: handleWheel,
        // The camera moves the canvas, never scrolling: focusing something
        // (the Pin menu's search) would otherwise scroll this hidden-overflow
        // box and shift every widget off its camera spot.
        onScroll: (event) => {
          const element = event.currentTarget;
          if (event.target !== element || (!element.scrollLeft && !element.scrollTop)) return;
          element.scrollLeft = 0;
          element.scrollTop = 0;
        },
        // Berd's canvas: fixed dot grid, no scrolling (the camera moves
        // instead), no text selection while panning.
        style: {
          position: "relative",
          height: "100%",
          overflow: "hidden",
          userSelect: "none",
          touchAction: "none",
          backgroundColor: "var(--surface-base)",
          backgroundImage:
            "radial-gradient(circle, var(--border-prominent) 1px, transparent 1px)",
          backgroundSize: `${GRID_SIZE}px ${GRID_SIZE}px`,
        },
      },
      h("style", null, WIDGET_SCROLL_CSS),
      h(
        "div",
        {
          ref: canvas,
          style: {
            position: "absolute",
            left: layerSpot.x,
            top: layerSpot.y,
            width: 0,
            height: 0,
            transition: layoutMotion ? "left 260ms ease-out, top 260ms ease-out" : undefined,
          },
        },
        frames.map(({ kind, instance, spot, size }) =>
          h(WidgetFrame, {
            key: instance.id,
            kind,
            instance,
            spot: screenSpot(spot),
            size,
            zoom: viewport.zoom,
            animate: layoutMotion,
            dragging: drag?.id === instance.id,
            resizing: resize?.id === instance.id,
            navigation,
            pins: pinsFrom(instance),
            switching: switching === instance.id,
            onSwitchDone: () => setSwitching(null),
            // A switch may change the kind (chat ↔ message) in place.
            onSwitchTo: (type, state) => update(instance.id, { type, state }),
            onPointerDown: startDrag(instance),
            onResizeStart: startResize(kind, instance),
            onContextMenu: openPill(instance),
            onRemove: () => remove(instance.id),
            onUpdateState: (state) => update(instance.id, { state }),
          }),
        ),
      ),
      renderRecenter
        ? h(
            "div",
            {
              "aria-hidden": showRecenter ? undefined : true,
              style: { pointerEvents: "none", position: "absolute", inset: 0, zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center" },
            },
            h(
              "button",
              {
                type: "button",
                "data-home-recenter": "",
                "data-buzz-ui": "",
                title: "Recenter pinned objects",
                tabIndex: showRecenter ? undefined : -1,
                onPointerDown: (event) => event.stopPropagation(),
                onClick: showRecenter ? recenter : undefined,
                style: {
                  ...inversePill,
                  pointerEvents: showRecenter ? "auto" : "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  height: 32,
                  padding: "0 0.75rem",
                  fontSize: "0.875rem",
                  lineHeight: "1.25rem",
                  transition: "opacity 180ms ease-out, transform 180ms ease-out",
                  opacity: showRecenter ? 1 : 0,
                  transform: showRecenter ? "translateY(0) scale(1)" : "translateY(4px) scale(0.95)",
                },
              },
              icon(CROSSHAIR_ICON),
              "Recenter",
            ),
          )
        : null,
      pill && instances.some((instance) => instance.id === pill.id)
        ? h(UnpinPill, {
            x: pill.x,
            y: pill.y,
            onUnpin: () => remove(pill.id),
            onSwitch: (() => {
              const instance = instances.find((item) => item.id === pill.id);
              const kind = kindsByType.get(instance.type);
              return kind?.switchable?.(instance) ? () => setSwitching(instance.id) : undefined;
            })(),
            switchLabel: kindsByType.get(instances.find((item) => item.id === pill.id).type)?.switchLabel,
            onClose: closePill,
          })
        : null,
      picker
        ? h(PinMenu, { x: picker.x, y: picker.y, kinds, instances, onPick: pick, onClose: closePicker })
        : null,
    );
  };
}

// ---------------------------------------------------------------------------

// Messages is the default first page. Before paint Buzz 1.0.14 resolves its
// legacy { kind: "home" } start target to this page, so accept either.
function isMessages(target) {
  if (target.kind === "home") return true;
  return (
    target.kind === "page" &&
    target.pluginId === "buzz.channels" &&
    target.pageId === "channels"
  );
}

export function apply(ctx) {
  const React = ctx.react;
  // Lucide's Pin at Buzz's 14px menu icon size, for the sidebar row menu.
  const PIN_MENU_ICON = React.createElement(
    "svg",
    { "aria-hidden": true, width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
    React.createElement("path", { d: "M12 17v5" }),
    React.createElement("path", { d: "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" }),
  );
  const kinds = createKinds(React, ctx);
  // Created here if no provider loaded first; null if another version holds it.
  const registry = homeWidgetRegistry();
  if (!registry) console.warn("[buzz-home] a different widget registry version is loaded; registered widgets are off");

  ctx.pages.register({
    id: HOME_PAGE,
    title: "Home",
    primary: true,
    icon: HOME_ICON,
    // Fill the whole content area. Without it Buzz 1.0.14's shell wraps the
    // page in a padded max-w-4xl column (app/shell/AppShell.tsx).
    layout: "workspace",
    component: createHomePage(React, kinds, registry),
  });

  // "Pin to Home" in every message's ⋯ menu (group `more`). Buzz mounts the
  // component when the item is picked; it pins the message and closes.
  // Only delivered messages, whose id is final (Buzz's own Start Solo chat
  // action uses the same rule).
  const kindsByType = new Map(kinds.map((kind) => [kind.type, kind]));
  ctx.conversation?.registerMessageAction?.({
    id: "pin-to-home",
    title: "Pin to Home",
    group: "more",
    matches: (message) => !message.delivery || ["accepted", "seen"].includes(message.delivery),
    component: function PinToHome({ message, session, close }) {
      React.useEffect(() => {
        const list = session?.channels?.list?.();
        const channel = list?.status === "ready" ? list.channels.find((item) => item.id === message.channelId) : undefined;
        const preview = (message.content ?? "").replace(/\s+/g, " ").trim().slice(0, MESSAGE_PREVIEW_CHARS);
        pinMessageToHome(kindsByType, {
          channelId: message.channelId,
          messageId: message.id,
          ...(message.threadRootId ? { threadRootId: message.threadRootId } : {}),
          channelName: channel ? chatName(channel) : "",
          preview: preview || (message.attachments?.length ? "Attachment" : ""),
          createdAt: message.createdAt,
        });
        close();
      }, []);
      return null;
    },
  });

  // "Pin to Home" in a channel or DM row's menu (right-click and ⋯ in the
  // sidebar, and the channel header ⋯), after Mute. `sidebarRows` is typed
  // in Buzz 1.0.14 (features/channel-navigation/sidebar-rows-service.ts) but
  // not in the plugin guide, so a Buzz update may change it; without it,
  // there's no menu item.
  ctx.reflect?.get?.("sidebarRows")?.register?.({
    version: 1,
    id: "pin-to-home",
    menuItems: (row) => [
      {
        id: "pin-to-home",
        label: "Pin to Home",
        icon: PIN_MENU_ICON,
        onSelect: () => {
          pinChatToHome(kindsByType, row.channel?.id ?? row.id);
        },
      },
    ],
  });

  // "Pin to Home" shortcut (⌘⇧S / Ctrl+Shift+S, free in Buzz 1.0.14; the
  // user can rebind it in Settings → Shortcuts): pins what's open, read from
  // the preview `conversationFocus` service. A thread → a message pin for its
  // root, as the message action makes; a chat (Solo too) → a chat pin, as
  // the row menu makes. Works while typing, like Buzz's Activity chords.
  ctx.shortcuts?.register?.({
    id: "pin-to-home",
    title: "Pin open chat or thread to Home",
    binding: { key: "s", mod: true, shift: true },
    allowInEditable: true,
    run: async () => {
      const focus = ctx.reflect?.get?.("conversationFocus")?.snapshot?.();
      if (typeof focus?.channelId !== "string" || !focus.channelId) return showHomeToast("Open a chat or thread to pin it");
      const told = { added: "Pinned to Home", already: "Already on Home" };
      if (typeof focus.threadId !== "string" || !focus.threadId) {
        const result = pinChatToHome(kindsByType, focus.channelId);
        if (told[result]) showHomeToast(told[result]);
        return;
      }
      // The root's text and time, as the message action takes them from
      // the message; "Message" and no time if the read fails.
      const session = ctx.relay?.snapshot?.()?.session;
      const list = session?.channels?.list?.();
      const channel = list?.status === "ready" ? list.channels.find((item) => item.id === focus.channelId) : undefined;
      let root;
      try {
        [root] = (await session?.read?.([{ ids: [focus.threadId], kinds: THREAD_KINDS, limit: 1 }])) ?? [];
      } catch (error) {
        console.warn("[buzz-home] Could not read the thread's root:", error);
      }
      const preview = (root?.content ?? "").replace(/\s+/g, " ").trim().slice(0, MESSAGE_PREVIEW_CHARS);
      const result = pinMessageToHome(kindsByType, {
        channelId: focus.channelId,
        messageId: focus.threadId,
        channelName: channel ? chatName(channel) : "",
        preview,
        ...(Number.isFinite(root?.created_at) ? { createdAt: root.created_at } : {}),
      });
      if (told[result]) showHomeToast(told[result]);
    },
  });

  // Open Home at launch: once per app window, only on the launch's first
  // visit, only when that visit is Messages (not a buzz:// link), and only
  // until you navigate yourself, so a plugin reload or a click never gets
  // overridden. The start visit's ID survives Buzz's legacy-Home resolve, so
  // check the ID rather than the target.
  ctx.effect(() => {
    if (window.__buzzHomeLaunched) return;
    window.__buzzHomeLaunched = true;
    const start = ctx.navigation.snapshot();
    if (start.canGoBack || !isMessages(start.entry.target)) return;
    const startId = start.entry.id;
    let stopped = false;
    let timer;
    let tries = 0;
    const attempt = async () => {
      if (stopped) return;
      const current = ctx.navigation.snapshot().entry;
      if (current.id !== startId || !isMessages(current.target)) return;
      const result = await ctx.navigation.open(
        { version: 1, kind: "plugin", pluginId: PLUGIN_ID, pageId: HOME_PAGE },
        { replace: true },
      );
      if (result.status === "opened" || stopped) return;
      // The page registration may not be live yet on the first try.
      if (++tries < 20) timer = setTimeout(attempt, 250);
      else
        console.warn(
          `[buzz-home] Home did not open within 5 s (last result: ${result.status}${result.reason ? `, ${result.reason}` : ""}).`,
        );
    };
    timer = setTimeout(attempt, 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  });
}

// ---- BEGIN GENERATED: cube bundle. Don't edit by hand: edit cube/ and run `node cube/build.mjs`. ----
// Berd's workspace-tile cube: three.js 0.185.1, drei 10.7.8's glass material, Berd's model.
// The 37 project images aren't bundled: cube.js loads them at runtime from Berd's public CDN.
// loadCubeBundle() evaluates it on first use and returns { webglAvailable, mountTileCube }.
function loadCubeBundle() {
var cube=(()=>{var io=Object.defineProperty;var Vl=Object.getOwnPropertyDescriptor;var Jl=Object.getOwnPropertyNames;var Kl=Object.prototype.hasOwnProperty;var Yl=(i,e)=>{for(var t in e)io(i,t,{get:e[t],enumerable:!0})},Xl=(i,e,t,n)=>{if(e&&typeof e=="object"||typeof e=="function")for(let s of Jl(e))!Kl.call(i,s)&&s!==t&&io(i,s,{get:()=>e[s],enumerable:!(n=Vl(e,s))||n.enumerable});return i};var ql=i=>Xl(io({},"__esModule",{value:!0}),i);var ng={};Yl(ng,{mountTileCube:()=>tg,tileArtifact:()=>Nl,webglAvailable:()=>kl});var uc=0,Fo=1,dc=2;var Ds=1,fc=2,Wi=3,Qt=0,gt=1,Kt=2,wn=0,hi=1,zo=2,No=3,ko=4,pc=5;var Wn=100,mc=101,gc=102,vc=103,Pc=104,wc=200,Cc=201,xc=202,Mc=203,wr=204,Cr=205,yc=206,bc=207,_c=208,Tc=209,Sc=210,Ec=211,Bc=212,Ic=213,Dc=214,xr=0,Mr=1,yr=2,ui=3,br=4,_r=5,Tr=6,Sr=7,$r=0,Lc=1,Rc=2,Yt=0,Qo=1,Oo=2,Ho=3,Ls=4,Go=5,Wo=6,Zo=7;var jo=300,Yn=301,gi=302,ea=303,ta=304,Rs=306,di=1e3,jt=1001,Er=1002,bt=1003,Uc=1004;var Us=1005;var dt=1006,na=1007;var Xn=1008;var Ot=1009,Vo=1010,Jo=1011,Zi=1012,ia=1013,ln=1014,tn=1015,nn=1016,sa=1017,ra=1018,ji=1020,Ko=35902,Yo=35899,Xo=1021,qo=1022,sn=1023,mn=1026,qn=1027,aa=1028,oa=1029,$n=1030,Aa=1031;var ca=1033,Fs=33776,zs=33777,Ns=33778,ks=33779,la=35840,ha=35841,ua=35842,da=35843,fa=36196,pa=37492,ma=37496,ga=37488,va=37489,Qs=37490,Pa=37491,wa=37808,Ca=37809,xa=37810,Ma=37811,ya=37812,ba=37813,_a=37814,Ta=37815,Sa=37816,Ea=37817,Ba=37818,Ia=37819,Da=37820,La=37821,Ra=36492,Ua=36494,Fa=36495,za=36283,Na=36284,Os=36285,ka=36286;var os=2300,Br=2301,Pr=2302,To=2303,So=2400,Eo=2401,Bo=2402;var Fc=3200;var Hs=0,zc=1,Dn="",Dt="srgb",As="srgb-linear",cs="linear",Ke="srgb";var ci=7680;var Io=519,Nc=512,kc=513,Qc=514,Qa=515,Oc=516,Hc=517,Oa=518,Gc=519,Ir=35044;var $o="300 es",cn=2e3,Ni=2001;function $l(i){for(let e=i.length-1;e>=0;--e)if(i[e]>=65535)return!0;return!1}function eh(i){return ArrayBuffer.isView(i)&&!(i instanceof DataView)}function ls(i){return document.createElementNS("http://www.w3.org/1999/xhtml",i)}function Wc(){let i=ls("canvas");return i.style.display="block",i}var GA={},ki=null;function hs(...i){let e="THREE."+i.shift();ki?ki("log",e,...i):console.log(e,...i)}function Zc(i){let e=i[0];if(typeof e=="string"&&e.startsWith("TSL:")){let t=i[1];t&&t.isStackTrace?i[0]+=" "+t.getLocation():i[1]='Stack trace not available. Enable "THREE.Node.captureStackTrace" to capture stack traces.'}return i}function Te(...i){i=Zc(i);let e="THREE."+i.shift();if(ki)ki("warn",e,...i);else{let t=i[0];t&&t.isStackTrace?console.warn(t.getError(e)):console.warn(e,...i)}}function Be(...i){i=Zc(i);let e="THREE."+i.shift();if(ki)ki("error",e,...i);else{let t=i[0];t&&t.isStackTrace?console.error(t.getError(e)):console.error(e,...i)}}function li(...i){let e=i.join(" ");e in GA||(GA[e]=!0,Te(...i))}function jc(i,e,t){return new Promise(function(n,s){function r(){switch(i.clientWaitSync(e,i.SYNC_FLUSH_COMMANDS_BIT,0)){case i.WAIT_FAILED:s();break;case i.TIMEOUT_EXPIRED:setTimeout(r,t);break;default:n()}}setTimeout(r,t)})}var Vc={[xr]:Mr,[yr]:Tr,[br]:Sr,[ui]:_r,[Mr]:xr,[Tr]:yr,[Sr]:br,[_r]:ui},gn=class{addEventListener(e,t){this._listeners===void 0&&(this._listeners={});let n=this._listeners;n[e]===void 0&&(n[e]=[]),n[e].indexOf(t)===-1&&n[e].push(t)}hasEventListener(e,t){let n=this._listeners;return n===void 0?!1:n[e]!==void 0&&n[e].indexOf(t)!==-1}removeEventListener(e,t){let n=this._listeners;if(n===void 0)return;let s=n[e];if(s!==void 0){let r=s.indexOf(t);r!==-1&&s.splice(r,1)}}dispatchEvent(e){let t=this._listeners;if(t===void 0)return;let n=t[e.type];if(n!==void 0){e.target=this;let s=n.slice(0);for(let r=0,a=s.length;r<a;r++)s[r].call(this,e);e.target=null}}},Bt=["00","01","02","03","04","05","06","07","08","09","0a","0b","0c","0d","0e","0f","10","11","12","13","14","15","16","17","18","19","1a","1b","1c","1d","1e","1f","20","21","22","23","24","25","26","27","28","29","2a","2b","2c","2d","2e","2f","30","31","32","33","34","35","36","37","38","39","3a","3b","3c","3d","3e","3f","40","41","42","43","44","45","46","47","48","49","4a","4b","4c","4d","4e","4f","50","51","52","53","54","55","56","57","58","59","5a","5b","5c","5d","5e","5f","60","61","62","63","64","65","66","67","68","69","6a","6b","6c","6d","6e","6f","70","71","72","73","74","75","76","77","78","79","7a","7b","7c","7d","7e","7f","80","81","82","83","84","85","86","87","88","89","8a","8b","8c","8d","8e","8f","90","91","92","93","94","95","96","97","98","99","9a","9b","9c","9d","9e","9f","a0","a1","a2","a3","a4","a5","a6","a7","a8","a9","aa","ab","ac","ad","ae","af","b0","b1","b2","b3","b4","b5","b6","b7","b8","b9","ba","bb","bc","bd","be","bf","c0","c1","c2","c3","c4","c5","c6","c7","c8","c9","ca","cb","cc","cd","ce","cf","d0","d1","d2","d3","d4","d5","d6","d7","d8","d9","da","db","dc","dd","de","df","e0","e1","e2","e3","e4","e5","e6","e7","e8","e9","ea","eb","ec","ed","ee","ef","f0","f1","f2","f3","f4","f5","f6","f7","f8","f9","fa","fb","fc","fd","fe","ff"],WA=1234567,rs=Math.PI/180,Qi=180/Math.PI;function Sn(){let i=Math.random()*4294967295|0,e=Math.random()*4294967295|0,t=Math.random()*4294967295|0,n=Math.random()*4294967295|0;return(Bt[i&255]+Bt[i>>8&255]+Bt[i>>16&255]+Bt[i>>24&255]+"-"+Bt[e&255]+Bt[e>>8&255]+"-"+Bt[e>>16&15|64]+Bt[e>>24&255]+"-"+Bt[t&63|128]+Bt[t>>8&255]+"-"+Bt[t>>16&255]+Bt[t>>24&255]+Bt[n&255]+Bt[n>>8&255]+Bt[n>>16&255]+Bt[n>>24&255]).toLowerCase()}function He(i,e,t){return Math.max(e,Math.min(t,i))}function eA(i,e){return(i%e+e)%e}function th(i,e,t,n,s){return n+(i-e)*(s-n)/(t-e)}function nh(i,e,t){return i!==e?(t-i)/(e-i):0}function as(i,e,t){return(1-t)*i+t*e}function ih(i,e,t,n){return as(i,e,1-Math.exp(-t*n))}function sh(i,e=1){return e-Math.abs(eA(i,e*2)-e)}function rh(i,e,t){return i<=e?0:i>=t?1:(i=(i-e)/(t-e),i*i*(3-2*i))}function ah(i,e,t){return i<=e?0:i>=t?1:(i=(i-e)/(t-e),i*i*i*(i*(i*6-15)+10))}function oh(i,e){return i+Math.floor(Math.random()*(e-i+1))}function Ah(i,e){return i+Math.random()*(e-i)}function ch(i){return i*(.5-Math.random())}function lh(i){i!==void 0&&(WA=i);let e=WA+=1831565813;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296}function hh(i){return i*rs}function uh(i){return i*Qi}function dh(i){return(i&i-1)===0&&i!==0}function fh(i){return Math.pow(2,Math.ceil(Math.log(i)/Math.LN2))}function ph(i){return Math.pow(2,Math.floor(Math.log(i)/Math.LN2))}function mh(i,e,t,n,s){let r=Math.cos,a=Math.sin,o=r(t/2),A=a(t/2),c=r((e+n)/2),h=a((e+n)/2),d=r((e-n)/2),l=a((e-n)/2),f=r((n-e)/2),v=a((n-e)/2);switch(s){case"XYX":i.set(o*h,A*d,A*l,o*c);break;case"YZY":i.set(A*l,o*h,A*d,o*c);break;case"ZXZ":i.set(A*d,A*l,o*h,o*c);break;case"XZX":i.set(o*h,A*v,A*f,o*c);break;case"YXY":i.set(A*f,o*h,A*v,o*c);break;case"ZYZ":i.set(A*v,A*f,o*h,o*c);break;default:Te("MathUtils: .setQuaternionFromProperEuler() encountered an unknown order: "+s)}}function An(i,e){switch(e.constructor){case Float32Array:return i;case Uint32Array:return i/4294967295;case Uint16Array:return i/65535;case Uint8Array:return i/255;case Int32Array:return Math.max(i/2147483647,-1);case Int16Array:return Math.max(i/32767,-1);case Int8Array:return Math.max(i/127,-1);default:throw new Error("THREE.MathUtils: Invalid component type.")}}function Ye(i,e){switch(e.constructor){case Float32Array:return i;case Uint32Array:return Math.round(i*4294967295);case Uint16Array:return Math.round(i*65535);case Uint8Array:return Math.round(i*255);case Int32Array:return Math.round(i*2147483647);case Int16Array:return Math.round(i*32767);case Int8Array:return Math.round(i*127);default:throw new Error("THREE.MathUtils: Invalid component type.")}}var Gs={DEG2RAD:rs,RAD2DEG:Qi,generateUUID:Sn,clamp:He,euclideanModulo:eA,mapLinear:th,inverseLerp:nh,lerp:as,damp:ih,pingpong:sh,smoothstep:rh,smootherstep:ah,randInt:oh,randFloat:Ah,randFloatSpread:ch,seededRandom:lh,degToRad:hh,radToDeg:uh,isPowerOfTwo:dh,ceilPowerOfTwo:fh,floorPowerOfTwo:ph,setQuaternionFromProperEuler:mh,normalize:Ye,denormalize:An},rA=class rA{constructor(e=0,t=0){this.x=e,this.y=t}get width(){return this.x}set width(e){this.x=e}get height(){return this.y}set height(e){this.y=e}set(e,t){return this.x=e,this.y=t,this}setScalar(e){return this.x=e,this.y=e,this}setX(e){return this.x=e,this}setY(e){return this.y=e,this}setComponent(e,t){switch(e){case 0:this.x=t;break;case 1:this.y=t;break;default:throw new Error("THREE.Vector2: index is out of range: "+e)}return this}getComponent(e){switch(e){case 0:return this.x;case 1:return this.y;default:throw new Error("THREE.Vector2: index is out of range: "+e)}}clone(){return new this.constructor(this.x,this.y)}copy(e){return this.x=e.x,this.y=e.y,this}add(e){return this.x+=e.x,this.y+=e.y,this}addScalar(e){return this.x+=e,this.y+=e,this}addVectors(e,t){return this.x=e.x+t.x,this.y=e.y+t.y,this}addScaledVector(e,t){return this.x+=e.x*t,this.y+=e.y*t,this}sub(e){return this.x-=e.x,this.y-=e.y,this}subScalar(e){return this.x-=e,this.y-=e,this}subVectors(e,t){return this.x=e.x-t.x,this.y=e.y-t.y,this}multiply(e){return this.x*=e.x,this.y*=e.y,this}multiplyScalar(e){return this.x*=e,this.y*=e,this}divide(e){return this.x/=e.x,this.y/=e.y,this}divideScalar(e){return this.multiplyScalar(1/e)}applyMatrix3(e){let t=this.x,n=this.y,s=e.elements;return this.x=s[0]*t+s[3]*n+s[6],this.y=s[1]*t+s[4]*n+s[7],this}min(e){return this.x=Math.min(this.x,e.x),this.y=Math.min(this.y,e.y),this}max(e){return this.x=Math.max(this.x,e.x),this.y=Math.max(this.y,e.y),this}clamp(e,t){return this.x=He(this.x,e.x,t.x),this.y=He(this.y,e.y,t.y),this}clampScalar(e,t){return this.x=He(this.x,e,t),this.y=He(this.y,e,t),this}clampLength(e,t){let n=this.length();return this.divideScalar(n||1).multiplyScalar(He(n,e,t))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this}negate(){return this.x=-this.x,this.y=-this.y,this}dot(e){return this.x*e.x+this.y*e.y}cross(e){return this.x*e.y-this.y*e.x}lengthSq(){return this.x*this.x+this.y*this.y}length(){return Math.sqrt(this.x*this.x+this.y*this.y)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)}normalize(){return this.divideScalar(this.length()||1)}angle(){return Math.atan2(-this.y,-this.x)+Math.PI}angleTo(e){let t=Math.sqrt(this.lengthSq()*e.lengthSq());if(t===0)return Math.PI/2;let n=this.dot(e)/t;return Math.acos(He(n,-1,1))}distanceTo(e){return Math.sqrt(this.distanceToSquared(e))}distanceToSquared(e){let t=this.x-e.x,n=this.y-e.y;return t*t+n*n}manhattanDistanceTo(e){return Math.abs(this.x-e.x)+Math.abs(this.y-e.y)}setLength(e){return this.normalize().multiplyScalar(e)}lerp(e,t){return this.x+=(e.x-this.x)*t,this.y+=(e.y-this.y)*t,this}lerpVectors(e,t,n){return this.x=e.x+(t.x-e.x)*n,this.y=e.y+(t.y-e.y)*n,this}equals(e){return e.x===this.x&&e.y===this.y}fromArray(e,t=0){return this.x=e[t],this.y=e[t+1],this}toArray(e=[],t=0){return e[t]=this.x,e[t+1]=this.y,e}fromBufferAttribute(e,t){return this.x=e.getX(t),this.y=e.getY(t),this}rotateAround(e,t){let n=Math.cos(t),s=Math.sin(t),r=this.x-e.x,a=this.y-e.y;return this.x=r*n-a*s+e.x,this.y=r*s+a*n+e.y,this}random(){return this.x=Math.random(),this.y=Math.random(),this}*[Symbol.iterator](){yield this.x,yield this.y}};rA.prototype.isVector2=!0;var Ge=rA,$t=class{constructor(e=0,t=0,n=0,s=1){this.isQuaternion=!0,this._x=e,this._y=t,this._z=n,this._w=s}static slerpFlat(e,t,n,s,r,a,o){let A=n[s+0],c=n[s+1],h=n[s+2],d=n[s+3],l=r[a+0],f=r[a+1],v=r[a+2],w=r[a+3];if(d!==w||A!==l||c!==f||h!==v){let m=A*l+c*f+h*v+d*w;m<0&&(l=-l,f=-f,v=-v,w=-w,m=-m);let u=1-o;if(m<.9995){let _=Math.acos(m),T=Math.sin(_);u=Math.sin(u*_)/T,o=Math.sin(o*_)/T,A=A*u+l*o,c=c*u+f*o,h=h*u+v*o,d=d*u+w*o}else{A=A*u+l*o,c=c*u+f*o,h=h*u+v*o,d=d*u+w*o;let _=1/Math.sqrt(A*A+c*c+h*h+d*d);A*=_,c*=_,h*=_,d*=_}}e[t]=A,e[t+1]=c,e[t+2]=h,e[t+3]=d}static multiplyQuaternionsFlat(e,t,n,s,r,a){let o=n[s],A=n[s+1],c=n[s+2],h=n[s+3],d=r[a],l=r[a+1],f=r[a+2],v=r[a+3];return e[t]=o*v+h*d+A*f-c*l,e[t+1]=A*v+h*l+c*d-o*f,e[t+2]=c*v+h*f+o*l-A*d,e[t+3]=h*v-o*d-A*l-c*f,e}get x(){return this._x}set x(e){this._x=e,this._onChangeCallback()}get y(){return this._y}set y(e){this._y=e,this._onChangeCallback()}get z(){return this._z}set z(e){this._z=e,this._onChangeCallback()}get w(){return this._w}set w(e){this._w=e,this._onChangeCallback()}set(e,t,n,s){return this._x=e,this._y=t,this._z=n,this._w=s,this._onChangeCallback(),this}clone(){return new this.constructor(this._x,this._y,this._z,this._w)}copy(e){return this._x=e.x,this._y=e.y,this._z=e.z,this._w=e.w,this._onChangeCallback(),this}setFromEuler(e,t=!0){let n=e._x,s=e._y,r=e._z,a=e._order,o=Math.cos,A=Math.sin,c=o(n/2),h=o(s/2),d=o(r/2),l=A(n/2),f=A(s/2),v=A(r/2);switch(a){case"XYZ":this._x=l*h*d+c*f*v,this._y=c*f*d-l*h*v,this._z=c*h*v+l*f*d,this._w=c*h*d-l*f*v;break;case"YXZ":this._x=l*h*d+c*f*v,this._y=c*f*d-l*h*v,this._z=c*h*v-l*f*d,this._w=c*h*d+l*f*v;break;case"ZXY":this._x=l*h*d-c*f*v,this._y=c*f*d+l*h*v,this._z=c*h*v+l*f*d,this._w=c*h*d-l*f*v;break;case"ZYX":this._x=l*h*d-c*f*v,this._y=c*f*d+l*h*v,this._z=c*h*v-l*f*d,this._w=c*h*d+l*f*v;break;case"YZX":this._x=l*h*d+c*f*v,this._y=c*f*d+l*h*v,this._z=c*h*v-l*f*d,this._w=c*h*d-l*f*v;break;case"XZY":this._x=l*h*d-c*f*v,this._y=c*f*d-l*h*v,this._z=c*h*v+l*f*d,this._w=c*h*d+l*f*v;break;default:Te("Quaternion: .setFromEuler() encountered an unknown order: "+a)}return t===!0&&this._onChangeCallback(),this}setFromAxisAngle(e,t){let n=t/2,s=Math.sin(n);return this._x=e.x*s,this._y=e.y*s,this._z=e.z*s,this._w=Math.cos(n),this._onChangeCallback(),this}setFromRotationMatrix(e){let t=e.elements,n=t[0],s=t[4],r=t[8],a=t[1],o=t[5],A=t[9],c=t[2],h=t[6],d=t[10],l=n+o+d;if(l>0){let f=.5/Math.sqrt(l+1);this._w=.25/f,this._x=(h-A)*f,this._y=(r-c)*f,this._z=(a-s)*f}else if(n>o&&n>d){let f=2*Math.sqrt(1+n-o-d);this._w=(h-A)/f,this._x=.25*f,this._y=(s+a)/f,this._z=(r+c)/f}else if(o>d){let f=2*Math.sqrt(1+o-n-d);this._w=(r-c)/f,this._x=(s+a)/f,this._y=.25*f,this._z=(A+h)/f}else{let f=2*Math.sqrt(1+d-n-o);this._w=(a-s)/f,this._x=(r+c)/f,this._y=(A+h)/f,this._z=.25*f}return this._onChangeCallback(),this}setFromUnitVectors(e,t){let n=e.dot(t)+1;return n<1e-8?(n=0,Math.abs(e.x)>Math.abs(e.z)?(this._x=-e.y,this._y=e.x,this._z=0,this._w=n):(this._x=0,this._y=-e.z,this._z=e.y,this._w=n)):(this._x=e.y*t.z-e.z*t.y,this._y=e.z*t.x-e.x*t.z,this._z=e.x*t.y-e.y*t.x,this._w=n),this.normalize()}angleTo(e){return 2*Math.acos(Math.abs(He(this.dot(e),-1,1)))}rotateTowards(e,t){let n=this.angleTo(e);if(n===0)return this;let s=Math.min(1,t/n);return this.slerp(e,s),this}identity(){return this.set(0,0,0,1)}invert(){return this.conjugate()}conjugate(){return this._x*=-1,this._y*=-1,this._z*=-1,this._onChangeCallback(),this}dot(e){return this._x*e._x+this._y*e._y+this._z*e._z+this._w*e._w}lengthSq(){return this._x*this._x+this._y*this._y+this._z*this._z+this._w*this._w}length(){return Math.sqrt(this._x*this._x+this._y*this._y+this._z*this._z+this._w*this._w)}normalize(){let e=this.length();return e===0?(this._x=0,this._y=0,this._z=0,this._w=1):(e=1/e,this._x=this._x*e,this._y=this._y*e,this._z=this._z*e,this._w=this._w*e),this._onChangeCallback(),this}multiply(e){return this.multiplyQuaternions(this,e)}premultiply(e){return this.multiplyQuaternions(e,this)}multiplyQuaternions(e,t){let n=e._x,s=e._y,r=e._z,a=e._w,o=t._x,A=t._y,c=t._z,h=t._w;return this._x=n*h+a*o+s*c-r*A,this._y=s*h+a*A+r*o-n*c,this._z=r*h+a*c+n*A-s*o,this._w=a*h-n*o-s*A-r*c,this._onChangeCallback(),this}slerp(e,t){let n=e._x,s=e._y,r=e._z,a=e._w,o=this.dot(e);o<0&&(n=-n,s=-s,r=-r,a=-a,o=-o);let A=1-t;if(o<.9995){let c=Math.acos(o),h=Math.sin(c);A=Math.sin(A*c)/h,t=Math.sin(t*c)/h,this._x=this._x*A+n*t,this._y=this._y*A+s*t,this._z=this._z*A+r*t,this._w=this._w*A+a*t,this._onChangeCallback()}else this._x=this._x*A+n*t,this._y=this._y*A+s*t,this._z=this._z*A+r*t,this._w=this._w*A+a*t,this.normalize();return this}slerpQuaternions(e,t,n){return this.copy(e).slerp(t,n)}random(){let e=2*Math.PI*Math.random(),t=2*Math.PI*Math.random(),n=Math.random(),s=Math.sqrt(1-n),r=Math.sqrt(n);return this.set(s*Math.sin(e),s*Math.cos(e),r*Math.sin(t),r*Math.cos(t))}equals(e){return e._x===this._x&&e._y===this._y&&e._z===this._z&&e._w===this._w}fromArray(e,t=0){return this._x=e[t],this._y=e[t+1],this._z=e[t+2],this._w=e[t+3],this._onChangeCallback(),this}toArray(e=[],t=0){return e[t]=this._x,e[t+1]=this._y,e[t+2]=this._z,e[t+3]=this._w,e}fromBufferAttribute(e,t){return this._x=e.getX(t),this._y=e.getY(t),this._z=e.getZ(t),this._w=e.getW(t),this._onChangeCallback(),this}toJSON(){return this.toArray()}_onChange(e){return this._onChangeCallback=e,this}_onChangeCallback(){}*[Symbol.iterator](){yield this._x,yield this._y,yield this._z,yield this._w}},aA=class aA{constructor(e=0,t=0,n=0){this.x=e,this.y=t,this.z=n}set(e,t,n){return n===void 0&&(n=this.z),this.x=e,this.y=t,this.z=n,this}setScalar(e){return this.x=e,this.y=e,this.z=e,this}setX(e){return this.x=e,this}setY(e){return this.y=e,this}setZ(e){return this.z=e,this}setComponent(e,t){switch(e){case 0:this.x=t;break;case 1:this.y=t;break;case 2:this.z=t;break;default:throw new Error("THREE.Vector3: index is out of range: "+e)}return this}getComponent(e){switch(e){case 0:return this.x;case 1:return this.y;case 2:return this.z;default:throw new Error("THREE.Vector3: index is out of range: "+e)}}clone(){return new this.constructor(this.x,this.y,this.z)}copy(e){return this.x=e.x,this.y=e.y,this.z=e.z,this}add(e){return this.x+=e.x,this.y+=e.y,this.z+=e.z,this}addScalar(e){return this.x+=e,this.y+=e,this.z+=e,this}addVectors(e,t){return this.x=e.x+t.x,this.y=e.y+t.y,this.z=e.z+t.z,this}addScaledVector(e,t){return this.x+=e.x*t,this.y+=e.y*t,this.z+=e.z*t,this}sub(e){return this.x-=e.x,this.y-=e.y,this.z-=e.z,this}subScalar(e){return this.x-=e,this.y-=e,this.z-=e,this}subVectors(e,t){return this.x=e.x-t.x,this.y=e.y-t.y,this.z=e.z-t.z,this}multiply(e){return this.x*=e.x,this.y*=e.y,this.z*=e.z,this}multiplyScalar(e){return this.x*=e,this.y*=e,this.z*=e,this}multiplyVectors(e,t){return this.x=e.x*t.x,this.y=e.y*t.y,this.z=e.z*t.z,this}applyEuler(e){return this.applyQuaternion(ZA.setFromEuler(e))}applyAxisAngle(e,t){return this.applyQuaternion(ZA.setFromAxisAngle(e,t))}applyMatrix3(e){let t=this.x,n=this.y,s=this.z,r=e.elements;return this.x=r[0]*t+r[3]*n+r[6]*s,this.y=r[1]*t+r[4]*n+r[7]*s,this.z=r[2]*t+r[5]*n+r[8]*s,this}applyNormalMatrix(e){return this.applyMatrix3(e).normalize()}applyMatrix4(e){let t=this.x,n=this.y,s=this.z,r=e.elements,a=1/(r[3]*t+r[7]*n+r[11]*s+r[15]);return this.x=(r[0]*t+r[4]*n+r[8]*s+r[12])*a,this.y=(r[1]*t+r[5]*n+r[9]*s+r[13])*a,this.z=(r[2]*t+r[6]*n+r[10]*s+r[14])*a,this}applyQuaternion(e){let t=this.x,n=this.y,s=this.z,r=e.x,a=e.y,o=e.z,A=e.w,c=2*(a*s-o*n),h=2*(o*t-r*s),d=2*(r*n-a*t);return this.x=t+A*c+a*d-o*h,this.y=n+A*h+o*c-r*d,this.z=s+A*d+r*h-a*c,this}project(e){return this.applyMatrix4(e.matrixWorldInverse).applyMatrix4(e.projectionMatrix)}unproject(e){return this.applyMatrix4(e.projectionMatrixInverse).applyMatrix4(e.matrixWorld)}transformDirection(e){let t=this.x,n=this.y,s=this.z,r=e.elements;return this.x=r[0]*t+r[4]*n+r[8]*s,this.y=r[1]*t+r[5]*n+r[9]*s,this.z=r[2]*t+r[6]*n+r[10]*s,this.normalize()}divide(e){return this.x/=e.x,this.y/=e.y,this.z/=e.z,this}divideScalar(e){return this.multiplyScalar(1/e)}min(e){return this.x=Math.min(this.x,e.x),this.y=Math.min(this.y,e.y),this.z=Math.min(this.z,e.z),this}max(e){return this.x=Math.max(this.x,e.x),this.y=Math.max(this.y,e.y),this.z=Math.max(this.z,e.z),this}clamp(e,t){return this.x=He(this.x,e.x,t.x),this.y=He(this.y,e.y,t.y),this.z=He(this.z,e.z,t.z),this}clampScalar(e,t){return this.x=He(this.x,e,t),this.y=He(this.y,e,t),this.z=He(this.z,e,t),this}clampLength(e,t){let n=this.length();return this.divideScalar(n||1).multiplyScalar(He(n,e,t))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this.z=Math.floor(this.z),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this.z=Math.ceil(this.z),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this.z=Math.round(this.z),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this.z=Math.trunc(this.z),this}negate(){return this.x=-this.x,this.y=-this.y,this.z=-this.z,this}dot(e){return this.x*e.x+this.y*e.y+this.z*e.z}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z}length(){return Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)+Math.abs(this.z)}normalize(){return this.divideScalar(this.length()||1)}setLength(e){return this.normalize().multiplyScalar(e)}lerp(e,t){return this.x+=(e.x-this.x)*t,this.y+=(e.y-this.y)*t,this.z+=(e.z-this.z)*t,this}lerpVectors(e,t,n){return this.x=e.x+(t.x-e.x)*n,this.y=e.y+(t.y-e.y)*n,this.z=e.z+(t.z-e.z)*n,this}cross(e){return this.crossVectors(this,e)}crossVectors(e,t){let n=e.x,s=e.y,r=e.z,a=t.x,o=t.y,A=t.z;return this.x=s*A-r*o,this.y=r*a-n*A,this.z=n*o-s*a,this}projectOnVector(e){let t=e.lengthSq();if(t===0)return this.set(0,0,0);let n=e.dot(this)/t;return this.copy(e).multiplyScalar(n)}projectOnPlane(e){return so.copy(this).projectOnVector(e),this.sub(so)}reflect(e){return this.sub(so.copy(e).multiplyScalar(2*this.dot(e)))}angleTo(e){let t=Math.sqrt(this.lengthSq()*e.lengthSq());if(t===0)return Math.PI/2;let n=this.dot(e)/t;return Math.acos(He(n,-1,1))}distanceTo(e){return Math.sqrt(this.distanceToSquared(e))}distanceToSquared(e){let t=this.x-e.x,n=this.y-e.y,s=this.z-e.z;return t*t+n*n+s*s}manhattanDistanceTo(e){return Math.abs(this.x-e.x)+Math.abs(this.y-e.y)+Math.abs(this.z-e.z)}setFromSpherical(e){return this.setFromSphericalCoords(e.radius,e.phi,e.theta)}setFromSphericalCoords(e,t,n){let s=Math.sin(t)*e;return this.x=s*Math.sin(n),this.y=Math.cos(t)*e,this.z=s*Math.cos(n),this}setFromCylindrical(e){return this.setFromCylindricalCoords(e.radius,e.theta,e.y)}setFromCylindricalCoords(e,t,n){return this.x=e*Math.sin(t),this.y=n,this.z=e*Math.cos(t),this}setFromMatrixPosition(e){let t=e.elements;return this.x=t[12],this.y=t[13],this.z=t[14],this}setFromMatrixScale(e){let t=this.setFromMatrixColumn(e,0).length(),n=this.setFromMatrixColumn(e,1).length(),s=this.setFromMatrixColumn(e,2).length();return this.x=t,this.y=n,this.z=s,this}setFromMatrixColumn(e,t){return this.fromArray(e.elements,t*4)}setFromMatrix3Column(e,t){return this.fromArray(e.elements,t*3)}setFromEuler(e){return this.x=e._x,this.y=e._y,this.z=e._z,this}setFromColor(e){return this.x=e.r,this.y=e.g,this.z=e.b,this}equals(e){return e.x===this.x&&e.y===this.y&&e.z===this.z}fromArray(e,t=0){return this.x=e[t],this.y=e[t+1],this.z=e[t+2],this}toArray(e=[],t=0){return e[t]=this.x,e[t+1]=this.y,e[t+2]=this.z,e}fromBufferAttribute(e,t){return this.x=e.getX(t),this.y=e.getY(t),this.z=e.getZ(t),this}random(){return this.x=Math.random(),this.y=Math.random(),this.z=Math.random(),this}randomDirection(){let e=Math.random()*Math.PI*2,t=Math.random()*2-1,n=Math.sqrt(1-t*t);return this.x=n*Math.cos(e),this.y=t,this.z=n*Math.sin(e),this}*[Symbol.iterator](){yield this.x,yield this.y,yield this.z}};aA.prototype.isVector3=!0;var U=aA,so=new U,ZA=new $t,oA=class oA{constructor(e,t,n,s,r,a,o,A,c){this.elements=[1,0,0,0,1,0,0,0,1],e!==void 0&&this.set(e,t,n,s,r,a,o,A,c)}set(e,t,n,s,r,a,o,A,c){let h=this.elements;return h[0]=e,h[1]=s,h[2]=o,h[3]=t,h[4]=r,h[5]=A,h[6]=n,h[7]=a,h[8]=c,this}identity(){return this.set(1,0,0,0,1,0,0,0,1),this}copy(e){let t=this.elements,n=e.elements;return t[0]=n[0],t[1]=n[1],t[2]=n[2],t[3]=n[3],t[4]=n[4],t[5]=n[5],t[6]=n[6],t[7]=n[7],t[8]=n[8],this}extractBasis(e,t,n){return e.setFromMatrix3Column(this,0),t.setFromMatrix3Column(this,1),n.setFromMatrix3Column(this,2),this}setFromMatrix4(e){let t=e.elements;return this.set(t[0],t[4],t[8],t[1],t[5],t[9],t[2],t[6],t[10]),this}multiply(e){return this.multiplyMatrices(this,e)}premultiply(e){return this.multiplyMatrices(e,this)}multiplyMatrices(e,t){let n=e.elements,s=t.elements,r=this.elements,a=n[0],o=n[3],A=n[6],c=n[1],h=n[4],d=n[7],l=n[2],f=n[5],v=n[8],w=s[0],m=s[3],u=s[6],_=s[1],T=s[4],C=s[7],b=s[2],M=s[5],S=s[8];return r[0]=a*w+o*_+A*b,r[3]=a*m+o*T+A*M,r[6]=a*u+o*C+A*S,r[1]=c*w+h*_+d*b,r[4]=c*m+h*T+d*M,r[7]=c*u+h*C+d*S,r[2]=l*w+f*_+v*b,r[5]=l*m+f*T+v*M,r[8]=l*u+f*C+v*S,this}multiplyScalar(e){let t=this.elements;return t[0]*=e,t[3]*=e,t[6]*=e,t[1]*=e,t[4]*=e,t[7]*=e,t[2]*=e,t[5]*=e,t[8]*=e,this}determinant(){let e=this.elements,t=e[0],n=e[1],s=e[2],r=e[3],a=e[4],o=e[5],A=e[6],c=e[7],h=e[8];return t*a*h-t*o*c-n*r*h+n*o*A+s*r*c-s*a*A}invert(){let e=this.elements,t=e[0],n=e[1],s=e[2],r=e[3],a=e[4],o=e[5],A=e[6],c=e[7],h=e[8],d=h*a-o*c,l=o*A-h*r,f=c*r-a*A,v=t*d+n*l+s*f;if(v===0)return this.set(0,0,0,0,0,0,0,0,0);let w=1/v;return e[0]=d*w,e[1]=(s*c-h*n)*w,e[2]=(o*n-s*a)*w,e[3]=l*w,e[4]=(h*t-s*A)*w,e[5]=(s*r-o*t)*w,e[6]=f*w,e[7]=(n*A-c*t)*w,e[8]=(a*t-n*r)*w,this}transpose(){let e,t=this.elements;return e=t[1],t[1]=t[3],t[3]=e,e=t[2],t[2]=t[6],t[6]=e,e=t[5],t[5]=t[7],t[7]=e,this}getNormalMatrix(e){return this.setFromMatrix4(e).invert().transpose()}transposeIntoArray(e){let t=this.elements;return e[0]=t[0],e[1]=t[3],e[2]=t[6],e[3]=t[1],e[4]=t[4],e[5]=t[7],e[6]=t[2],e[7]=t[5],e[8]=t[8],this}setUvTransform(e,t,n,s,r,a,o){let A=Math.cos(r),c=Math.sin(r);return this.set(n*A,n*c,-n*(A*a+c*o)+a+e,-s*c,s*A,-s*(-c*a+A*o)+o+t,0,0,1),this}scale(e,t){return li("Matrix3: .scale() is deprecated. Use .makeScale() instead."),this.premultiply(ro.makeScale(e,t)),this}rotate(e){return li("Matrix3: .rotate() is deprecated. Use .makeRotation() instead."),this.premultiply(ro.makeRotation(-e)),this}translate(e,t){return li("Matrix3: .translate() is deprecated. Use .makeTranslation() instead."),this.premultiply(ro.makeTranslation(e,t)),this}makeTranslation(e,t){return e.isVector2?this.set(1,0,e.x,0,1,e.y,0,0,1):this.set(1,0,e,0,1,t,0,0,1),this}makeRotation(e){let t=Math.cos(e),n=Math.sin(e);return this.set(t,-n,0,n,t,0,0,0,1),this}makeScale(e,t){return this.set(e,0,0,0,t,0,0,0,1),this}equals(e){let t=this.elements,n=e.elements;for(let s=0;s<9;s++)if(t[s]!==n[s])return!1;return!0}fromArray(e,t=0){for(let n=0;n<9;n++)this.elements[n]=e[n+t];return this}toArray(e=[],t=0){let n=this.elements;return e[t]=n[0],e[t+1]=n[1],e[t+2]=n[2],e[t+3]=n[3],e[t+4]=n[4],e[t+5]=n[5],e[t+6]=n[6],e[t+7]=n[7],e[t+8]=n[8],e}clone(){return new this.constructor().fromArray(this.elements)}};oA.prototype.isMatrix3=!0;var Re=oA,ro=new Re,jA=new Re().set(.4123908,.3575843,.1804808,.212639,.7151687,.0721923,.0193308,.1191948,.9505322),VA=new Re().set(3.2409699,-1.5373832,-.4986108,-.9692436,1.8759675,.0415551,.0556301,-.203977,1.0569715);function gh(){let i={enabled:!0,workingColorSpace:As,spaces:{},convert:function(s,r,a){return this.enabled===!1||r===a||!r||!a||(this.spaces[r].transfer===Ke&&(s.r=En(s.r),s.g=En(s.g),s.b=En(s.b)),this.spaces[r].primaries!==this.spaces[a].primaries&&(s.applyMatrix3(this.spaces[r].toXYZ),s.applyMatrix3(this.spaces[a].fromXYZ)),this.spaces[a].transfer===Ke&&(s.r=zi(s.r),s.g=zi(s.g),s.b=zi(s.b))),s},workingToColorSpace:function(s,r){return this.convert(s,this.workingColorSpace,r)},colorSpaceToWorking:function(s,r){return this.convert(s,r,this.workingColorSpace)},getPrimaries:function(s){return this.spaces[s].primaries},getTransfer:function(s){return s===Dn?cs:this.spaces[s].transfer},getToneMappingMode:function(s){return this.spaces[s].outputColorSpaceConfig.toneMappingMode||"standard"},getLuminanceCoefficients:function(s,r=this.workingColorSpace){return s.fromArray(this.spaces[r].luminanceCoefficients)},define:function(s){Object.assign(this.spaces,s)},_getMatrix:function(s,r,a){return s.copy(this.spaces[r].toXYZ).multiply(this.spaces[a].fromXYZ)},_getDrawingBufferColorSpace:function(s){return this.spaces[s].outputColorSpaceConfig.drawingBufferColorSpace},_getUnpackColorSpace:function(s=this.workingColorSpace){return this.spaces[s].workingColorSpaceConfig.unpackColorSpace},fromWorkingColorSpace:function(s,r){return li("ColorManagement: .fromWorkingColorSpace() has been renamed to .workingToColorSpace()."),i.workingToColorSpace(s,r)},toWorkingColorSpace:function(s,r){return li("ColorManagement: .toWorkingColorSpace() has been renamed to .colorSpaceToWorking()."),i.colorSpaceToWorking(s,r)}},e=[.64,.33,.3,.6,.15,.06],t=[.2126,.7152,.0722],n=[.3127,.329];return i.define({[As]:{primaries:e,whitePoint:n,transfer:cs,toXYZ:jA,fromXYZ:VA,luminanceCoefficients:t,workingColorSpaceConfig:{unpackColorSpace:Dt},outputColorSpaceConfig:{drawingBufferColorSpace:Dt}},[Dt]:{primaries:e,whitePoint:n,transfer:Ke,toXYZ:jA,fromXYZ:VA,luminanceCoefficients:t,outputColorSpaceConfig:{drawingBufferColorSpace:Dt}}}),i}var Oe=gh();function En(i){return i<.04045?i*.0773993808:Math.pow(i*.9478672986+.0521327014,2.4)}function zi(i){return i<.0031308?i*12.92:1.055*Math.pow(i,.41666)-.055}var yi,Dr=class{static getDataURL(e,t="image/png"){if(/^data:/i.test(e.src)||typeof HTMLCanvasElement>"u")return e.src;let n;if(e instanceof HTMLCanvasElement)n=e;else{yi===void 0&&(yi=ls("canvas")),yi.width=e.width,yi.height=e.height;let s=yi.getContext("2d");e instanceof ImageData?s.putImageData(e,0,0):s.drawImage(e,0,0,e.width,e.height),n=yi}return n.toDataURL(t)}static sRGBToLinear(e){if(typeof HTMLImageElement<"u"&&e instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&e instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&e instanceof ImageBitmap){let t=ls("canvas");t.width=e.width,t.height=e.height;let n=t.getContext("2d");n.drawImage(e,0,0,e.width,e.height);let s=n.getImageData(0,0,e.width,e.height),r=s.data;for(let a=0;a<r.length;a++)r[a]=En(r[a]/255)*255;return n.putImageData(s,0,0),t}else if(e.data){let t=e.data.slice(0);for(let n=0;n<t.length;n++)t instanceof Uint8Array||t instanceof Uint8ClampedArray?t[n]=Math.floor(En(t[n]/255)*255):t[n]=En(t[n]);return{data:t,width:e.width,height:e.height}}else return Te("ImageUtils.sRGBToLinear(): Unsupported image type. No color space conversion applied."),e}},vh=0,Oi=class{constructor(e=null){this.isSource=!0,Object.defineProperty(this,"id",{value:vh++}),this.uuid=Sn(),this.data=e,this.dataReady=!0,this.version=0}getSize(e){let t=this.data;return typeof HTMLVideoElement<"u"&&t instanceof HTMLVideoElement?e.set(t.videoWidth,t.videoHeight,0):typeof VideoFrame<"u"&&t instanceof VideoFrame?e.set(t.displayWidth,t.displayHeight,0):t!==null?e.set(t.width,t.height,t.depth||0):e.set(0,0,0),e}set needsUpdate(e){e===!0&&this.version++}toJSON(e){let t=e===void 0||typeof e=="string";if(!t&&e.images[this.uuid]!==void 0)return e.images[this.uuid];let n={uuid:this.uuid,url:""},s=this.data;if(s!==null){let r;if(Array.isArray(s)){r=[];for(let a=0,o=s.length;a<o;a++)s[a].isDataTexture?r.push(ao(s[a].image)):r.push(ao(s[a]))}else r=ao(s);n.url=r}return t||(e.images[this.uuid]=n),n}};function ao(i){return typeof HTMLImageElement<"u"&&i instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&i instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&i instanceof ImageBitmap?Dr.getDataURL(i):i.data?{data:Array.from(i.data),width:i.width,height:i.height,type:i.data.constructor.name}:(Te("Texture: Unable to serialize Texture."),{})}var Ph=0,oo=new U,Rt=class i extends gn{constructor(e=i.DEFAULT_IMAGE,t=i.DEFAULT_MAPPING,n=jt,s=jt,r=dt,a=Xn,o=sn,A=Ot,c=i.DEFAULT_ANISOTROPY,h=Dn){super(),this.isTexture=!0,Object.defineProperty(this,"id",{value:Ph++}),this.uuid=Sn(),this.name="",this.source=new Oi(e),this.mipmaps=[],this.mapping=t,this.channel=0,this.wrapS=n,this.wrapT=s,this.magFilter=r,this.minFilter=a,this.anisotropy=c,this.format=o,this.internalFormat=null,this.type=A,this.offset=new Ge(0,0),this.repeat=new Ge(1,1),this.center=new Ge(0,0),this.rotation=0,this.matrixAutoUpdate=!0,this.matrix=new Re,this.generateMipmaps=!0,this.premultiplyAlpha=!1,this.flipY=!0,this.unpackAlignment=4,this.colorSpace=h,this.userData={},this.updateRanges=[],this.version=0,this.onUpdate=null,this.renderTarget=null,this.isRenderTargetTexture=!1,this.isArrayTexture=!!(e&&e.depth&&e.depth>1),this.pmremVersion=0,this.normalized=!1}get width(){return this.source.getSize(oo).x}get height(){return this.source.getSize(oo).y}get depth(){return this.source.getSize(oo).z}get image(){return this.source.data}set image(e){this.source.data=e}updateMatrix(){this.matrix.setUvTransform(this.offset.x,this.offset.y,this.repeat.x,this.repeat.y,this.rotation,this.center.x,this.center.y)}addUpdateRange(e,t){this.updateRanges.push({start:e,count:t})}clearUpdateRanges(){this.updateRanges.length=0}clone(){return new this.constructor().copy(this)}copy(e){return this.name=e.name,this.source=e.source,this.mipmaps=e.mipmaps.slice(0),this.mapping=e.mapping,this.channel=e.channel,this.wrapS=e.wrapS,this.wrapT=e.wrapT,this.magFilter=e.magFilter,this.minFilter=e.minFilter,this.anisotropy=e.anisotropy,this.format=e.format,this.internalFormat=e.internalFormat,this.type=e.type,this.normalized=e.normalized,this.offset.copy(e.offset),this.repeat.copy(e.repeat),this.center.copy(e.center),this.rotation=e.rotation,this.matrixAutoUpdate=e.matrixAutoUpdate,this.matrix.copy(e.matrix),this.generateMipmaps=e.generateMipmaps,this.premultiplyAlpha=e.premultiplyAlpha,this.flipY=e.flipY,this.unpackAlignment=e.unpackAlignment,this.colorSpace=e.colorSpace,this.renderTarget=e.renderTarget,this.isRenderTargetTexture=e.isRenderTargetTexture,this.isArrayTexture=e.isArrayTexture,this.userData=JSON.parse(JSON.stringify(e.userData)),this.needsUpdate=!0,this}setValues(e){for(let t in e){let n=e[t];if(n===void 0){Te(`Texture.setValues(): parameter '${t}' has value of undefined.`);continue}let s=this[t];if(s===void 0){Te(`Texture.setValues(): property '${t}' does not exist.`);continue}s&&n&&s.isVector2&&n.isVector2||s&&n&&s.isVector3&&n.isVector3||s&&n&&s.isMatrix3&&n.isMatrix3?s.copy(n):this[t]=n}}toJSON(e){let t=e===void 0||typeof e=="string";if(!t&&e.textures[this.uuid]!==void 0)return e.textures[this.uuid];let n={metadata:{version:4.7,type:"Texture",generator:"Texture.toJSON"},uuid:this.uuid,name:this.name,image:this.source.toJSON(e).uuid,mapping:this.mapping,channel:this.channel,repeat:[this.repeat.x,this.repeat.y],offset:[this.offset.x,this.offset.y],center:[this.center.x,this.center.y],rotation:this.rotation,wrap:[this.wrapS,this.wrapT],format:this.format,internalFormat:this.internalFormat,type:this.type,normalized:this.normalized,colorSpace:this.colorSpace,minFilter:this.minFilter,magFilter:this.magFilter,anisotropy:this.anisotropy,flipY:this.flipY,generateMipmaps:this.generateMipmaps,premultiplyAlpha:this.premultiplyAlpha,unpackAlignment:this.unpackAlignment};return Object.keys(this.userData).length>0&&(n.userData=this.userData),t||(e.textures[this.uuid]=n),n}dispose(){this.dispatchEvent({type:"dispose"})}transformUv(e){if(this.mapping!==jo)return e;if(e.applyMatrix3(this.matrix),e.x<0||e.x>1)switch(this.wrapS){case di:e.x=e.x-Math.floor(e.x);break;case jt:e.x=e.x<0?0:1;break;case Er:Math.abs(Math.floor(e.x)%2)===1?e.x=Math.ceil(e.x)-e.x:e.x=e.x-Math.floor(e.x);break}if(e.y<0||e.y>1)switch(this.wrapT){case di:e.y=e.y-Math.floor(e.y);break;case jt:e.y=e.y<0?0:1;break;case Er:Math.abs(Math.floor(e.y)%2)===1?e.y=Math.ceil(e.y)-e.y:e.y=e.y-Math.floor(e.y);break}return this.flipY&&(e.y=1-e.y),e}set needsUpdate(e){e===!0&&(this.version++,this.source.needsUpdate=!0)}set needsPMREMUpdate(e){e===!0&&this.pmremVersion++}};Rt.DEFAULT_IMAGE=null;Rt.DEFAULT_MAPPING=jo;Rt.DEFAULT_ANISOTROPY=1;var AA=class AA{constructor(e=0,t=0,n=0,s=1){this.x=e,this.y=t,this.z=n,this.w=s}get width(){return this.z}set width(e){this.z=e}get height(){return this.w}set height(e){this.w=e}set(e,t,n,s){return this.x=e,this.y=t,this.z=n,this.w=s,this}setScalar(e){return this.x=e,this.y=e,this.z=e,this.w=e,this}setX(e){return this.x=e,this}setY(e){return this.y=e,this}setZ(e){return this.z=e,this}setW(e){return this.w=e,this}setComponent(e,t){switch(e){case 0:this.x=t;break;case 1:this.y=t;break;case 2:this.z=t;break;case 3:this.w=t;break;default:throw new Error("THREE.Vector4: index is out of range: "+e)}return this}getComponent(e){switch(e){case 0:return this.x;case 1:return this.y;case 2:return this.z;case 3:return this.w;default:throw new Error("THREE.Vector4: index is out of range: "+e)}}clone(){return new this.constructor(this.x,this.y,this.z,this.w)}copy(e){return this.x=e.x,this.y=e.y,this.z=e.z,this.w=e.w!==void 0?e.w:1,this}add(e){return this.x+=e.x,this.y+=e.y,this.z+=e.z,this.w+=e.w,this}addScalar(e){return this.x+=e,this.y+=e,this.z+=e,this.w+=e,this}addVectors(e,t){return this.x=e.x+t.x,this.y=e.y+t.y,this.z=e.z+t.z,this.w=e.w+t.w,this}addScaledVector(e,t){return this.x+=e.x*t,this.y+=e.y*t,this.z+=e.z*t,this.w+=e.w*t,this}sub(e){return this.x-=e.x,this.y-=e.y,this.z-=e.z,this.w-=e.w,this}subScalar(e){return this.x-=e,this.y-=e,this.z-=e,this.w-=e,this}subVectors(e,t){return this.x=e.x-t.x,this.y=e.y-t.y,this.z=e.z-t.z,this.w=e.w-t.w,this}multiply(e){return this.x*=e.x,this.y*=e.y,this.z*=e.z,this.w*=e.w,this}multiplyScalar(e){return this.x*=e,this.y*=e,this.z*=e,this.w*=e,this}applyMatrix4(e){let t=this.x,n=this.y,s=this.z,r=this.w,a=e.elements;return this.x=a[0]*t+a[4]*n+a[8]*s+a[12]*r,this.y=a[1]*t+a[5]*n+a[9]*s+a[13]*r,this.z=a[2]*t+a[6]*n+a[10]*s+a[14]*r,this.w=a[3]*t+a[7]*n+a[11]*s+a[15]*r,this}divide(e){return this.x/=e.x,this.y/=e.y,this.z/=e.z,this.w/=e.w,this}divideScalar(e){return this.multiplyScalar(1/e)}setAxisAngleFromQuaternion(e){this.w=2*Math.acos(e.w);let t=Math.sqrt(1-e.w*e.w);return t<1e-4?(this.x=1,this.y=0,this.z=0):(this.x=e.x/t,this.y=e.y/t,this.z=e.z/t),this}setAxisAngleFromRotationMatrix(e){let t,n,s,r,A=e.elements,c=A[0],h=A[4],d=A[8],l=A[1],f=A[5],v=A[9],w=A[2],m=A[6],u=A[10];if(Math.abs(h-l)<.01&&Math.abs(d-w)<.01&&Math.abs(v-m)<.01){if(Math.abs(h+l)<.1&&Math.abs(d+w)<.1&&Math.abs(v+m)<.1&&Math.abs(c+f+u-3)<.1)return this.set(1,0,0,0),this;t=Math.PI;let T=(c+1)/2,C=(f+1)/2,b=(u+1)/2,M=(h+l)/4,S=(d+w)/4,g=(v+m)/4;return T>C&&T>b?T<.01?(n=0,s=.707106781,r=.707106781):(n=Math.sqrt(T),s=M/n,r=S/n):C>b?C<.01?(n=.707106781,s=0,r=.707106781):(s=Math.sqrt(C),n=M/s,r=g/s):b<.01?(n=.707106781,s=.707106781,r=0):(r=Math.sqrt(b),n=S/r,s=g/r),this.set(n,s,r,t),this}let _=Math.sqrt((m-v)*(m-v)+(d-w)*(d-w)+(l-h)*(l-h));return Math.abs(_)<.001&&(_=1),this.x=(m-v)/_,this.y=(d-w)/_,this.z=(l-h)/_,this.w=Math.acos((c+f+u-1)/2),this}setFromMatrixPosition(e){let t=e.elements;return this.x=t[12],this.y=t[13],this.z=t[14],this.w=t[15],this}min(e){return this.x=Math.min(this.x,e.x),this.y=Math.min(this.y,e.y),this.z=Math.min(this.z,e.z),this.w=Math.min(this.w,e.w),this}max(e){return this.x=Math.max(this.x,e.x),this.y=Math.max(this.y,e.y),this.z=Math.max(this.z,e.z),this.w=Math.max(this.w,e.w),this}clamp(e,t){return this.x=He(this.x,e.x,t.x),this.y=He(this.y,e.y,t.y),this.z=He(this.z,e.z,t.z),this.w=He(this.w,e.w,t.w),this}clampScalar(e,t){return this.x=He(this.x,e,t),this.y=He(this.y,e,t),this.z=He(this.z,e,t),this.w=He(this.w,e,t),this}clampLength(e,t){let n=this.length();return this.divideScalar(n||1).multiplyScalar(He(n,e,t))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this.z=Math.floor(this.z),this.w=Math.floor(this.w),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this.z=Math.ceil(this.z),this.w=Math.ceil(this.w),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this.z=Math.round(this.z),this.w=Math.round(this.w),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this.z=Math.trunc(this.z),this.w=Math.trunc(this.w),this}negate(){return this.x=-this.x,this.y=-this.y,this.z=-this.z,this.w=-this.w,this}dot(e){return this.x*e.x+this.y*e.y+this.z*e.z+this.w*e.w}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w}length(){return Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)+Math.abs(this.z)+Math.abs(this.w)}normalize(){return this.divideScalar(this.length()||1)}setLength(e){return this.normalize().multiplyScalar(e)}lerp(e,t){return this.x+=(e.x-this.x)*t,this.y+=(e.y-this.y)*t,this.z+=(e.z-this.z)*t,this.w+=(e.w-this.w)*t,this}lerpVectors(e,t,n){return this.x=e.x+(t.x-e.x)*n,this.y=e.y+(t.y-e.y)*n,this.z=e.z+(t.z-e.z)*n,this.w=e.w+(t.w-e.w)*n,this}equals(e){return e.x===this.x&&e.y===this.y&&e.z===this.z&&e.w===this.w}fromArray(e,t=0){return this.x=e[t],this.y=e[t+1],this.z=e[t+2],this.w=e[t+3],this}toArray(e=[],t=0){return e[t]=this.x,e[t+1]=this.y,e[t+2]=this.z,e[t+3]=this.w,e}fromBufferAttribute(e,t){return this.x=e.getX(t),this.y=e.getY(t),this.z=e.getZ(t),this.w=e.getW(t),this}random(){return this.x=Math.random(),this.y=Math.random(),this.z=Math.random(),this.w=Math.random(),this}*[Symbol.iterator](){yield this.x,yield this.y,yield this.z,yield this.w}};AA.prototype.isVector4=!0;var ot=AA,Lr=class extends gn{constructor(e=1,t=1,n={}){super(),n=Object.assign({generateMipmaps:!1,internalFormat:null,minFilter:dt,depthBuffer:!0,stencilBuffer:!1,resolveDepthBuffer:!0,resolveStencilBuffer:!0,depthTexture:null,samples:0,count:1,depth:1,multiview:!1,useArrayDepthTexture:!1},n),this.isRenderTarget=!0,this.width=e,this.height=t,this.depth=n.depth,this.scissor=new ot(0,0,e,t),this.scissorTest=!1,this.viewport=new ot(0,0,e,t),this.textures=[];let s={width:e,height:t,depth:n.depth},r=new Rt(s),a=n.count;for(let o=0;o<a;o++)this.textures[o]=r.clone(),this.textures[o].isRenderTargetTexture=!0,this.textures[o].renderTarget=this;this._setTextureOptions(n),this.depthBuffer=n.depthBuffer,this.stencilBuffer=n.stencilBuffer,this.resolveDepthBuffer=n.resolveDepthBuffer,this.resolveStencilBuffer=n.resolveStencilBuffer,this._depthTexture=null,this.depthTexture=n.depthTexture,this.samples=n.samples,this.multiview=n.multiview,this.useArrayDepthTexture=n.useArrayDepthTexture}_setTextureOptions(e={}){let t={minFilter:dt,generateMipmaps:!1,flipY:!1,internalFormat:null};e.mapping!==void 0&&(t.mapping=e.mapping),e.wrapS!==void 0&&(t.wrapS=e.wrapS),e.wrapT!==void 0&&(t.wrapT=e.wrapT),e.wrapR!==void 0&&(t.wrapR=e.wrapR),e.magFilter!==void 0&&(t.magFilter=e.magFilter),e.minFilter!==void 0&&(t.minFilter=e.minFilter),e.format!==void 0&&(t.format=e.format),e.type!==void 0&&(t.type=e.type),e.anisotropy!==void 0&&(t.anisotropy=e.anisotropy),e.colorSpace!==void 0&&(t.colorSpace=e.colorSpace),e.flipY!==void 0&&(t.flipY=e.flipY),e.generateMipmaps!==void 0&&(t.generateMipmaps=e.generateMipmaps),e.internalFormat!==void 0&&(t.internalFormat=e.internalFormat);for(let n=0;n<this.textures.length;n++)this.textures[n].setValues(t)}get texture(){return this.textures[0]}set texture(e){this.textures[0]=e}set depthTexture(e){this._depthTexture!==null&&(this._depthTexture.renderTarget=null),e!==null&&(e.renderTarget=this),this._depthTexture=e}get depthTexture(){return this._depthTexture}setSize(e,t,n=1){if(this.width!==e||this.height!==t||this.depth!==n){this.width=e,this.height=t,this.depth=n;for(let s=0,r=this.textures.length;s<r;s++)this.textures[s].image.width=e,this.textures[s].image.height=t,this.textures[s].image.depth=n,this.textures[s].isData3DTexture!==!0&&(this.textures[s].isArrayTexture=this.textures[s].image.depth>1);this.dispose()}this.viewport.set(0,0,e,t),this.scissor.set(0,0,e,t)}clone(){return new this.constructor().copy(this)}copy(e){this.width=e.width,this.height=e.height,this.depth=e.depth,this.scissor.copy(e.scissor),this.scissorTest=e.scissorTest,this.viewport.copy(e.viewport),this.textures.length=0;for(let t=0,n=e.textures.length;t<n;t++){this.textures[t]=e.textures[t].clone(),this.textures[t].isRenderTargetTexture=!0,this.textures[t].renderTarget=this;let s=Object.assign({},e.textures[t].image);this.textures[t].source=new Oi(s)}return this.depthBuffer=e.depthBuffer,this.stencilBuffer=e.stencilBuffer,this.resolveDepthBuffer=e.resolveDepthBuffer,this.resolveStencilBuffer=e.resolveStencilBuffer,e.depthTexture!==null&&(this.depthTexture=e.depthTexture.clone()),this.samples=e.samples,this.multiview=e.multiview,this.useArrayDepthTexture=e.useArrayDepthTexture,this}dispose(){this.dispatchEvent({type:"dispose"})}},Ut=class extends Lr{constructor(e=1,t=1,n={}){super(e,t,n),this.isWebGLRenderTarget=!0}},us=class extends Rt{constructor(e=null,t=1,n=1,s=1){super(null),this.isDataArrayTexture=!0,this.image={data:e,width:t,height:n,depth:s},this.magFilter=bt,this.minFilter=bt,this.wrapR=jt,this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1,this.layerUpdates=new Set}addLayerUpdate(e){this.layerUpdates.add(e)}clearLayerUpdates(){this.layerUpdates.clear()}};var Rr=class extends Rt{constructor(e=null,t=1,n=1,s=1){super(null),this.isData3DTexture=!0,this.image={data:e,width:t,height:n,depth:s},this.magFilter=bt,this.minFilter=bt,this.wrapR=jt,this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1}};var qr=class qr{constructor(e,t,n,s,r,a,o,A,c,h,d,l,f,v,w,m){this.elements=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],e!==void 0&&this.set(e,t,n,s,r,a,o,A,c,h,d,l,f,v,w,m)}set(e,t,n,s,r,a,o,A,c,h,d,l,f,v,w,m){let u=this.elements;return u[0]=e,u[4]=t,u[8]=n,u[12]=s,u[1]=r,u[5]=a,u[9]=o,u[13]=A,u[2]=c,u[6]=h,u[10]=d,u[14]=l,u[3]=f,u[7]=v,u[11]=w,u[15]=m,this}identity(){return this.set(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1),this}clone(){return new qr().fromArray(this.elements)}copy(e){let t=this.elements,n=e.elements;return t[0]=n[0],t[1]=n[1],t[2]=n[2],t[3]=n[3],t[4]=n[4],t[5]=n[5],t[6]=n[6],t[7]=n[7],t[8]=n[8],t[9]=n[9],t[10]=n[10],t[11]=n[11],t[12]=n[12],t[13]=n[13],t[14]=n[14],t[15]=n[15],this}copyPosition(e){let t=this.elements,n=e.elements;return t[12]=n[12],t[13]=n[13],t[14]=n[14],this}setFromMatrix3(e){let t=e.elements;return this.set(t[0],t[3],t[6],0,t[1],t[4],t[7],0,t[2],t[5],t[8],0,0,0,0,1),this}extractBasis(e,t,n){return this.determinantAffine()===0?(e.set(1,0,0),t.set(0,1,0),n.set(0,0,1),this):(e.setFromMatrixColumn(this,0),t.setFromMatrixColumn(this,1),n.setFromMatrixColumn(this,2),this)}makeBasis(e,t,n){return this.set(e.x,t.x,n.x,0,e.y,t.y,n.y,0,e.z,t.z,n.z,0,0,0,0,1),this}extractRotation(e){if(e.determinantAffine()===0)return this.identity();let t=this.elements,n=e.elements,s=1/bi.setFromMatrixColumn(e,0).length(),r=1/bi.setFromMatrixColumn(e,1).length(),a=1/bi.setFromMatrixColumn(e,2).length();return t[0]=n[0]*s,t[1]=n[1]*s,t[2]=n[2]*s,t[3]=0,t[4]=n[4]*r,t[5]=n[5]*r,t[6]=n[6]*r,t[7]=0,t[8]=n[8]*a,t[9]=n[9]*a,t[10]=n[10]*a,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,this}makeRotationFromEuler(e){let t=this.elements,n=e.x,s=e.y,r=e.z,a=Math.cos(n),o=Math.sin(n),A=Math.cos(s),c=Math.sin(s),h=Math.cos(r),d=Math.sin(r);if(e.order==="XYZ"){let l=a*h,f=a*d,v=o*h,w=o*d;t[0]=A*h,t[4]=-A*d,t[8]=c,t[1]=f+v*c,t[5]=l-w*c,t[9]=-o*A,t[2]=w-l*c,t[6]=v+f*c,t[10]=a*A}else if(e.order==="YXZ"){let l=A*h,f=A*d,v=c*h,w=c*d;t[0]=l+w*o,t[4]=v*o-f,t[8]=a*c,t[1]=a*d,t[5]=a*h,t[9]=-o,t[2]=f*o-v,t[6]=w+l*o,t[10]=a*A}else if(e.order==="ZXY"){let l=A*h,f=A*d,v=c*h,w=c*d;t[0]=l-w*o,t[4]=-a*d,t[8]=v+f*o,t[1]=f+v*o,t[5]=a*h,t[9]=w-l*o,t[2]=-a*c,t[6]=o,t[10]=a*A}else if(e.order==="ZYX"){let l=a*h,f=a*d,v=o*h,w=o*d;t[0]=A*h,t[4]=v*c-f,t[8]=l*c+w,t[1]=A*d,t[5]=w*c+l,t[9]=f*c-v,t[2]=-c,t[6]=o*A,t[10]=a*A}else if(e.order==="YZX"){let l=a*A,f=a*c,v=o*A,w=o*c;t[0]=A*h,t[4]=w-l*d,t[8]=v*d+f,t[1]=d,t[5]=a*h,t[9]=-o*h,t[2]=-c*h,t[6]=f*d+v,t[10]=l-w*d}else if(e.order==="XZY"){let l=a*A,f=a*c,v=o*A,w=o*c;t[0]=A*h,t[4]=-d,t[8]=c*h,t[1]=l*d+w,t[5]=a*h,t[9]=f*d-v,t[2]=v*d-f,t[6]=o*h,t[10]=w*d+l}return t[3]=0,t[7]=0,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,this}makeRotationFromQuaternion(e){return this.compose(wh,e,Ch)}lookAt(e,t,n){let s=this.elements;return Wt.subVectors(e,t),Wt.lengthSq()===0&&(Wt.z=1),Wt.normalize(),zn.crossVectors(n,Wt),zn.lengthSq()===0&&(Math.abs(n.z)===1?Wt.x+=1e-4:Wt.z+=1e-4,Wt.normalize(),zn.crossVectors(n,Wt)),zn.normalize(),qs.crossVectors(Wt,zn),s[0]=zn.x,s[4]=qs.x,s[8]=Wt.x,s[1]=zn.y,s[5]=qs.y,s[9]=Wt.y,s[2]=zn.z,s[6]=qs.z,s[10]=Wt.z,this}multiply(e){return this.multiplyMatrices(this,e)}premultiply(e){return this.multiplyMatrices(e,this)}multiplyMatrices(e,t){let n=e.elements,s=t.elements,r=this.elements,a=n[0],o=n[4],A=n[8],c=n[12],h=n[1],d=n[5],l=n[9],f=n[13],v=n[2],w=n[6],m=n[10],u=n[14],_=n[3],T=n[7],C=n[11],b=n[15],M=s[0],S=s[4],g=s[8],y=s[12],B=s[1],E=s[5],F=s[9],j=s[13],J=s[2],N=s[6],W=s[10],H=s[14],K=s[3],$=s[7],oe=s[11],le=s[15];return r[0]=a*M+o*B+A*J+c*K,r[4]=a*S+o*E+A*N+c*$,r[8]=a*g+o*F+A*W+c*oe,r[12]=a*y+o*j+A*H+c*le,r[1]=h*M+d*B+l*J+f*K,r[5]=h*S+d*E+l*N+f*$,r[9]=h*g+d*F+l*W+f*oe,r[13]=h*y+d*j+l*H+f*le,r[2]=v*M+w*B+m*J+u*K,r[6]=v*S+w*E+m*N+u*$,r[10]=v*g+w*F+m*W+u*oe,r[14]=v*y+w*j+m*H+u*le,r[3]=_*M+T*B+C*J+b*K,r[7]=_*S+T*E+C*N+b*$,r[11]=_*g+T*F+C*W+b*oe,r[15]=_*y+T*j+C*H+b*le,this}multiplyScalar(e){let t=this.elements;return t[0]*=e,t[4]*=e,t[8]*=e,t[12]*=e,t[1]*=e,t[5]*=e,t[9]*=e,t[13]*=e,t[2]*=e,t[6]*=e,t[10]*=e,t[14]*=e,t[3]*=e,t[7]*=e,t[11]*=e,t[15]*=e,this}determinant(){let e=this.elements,t=e[0],n=e[4],s=e[8],r=e[12],a=e[1],o=e[5],A=e[9],c=e[13],h=e[2],d=e[6],l=e[10],f=e[14],v=e[3],w=e[7],m=e[11],u=e[15],_=A*f-c*l,T=o*f-c*d,C=o*l-A*d,b=a*f-c*h,M=a*l-A*h,S=a*d-o*h;return t*(w*_-m*T+u*C)-n*(v*_-m*b+u*M)+s*(v*T-w*b+u*S)-r*(v*C-w*M+m*S)}determinantAffine(){let e=this.elements,t=e[0],n=e[4],s=e[8],r=e[1],a=e[5],o=e[9],A=e[2],c=e[6],h=e[10];return t*(a*h-o*c)-n*(r*h-o*A)+s*(r*c-a*A)}transpose(){let e=this.elements,t;return t=e[1],e[1]=e[4],e[4]=t,t=e[2],e[2]=e[8],e[8]=t,t=e[6],e[6]=e[9],e[9]=t,t=e[3],e[3]=e[12],e[12]=t,t=e[7],e[7]=e[13],e[13]=t,t=e[11],e[11]=e[14],e[14]=t,this}setPosition(e,t,n){let s=this.elements;return e.isVector3?(s[12]=e.x,s[13]=e.y,s[14]=e.z):(s[12]=e,s[13]=t,s[14]=n),this}invert(){let e=this.elements,t=e[0],n=e[1],s=e[2],r=e[3],a=e[4],o=e[5],A=e[6],c=e[7],h=e[8],d=e[9],l=e[10],f=e[11],v=e[12],w=e[13],m=e[14],u=e[15],_=t*o-n*a,T=t*A-s*a,C=t*c-r*a,b=n*A-s*o,M=n*c-r*o,S=s*c-r*A,g=h*w-d*v,y=h*m-l*v,B=h*u-f*v,E=d*m-l*w,F=d*u-f*w,j=l*u-f*m,J=_*j-T*F+C*E+b*B-M*y+S*g;if(J===0)return this.set(0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0);let N=1/J;return e[0]=(o*j-A*F+c*E)*N,e[1]=(s*F-n*j-r*E)*N,e[2]=(w*S-m*M+u*b)*N,e[3]=(l*M-d*S-f*b)*N,e[4]=(A*B-a*j-c*y)*N,e[5]=(t*j-s*B+r*y)*N,e[6]=(m*C-v*S-u*T)*N,e[7]=(h*S-l*C+f*T)*N,e[8]=(a*F-o*B+c*g)*N,e[9]=(n*B-t*F-r*g)*N,e[10]=(v*M-w*C+u*_)*N,e[11]=(d*C-h*M-f*_)*N,e[12]=(o*y-a*E-A*g)*N,e[13]=(t*E-n*y+s*g)*N,e[14]=(w*T-v*b-m*_)*N,e[15]=(h*b-d*T+l*_)*N,this}scale(e){let t=this.elements,n=e.x,s=e.y,r=e.z;return t[0]*=n,t[4]*=s,t[8]*=r,t[1]*=n,t[5]*=s,t[9]*=r,t[2]*=n,t[6]*=s,t[10]*=r,t[3]*=n,t[7]*=s,t[11]*=r,this}getMaxScaleOnAxis(){let e=this.elements,t=e[0]*e[0]+e[1]*e[1]+e[2]*e[2],n=e[4]*e[4]+e[5]*e[5]+e[6]*e[6],s=e[8]*e[8]+e[9]*e[9]+e[10]*e[10];return Math.sqrt(Math.max(t,n,s))}makeTranslation(e,t,n){return e.isVector3?this.set(1,0,0,e.x,0,1,0,e.y,0,0,1,e.z,0,0,0,1):this.set(1,0,0,e,0,1,0,t,0,0,1,n,0,0,0,1),this}makeRotationX(e){let t=Math.cos(e),n=Math.sin(e);return this.set(1,0,0,0,0,t,-n,0,0,n,t,0,0,0,0,1),this}makeRotationY(e){let t=Math.cos(e),n=Math.sin(e);return this.set(t,0,n,0,0,1,0,0,-n,0,t,0,0,0,0,1),this}makeRotationZ(e){let t=Math.cos(e),n=Math.sin(e);return this.set(t,-n,0,0,n,t,0,0,0,0,1,0,0,0,0,1),this}makeRotationAxis(e,t){let n=Math.cos(t),s=Math.sin(t),r=1-n,a=e.x,o=e.y,A=e.z,c=r*a,h=r*o;return this.set(c*a+n,c*o-s*A,c*A+s*o,0,c*o+s*A,h*o+n,h*A-s*a,0,c*A-s*o,h*A+s*a,r*A*A+n,0,0,0,0,1),this}makeScale(e,t,n){return this.set(e,0,0,0,0,t,0,0,0,0,n,0,0,0,0,1),this}makeShear(e,t,n,s,r,a){return this.set(1,n,r,0,e,1,a,0,t,s,1,0,0,0,0,1),this}compose(e,t,n){let s=this.elements,r=t._x,a=t._y,o=t._z,A=t._w,c=r+r,h=a+a,d=o+o,l=r*c,f=r*h,v=r*d,w=a*h,m=a*d,u=o*d,_=A*c,T=A*h,C=A*d,b=n.x,M=n.y,S=n.z;return s[0]=(1-(w+u))*b,s[1]=(f+C)*b,s[2]=(v-T)*b,s[3]=0,s[4]=(f-C)*M,s[5]=(1-(l+u))*M,s[6]=(m+_)*M,s[7]=0,s[8]=(v+T)*S,s[9]=(m-_)*S,s[10]=(1-(l+w))*S,s[11]=0,s[12]=e.x,s[13]=e.y,s[14]=e.z,s[15]=1,this}decompose(e,t,n){let s=this.elements;e.x=s[12],e.y=s[13],e.z=s[14];let r=this.determinantAffine();if(r===0)return n.set(1,1,1),t.identity(),this;let a=bi.set(s[0],s[1],s[2]).length(),o=bi.set(s[4],s[5],s[6]).length(),A=bi.set(s[8],s[9],s[10]).length();r<0&&(a=-a),rn.copy(this);let c=1/a,h=1/o,d=1/A;return rn.elements[0]*=c,rn.elements[1]*=c,rn.elements[2]*=c,rn.elements[4]*=h,rn.elements[5]*=h,rn.elements[6]*=h,rn.elements[8]*=d,rn.elements[9]*=d,rn.elements[10]*=d,t.setFromRotationMatrix(rn),n.x=a,n.y=o,n.z=A,this}makePerspective(e,t,n,s,r,a,o=cn,A=!1){let c=this.elements,h=2*r/(t-e),d=2*r/(n-s),l=(t+e)/(t-e),f=(n+s)/(n-s),v,w;if(A)v=r/(a-r),w=a*r/(a-r);else if(o===cn)v=-(a+r)/(a-r),w=-2*a*r/(a-r);else if(o===Ni)v=-a/(a-r),w=-a*r/(a-r);else throw new Error("THREE.Matrix4.makePerspective(): Invalid coordinate system: "+o);return c[0]=h,c[4]=0,c[8]=l,c[12]=0,c[1]=0,c[5]=d,c[9]=f,c[13]=0,c[2]=0,c[6]=0,c[10]=v,c[14]=w,c[3]=0,c[7]=0,c[11]=-1,c[15]=0,this}makeOrthographic(e,t,n,s,r,a,o=cn,A=!1){let c=this.elements,h=2/(t-e),d=2/(n-s),l=-(t+e)/(t-e),f=-(n+s)/(n-s),v,w;if(A)v=1/(a-r),w=a/(a-r);else if(o===cn)v=-2/(a-r),w=-(a+r)/(a-r);else if(o===Ni)v=-1/(a-r),w=-r/(a-r);else throw new Error("THREE.Matrix4.makeOrthographic(): Invalid coordinate system: "+o);return c[0]=h,c[4]=0,c[8]=0,c[12]=l,c[1]=0,c[5]=d,c[9]=0,c[13]=f,c[2]=0,c[6]=0,c[10]=v,c[14]=w,c[3]=0,c[7]=0,c[11]=0,c[15]=1,this}equals(e){let t=this.elements,n=e.elements;for(let s=0;s<16;s++)if(t[s]!==n[s])return!1;return!0}fromArray(e,t=0){for(let n=0;n<16;n++)this.elements[n]=e[n+t];return this}toArray(e=[],t=0){let n=this.elements;return e[t]=n[0],e[t+1]=n[1],e[t+2]=n[2],e[t+3]=n[3],e[t+4]=n[4],e[t+5]=n[5],e[t+6]=n[6],e[t+7]=n[7],e[t+8]=n[8],e[t+9]=n[9],e[t+10]=n[10],e[t+11]=n[11],e[t+12]=n[12],e[t+13]=n[13],e[t+14]=n[14],e[t+15]=n[15],e}};qr.prototype.isMatrix4=!0;var nt=qr,bi=new U,rn=new nt,wh=new U(0,0,0),Ch=new U(1,1,1),zn=new U,qs=new U,Wt=new U,JA=new nt,KA=new $t,vn=class i{constructor(e=0,t=0,n=0,s=i.DEFAULT_ORDER){this.isEuler=!0,this._x=e,this._y=t,this._z=n,this._order=s}get x(){return this._x}set x(e){this._x=e,this._onChangeCallback()}get y(){return this._y}set y(e){this._y=e,this._onChangeCallback()}get z(){return this._z}set z(e){this._z=e,this._onChangeCallback()}get order(){return this._order}set order(e){this._order=e,this._onChangeCallback()}set(e,t,n,s=this._order){return this._x=e,this._y=t,this._z=n,this._order=s,this._onChangeCallback(),this}clone(){return new this.constructor(this._x,this._y,this._z,this._order)}copy(e){return this._x=e._x,this._y=e._y,this._z=e._z,this._order=e._order,this._onChangeCallback(),this}setFromRotationMatrix(e,t=this._order,n=!0){let s=e.elements,r=s[0],a=s[4],o=s[8],A=s[1],c=s[5],h=s[9],d=s[2],l=s[6],f=s[10];switch(t){case"XYZ":this._y=Math.asin(He(o,-1,1)),Math.abs(o)<.9999999?(this._x=Math.atan2(-h,f),this._z=Math.atan2(-a,r)):(this._x=Math.atan2(l,c),this._z=0);break;case"YXZ":this._x=Math.asin(-He(h,-1,1)),Math.abs(h)<.9999999?(this._y=Math.atan2(o,f),this._z=Math.atan2(A,c)):(this._y=Math.atan2(-d,r),this._z=0);break;case"ZXY":this._x=Math.asin(He(l,-1,1)),Math.abs(l)<.9999999?(this._y=Math.atan2(-d,f),this._z=Math.atan2(-a,c)):(this._y=0,this._z=Math.atan2(A,r));break;case"ZYX":this._y=Math.asin(-He(d,-1,1)),Math.abs(d)<.9999999?(this._x=Math.atan2(l,f),this._z=Math.atan2(A,r)):(this._x=0,this._z=Math.atan2(-a,c));break;case"YZX":this._z=Math.asin(He(A,-1,1)),Math.abs(A)<.9999999?(this._x=Math.atan2(-h,c),this._y=Math.atan2(-d,r)):(this._x=0,this._y=Math.atan2(o,f));break;case"XZY":this._z=Math.asin(-He(a,-1,1)),Math.abs(a)<.9999999?(this._x=Math.atan2(l,c),this._y=Math.atan2(o,r)):(this._x=Math.atan2(-h,f),this._y=0);break;default:Te("Euler: .setFromRotationMatrix() encountered an unknown order: "+t)}return this._order=t,n===!0&&this._onChangeCallback(),this}setFromQuaternion(e,t,n){return JA.makeRotationFromQuaternion(e),this.setFromRotationMatrix(JA,t,n)}setFromVector3(e,t=this._order){return this.set(e.x,e.y,e.z,t)}reorder(e){return KA.setFromEuler(this),this.setFromQuaternion(KA,e)}equals(e){return e._x===this._x&&e._y===this._y&&e._z===this._z&&e._order===this._order}fromArray(e){return this._x=e[0],this._y=e[1],this._z=e[2],e[3]!==void 0&&(this._order=e[3]),this._onChangeCallback(),this}toArray(e=[],t=0){return e[t]=this._x,e[t+1]=this._y,e[t+2]=this._z,e[t+3]=this._order,e}_onChange(e){return this._onChangeCallback=e,this}_onChangeCallback(){}*[Symbol.iterator](){yield this._x,yield this._y,yield this._z,yield this._order}};vn.DEFAULT_ORDER="XYZ";var ds=class{constructor(){this.mask=1}set(e){this.mask=(1<<e|0)>>>0}enable(e){this.mask|=1<<e|0}enableAll(){this.mask=-1}toggle(e){this.mask^=1<<e|0}disable(e){this.mask&=~(1<<e|0)}disableAll(){this.mask=0}test(e){return(this.mask&e.mask)!==0}isEnabled(e){return(this.mask&(1<<e|0))!==0}},xh=0,YA=new U,_i=new $t,Mn=new nt,$s=new U,$i=new U,Mh=new U,yh=new $t,XA=new U(1,0,0),qA=new U(0,1,0),$A=new U(0,0,1),ec={type:"added"},bh={type:"removed"},Ti={type:"childadded",child:null},Ao={type:"childremoved",child:null},kt=class i extends gn{constructor(){super(),this.isObject3D=!0,Object.defineProperty(this,"id",{value:xh++}),this.uuid=Sn(),this.name="",this.type="Object3D",this.parent=null,this.children=[],this.up=i.DEFAULT_UP.clone();let e=new U,t=new vn,n=new $t,s=new U(1,1,1);function r(){n.setFromEuler(t,!1)}function a(){t.setFromQuaternion(n,void 0,!1)}t._onChange(r),n._onChange(a),Object.defineProperties(this,{position:{configurable:!0,enumerable:!0,value:e},rotation:{configurable:!0,enumerable:!0,value:t},quaternion:{configurable:!0,enumerable:!0,value:n},scale:{configurable:!0,enumerable:!0,value:s},modelViewMatrix:{value:new nt},normalMatrix:{value:new Re}}),this.matrix=new nt,this.matrixWorld=new nt,this.matrixAutoUpdate=i.DEFAULT_MATRIX_AUTO_UPDATE,this.matrixWorldAutoUpdate=i.DEFAULT_MATRIX_WORLD_AUTO_UPDATE,this.matrixWorldNeedsUpdate=!1,this.layers=new ds,this.visible=!0,this.castShadow=!1,this.receiveShadow=!1,this.frustumCulled=!0,this.renderOrder=0,this.animations=[],this.customDepthMaterial=void 0,this.customDistanceMaterial=void 0,this.static=!1,this.userData={},this.pivot=null}onBeforeShadow(){}onAfterShadow(){}onBeforeRender(){}onAfterRender(){}applyMatrix4(e){this.matrixAutoUpdate&&this.updateMatrix(),this.matrix.premultiply(e),this.matrix.decompose(this.position,this.quaternion,this.scale)}applyQuaternion(e){return this.quaternion.premultiply(e),this}setRotationFromAxisAngle(e,t){this.quaternion.setFromAxisAngle(e,t)}setRotationFromEuler(e){this.quaternion.setFromEuler(e,!0)}setRotationFromMatrix(e){this.quaternion.setFromRotationMatrix(e)}setRotationFromQuaternion(e){this.quaternion.copy(e)}rotateOnAxis(e,t){return _i.setFromAxisAngle(e,t),this.quaternion.multiply(_i),this}rotateOnWorldAxis(e,t){return _i.setFromAxisAngle(e,t),this.quaternion.premultiply(_i),this}rotateX(e){return this.rotateOnAxis(XA,e)}rotateY(e){return this.rotateOnAxis(qA,e)}rotateZ(e){return this.rotateOnAxis($A,e)}translateOnAxis(e,t){return YA.copy(e).applyQuaternion(this.quaternion),this.position.add(YA.multiplyScalar(t)),this}translateX(e){return this.translateOnAxis(XA,e)}translateY(e){return this.translateOnAxis(qA,e)}translateZ(e){return this.translateOnAxis($A,e)}localToWorld(e){return this.updateWorldMatrix(!0,!1),e.applyMatrix4(this.matrixWorld)}worldToLocal(e){return this.updateWorldMatrix(!0,!1),e.applyMatrix4(Mn.copy(this.matrixWorld).invert())}lookAt(e,t,n){e.isVector3?$s.copy(e):$s.set(e,t,n);let s=this.parent;this.updateWorldMatrix(!0,!1),$i.setFromMatrixPosition(this.matrixWorld),this.isCamera||this.isLight?Mn.lookAt($i,$s,this.up):Mn.lookAt($s,$i,this.up),this.quaternion.setFromRotationMatrix(Mn),s&&(Mn.extractRotation(s.matrixWorld),_i.setFromRotationMatrix(Mn),this.quaternion.premultiply(_i.invert()))}add(e){if(arguments.length>1){for(let t=0;t<arguments.length;t++)this.add(arguments[t]);return this}return e===this?(Be("Object3D.add: object can't be added as a child of itself.",e),this):(e&&e.isObject3D?(e.removeFromParent(),e.parent=this,this.children.push(e),e.dispatchEvent(ec),Ti.child=e,this.dispatchEvent(Ti),Ti.child=null):Be("Object3D.add: object not an instance of THREE.Object3D.",e),this)}remove(e){if(arguments.length>1){for(let n=0;n<arguments.length;n++)this.remove(arguments[n]);return this}let t=this.children.indexOf(e);return t!==-1&&(e.parent=null,this.children.splice(t,1),e.dispatchEvent(bh),Ao.child=e,this.dispatchEvent(Ao),Ao.child=null),this}removeFromParent(){let e=this.parent;return e!==null&&e.remove(this),this}clear(){return this.remove(...this.children)}attach(e){return this.updateWorldMatrix(!0,!1),Mn.copy(this.matrixWorld).invert(),e.parent!==null&&(e.parent.updateWorldMatrix(!0,!1),Mn.multiply(e.parent.matrixWorld)),e.applyMatrix4(Mn),e.removeFromParent(),e.parent=this,this.children.push(e),e.updateWorldMatrix(!1,!0),e.dispatchEvent(ec),Ti.child=e,this.dispatchEvent(Ti),Ti.child=null,this}getObjectById(e){return this.getObjectByProperty("id",e)}getObjectByName(e){return this.getObjectByProperty("name",e)}getObjectByProperty(e,t){if(this[e]===t)return this;for(let n=0,s=this.children.length;n<s;n++){let a=this.children[n].getObjectByProperty(e,t);if(a!==void 0)return a}}getObjectsByProperty(e,t,n=[]){this[e]===t&&n.push(this);let s=this.children;for(let r=0,a=s.length;r<a;r++)s[r].getObjectsByProperty(e,t,n);return n}getWorldPosition(e){return this.updateWorldMatrix(!0,!1),e.setFromMatrixPosition(this.matrixWorld)}getWorldQuaternion(e){return this.updateWorldMatrix(!0,!1),this.matrixWorld.decompose($i,e,Mh),e}getWorldScale(e){return this.updateWorldMatrix(!0,!1),this.matrixWorld.decompose($i,yh,e),e}getWorldDirection(e){this.updateWorldMatrix(!0,!1);let t=this.matrixWorld.elements;return e.set(t[8],t[9],t[10]).normalize()}raycast(){}traverse(e){e(this);let t=this.children;for(let n=0,s=t.length;n<s;n++)t[n].traverse(e)}traverseVisible(e){if(this.visible===!1)return;e(this);let t=this.children;for(let n=0,s=t.length;n<s;n++)t[n].traverseVisible(e)}traverseAncestors(e){let t=this.parent;t!==null&&(e(t),t.traverseAncestors(e))}updateMatrix(){this.matrix.compose(this.position,this.quaternion,this.scale);let e=this.pivot;if(e!==null){let t=e.x,n=e.y,s=e.z,r=this.matrix.elements;r[12]+=t-r[0]*t-r[4]*n-r[8]*s,r[13]+=n-r[1]*t-r[5]*n-r[9]*s,r[14]+=s-r[2]*t-r[6]*n-r[10]*s}this.matrixWorldNeedsUpdate=!0}updateMatrixWorld(e){this.matrixAutoUpdate&&this.updateMatrix(),(this.matrixWorldNeedsUpdate||e)&&(this.matrixWorldAutoUpdate===!0&&(this.parent===null?this.matrixWorld.copy(this.matrix):this.matrixWorld.multiplyMatrices(this.parent.matrixWorld,this.matrix)),this.matrixWorldNeedsUpdate=!1,e=!0);let t=this.children;for(let n=0,s=t.length;n<s;n++)t[n].updateMatrixWorld(e)}updateWorldMatrix(e,t,n=!1){let s=this.parent;if(e===!0&&s!==null&&s.updateWorldMatrix(!0,!1),this.matrixAutoUpdate&&this.updateMatrix(),(this.matrixWorldNeedsUpdate||n)&&(this.matrixWorldAutoUpdate===!0&&(this.parent===null?this.matrixWorld.copy(this.matrix):this.matrixWorld.multiplyMatrices(this.parent.matrixWorld,this.matrix)),this.matrixWorldNeedsUpdate=!1,n=!0),t===!0){let r=this.children;for(let a=0,o=r.length;a<o;a++)r[a].updateWorldMatrix(!1,!0,n)}}toJSON(e){let t=e===void 0||typeof e=="string",n={};t&&(e={geometries:{},materials:{},textures:{},images:{},shapes:{},skeletons:{},animations:{},nodes:{}},n.metadata={version:4.7,type:"Object",generator:"Object3D.toJSON"});let s={};s.uuid=this.uuid,s.type=this.type,this.name!==""&&(s.name=this.name),this.castShadow===!0&&(s.castShadow=!0),this.receiveShadow===!0&&(s.receiveShadow=!0),this.visible===!1&&(s.visible=!1),this.frustumCulled===!1&&(s.frustumCulled=!1),this.renderOrder!==0&&(s.renderOrder=this.renderOrder),this.static!==!1&&(s.static=this.static),Object.keys(this.userData).length>0&&(s.userData=this.userData),s.layers=this.layers.mask,s.matrix=this.matrix.toArray(),s.up=this.up.toArray(),this.pivot!==null&&(s.pivot=this.pivot.toArray()),this.matrixAutoUpdate===!1&&(s.matrixAutoUpdate=!1),this.morphTargetDictionary!==void 0&&(s.morphTargetDictionary=Object.assign({},this.morphTargetDictionary)),this.morphTargetInfluences!==void 0&&(s.morphTargetInfluences=this.morphTargetInfluences.slice()),this.isInstancedMesh&&(s.type="InstancedMesh",s.count=this.count,s.instanceMatrix=this.instanceMatrix.toJSON(),this.instanceColor!==null&&(s.instanceColor=this.instanceColor.toJSON())),this.isBatchedMesh&&(s.type="BatchedMesh",s.perObjectFrustumCulled=this.perObjectFrustumCulled,s.sortObjects=this.sortObjects,s.drawRanges=this._drawRanges,s.reservedRanges=this._reservedRanges,s.geometryInfo=this._geometryInfo.map(o=>({...o,boundingBox:o.boundingBox?o.boundingBox.toJSON():void 0,boundingSphere:o.boundingSphere?o.boundingSphere.toJSON():void 0})),s.instanceInfo=this._instanceInfo.map(o=>({...o})),s.availableInstanceIds=this._availableInstanceIds.slice(),s.availableGeometryIds=this._availableGeometryIds.slice(),s.nextIndexStart=this._nextIndexStart,s.nextVertexStart=this._nextVertexStart,s.geometryCount=this._geometryCount,s.maxInstanceCount=this._maxInstanceCount,s.maxVertexCount=this._maxVertexCount,s.maxIndexCount=this._maxIndexCount,s.geometryInitialized=this._geometryInitialized,s.matricesTexture=this._matricesTexture.toJSON(e),s.indirectTexture=this._indirectTexture.toJSON(e),this._colorsTexture!==null&&(s.colorsTexture=this._colorsTexture.toJSON(e)),this.boundingSphere!==null&&(s.boundingSphere=this.boundingSphere.toJSON()),this.boundingBox!==null&&(s.boundingBox=this.boundingBox.toJSON()));function r(o,A){return o[A.uuid]===void 0&&(o[A.uuid]=A.toJSON(e)),A.uuid}if(this.isScene)this.background&&(this.background.isColor?s.background=this.background.toJSON():this.background.isTexture&&(s.background=this.background.toJSON(e).uuid)),this.environment&&this.environment.isTexture&&this.environment.isRenderTargetTexture!==!0&&(s.environment=this.environment.toJSON(e).uuid);else if(this.isMesh||this.isLine||this.isPoints){s.geometry=r(e.geometries,this.geometry);let o=this.geometry.parameters;if(o!==void 0&&o.shapes!==void 0){let A=o.shapes;if(Array.isArray(A))for(let c=0,h=A.length;c<h;c++){let d=A[c];r(e.shapes,d)}else r(e.shapes,A)}}if(this.isSkinnedMesh&&(s.bindMode=this.bindMode,s.bindMatrix=this.bindMatrix.toArray(),this.skeleton!==void 0&&(r(e.skeletons,this.skeleton),s.skeleton=this.skeleton.uuid)),this.material!==void 0)if(Array.isArray(this.material)){let o=[];for(let A=0,c=this.material.length;A<c;A++)o.push(r(e.materials,this.material[A]));s.material=o}else s.material=r(e.materials,this.material);if(this.children.length>0){s.children=[];for(let o=0;o<this.children.length;o++)s.children.push(this.children[o].toJSON(e).object)}if(this.animations.length>0){s.animations=[];for(let o=0;o<this.animations.length;o++){let A=this.animations[o];s.animations.push(r(e.animations,A))}}if(t){let o=a(e.geometries),A=a(e.materials),c=a(e.textures),h=a(e.images),d=a(e.shapes),l=a(e.skeletons),f=a(e.animations),v=a(e.nodes);o.length>0&&(n.geometries=o),A.length>0&&(n.materials=A),c.length>0&&(n.textures=c),h.length>0&&(n.images=h),d.length>0&&(n.shapes=d),l.length>0&&(n.skeletons=l),f.length>0&&(n.animations=f),v.length>0&&(n.nodes=v)}return n.object=s,n;function a(o){let A=[];for(let c in o){let h=o[c];delete h.metadata,A.push(h)}return A}}clone(e){return new this.constructor().copy(this,e)}copy(e,t=!0){if(this.name=e.name,this.up.copy(e.up),this.position.copy(e.position),this.rotation.order=e.rotation.order,this.quaternion.copy(e.quaternion),this.scale.copy(e.scale),this.pivot=e.pivot!==null?e.pivot.clone():null,this.matrix.copy(e.matrix),this.matrixWorld.copy(e.matrixWorld),this.matrixAutoUpdate=e.matrixAutoUpdate,this.matrixWorldAutoUpdate=e.matrixWorldAutoUpdate,this.matrixWorldNeedsUpdate=e.matrixWorldNeedsUpdate,this.layers.mask=e.layers.mask,this.visible=e.visible,this.castShadow=e.castShadow,this.receiveShadow=e.receiveShadow,this.frustumCulled=e.frustumCulled,this.renderOrder=e.renderOrder,this.static=e.static,this.animations=e.animations.slice(),this.userData=JSON.parse(JSON.stringify(e.userData)),t===!0)for(let n=0;n<e.children.length;n++){let s=e.children[n];this.add(s.clone())}return this}};kt.DEFAULT_UP=new U(0,1,0);kt.DEFAULT_MATRIX_AUTO_UPDATE=!0;kt.DEFAULT_MATRIX_WORLD_AUTO_UPDATE=!0;var Lt=class extends kt{constructor(){super(),this.isGroup=!0,this.type="Group"}},_h={type:"move"},Hi=class{constructor(){this._targetRay=null,this._grip=null,this._hand=null}getHandSpace(){return this._hand===null&&(this._hand=new Lt,this._hand.matrixAutoUpdate=!1,this._hand.visible=!1,this._hand.joints={},this._hand.inputState={pinching:!1}),this._hand}getTargetRaySpace(){return this._targetRay===null&&(this._targetRay=new Lt,this._targetRay.matrixAutoUpdate=!1,this._targetRay.visible=!1,this._targetRay.hasLinearVelocity=!1,this._targetRay.linearVelocity=new U,this._targetRay.hasAngularVelocity=!1,this._targetRay.angularVelocity=new U),this._targetRay}getGripSpace(){return this._grip===null&&(this._grip=new Lt,this._grip.matrixAutoUpdate=!1,this._grip.visible=!1,this._grip.hasLinearVelocity=!1,this._grip.linearVelocity=new U,this._grip.hasAngularVelocity=!1,this._grip.angularVelocity=new U,this._grip.eventsEnabled=!1),this._grip}dispatchEvent(e){return this._targetRay!==null&&this._targetRay.dispatchEvent(e),this._grip!==null&&this._grip.dispatchEvent(e),this._hand!==null&&this._hand.dispatchEvent(e),this}connect(e){if(e&&e.hand){let t=this._hand;if(t)for(let n of e.hand.values())this._getHandJoint(t,n)}return this.dispatchEvent({type:"connected",data:e}),this}disconnect(e){return this.dispatchEvent({type:"disconnected",data:e}),this._targetRay!==null&&(this._targetRay.visible=!1),this._grip!==null&&(this._grip.visible=!1),this._hand!==null&&(this._hand.visible=!1),this}update(e,t,n){let s=null,r=null,a=null,o=this._targetRay,A=this._grip,c=this._hand;if(e&&t.session.visibilityState!=="visible-blurred"){if(c&&e.hand){a=!0;for(let w of e.hand.values()){let m=t.getJointPose(w,n),u=this._getHandJoint(c,w);m!==null&&(u.matrix.fromArray(m.transform.matrix),u.matrix.decompose(u.position,u.rotation,u.scale),u.matrixWorldNeedsUpdate=!0,u.jointRadius=m.radius),u.visible=m!==null}let h=c.joints["index-finger-tip"],d=c.joints["thumb-tip"],l=h.position.distanceTo(d.position),f=.02,v=.005;c.inputState.pinching&&l>f+v?(c.inputState.pinching=!1,this.dispatchEvent({type:"pinchend",handedness:e.handedness,target:this})):!c.inputState.pinching&&l<=f-v&&(c.inputState.pinching=!0,this.dispatchEvent({type:"pinchstart",handedness:e.handedness,target:this}))}else A!==null&&e.gripSpace&&(r=t.getPose(e.gripSpace,n),r!==null&&(A.matrix.fromArray(r.transform.matrix),A.matrix.decompose(A.position,A.rotation,A.scale),A.matrixWorldNeedsUpdate=!0,r.linearVelocity?(A.hasLinearVelocity=!0,A.linearVelocity.copy(r.linearVelocity)):A.hasLinearVelocity=!1,r.angularVelocity?(A.hasAngularVelocity=!0,A.angularVelocity.copy(r.angularVelocity)):A.hasAngularVelocity=!1,A.eventsEnabled&&A.dispatchEvent({type:"gripUpdated",data:e,target:this})));o!==null&&(s=t.getPose(e.targetRaySpace,n),s===null&&r!==null&&(s=r),s!==null&&(o.matrix.fromArray(s.transform.matrix),o.matrix.decompose(o.position,o.rotation,o.scale),o.matrixWorldNeedsUpdate=!0,s.linearVelocity?(o.hasLinearVelocity=!0,o.linearVelocity.copy(s.linearVelocity)):o.hasLinearVelocity=!1,s.angularVelocity?(o.hasAngularVelocity=!0,o.angularVelocity.copy(s.angularVelocity)):o.hasAngularVelocity=!1,this.dispatchEvent(_h)))}return o!==null&&(o.visible=s!==null),A!==null&&(A.visible=r!==null),c!==null&&(c.visible=a!==null),this}_getHandJoint(e,t){if(e.joints[t.jointName]===void 0){let n=new Lt;n.matrixAutoUpdate=!1,n.visible=!1,e.joints[t.jointName]=n,e.add(n)}return e.joints[t.jointName]}},Jc={aliceblue:15792383,antiquewhite:16444375,aqua:65535,aquamarine:8388564,azure:15794175,beige:16119260,bisque:16770244,black:0,blanchedalmond:16772045,blue:255,blueviolet:9055202,brown:10824234,burlywood:14596231,cadetblue:6266528,chartreuse:8388352,chocolate:13789470,coral:16744272,cornflowerblue:6591981,cornsilk:16775388,crimson:14423100,cyan:65535,darkblue:139,darkcyan:35723,darkgoldenrod:12092939,darkgray:11119017,darkgreen:25600,darkgrey:11119017,darkkhaki:12433259,darkmagenta:9109643,darkolivegreen:5597999,darkorange:16747520,darkorchid:10040012,darkred:9109504,darksalmon:15308410,darkseagreen:9419919,darkslateblue:4734347,darkslategray:3100495,darkslategrey:3100495,darkturquoise:52945,darkviolet:9699539,deeppink:16716947,deepskyblue:49151,dimgray:6908265,dimgrey:6908265,dodgerblue:2003199,firebrick:11674146,floralwhite:16775920,forestgreen:2263842,fuchsia:16711935,gainsboro:14474460,ghostwhite:16316671,gold:16766720,goldenrod:14329120,gray:8421504,green:32768,greenyellow:11403055,grey:8421504,honeydew:15794160,hotpink:16738740,indianred:13458524,indigo:4915330,ivory:16777200,khaki:15787660,lavender:15132410,lavenderblush:16773365,lawngreen:8190976,lemonchiffon:16775885,lightblue:11393254,lightcoral:15761536,lightcyan:14745599,lightgoldenrodyellow:16448210,lightgray:13882323,lightgreen:9498256,lightgrey:13882323,lightpink:16758465,lightsalmon:16752762,lightseagreen:2142890,lightskyblue:8900346,lightslategray:7833753,lightslategrey:7833753,lightsteelblue:11584734,lightyellow:16777184,lime:65280,limegreen:3329330,linen:16445670,magenta:16711935,maroon:8388608,mediumaquamarine:6737322,mediumblue:205,mediumorchid:12211667,mediumpurple:9662683,mediumseagreen:3978097,mediumslateblue:8087790,mediumspringgreen:64154,mediumturquoise:4772300,mediumvioletred:13047173,midnightblue:1644912,mintcream:16121850,mistyrose:16770273,moccasin:16770229,navajowhite:16768685,navy:128,oldlace:16643558,olive:8421376,olivedrab:7048739,orange:16753920,orangered:16729344,orchid:14315734,palegoldenrod:15657130,palegreen:10025880,paleturquoise:11529966,palevioletred:14381203,papayawhip:16773077,peachpuff:16767673,peru:13468991,pink:16761035,plum:14524637,powderblue:11591910,purple:8388736,rebeccapurple:6697881,red:16711680,rosybrown:12357519,royalblue:4286945,saddlebrown:9127187,salmon:16416882,sandybrown:16032864,seagreen:3050327,seashell:16774638,sienna:10506797,silver:12632256,skyblue:8900331,slateblue:6970061,slategray:7372944,slategrey:7372944,snow:16775930,springgreen:65407,steelblue:4620980,tan:13808780,teal:32896,thistle:14204888,tomato:16737095,turquoise:4251856,violet:15631086,wheat:16113331,white:16777215,whitesmoke:16119285,yellow:16776960,yellowgreen:10145074},Nn={h:0,s:0,l:0},er={h:0,s:0,l:0};function co(i,e,t){return t<0&&(t+=1),t>1&&(t-=1),t<1/6?i+(e-i)*6*t:t<1/2?e:t<2/3?i+(e-i)*6*(2/3-t):i}var Le=class{constructor(e,t,n){return this.isColor=!0,this.r=1,this.g=1,this.b=1,this.set(e,t,n)}set(e,t,n){if(t===void 0&&n===void 0){let s=e;s&&s.isColor?this.copy(s):typeof s=="number"?this.setHex(s):typeof s=="string"&&this.setStyle(s)}else this.setRGB(e,t,n);return this}setScalar(e){return this.r=e,this.g=e,this.b=e,this}setHex(e,t=Dt){return e=Math.floor(e),this.r=(e>>16&255)/255,this.g=(e>>8&255)/255,this.b=(e&255)/255,Oe.colorSpaceToWorking(this,t),this}setRGB(e,t,n,s=Oe.workingColorSpace){return this.r=e,this.g=t,this.b=n,Oe.colorSpaceToWorking(this,s),this}setHSL(e,t,n,s=Oe.workingColorSpace){if(e=eA(e,1),t=He(t,0,1),n=He(n,0,1),t===0)this.r=this.g=this.b=n;else{let r=n<=.5?n*(1+t):n+t-n*t,a=2*n-r;this.r=co(a,r,e+1/3),this.g=co(a,r,e),this.b=co(a,r,e-1/3)}return Oe.colorSpaceToWorking(this,s),this}setStyle(e,t=Dt){function n(r){r!==void 0&&parseFloat(r)<1&&Te("Color: Alpha component of "+e+" will be ignored.")}let s;if(s=/^(\w+)\(([^\)]*)\)/.exec(e)){let r,a=s[1],o=s[2];switch(a){case"rgb":case"rgba":if(r=/^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))return n(r[4]),this.setRGB(Math.min(255,parseInt(r[1],10))/255,Math.min(255,parseInt(r[2],10))/255,Math.min(255,parseInt(r[3],10))/255,t);if(r=/^\s*(\d+)\%\s*,\s*(\d+)\%\s*,\s*(\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))return n(r[4]),this.setRGB(Math.min(100,parseInt(r[1],10))/100,Math.min(100,parseInt(r[2],10))/100,Math.min(100,parseInt(r[3],10))/100,t);break;case"hsl":case"hsla":if(r=/^\s*(\d*\.?\d+)\s*,\s*(\d*\.?\d+)\%\s*,\s*(\d*\.?\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))return n(r[4]),this.setHSL(parseFloat(r[1])/360,parseFloat(r[2])/100,parseFloat(r[3])/100,t);break;default:Te("Color: Unknown color model "+e)}}else if(s=/^\#([A-Fa-f\d]+)$/.exec(e)){let r=s[1],a=r.length;if(a===3)return this.setRGB(parseInt(r.charAt(0),16)/15,parseInt(r.charAt(1),16)/15,parseInt(r.charAt(2),16)/15,t);if(a===6)return this.setHex(parseInt(r,16),t);Te("Color: Invalid hex color "+e)}else if(e&&e.length>0)return this.setColorName(e,t);return this}setColorName(e,t=Dt){let n=Jc[e.toLowerCase()];return n!==void 0?this.setHex(n,t):Te("Color: Unknown color "+e),this}clone(){return new this.constructor(this.r,this.g,this.b)}copy(e){return this.r=e.r,this.g=e.g,this.b=e.b,this}copySRGBToLinear(e){return this.r=En(e.r),this.g=En(e.g),this.b=En(e.b),this}copyLinearToSRGB(e){return this.r=zi(e.r),this.g=zi(e.g),this.b=zi(e.b),this}convertSRGBToLinear(){return this.copySRGBToLinear(this),this}convertLinearToSRGB(){return this.copyLinearToSRGB(this),this}getHex(e=Dt){return Oe.workingToColorSpace(It.copy(this),e),Math.round(He(It.r*255,0,255))*65536+Math.round(He(It.g*255,0,255))*256+Math.round(He(It.b*255,0,255))}getHexString(e=Dt){return("000000"+this.getHex(e).toString(16)).slice(-6)}getHSL(e,t=Oe.workingColorSpace){Oe.workingToColorSpace(It.copy(this),t);let n=It.r,s=It.g,r=It.b,a=Math.max(n,s,r),o=Math.min(n,s,r),A,c,h=(o+a)/2;if(o===a)A=0,c=0;else{let d=a-o;switch(c=h<=.5?d/(a+o):d/(2-a-o),a){case n:A=(s-r)/d+(s<r?6:0);break;case s:A=(r-n)/d+2;break;case r:A=(n-s)/d+4;break}A/=6}return e.h=A,e.s=c,e.l=h,e}getRGB(e,t=Oe.workingColorSpace){return Oe.workingToColorSpace(It.copy(this),t),e.r=It.r,e.g=It.g,e.b=It.b,e}getStyle(e=Dt){Oe.workingToColorSpace(It.copy(this),e);let t=It.r,n=It.g,s=It.b;return e!==Dt?`color(${e} ${t.toFixed(3)} ${n.toFixed(3)} ${s.toFixed(3)})`:`rgb(${Math.round(t*255)},${Math.round(n*255)},${Math.round(s*255)})`}offsetHSL(e,t,n){return this.getHSL(Nn),this.setHSL(Nn.h+e,Nn.s+t,Nn.l+n)}add(e){return this.r+=e.r,this.g+=e.g,this.b+=e.b,this}addColors(e,t){return this.r=e.r+t.r,this.g=e.g+t.g,this.b=e.b+t.b,this}addScalar(e){return this.r+=e,this.g+=e,this.b+=e,this}sub(e){return this.r=Math.max(0,this.r-e.r),this.g=Math.max(0,this.g-e.g),this.b=Math.max(0,this.b-e.b),this}multiply(e){return this.r*=e.r,this.g*=e.g,this.b*=e.b,this}multiplyScalar(e){return this.r*=e,this.g*=e,this.b*=e,this}lerp(e,t){return this.r+=(e.r-this.r)*t,this.g+=(e.g-this.g)*t,this.b+=(e.b-this.b)*t,this}lerpColors(e,t,n){return this.r=e.r+(t.r-e.r)*n,this.g=e.g+(t.g-e.g)*n,this.b=e.b+(t.b-e.b)*n,this}lerpHSL(e,t){this.getHSL(Nn),e.getHSL(er);let n=as(Nn.h,er.h,t),s=as(Nn.s,er.s,t),r=as(Nn.l,er.l,t);return this.setHSL(n,s,r),this}setFromVector3(e){return this.r=e.x,this.g=e.y,this.b=e.z,this}applyMatrix3(e){let t=this.r,n=this.g,s=this.b,r=e.elements;return this.r=r[0]*t+r[3]*n+r[6]*s,this.g=r[1]*t+r[4]*n+r[7]*s,this.b=r[2]*t+r[5]*n+r[8]*s,this}equals(e){return e.r===this.r&&e.g===this.g&&e.b===this.b}fromArray(e,t=0){return this.r=e[t],this.g=e[t+1],this.b=e[t+2],this}toArray(e=[],t=0){return e[t]=this.r,e[t+1]=this.g,e[t+2]=this.b,e}fromBufferAttribute(e,t){return this.r=e.getX(t),this.g=e.getY(t),this.b=e.getZ(t),this}toJSON(){return this.getHex()}*[Symbol.iterator](){yield this.r,yield this.g,yield this.b}},It=new Le;Le.NAMES=Jc;var fi=class extends kt{constructor(){super(),this.isScene=!0,this.type="Scene",this.background=null,this.environment=null,this.fog=null,this.backgroundBlurriness=0,this.backgroundIntensity=1,this.backgroundRotation=new vn,this.environmentIntensity=1,this.environmentRotation=new vn,this.overrideMaterial=null,typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe",{detail:this}))}copy(e,t){return super.copy(e,t),e.background!==null&&(this.background=e.background.clone()),e.environment!==null&&(this.environment=e.environment.clone()),e.fog!==null&&(this.fog=e.fog.clone()),this.backgroundBlurriness=e.backgroundBlurriness,this.backgroundIntensity=e.backgroundIntensity,this.backgroundRotation.copy(e.backgroundRotation),this.environmentIntensity=e.environmentIntensity,this.environmentRotation.copy(e.environmentRotation),e.overrideMaterial!==null&&(this.overrideMaterial=e.overrideMaterial.clone()),this.matrixAutoUpdate=e.matrixAutoUpdate,this}toJSON(e){let t=super.toJSON(e);return this.fog!==null&&(t.object.fog=this.fog.toJSON()),this.backgroundBlurriness>0&&(t.object.backgroundBlurriness=this.backgroundBlurriness),this.backgroundIntensity!==1&&(t.object.backgroundIntensity=this.backgroundIntensity),t.object.backgroundRotation=this.backgroundRotation.toArray(),this.environmentIntensity!==1&&(t.object.environmentIntensity=this.environmentIntensity),t.object.environmentRotation=this.environmentRotation.toArray(),t}},an=new U,yn=new U,lo=new U,bn=new U,Si=new U,Ei=new U,tc=new U,ho=new U,uo=new U,fo=new U,po=new ot,mo=new ot,go=new ot,Gn=class i{constructor(e=new U,t=new U,n=new U){this.a=e,this.b=t,this.c=n}static getNormal(e,t,n,s){s.subVectors(n,t),an.subVectors(e,t),s.cross(an);let r=s.lengthSq();return r>0?s.multiplyScalar(1/Math.sqrt(r)):s.set(0,0,0)}static getBarycoord(e,t,n,s,r){an.subVectors(s,t),yn.subVectors(n,t),lo.subVectors(e,t);let a=an.dot(an),o=an.dot(yn),A=an.dot(lo),c=yn.dot(yn),h=yn.dot(lo),d=a*c-o*o;if(d===0)return r.set(0,0,0),null;let l=1/d,f=(c*A-o*h)*l,v=(a*h-o*A)*l;return r.set(1-f-v,v,f)}static containsPoint(e,t,n,s){return this.getBarycoord(e,t,n,s,bn)===null?!1:bn.x>=0&&bn.y>=0&&bn.x+bn.y<=1}static getInterpolation(e,t,n,s,r,a,o,A){return this.getBarycoord(e,t,n,s,bn)===null?(A.x=0,A.y=0,"z"in A&&(A.z=0),"w"in A&&(A.w=0),null):(A.setScalar(0),A.addScaledVector(r,bn.x),A.addScaledVector(a,bn.y),A.addScaledVector(o,bn.z),A)}static getInterpolatedAttribute(e,t,n,s,r,a){return po.setScalar(0),mo.setScalar(0),go.setScalar(0),po.fromBufferAttribute(e,t),mo.fromBufferAttribute(e,n),go.fromBufferAttribute(e,s),a.setScalar(0),a.addScaledVector(po,r.x),a.addScaledVector(mo,r.y),a.addScaledVector(go,r.z),a}static isFrontFacing(e,t,n,s){return an.subVectors(n,t),yn.subVectors(e,t),an.cross(yn).dot(s)<0}set(e,t,n){return this.a.copy(e),this.b.copy(t),this.c.copy(n),this}setFromPointsAndIndices(e,t,n,s){return this.a.copy(e[t]),this.b.copy(e[n]),this.c.copy(e[s]),this}setFromAttributeAndIndices(e,t,n,s){return this.a.fromBufferAttribute(e,t),this.b.fromBufferAttribute(e,n),this.c.fromBufferAttribute(e,s),this}clone(){return new this.constructor().copy(this)}copy(e){return this.a.copy(e.a),this.b.copy(e.b),this.c.copy(e.c),this}getArea(){return an.subVectors(this.c,this.b),yn.subVectors(this.a,this.b),an.cross(yn).length()*.5}getMidpoint(e){return e.addVectors(this.a,this.b).add(this.c).multiplyScalar(1/3)}getNormal(e){return i.getNormal(this.a,this.b,this.c,e)}getPlane(e){return e.setFromCoplanarPoints(this.a,this.b,this.c)}getBarycoord(e,t){return i.getBarycoord(e,this.a,this.b,this.c,t)}getInterpolation(e,t,n,s,r){return i.getInterpolation(e,this.a,this.b,this.c,t,n,s,r)}containsPoint(e){return i.containsPoint(e,this.a,this.b,this.c)}isFrontFacing(e){return i.isFrontFacing(this.a,this.b,this.c,e)}intersectsBox(e){return e.intersectsTriangle(this)}closestPointToPoint(e,t){let n=this.a,s=this.b,r=this.c,a,o;Si.subVectors(s,n),Ei.subVectors(r,n),ho.subVectors(e,n);let A=Si.dot(ho),c=Ei.dot(ho);if(A<=0&&c<=0)return t.copy(n);uo.subVectors(e,s);let h=Si.dot(uo),d=Ei.dot(uo);if(h>=0&&d<=h)return t.copy(s);let l=A*d-h*c;if(l<=0&&A>=0&&h<=0)return a=A/(A-h),t.copy(n).addScaledVector(Si,a);fo.subVectors(e,r);let f=Si.dot(fo),v=Ei.dot(fo);if(v>=0&&f<=v)return t.copy(r);let w=f*c-A*v;if(w<=0&&c>=0&&v<=0)return o=c/(c-v),t.copy(n).addScaledVector(Ei,o);let m=h*v-f*d;if(m<=0&&d-h>=0&&f-v>=0)return tc.subVectors(r,s),o=(d-h)/(d-h+(f-v)),t.copy(s).addScaledVector(tc,o);let u=1/(m+w+l);return a=w*u,o=l*u,t.copy(n).addScaledVector(Si,a).addScaledVector(Ei,o)}equals(e){return e.a.equals(this.a)&&e.b.equals(this.b)&&e.c.equals(this.c)}},Pn=class{constructor(e=new U(1/0,1/0,1/0),t=new U(-1/0,-1/0,-1/0)){this.isBox3=!0,this.min=e,this.max=t}set(e,t){return this.min.copy(e),this.max.copy(t),this}setFromArray(e){this.makeEmpty();for(let t=0,n=e.length;t<n;t+=3)this.expandByPoint(on.fromArray(e,t));return this}setFromBufferAttribute(e){this.makeEmpty();for(let t=0,n=e.count;t<n;t++)this.expandByPoint(on.fromBufferAttribute(e,t));return this}setFromPoints(e){this.makeEmpty();for(let t=0,n=e.length;t<n;t++)this.expandByPoint(e[t]);return this}setFromCenterAndSize(e,t){let n=on.copy(t).multiplyScalar(.5);return this.min.copy(e).sub(n),this.max.copy(e).add(n),this}setFromObject(e,t=!1){return this.makeEmpty(),this.expandByObject(e,t)}clone(){return new this.constructor().copy(this)}copy(e){return this.min.copy(e.min),this.max.copy(e.max),this}makeEmpty(){return this.min.x=this.min.y=this.min.z=1/0,this.max.x=this.max.y=this.max.z=-1/0,this}isEmpty(){return this.max.x<this.min.x||this.max.y<this.min.y||this.max.z<this.min.z}getCenter(e){return this.isEmpty()?e.set(0,0,0):e.addVectors(this.min,this.max).multiplyScalar(.5)}getSize(e){return this.isEmpty()?e.set(0,0,0):e.subVectors(this.max,this.min)}expandByPoint(e){return this.min.min(e),this.max.max(e),this}expandByVector(e){return this.min.sub(e),this.max.add(e),this}expandByScalar(e){return this.min.addScalar(-e),this.max.addScalar(e),this}expandByObject(e,t=!1){e.updateWorldMatrix(!1,!1);let n=e.geometry;if(n!==void 0){let r=n.getAttribute("position");if(t===!0&&r!==void 0&&e.isInstancedMesh!==!0)for(let a=0,o=r.count;a<o;a++)e.isMesh===!0?e.getVertexPosition(a,on):on.fromBufferAttribute(r,a),on.applyMatrix4(e.matrixWorld),this.expandByPoint(on);else e.boundingBox!==void 0?(e.boundingBox===null&&e.computeBoundingBox(),tr.copy(e.boundingBox)):(n.boundingBox===null&&n.computeBoundingBox(),tr.copy(n.boundingBox)),tr.applyMatrix4(e.matrixWorld),this.union(tr)}let s=e.children;for(let r=0,a=s.length;r<a;r++)this.expandByObject(s[r],t);return this}containsPoint(e){return e.x>=this.min.x&&e.x<=this.max.x&&e.y>=this.min.y&&e.y<=this.max.y&&e.z>=this.min.z&&e.z<=this.max.z}containsBox(e){return this.min.x<=e.min.x&&e.max.x<=this.max.x&&this.min.y<=e.min.y&&e.max.y<=this.max.y&&this.min.z<=e.min.z&&e.max.z<=this.max.z}getParameter(e,t){return t.set((e.x-this.min.x)/(this.max.x-this.min.x),(e.y-this.min.y)/(this.max.y-this.min.y),(e.z-this.min.z)/(this.max.z-this.min.z))}intersectsBox(e){return e.max.x>=this.min.x&&e.min.x<=this.max.x&&e.max.y>=this.min.y&&e.min.y<=this.max.y&&e.max.z>=this.min.z&&e.min.z<=this.max.z}intersectsSphere(e){return this.clampPoint(e.center,on),on.distanceToSquared(e.center)<=e.radius*e.radius}intersectsPlane(e){let t,n;return e.normal.x>0?(t=e.normal.x*this.min.x,n=e.normal.x*this.max.x):(t=e.normal.x*this.max.x,n=e.normal.x*this.min.x),e.normal.y>0?(t+=e.normal.y*this.min.y,n+=e.normal.y*this.max.y):(t+=e.normal.y*this.max.y,n+=e.normal.y*this.min.y),e.normal.z>0?(t+=e.normal.z*this.min.z,n+=e.normal.z*this.max.z):(t+=e.normal.z*this.max.z,n+=e.normal.z*this.min.z),t<=-e.constant&&n>=-e.constant}intersectsTriangle(e){if(this.isEmpty())return!1;this.getCenter(es),nr.subVectors(this.max,es),Bi.subVectors(e.a,es),Ii.subVectors(e.b,es),Di.subVectors(e.c,es),kn.subVectors(Ii,Bi),Qn.subVectors(Di,Ii),ri.subVectors(Bi,Di);let t=[0,-kn.z,kn.y,0,-Qn.z,Qn.y,0,-ri.z,ri.y,kn.z,0,-kn.x,Qn.z,0,-Qn.x,ri.z,0,-ri.x,-kn.y,kn.x,0,-Qn.y,Qn.x,0,-ri.y,ri.x,0];return!vo(t,Bi,Ii,Di,nr)||(t=[1,0,0,0,1,0,0,0,1],!vo(t,Bi,Ii,Di,nr))?!1:(ir.crossVectors(kn,Qn),t=[ir.x,ir.y,ir.z],vo(t,Bi,Ii,Di,nr))}clampPoint(e,t){return t.copy(e).clamp(this.min,this.max)}distanceToPoint(e){return this.clampPoint(e,on).distanceTo(e)}getBoundingSphere(e){return this.isEmpty()?e.makeEmpty():(this.getCenter(e.center),e.radius=this.getSize(on).length()*.5),e}intersect(e){return this.min.max(e.min),this.max.min(e.max),this.isEmpty()&&this.makeEmpty(),this}union(e){return this.min.min(e.min),this.max.max(e.max),this}applyMatrix4(e){return this.isEmpty()?this:(_n[0].set(this.min.x,this.min.y,this.min.z).applyMatrix4(e),_n[1].set(this.min.x,this.min.y,this.max.z).applyMatrix4(e),_n[2].set(this.min.x,this.max.y,this.min.z).applyMatrix4(e),_n[3].set(this.min.x,this.max.y,this.max.z).applyMatrix4(e),_n[4].set(this.max.x,this.min.y,this.min.z).applyMatrix4(e),_n[5].set(this.max.x,this.min.y,this.max.z).applyMatrix4(e),_n[6].set(this.max.x,this.max.y,this.min.z).applyMatrix4(e),_n[7].set(this.max.x,this.max.y,this.max.z).applyMatrix4(e),this.setFromPoints(_n),this)}translate(e){return this.min.add(e),this.max.add(e),this}equals(e){return e.min.equals(this.min)&&e.max.equals(this.max)}toJSON(){return{min:this.min.toArray(),max:this.max.toArray()}}fromJSON(e){return this.min.fromArray(e.min),this.max.fromArray(e.max),this}},_n=[new U,new U,new U,new U,new U,new U,new U,new U],on=new U,tr=new Pn,Bi=new U,Ii=new U,Di=new U,kn=new U,Qn=new U,ri=new U,es=new U,nr=new U,ir=new U,ai=new U;function vo(i,e,t,n,s){for(let r=0,a=i.length-3;r<=a;r+=3){ai.fromArray(i,r);let o=s.x*Math.abs(ai.x)+s.y*Math.abs(ai.y)+s.z*Math.abs(ai.z),A=e.dot(ai),c=t.dot(ai),h=n.dot(ai);if(Math.max(-Math.max(A,c,h),Math.min(A,c,h))>o)return!1}return!0}var Pt=new U,sr=new Ge,Th=0,Tt=class extends gn{constructor(e,t,n=!1){if(super(),Array.isArray(e))throw new TypeError("THREE.BufferAttribute: array should be a Typed Array.");this.isBufferAttribute=!0,Object.defineProperty(this,"id",{value:Th++}),this.name="",this.array=e,this.itemSize=t,this.count=e!==void 0?e.length/t:0,this.normalized=n,this.usage=Ir,this.updateRanges=[],this.gpuType=tn,this.version=0}onUploadCallback(){}set needsUpdate(e){e===!0&&this.version++}setUsage(e){return this.usage=e,this}addUpdateRange(e,t){this.updateRanges.push({start:e,count:t})}clearUpdateRanges(){this.updateRanges.length=0}copy(e){return this.name=e.name,this.array=new e.array.constructor(e.array),this.itemSize=e.itemSize,this.count=e.count,this.normalized=e.normalized,this.usage=e.usage,this.gpuType=e.gpuType,this}copyAt(e,t,n){e*=this.itemSize,n*=t.itemSize;for(let s=0,r=this.itemSize;s<r;s++)this.array[e+s]=t.array[n+s];return this}copyArray(e){return this.array.set(e),this}applyMatrix3(e){if(this.itemSize===2)for(let t=0,n=this.count;t<n;t++)sr.fromBufferAttribute(this,t),sr.applyMatrix3(e),this.setXY(t,sr.x,sr.y);else if(this.itemSize===3)for(let t=0,n=this.count;t<n;t++)Pt.fromBufferAttribute(this,t),Pt.applyMatrix3(e),this.setXYZ(t,Pt.x,Pt.y,Pt.z);return this}applyMatrix4(e){for(let t=0,n=this.count;t<n;t++)Pt.fromBufferAttribute(this,t),Pt.applyMatrix4(e),this.setXYZ(t,Pt.x,Pt.y,Pt.z);return this}applyNormalMatrix(e){for(let t=0,n=this.count;t<n;t++)Pt.fromBufferAttribute(this,t),Pt.applyNormalMatrix(e),this.setXYZ(t,Pt.x,Pt.y,Pt.z);return this}transformDirection(e){for(let t=0,n=this.count;t<n;t++)Pt.fromBufferAttribute(this,t),Pt.transformDirection(e),this.setXYZ(t,Pt.x,Pt.y,Pt.z);return this}set(e,t=0){return this.array.set(e,t),this}getComponent(e,t){let n=this.array[e*this.itemSize+t];return this.normalized&&(n=An(n,this.array)),n}setComponent(e,t,n){return this.normalized&&(n=Ye(n,this.array)),this.array[e*this.itemSize+t]=n,this}getX(e){let t=this.array[e*this.itemSize];return this.normalized&&(t=An(t,this.array)),t}setX(e,t){return this.normalized&&(t=Ye(t,this.array)),this.array[e*this.itemSize]=t,this}getY(e){let t=this.array[e*this.itemSize+1];return this.normalized&&(t=An(t,this.array)),t}setY(e,t){return this.normalized&&(t=Ye(t,this.array)),this.array[e*this.itemSize+1]=t,this}getZ(e){let t=this.array[e*this.itemSize+2];return this.normalized&&(t=An(t,this.array)),t}setZ(e,t){return this.normalized&&(t=Ye(t,this.array)),this.array[e*this.itemSize+2]=t,this}getW(e){let t=this.array[e*this.itemSize+3];return this.normalized&&(t=An(t,this.array)),t}setW(e,t){return this.normalized&&(t=Ye(t,this.array)),this.array[e*this.itemSize+3]=t,this}setXY(e,t,n){return e*=this.itemSize,this.normalized&&(t=Ye(t,this.array),n=Ye(n,this.array)),this.array[e+0]=t,this.array[e+1]=n,this}setXYZ(e,t,n,s){return e*=this.itemSize,this.normalized&&(t=Ye(t,this.array),n=Ye(n,this.array),s=Ye(s,this.array)),this.array[e+0]=t,this.array[e+1]=n,this.array[e+2]=s,this}setXYZW(e,t,n,s,r){return e*=this.itemSize,this.normalized&&(t=Ye(t,this.array),n=Ye(n,this.array),s=Ye(s,this.array),r=Ye(r,this.array)),this.array[e+0]=t,this.array[e+1]=n,this.array[e+2]=s,this.array[e+3]=r,this}onUpload(e){return this.onUploadCallback=e,this}clone(){return new this.constructor(this.array,this.itemSize).copy(this)}toJSON(){let e={itemSize:this.itemSize,type:this.array.constructor.name,array:Array.from(this.array),normalized:this.normalized};return this.name!==""&&(e.name=this.name),this.usage!==Ir&&(e.usage=this.usage),e}dispose(){this.dispatchEvent({type:"dispose"})}};var fs=class extends Tt{constructor(e,t,n){super(new Uint16Array(e),t,n)}};var ps=class extends Tt{constructor(e,t,n){super(new Uint32Array(e),t,n)}};var Nt=class extends Tt{constructor(e,t,n){super(new Float32Array(e),t,n)}},Sh=new Pn,ts=new U,Po=new U,Zn=class{constructor(e=new U,t=-1){this.isSphere=!0,this.center=e,this.radius=t}set(e,t){return this.center.copy(e),this.radius=t,this}setFromPoints(e,t){let n=this.center;t!==void 0?n.copy(t):Sh.setFromPoints(e).getCenter(n);let s=0;for(let r=0,a=e.length;r<a;r++)s=Math.max(s,n.distanceToSquared(e[r]));return this.radius=Math.sqrt(s),this}copy(e){return this.center.copy(e.center),this.radius=e.radius,this}isEmpty(){return this.radius<0}makeEmpty(){return this.center.set(0,0,0),this.radius=-1,this}containsPoint(e){return e.distanceToSquared(this.center)<=this.radius*this.radius}distanceToPoint(e){return e.distanceTo(this.center)-this.radius}intersectsSphere(e){let t=this.radius+e.radius;return e.center.distanceToSquared(this.center)<=t*t}intersectsBox(e){return e.intersectsSphere(this)}intersectsPlane(e){return Math.abs(e.distanceToPoint(this.center))<=this.radius}clampPoint(e,t){let n=this.center.distanceToSquared(e);return t.copy(e),n>this.radius*this.radius&&(t.sub(this.center).normalize(),t.multiplyScalar(this.radius).add(this.center)),t}getBoundingBox(e){return this.isEmpty()?(e.makeEmpty(),e):(e.set(this.center,this.center),e.expandByScalar(this.radius),e)}applyMatrix4(e){return this.center.applyMatrix4(e),this.radius=this.radius*e.getMaxScaleOnAxis(),this}translate(e){return this.center.add(e),this}expandByPoint(e){if(this.isEmpty())return this.center.copy(e),this.radius=0,this;ts.subVectors(e,this.center);let t=ts.lengthSq();if(t>this.radius*this.radius){let n=Math.sqrt(t),s=(n-this.radius)*.5;this.center.addScaledVector(ts,s/n),this.radius+=s}return this}union(e){return e.isEmpty()?this:this.isEmpty()?(this.copy(e),this):(this.center.equals(e.center)===!0?this.radius=Math.max(this.radius,e.radius):(Po.subVectors(e.center,this.center).setLength(e.radius),this.expandByPoint(ts.copy(e.center).add(Po)),this.expandByPoint(ts.copy(e.center).sub(Po))),this)}equals(e){return e.center.equals(this.center)&&e.radius===this.radius}clone(){return new this.constructor().copy(this)}toJSON(){return{radius:this.radius,center:this.center.toArray()}}fromJSON(e){return this.radius=e.radius,this.center.fromArray(e.center),this}},Eh=0,qt=new nt,wo=new kt,Li=new U,Zt=new Pn,ns=new Pn,yt=new U,Vt=class i extends gn{constructor(){super(),this.isBufferGeometry=!0,Object.defineProperty(this,"id",{value:Eh++}),this.uuid=Sn(),this.name="",this.type="BufferGeometry",this.index=null,this.indirect=null,this.indirectOffset=0,this.attributes={},this.morphAttributes={},this.morphTargetsRelative=!1,this.groups=[],this.boundingBox=null,this.boundingSphere=null,this.drawRange={start:0,count:1/0},this.userData={},this._transformed=!1}getIndex(){return this.index}setIndex(e){return Array.isArray(e)?this.index=new($l(e)?ps:fs)(e,1):this.index=e,this}setIndirect(e,t=0){return this.indirect=e,this.indirectOffset=t,this}getIndirect(){return this.indirect}getAttribute(e){return this.attributes[e]}setAttribute(e,t){return this.attributes[e]=t,this}deleteAttribute(e){return delete this.attributes[e],this}hasAttribute(e){return this.attributes[e]!==void 0}addGroup(e,t,n=0){this.groups.push({start:e,count:t,materialIndex:n})}clearGroups(){this.groups=[]}setDrawRange(e,t){this.drawRange.start=e,this.drawRange.count=t}applyMatrix4(e){let t=this.attributes.position;t!==void 0&&(t.applyMatrix4(e),t.needsUpdate=!0);let n=this.attributes.normal;if(n!==void 0){let r=new Re().getNormalMatrix(e);n.applyNormalMatrix(r),n.needsUpdate=!0}let s=this.attributes.tangent;return s!==void 0&&(s.transformDirection(e),s.needsUpdate=!0),this.boundingBox!==null&&this.computeBoundingBox(),this.boundingSphere!==null&&this.computeBoundingSphere(),this._transformed=!0,this}applyQuaternion(e){return qt.makeRotationFromQuaternion(e),this.applyMatrix4(qt),this}rotateX(e){return qt.makeRotationX(e),this.applyMatrix4(qt),this}rotateY(e){return qt.makeRotationY(e),this.applyMatrix4(qt),this}rotateZ(e){return qt.makeRotationZ(e),this.applyMatrix4(qt),this}translate(e,t,n){return qt.makeTranslation(e,t,n),this.applyMatrix4(qt),this}scale(e,t,n){return qt.makeScale(e,t,n),this.applyMatrix4(qt),this}lookAt(e){return wo.lookAt(e),wo.updateMatrix(),this.applyMatrix4(wo.matrix),this}center(){return this.computeBoundingBox(),this.boundingBox.getCenter(Li).negate(),this.translate(Li.x,Li.y,Li.z),this}setFromPoints(e){let t=this.getAttribute("position");if(t===void 0){let n=[];for(let s=0,r=e.length;s<r;s++){let a=e[s];n.push(a.x,a.y,a.z||0)}this.setAttribute("position",new Nt(n,3))}else{let n=Math.min(e.length,t.count);for(let s=0;s<n;s++){let r=e[s];t.setXYZ(s,r.x,r.y,r.z||0)}e.length>t.count&&Te("BufferGeometry: Buffer size too small for points data. Use .dispose() and create a new geometry."),t.needsUpdate=!0}return this}computeBoundingBox(){this.boundingBox===null&&(this.boundingBox=new Pn);let e=this.attributes.position,t=this.morphAttributes.position;if(e&&e.isGLBufferAttribute){Be("BufferGeometry.computeBoundingBox(): GLBufferAttribute requires a manual bounding box.",this),this.boundingBox.set(new U(-1/0,-1/0,-1/0),new U(1/0,1/0,1/0));return}if(e!==void 0){if(this.boundingBox.setFromBufferAttribute(e),t)for(let n=0,s=t.length;n<s;n++){let r=t[n];Zt.setFromBufferAttribute(r),this.morphTargetsRelative?(yt.addVectors(this.boundingBox.min,Zt.min),this.boundingBox.expandByPoint(yt),yt.addVectors(this.boundingBox.max,Zt.max),this.boundingBox.expandByPoint(yt)):(this.boundingBox.expandByPoint(Zt.min),this.boundingBox.expandByPoint(Zt.max))}}else this.boundingBox.makeEmpty();(isNaN(this.boundingBox.min.x)||isNaN(this.boundingBox.min.y)||isNaN(this.boundingBox.min.z))&&Be('BufferGeometry.computeBoundingBox(): Computed min/max have NaN values. The "position" attribute is likely to have NaN values.',this)}computeBoundingSphere(){this.boundingSphere===null&&(this.boundingSphere=new Zn);let e=this.attributes.position,t=this.morphAttributes.position;if(e&&e.isGLBufferAttribute){Be("BufferGeometry.computeBoundingSphere(): GLBufferAttribute requires a manual bounding sphere.",this),this.boundingSphere.set(new U,1/0);return}if(e){let n=this.boundingSphere.center;if(Zt.setFromBufferAttribute(e),t)for(let r=0,a=t.length;r<a;r++){let o=t[r];ns.setFromBufferAttribute(o),this.morphTargetsRelative?(yt.addVectors(Zt.min,ns.min),Zt.expandByPoint(yt),yt.addVectors(Zt.max,ns.max),Zt.expandByPoint(yt)):(Zt.expandByPoint(ns.min),Zt.expandByPoint(ns.max))}Zt.getCenter(n);let s=0;for(let r=0,a=e.count;r<a;r++)yt.fromBufferAttribute(e,r),s=Math.max(s,n.distanceToSquared(yt));if(t)for(let r=0,a=t.length;r<a;r++){let o=t[r],A=this.morphTargetsRelative;for(let c=0,h=o.count;c<h;c++)yt.fromBufferAttribute(o,c),A&&(Li.fromBufferAttribute(e,c),yt.add(Li)),s=Math.max(s,n.distanceToSquared(yt))}this.boundingSphere.radius=Math.sqrt(s),isNaN(this.boundingSphere.radius)&&Be('BufferGeometry.computeBoundingSphere(): Computed radius is NaN. The "position" attribute is likely to have NaN values.',this)}}computeTangents(){let e=this.index,t=this.attributes;if(e===null||t.position===void 0||t.normal===void 0||t.uv===void 0){Be("BufferGeometry: .computeTangents() failed. Missing required attributes (index, position, normal or uv)");return}let n=t.position,s=t.normal,r=t.uv,a=this.getAttribute("tangent");(a===void 0||a.count!==n.count)&&(a=new Tt(new Float32Array(4*n.count),4),this.setAttribute("tangent",a));let o=[],A=[];for(let g=0;g<n.count;g++)o[g]=new U,A[g]=new U;let c=new U,h=new U,d=new U,l=new Ge,f=new Ge,v=new Ge,w=new U,m=new U;function u(g,y,B){c.fromBufferAttribute(n,g),h.fromBufferAttribute(n,y),d.fromBufferAttribute(n,B),l.fromBufferAttribute(r,g),f.fromBufferAttribute(r,y),v.fromBufferAttribute(r,B),h.sub(c),d.sub(c),f.sub(l),v.sub(l);let E=1/(f.x*v.y-v.x*f.y);isFinite(E)&&(w.copy(h).multiplyScalar(v.y).addScaledVector(d,-f.y).multiplyScalar(E),m.copy(d).multiplyScalar(f.x).addScaledVector(h,-v.x).multiplyScalar(E),o[g].add(w),o[y].add(w),o[B].add(w),A[g].add(m),A[y].add(m),A[B].add(m))}let _=this.groups;_.length===0&&(_=[{start:0,count:e.count}]);for(let g=0,y=_.length;g<y;++g){let B=_[g],E=B.start,F=B.count;for(let j=E,J=E+F;j<J;j+=3)u(e.getX(j+0),e.getX(j+1),e.getX(j+2))}let T=new U,C=new U,b=new U,M=new U;function S(g){b.fromBufferAttribute(s,g),M.copy(b);let y=o[g];T.copy(y),T.sub(b.multiplyScalar(b.dot(y))).normalize(),C.crossVectors(M,y);let E=C.dot(A[g])<0?-1:1;a.setXYZW(g,T.x,T.y,T.z,E)}for(let g=0,y=_.length;g<y;++g){let B=_[g],E=B.start,F=B.count;for(let j=E,J=E+F;j<J;j+=3)S(e.getX(j+0)),S(e.getX(j+1)),S(e.getX(j+2))}this._transformed=!0}computeVertexNormals(){let e=this.index,t=this.getAttribute("position");if(t!==void 0){let n=this.getAttribute("normal");if(n===void 0||n.count!==t.count)n=new Tt(new Float32Array(t.count*3),3),this.setAttribute("normal",n);else for(let l=0,f=n.count;l<f;l++)n.setXYZ(l,0,0,0);let s=new U,r=new U,a=new U,o=new U,A=new U,c=new U,h=new U,d=new U;if(e)for(let l=0,f=e.count;l<f;l+=3){let v=e.getX(l+0),w=e.getX(l+1),m=e.getX(l+2);s.fromBufferAttribute(t,v),r.fromBufferAttribute(t,w),a.fromBufferAttribute(t,m),h.subVectors(a,r),d.subVectors(s,r),h.cross(d),o.fromBufferAttribute(n,v),A.fromBufferAttribute(n,w),c.fromBufferAttribute(n,m),o.add(h),A.add(h),c.add(h),n.setXYZ(v,o.x,o.y,o.z),n.setXYZ(w,A.x,A.y,A.z),n.setXYZ(m,c.x,c.y,c.z)}else for(let l=0,f=t.count;l<f;l+=3)s.fromBufferAttribute(t,l+0),r.fromBufferAttribute(t,l+1),a.fromBufferAttribute(t,l+2),h.subVectors(a,r),d.subVectors(s,r),h.cross(d),n.setXYZ(l+0,h.x,h.y,h.z),n.setXYZ(l+1,h.x,h.y,h.z),n.setXYZ(l+2,h.x,h.y,h.z);this.normalizeNormals(),n.needsUpdate=!0}}normalizeNormals(){let e=this.attributes.normal;for(let t=0,n=e.count;t<n;t++)yt.fromBufferAttribute(e,t),yt.normalize(),e.setXYZ(t,yt.x,yt.y,yt.z)}toNonIndexed(){function e(o,A){let c=o.array,h=o.itemSize,d=o.normalized,l=new c.constructor(A.length*h),f=0,v=0;for(let w=0,m=A.length;w<m;w++){o.isInterleavedBufferAttribute?f=A[w]*o.data.stride+o.offset:f=A[w]*h;for(let u=0;u<h;u++)l[v++]=c[f++]}return new Tt(l,h,d)}if(this.index===null)return Te("BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed."),this;let t=new i,n=this.index.array,s=this.attributes;for(let o in s){let A=s[o],c=e(A,n);t.setAttribute(o,c)}let r=this.morphAttributes;for(let o in r){let A=[],c=r[o];for(let h=0,d=c.length;h<d;h++){let l=c[h],f=e(l,n);A.push(f)}t.morphAttributes[o]=A}t.morphTargetsRelative=this.morphTargetsRelative;let a=this.groups;for(let o=0,A=a.length;o<A;o++){let c=a[o];t.addGroup(c.start,c.count,c.materialIndex)}return t}toJSON(){let e={metadata:{version:4.7,type:"BufferGeometry",generator:"BufferGeometry.toJSON"}};if(e.uuid=this.uuid,e.type=this.parameters!==void 0&&this._transformed===!0?"BufferGeometry":this.type,this.name!==""&&(e.name=this.name),Object.keys(this.userData).length>0&&(e.userData=this.userData),this.parameters!==void 0&&this._transformed!==!0){let A=this.parameters;for(let c in A)A[c]!==void 0&&(e[c]=A[c]);return e}e.data={attributes:{}};let t=this.index;t!==null&&(e.data.index={type:t.array.constructor.name,array:Array.prototype.slice.call(t.array)});let n=this.attributes;for(let A in n){let c=n[A];e.data.attributes[A]=c.toJSON(e.data)}let s={},r=!1;for(let A in this.morphAttributes){let c=this.morphAttributes[A],h=[];for(let d=0,l=c.length;d<l;d++){let f=c[d];h.push(f.toJSON(e.data))}h.length>0&&(s[A]=h,r=!0)}r&&(e.data.morphAttributes=s,e.data.morphTargetsRelative=this.morphTargetsRelative);let a=this.groups;a.length>0&&(e.data.groups=JSON.parse(JSON.stringify(a)));let o=this.boundingSphere;return o!==null&&(e.data.boundingSphere=o.toJSON()),e}clone(){return new this.constructor().copy(this)}copy(e){this.index=null,this.attributes={},this.morphAttributes={},this.groups=[],this.boundingBox=null,this.boundingSphere=null;let t={};this.name=e.name;let n=e.index;n!==null&&this.setIndex(n.clone());let s=e.attributes;for(let c in s){let h=s[c];this.setAttribute(c,h.clone(t))}let r=e.morphAttributes;for(let c in r){let h=[],d=r[c];for(let l=0,f=d.length;l<f;l++)h.push(d[l].clone(t));this.morphAttributes[c]=h}this.morphTargetsRelative=e.morphTargetsRelative;let a=e.groups;for(let c=0,h=a.length;c<h;c++){let d=a[c];this.addGroup(d.start,d.count,d.materialIndex)}let o=e.boundingBox;o!==null&&(this.boundingBox=o.clone());let A=e.boundingSphere;return A!==null&&(this.boundingSphere=A.clone()),this.drawRange.start=e.drawRange.start,this.drawRange.count=e.drawRange.count,this.userData=e.userData,this._transformed=e._transformed,this}dispose(){this.dispatchEvent({type:"dispose"})}},ms=class{constructor(e,t){this.isInterleavedBuffer=!0,this.array=e,this.stride=t,this.count=e!==void 0?e.length/t:0,this.usage=Ir,this.updateRanges=[],this.version=0,this.uuid=Sn()}onUploadCallback(){}set needsUpdate(e){e===!0&&this.version++}setUsage(e){return this.usage=e,this}addUpdateRange(e,t){this.updateRanges.push({start:e,count:t})}clearUpdateRanges(){this.updateRanges.length=0}copy(e){return this.array=new e.array.constructor(e.array),this.count=e.count,this.stride=e.stride,this.usage=e.usage,this}copyAt(e,t,n){e*=this.stride,n*=t.stride;for(let s=0,r=this.stride;s<r;s++)this.array[e+s]=t.array[n+s];return this}set(e,t=0){return this.array.set(e,t),this}clone(e){e.arrayBuffers===void 0&&(e.arrayBuffers={}),this.array.buffer._uuid===void 0&&(this.array.buffer._uuid=Sn()),e.arrayBuffers[this.array.buffer._uuid]===void 0&&(e.arrayBuffers[this.array.buffer._uuid]=this.array.slice(0).buffer);let t=new this.array.constructor(e.arrayBuffers[this.array.buffer._uuid]),n=new this.constructor(t,this.stride);return n.setUsage(this.usage),n}onUpload(e){return this.onUploadCallback=e,this}toJSON(e){return e.arrayBuffers===void 0&&(e.arrayBuffers={}),this.array.buffer._uuid===void 0&&(this.array.buffer._uuid=Sn()),e.arrayBuffers[this.array.buffer._uuid]===void 0&&(e.arrayBuffers[this.array.buffer._uuid]=Array.from(new Uint32Array(this.array.buffer))),{uuid:this.uuid,buffer:this.array.buffer._uuid,type:this.array.constructor.name,stride:this.stride}}},zt=new U,gs=class i{constructor(e,t,n,s=!1){this.isInterleavedBufferAttribute=!0,this.name="",this.data=e,this.itemSize=t,this.offset=n,this.normalized=s}get count(){return this.data.count}get array(){return this.data.array}set needsUpdate(e){this.data.needsUpdate=e}applyMatrix4(e){for(let t=0,n=this.data.count;t<n;t++)zt.fromBufferAttribute(this,t),zt.applyMatrix4(e),this.setXYZ(t,zt.x,zt.y,zt.z);return this}applyNormalMatrix(e){for(let t=0,n=this.count;t<n;t++)zt.fromBufferAttribute(this,t),zt.applyNormalMatrix(e),this.setXYZ(t,zt.x,zt.y,zt.z);return this}transformDirection(e){for(let t=0,n=this.count;t<n;t++)zt.fromBufferAttribute(this,t),zt.transformDirection(e),this.setXYZ(t,zt.x,zt.y,zt.z);return this}getComponent(e,t){let n=this.array[e*this.data.stride+this.offset+t];return this.normalized&&(n=An(n,this.array)),n}setComponent(e,t,n){return this.normalized&&(n=Ye(n,this.array)),this.data.array[e*this.data.stride+this.offset+t]=n,this}setX(e,t){return this.normalized&&(t=Ye(t,this.array)),this.data.array[e*this.data.stride+this.offset]=t,this}setY(e,t){return this.normalized&&(t=Ye(t,this.array)),this.data.array[e*this.data.stride+this.offset+1]=t,this}setZ(e,t){return this.normalized&&(t=Ye(t,this.array)),this.data.array[e*this.data.stride+this.offset+2]=t,this}setW(e,t){return this.normalized&&(t=Ye(t,this.array)),this.data.array[e*this.data.stride+this.offset+3]=t,this}getX(e){let t=this.data.array[e*this.data.stride+this.offset];return this.normalized&&(t=An(t,this.array)),t}getY(e){let t=this.data.array[e*this.data.stride+this.offset+1];return this.normalized&&(t=An(t,this.array)),t}getZ(e){let t=this.data.array[e*this.data.stride+this.offset+2];return this.normalized&&(t=An(t,this.array)),t}getW(e){let t=this.data.array[e*this.data.stride+this.offset+3];return this.normalized&&(t=An(t,this.array)),t}setXY(e,t,n){return e=e*this.data.stride+this.offset,this.normalized&&(t=Ye(t,this.array),n=Ye(n,this.array)),this.data.array[e+0]=t,this.data.array[e+1]=n,this}setXYZ(e,t,n,s){return e=e*this.data.stride+this.offset,this.normalized&&(t=Ye(t,this.array),n=Ye(n,this.array),s=Ye(s,this.array)),this.data.array[e+0]=t,this.data.array[e+1]=n,this.data.array[e+2]=s,this}setXYZW(e,t,n,s,r){return e=e*this.data.stride+this.offset,this.normalized&&(t=Ye(t,this.array),n=Ye(n,this.array),s=Ye(s,this.array),r=Ye(r,this.array)),this.data.array[e+0]=t,this.data.array[e+1]=n,this.data.array[e+2]=s,this.data.array[e+3]=r,this}clone(e){if(e===void 0){hs("InterleavedBufferAttribute.clone(): Cloning an interleaved buffer attribute will de-interleave buffer data.");let t=[];for(let n=0;n<this.count;n++){let s=n*this.data.stride+this.offset;for(let r=0;r<this.itemSize;r++)t.push(this.data.array[s+r])}return new Tt(new this.array.constructor(t),this.itemSize,this.normalized)}else return e.interleavedBuffers===void 0&&(e.interleavedBuffers={}),e.interleavedBuffers[this.data.uuid]===void 0&&(e.interleavedBuffers[this.data.uuid]=this.data.clone(e)),new i(e.interleavedBuffers[this.data.uuid],this.itemSize,this.offset,this.normalized)}toJSON(e){if(e===void 0){hs("InterleavedBufferAttribute.toJSON(): Serializing an interleaved buffer attribute will de-interleave buffer data.");let t=[];for(let n=0;n<this.count;n++){let s=n*this.data.stride+this.offset;for(let r=0;r<this.itemSize;r++)t.push(this.data.array[s+r])}return{itemSize:this.itemSize,type:this.array.constructor.name,array:t,normalized:this.normalized}}else return e.interleavedBuffers===void 0&&(e.interleavedBuffers={}),e.interleavedBuffers[this.data.uuid]===void 0&&(e.interleavedBuffers[this.data.uuid]=this.data.toJSON(e)),{isInterleavedBufferAttribute:!0,itemSize:this.itemSize,data:this.data.uuid,offset:this.offset,normalized:this.normalized}}},Bh=0,Bn=class extends gn{constructor(){super(),this.isMaterial=!0,Object.defineProperty(this,"id",{value:Bh++}),this.uuid=Sn(),this.name="",this.type="Material",this.blending=hi,this.side=Qt,this.vertexColors=!1,this.opacity=1,this.transparent=!1,this.alphaHash=!1,this.blendSrc=wr,this.blendDst=Cr,this.blendEquation=Wn,this.blendSrcAlpha=null,this.blendDstAlpha=null,this.blendEquationAlpha=null,this.blendColor=new Le(0,0,0),this.blendAlpha=0,this.depthFunc=ui,this.depthTest=!0,this.depthWrite=!0,this.stencilWriteMask=255,this.stencilFunc=Io,this.stencilRef=0,this.stencilFuncMask=255,this.stencilFail=ci,this.stencilZFail=ci,this.stencilZPass=ci,this.stencilWrite=!1,this.clippingPlanes=null,this.clipIntersection=!1,this.clipShadows=!1,this.shadowSide=null,this.colorWrite=!0,this.precision=null,this.polygonOffset=!1,this.polygonOffsetFactor=0,this.polygonOffsetUnits=0,this.dithering=!1,this.alphaToCoverage=!1,this.premultipliedAlpha=!1,this.forceSinglePass=!1,this.allowOverride=!0,this.visible=!0,this.toneMapped=!0,this.userData={},this.version=0,this._alphaTest=0}get alphaTest(){return this._alphaTest}set alphaTest(e){this._alphaTest>0!=e>0&&this.version++,this._alphaTest=e}onBeforeRender(){}onBeforeCompile(){}customProgramCacheKey(){return this.onBeforeCompile.toString()}setValues(e){if(e!==void 0)for(let t in e){let n=e[t];if(n===void 0){Te(`Material: parameter '${t}' has value of undefined.`);continue}let s=this[t];if(s===void 0){Te(`Material: '${t}' is not a property of THREE.${this.type}.`);continue}s&&s.isColor?s.set(n):s&&s.isVector2&&n&&n.isVector2||s&&s.isEuler&&n&&n.isEuler||s&&s.isVector3&&n&&n.isVector3?s.copy(n):this[t]=n}}toJSON(e){let t=e===void 0||typeof e=="string";t&&(e={textures:{},images:{}});let n={metadata:{version:4.7,type:"Material",generator:"Material.toJSON"}};n.uuid=this.uuid,n.type=this.type,this.name!==""&&(n.name=this.name),this.color&&this.color.isColor&&(n.color=this.color.getHex()),this.roughness!==void 0&&(n.roughness=this.roughness),this.metalness!==void 0&&(n.metalness=this.metalness),this.sheen!==void 0&&(n.sheen=this.sheen),this.sheenColor&&this.sheenColor.isColor&&(n.sheenColor=this.sheenColor.getHex()),this.sheenRoughness!==void 0&&(n.sheenRoughness=this.sheenRoughness),this.emissive&&this.emissive.isColor&&(n.emissive=this.emissive.getHex()),this.emissiveIntensity!==void 0&&this.emissiveIntensity!==1&&(n.emissiveIntensity=this.emissiveIntensity),this.specular&&this.specular.isColor&&(n.specular=this.specular.getHex()),this.specularIntensity!==void 0&&(n.specularIntensity=this.specularIntensity),this.specularColor&&this.specularColor.isColor&&(n.specularColor=this.specularColor.getHex()),this.shininess!==void 0&&(n.shininess=this.shininess),this.clearcoat!==void 0&&(n.clearcoat=this.clearcoat),this.clearcoatRoughness!==void 0&&(n.clearcoatRoughness=this.clearcoatRoughness),this.clearcoatMap&&this.clearcoatMap.isTexture&&(n.clearcoatMap=this.clearcoatMap.toJSON(e).uuid),this.clearcoatRoughnessMap&&this.clearcoatRoughnessMap.isTexture&&(n.clearcoatRoughnessMap=this.clearcoatRoughnessMap.toJSON(e).uuid),this.clearcoatNormalMap&&this.clearcoatNormalMap.isTexture&&(n.clearcoatNormalMap=this.clearcoatNormalMap.toJSON(e).uuid,n.clearcoatNormalScale=this.clearcoatNormalScale.toArray()),this.sheenColorMap&&this.sheenColorMap.isTexture&&(n.sheenColorMap=this.sheenColorMap.toJSON(e).uuid),this.sheenRoughnessMap&&this.sheenRoughnessMap.isTexture&&(n.sheenRoughnessMap=this.sheenRoughnessMap.toJSON(e).uuid),this.dispersion!==void 0&&(n.dispersion=this.dispersion),this.iridescence!==void 0&&(n.iridescence=this.iridescence),this.iridescenceIOR!==void 0&&(n.iridescenceIOR=this.iridescenceIOR),this.iridescenceThicknessRange!==void 0&&(n.iridescenceThicknessRange=this.iridescenceThicknessRange),this.iridescenceMap&&this.iridescenceMap.isTexture&&(n.iridescenceMap=this.iridescenceMap.toJSON(e).uuid),this.iridescenceThicknessMap&&this.iridescenceThicknessMap.isTexture&&(n.iridescenceThicknessMap=this.iridescenceThicknessMap.toJSON(e).uuid),this.anisotropy!==void 0&&(n.anisotropy=this.anisotropy),this.anisotropyRotation!==void 0&&(n.anisotropyRotation=this.anisotropyRotation),this.anisotropyMap&&this.anisotropyMap.isTexture&&(n.anisotropyMap=this.anisotropyMap.toJSON(e).uuid),this.map&&this.map.isTexture&&(n.map=this.map.toJSON(e).uuid),this.matcap&&this.matcap.isTexture&&(n.matcap=this.matcap.toJSON(e).uuid),this.alphaMap&&this.alphaMap.isTexture&&(n.alphaMap=this.alphaMap.toJSON(e).uuid),this.lightMap&&this.lightMap.isTexture&&(n.lightMap=this.lightMap.toJSON(e).uuid,n.lightMapIntensity=this.lightMapIntensity),this.aoMap&&this.aoMap.isTexture&&(n.aoMap=this.aoMap.toJSON(e).uuid,n.aoMapIntensity=this.aoMapIntensity),this.bumpMap&&this.bumpMap.isTexture&&(n.bumpMap=this.bumpMap.toJSON(e).uuid,n.bumpScale=this.bumpScale),this.normalMap&&this.normalMap.isTexture&&(n.normalMap=this.normalMap.toJSON(e).uuid,n.normalMapType=this.normalMapType,n.normalScale=this.normalScale.toArray()),this.displacementMap&&this.displacementMap.isTexture&&(n.displacementMap=this.displacementMap.toJSON(e).uuid,n.displacementScale=this.displacementScale,n.displacementBias=this.displacementBias),this.roughnessMap&&this.roughnessMap.isTexture&&(n.roughnessMap=this.roughnessMap.toJSON(e).uuid),this.metalnessMap&&this.metalnessMap.isTexture&&(n.metalnessMap=this.metalnessMap.toJSON(e).uuid),this.emissiveMap&&this.emissiveMap.isTexture&&(n.emissiveMap=this.emissiveMap.toJSON(e).uuid),this.specularMap&&this.specularMap.isTexture&&(n.specularMap=this.specularMap.toJSON(e).uuid),this.specularIntensityMap&&this.specularIntensityMap.isTexture&&(n.specularIntensityMap=this.specularIntensityMap.toJSON(e).uuid),this.specularColorMap&&this.specularColorMap.isTexture&&(n.specularColorMap=this.specularColorMap.toJSON(e).uuid),this.envMap&&this.envMap.isTexture&&(n.envMap=this.envMap.toJSON(e).uuid,this.combine!==void 0&&(n.combine=this.combine)),this.envMapRotation!==void 0&&(n.envMapRotation=this.envMapRotation.toArray()),this.envMapIntensity!==void 0&&(n.envMapIntensity=this.envMapIntensity),this.reflectivity!==void 0&&(n.reflectivity=this.reflectivity),this.refractionRatio!==void 0&&(n.refractionRatio=this.refractionRatio),this.gradientMap&&this.gradientMap.isTexture&&(n.gradientMap=this.gradientMap.toJSON(e).uuid),this.transmission!==void 0&&(n.transmission=this.transmission),this.transmissionMap&&this.transmissionMap.isTexture&&(n.transmissionMap=this.transmissionMap.toJSON(e).uuid),this.thickness!==void 0&&(n.thickness=this.thickness),this.thicknessMap&&this.thicknessMap.isTexture&&(n.thicknessMap=this.thicknessMap.toJSON(e).uuid),this.attenuationDistance!==void 0&&this.attenuationDistance!==1/0&&(n.attenuationDistance=this.attenuationDistance),this.attenuationColor!==void 0&&(n.attenuationColor=this.attenuationColor.getHex()),this.size!==void 0&&(n.size=this.size),this.shadowSide!==null&&(n.shadowSide=this.shadowSide),this.sizeAttenuation!==void 0&&(n.sizeAttenuation=this.sizeAttenuation),this.blending!==hi&&(n.blending=this.blending),this.side!==Qt&&(n.side=this.side),this.vertexColors===!0&&(n.vertexColors=!0),this.opacity<1&&(n.opacity=this.opacity),this.transparent===!0&&(n.transparent=!0),this.blendSrc!==wr&&(n.blendSrc=this.blendSrc),this.blendDst!==Cr&&(n.blendDst=this.blendDst),this.blendEquation!==Wn&&(n.blendEquation=this.blendEquation),this.blendSrcAlpha!==null&&(n.blendSrcAlpha=this.blendSrcAlpha),this.blendDstAlpha!==null&&(n.blendDstAlpha=this.blendDstAlpha),this.blendEquationAlpha!==null&&(n.blendEquationAlpha=this.blendEquationAlpha),this.blendColor&&this.blendColor.isColor&&(n.blendColor=this.blendColor.getHex()),this.blendAlpha!==0&&(n.blendAlpha=this.blendAlpha),this.depthFunc!==ui&&(n.depthFunc=this.depthFunc),this.depthTest===!1&&(n.depthTest=this.depthTest),this.depthWrite===!1&&(n.depthWrite=this.depthWrite),this.colorWrite===!1&&(n.colorWrite=this.colorWrite),this.stencilWriteMask!==255&&(n.stencilWriteMask=this.stencilWriteMask),this.stencilFunc!==Io&&(n.stencilFunc=this.stencilFunc),this.stencilRef!==0&&(n.stencilRef=this.stencilRef),this.stencilFuncMask!==255&&(n.stencilFuncMask=this.stencilFuncMask),this.stencilFail!==ci&&(n.stencilFail=this.stencilFail),this.stencilZFail!==ci&&(n.stencilZFail=this.stencilZFail),this.stencilZPass!==ci&&(n.stencilZPass=this.stencilZPass),this.stencilWrite===!0&&(n.stencilWrite=this.stencilWrite),this.rotation!==void 0&&this.rotation!==0&&(n.rotation=this.rotation),this.polygonOffset===!0&&(n.polygonOffset=!0),this.polygonOffsetFactor!==0&&(n.polygonOffsetFactor=this.polygonOffsetFactor),this.polygonOffsetUnits!==0&&(n.polygonOffsetUnits=this.polygonOffsetUnits),this.linewidth!==void 0&&this.linewidth!==1&&(n.linewidth=this.linewidth),this.dashSize!==void 0&&(n.dashSize=this.dashSize),this.gapSize!==void 0&&(n.gapSize=this.gapSize),this.scale!==void 0&&(n.scale=this.scale),this.dithering===!0&&(n.dithering=!0),this.alphaTest>0&&(n.alphaTest=this.alphaTest),this.alphaHash===!0&&(n.alphaHash=!0),this.alphaToCoverage===!0&&(n.alphaToCoverage=!0),this.premultipliedAlpha===!0&&(n.premultipliedAlpha=!0),this.forceSinglePass===!0&&(n.forceSinglePass=!0),this.allowOverride===!1&&(n.allowOverride=!1),this.wireframe===!0&&(n.wireframe=!0),this.wireframeLinewidth>1&&(n.wireframeLinewidth=this.wireframeLinewidth),this.wireframeLinecap!=="round"&&(n.wireframeLinecap=this.wireframeLinecap),this.wireframeLinejoin!=="round"&&(n.wireframeLinejoin=this.wireframeLinejoin),this.flatShading===!0&&(n.flatShading=!0),this.visible===!1&&(n.visible=!1),this.toneMapped===!1&&(n.toneMapped=!1),this.fog===!1&&(n.fog=!1),Object.keys(this.userData).length>0&&(n.userData=this.userData);function s(r){let a=[];for(let o in r){let A=r[o];delete A.metadata,a.push(A)}return a}if(t){let r=s(e.textures),a=s(e.images);r.length>0&&(n.textures=r),a.length>0&&(n.images=a)}return n}fromJSON(e,t){if(e.uuid!==void 0&&(this.uuid=e.uuid),e.name!==void 0&&(this.name=e.name),e.color!==void 0&&this.color!==void 0&&this.color.setHex(e.color),e.roughness!==void 0&&(this.roughness=e.roughness),e.metalness!==void 0&&(this.metalness=e.metalness),e.sheen!==void 0&&(this.sheen=e.sheen),e.sheenColor!==void 0&&(this.sheenColor=new Le().setHex(e.sheenColor)),e.sheenRoughness!==void 0&&(this.sheenRoughness=e.sheenRoughness),e.emissive!==void 0&&this.emissive!==void 0&&this.emissive.setHex(e.emissive),e.specular!==void 0&&this.specular!==void 0&&this.specular.setHex(e.specular),e.specularIntensity!==void 0&&(this.specularIntensity=e.specularIntensity),e.specularColor!==void 0&&this.specularColor!==void 0&&this.specularColor.setHex(e.specularColor),e.shininess!==void 0&&(this.shininess=e.shininess),e.clearcoat!==void 0&&(this.clearcoat=e.clearcoat),e.clearcoatRoughness!==void 0&&(this.clearcoatRoughness=e.clearcoatRoughness),e.dispersion!==void 0&&(this.dispersion=e.dispersion),e.iridescence!==void 0&&(this.iridescence=e.iridescence),e.iridescenceIOR!==void 0&&(this.iridescenceIOR=e.iridescenceIOR),e.iridescenceThicknessRange!==void 0&&(this.iridescenceThicknessRange=e.iridescenceThicknessRange),e.transmission!==void 0&&(this.transmission=e.transmission),e.thickness!==void 0&&(this.thickness=e.thickness),e.attenuationDistance!==void 0&&(this.attenuationDistance=e.attenuationDistance),e.attenuationColor!==void 0&&this.attenuationColor!==void 0&&this.attenuationColor.setHex(e.attenuationColor),e.anisotropy!==void 0&&(this.anisotropy=e.anisotropy),e.anisotropyRotation!==void 0&&(this.anisotropyRotation=e.anisotropyRotation),e.fog!==void 0&&(this.fog=e.fog),e.flatShading!==void 0&&(this.flatShading=e.flatShading),e.blending!==void 0&&(this.blending=e.blending),e.combine!==void 0&&(this.combine=e.combine),e.side!==void 0&&(this.side=e.side),e.shadowSide!==void 0&&(this.shadowSide=e.shadowSide),e.opacity!==void 0&&(this.opacity=e.opacity),e.transparent!==void 0&&(this.transparent=e.transparent),e.alphaTest!==void 0&&(this.alphaTest=e.alphaTest),e.alphaHash!==void 0&&(this.alphaHash=e.alphaHash),e.depthFunc!==void 0&&(this.depthFunc=e.depthFunc),e.depthTest!==void 0&&(this.depthTest=e.depthTest),e.depthWrite!==void 0&&(this.depthWrite=e.depthWrite),e.colorWrite!==void 0&&(this.colorWrite=e.colorWrite),e.blendSrc!==void 0&&(this.blendSrc=e.blendSrc),e.blendDst!==void 0&&(this.blendDst=e.blendDst),e.blendEquation!==void 0&&(this.blendEquation=e.blendEquation),e.blendSrcAlpha!==void 0&&(this.blendSrcAlpha=e.blendSrcAlpha),e.blendDstAlpha!==void 0&&(this.blendDstAlpha=e.blendDstAlpha),e.blendEquationAlpha!==void 0&&(this.blendEquationAlpha=e.blendEquationAlpha),e.blendColor!==void 0&&this.blendColor!==void 0&&this.blendColor.setHex(e.blendColor),e.blendAlpha!==void 0&&(this.blendAlpha=e.blendAlpha),e.stencilWriteMask!==void 0&&(this.stencilWriteMask=e.stencilWriteMask),e.stencilFunc!==void 0&&(this.stencilFunc=e.stencilFunc),e.stencilRef!==void 0&&(this.stencilRef=e.stencilRef),e.stencilFuncMask!==void 0&&(this.stencilFuncMask=e.stencilFuncMask),e.stencilFail!==void 0&&(this.stencilFail=e.stencilFail),e.stencilZFail!==void 0&&(this.stencilZFail=e.stencilZFail),e.stencilZPass!==void 0&&(this.stencilZPass=e.stencilZPass),e.stencilWrite!==void 0&&(this.stencilWrite=e.stencilWrite),e.wireframe!==void 0&&(this.wireframe=e.wireframe),e.wireframeLinewidth!==void 0&&(this.wireframeLinewidth=e.wireframeLinewidth),e.wireframeLinecap!==void 0&&(this.wireframeLinecap=e.wireframeLinecap),e.wireframeLinejoin!==void 0&&(this.wireframeLinejoin=e.wireframeLinejoin),e.rotation!==void 0&&(this.rotation=e.rotation),e.linewidth!==void 0&&(this.linewidth=e.linewidth),e.dashSize!==void 0&&(this.dashSize=e.dashSize),e.gapSize!==void 0&&(this.gapSize=e.gapSize),e.scale!==void 0&&(this.scale=e.scale),e.polygonOffset!==void 0&&(this.polygonOffset=e.polygonOffset),e.polygonOffsetFactor!==void 0&&(this.polygonOffsetFactor=e.polygonOffsetFactor),e.polygonOffsetUnits!==void 0&&(this.polygonOffsetUnits=e.polygonOffsetUnits),e.dithering!==void 0&&(this.dithering=e.dithering),e.alphaToCoverage!==void 0&&(this.alphaToCoverage=e.alphaToCoverage),e.premultipliedAlpha!==void 0&&(this.premultipliedAlpha=e.premultipliedAlpha),e.forceSinglePass!==void 0&&(this.forceSinglePass=e.forceSinglePass),e.allowOverride!==void 0&&(this.allowOverride=e.allowOverride),e.visible!==void 0&&(this.visible=e.visible),e.toneMapped!==void 0&&(this.toneMapped=e.toneMapped),e.userData!==void 0&&(this.userData=e.userData),e.vertexColors!==void 0&&(typeof e.vertexColors=="number"?this.vertexColors=e.vertexColors>0:this.vertexColors=e.vertexColors),e.size!==void 0&&(this.size=e.size),e.sizeAttenuation!==void 0&&(this.sizeAttenuation=e.sizeAttenuation),e.map!==void 0&&(this.map=t[e.map]||null),e.matcap!==void 0&&(this.matcap=t[e.matcap]||null),e.alphaMap!==void 0&&(this.alphaMap=t[e.alphaMap]||null),e.bumpMap!==void 0&&(this.bumpMap=t[e.bumpMap]||null),e.bumpScale!==void 0&&(this.bumpScale=e.bumpScale),e.normalMap!==void 0&&(this.normalMap=t[e.normalMap]||null),e.normalMapType!==void 0&&(this.normalMapType=e.normalMapType),e.normalScale!==void 0){let n=e.normalScale;Array.isArray(n)===!1&&(n=[n,n]),this.normalScale=new Ge().fromArray(n)}return e.displacementMap!==void 0&&(this.displacementMap=t[e.displacementMap]||null),e.displacementScale!==void 0&&(this.displacementScale=e.displacementScale),e.displacementBias!==void 0&&(this.displacementBias=e.displacementBias),e.roughnessMap!==void 0&&(this.roughnessMap=t[e.roughnessMap]||null),e.metalnessMap!==void 0&&(this.metalnessMap=t[e.metalnessMap]||null),e.emissiveMap!==void 0&&(this.emissiveMap=t[e.emissiveMap]||null),e.emissiveIntensity!==void 0&&(this.emissiveIntensity=e.emissiveIntensity),e.specularMap!==void 0&&(this.specularMap=t[e.specularMap]||null),e.specularIntensityMap!==void 0&&(this.specularIntensityMap=t[e.specularIntensityMap]||null),e.specularColorMap!==void 0&&(this.specularColorMap=t[e.specularColorMap]||null),e.envMap!==void 0&&(this.envMap=t[e.envMap]||null),e.envMapRotation!==void 0&&this.envMapRotation.fromArray(e.envMapRotation),e.envMapIntensity!==void 0&&(this.envMapIntensity=e.envMapIntensity),e.reflectivity!==void 0&&(this.reflectivity=e.reflectivity),e.refractionRatio!==void 0&&(this.refractionRatio=e.refractionRatio),e.lightMap!==void 0&&(this.lightMap=t[e.lightMap]||null),e.lightMapIntensity!==void 0&&(this.lightMapIntensity=e.lightMapIntensity),e.aoMap!==void 0&&(this.aoMap=t[e.aoMap]||null),e.aoMapIntensity!==void 0&&(this.aoMapIntensity=e.aoMapIntensity),e.gradientMap!==void 0&&(this.gradientMap=t[e.gradientMap]||null),e.clearcoatMap!==void 0&&(this.clearcoatMap=t[e.clearcoatMap]||null),e.clearcoatRoughnessMap!==void 0&&(this.clearcoatRoughnessMap=t[e.clearcoatRoughnessMap]||null),e.clearcoatNormalMap!==void 0&&(this.clearcoatNormalMap=t[e.clearcoatNormalMap]||null),e.clearcoatNormalScale!==void 0&&(this.clearcoatNormalScale=new Ge().fromArray(e.clearcoatNormalScale)),e.iridescenceMap!==void 0&&(this.iridescenceMap=t[e.iridescenceMap]||null),e.iridescenceThicknessMap!==void 0&&(this.iridescenceThicknessMap=t[e.iridescenceThicknessMap]||null),e.transmissionMap!==void 0&&(this.transmissionMap=t[e.transmissionMap]||null),e.thicknessMap!==void 0&&(this.thicknessMap=t[e.thicknessMap]||null),e.anisotropyMap!==void 0&&(this.anisotropyMap=t[e.anisotropyMap]||null),e.sheenColorMap!==void 0&&(this.sheenColorMap=t[e.sheenColorMap]||null),e.sheenRoughnessMap!==void 0&&(this.sheenRoughnessMap=t[e.sheenRoughnessMap]||null),this}clone(){return new this.constructor().copy(this)}copy(e){this.name=e.name,this.blending=e.blending,this.side=e.side,this.vertexColors=e.vertexColors,this.opacity=e.opacity,this.transparent=e.transparent,this.blendSrc=e.blendSrc,this.blendDst=e.blendDst,this.blendEquation=e.blendEquation,this.blendSrcAlpha=e.blendSrcAlpha,this.blendDstAlpha=e.blendDstAlpha,this.blendEquationAlpha=e.blendEquationAlpha,this.blendColor.copy(e.blendColor),this.blendAlpha=e.blendAlpha,this.depthFunc=e.depthFunc,this.depthTest=e.depthTest,this.depthWrite=e.depthWrite,this.stencilWriteMask=e.stencilWriteMask,this.stencilFunc=e.stencilFunc,this.stencilRef=e.stencilRef,this.stencilFuncMask=e.stencilFuncMask,this.stencilFail=e.stencilFail,this.stencilZFail=e.stencilZFail,this.stencilZPass=e.stencilZPass,this.stencilWrite=e.stencilWrite;let t=e.clippingPlanes,n=null;if(t!==null){let s=t.length;n=new Array(s);for(let r=0;r!==s;++r)n[r]=t[r].clone()}return this.clippingPlanes=n,this.clipIntersection=e.clipIntersection,this.clipShadows=e.clipShadows,this.shadowSide=e.shadowSide,this.colorWrite=e.colorWrite,this.precision=e.precision,this.polygonOffset=e.polygonOffset,this.polygonOffsetFactor=e.polygonOffsetFactor,this.polygonOffsetUnits=e.polygonOffsetUnits,this.dithering=e.dithering,this.alphaTest=e.alphaTest,this.alphaHash=e.alphaHash,this.alphaToCoverage=e.alphaToCoverage,this.premultipliedAlpha=e.premultipliedAlpha,this.forceSinglePass=e.forceSinglePass,this.allowOverride=e.allowOverride,this.visible=e.visible,this.toneMapped=e.toneMapped,this.userData=JSON.parse(JSON.stringify(e.userData)),this}dispose(){this.dispatchEvent({type:"dispose"})}set needsUpdate(e){e===!0&&this.version++}};var Tn=new U,Co=new U,rr=new U,On=new U,xo=new U,ar=new U,Mo=new U,Ur=class{constructor(e=new U,t=new U(0,0,-1)){this.origin=e,this.direction=t}set(e,t){return this.origin.copy(e),this.direction.copy(t),this}copy(e){return this.origin.copy(e.origin),this.direction.copy(e.direction),this}at(e,t){return t.copy(this.origin).addScaledVector(this.direction,e)}lookAt(e){return this.direction.copy(e).sub(this.origin).normalize(),this}recast(e){return this.origin.copy(this.at(e,Tn)),this}closestPointToPoint(e,t){t.subVectors(e,this.origin);let n=t.dot(this.direction);return n<0?t.copy(this.origin):t.copy(this.origin).addScaledVector(this.direction,n)}distanceToPoint(e){return Math.sqrt(this.distanceSqToPoint(e))}distanceSqToPoint(e){let t=Tn.subVectors(e,this.origin).dot(this.direction);return t<0?this.origin.distanceToSquared(e):(Tn.copy(this.origin).addScaledVector(this.direction,t),Tn.distanceToSquared(e))}distanceSqToSegment(e,t,n,s){Co.copy(e).add(t).multiplyScalar(.5),rr.copy(t).sub(e).normalize(),On.copy(this.origin).sub(Co);let r=e.distanceTo(t)*.5,a=-this.direction.dot(rr),o=On.dot(this.direction),A=-On.dot(rr),c=On.lengthSq(),h=Math.abs(1-a*a),d,l,f,v;if(h>0)if(d=a*A-o,l=a*o-A,v=r*h,d>=0)if(l>=-v)if(l<=v){let w=1/h;d*=w,l*=w,f=d*(d+a*l+2*o)+l*(a*d+l+2*A)+c}else l=r,d=Math.max(0,-(a*l+o)),f=-d*d+l*(l+2*A)+c;else l=-r,d=Math.max(0,-(a*l+o)),f=-d*d+l*(l+2*A)+c;else l<=-v?(d=Math.max(0,-(-a*r+o)),l=d>0?-r:Math.min(Math.max(-r,-A),r),f=-d*d+l*(l+2*A)+c):l<=v?(d=0,l=Math.min(Math.max(-r,-A),r),f=l*(l+2*A)+c):(d=Math.max(0,-(a*r+o)),l=d>0?r:Math.min(Math.max(-r,-A),r),f=-d*d+l*(l+2*A)+c);else l=a>0?-r:r,d=Math.max(0,-(a*l+o)),f=-d*d+l*(l+2*A)+c;return n&&n.copy(this.origin).addScaledVector(this.direction,d),s&&s.copy(Co).addScaledVector(rr,l),f}intersectSphere(e,t){Tn.subVectors(e.center,this.origin);let n=Tn.dot(this.direction),s=Tn.dot(Tn)-n*n,r=e.radius*e.radius;if(s>r)return null;let a=Math.sqrt(r-s),o=n-a,A=n+a;return A<0?null:o<0?this.at(A,t):this.at(o,t)}intersectsSphere(e){return e.radius<0?!1:this.distanceSqToPoint(e.center)<=e.radius*e.radius}distanceToPlane(e){let t=e.normal.dot(this.direction);if(t===0)return e.distanceToPoint(this.origin)===0?0:null;let n=-(this.origin.dot(e.normal)+e.constant)/t;return n>=0?n:null}intersectPlane(e,t){let n=this.distanceToPlane(e);return n===null?null:this.at(n,t)}intersectsPlane(e){let t=e.distanceToPoint(this.origin);return t===0||e.normal.dot(this.direction)*t<0}intersectBox(e,t){let n,s,r,a,o,A,c=1/this.direction.x,h=1/this.direction.y,d=1/this.direction.z,l=this.origin;return c>=0?(n=(e.min.x-l.x)*c,s=(e.max.x-l.x)*c):(n=(e.max.x-l.x)*c,s=(e.min.x-l.x)*c),h>=0?(r=(e.min.y-l.y)*h,a=(e.max.y-l.y)*h):(r=(e.max.y-l.y)*h,a=(e.min.y-l.y)*h),n>a||r>s||((r>n||isNaN(n))&&(n=r),(a<s||isNaN(s))&&(s=a),d>=0?(o=(e.min.z-l.z)*d,A=(e.max.z-l.z)*d):(o=(e.max.z-l.z)*d,A=(e.min.z-l.z)*d),n>A||o>s)||((o>n||n!==n)&&(n=o),(A<s||s!==s)&&(s=A),s<0)?null:this.at(n>=0?n:s,t)}intersectsBox(e){return this.intersectBox(e,Tn)!==null}intersectTriangle(e,t,n,s,r){xo.subVectors(t,e),ar.subVectors(n,e),Mo.crossVectors(xo,ar);let a=this.direction.dot(Mo),o;if(a>0){if(s)return null;o=1}else if(a<0)o=-1,a=-a;else return null;On.subVectors(this.origin,e);let A=o*this.direction.dot(ar.crossVectors(On,ar));if(A<0)return null;let c=o*this.direction.dot(xo.cross(On));if(c<0||A+c>a)return null;let h=-o*On.dot(Mo);return h<0?null:this.at(h/a,r)}applyMatrix4(e){return this.origin.applyMatrix4(e),this.direction.transformDirection(e),this}equals(e){return e.origin.equals(this.origin)&&e.direction.equals(this.direction)}clone(){return new this.constructor().copy(this)}},pi=class extends Bn{constructor(e){super(),this.isMeshBasicMaterial=!0,this.type="MeshBasicMaterial",this.color=new Le(16777215),this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.specularMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new vn,this.combine=$r,this.reflectivity=1,this.refractionRatio=.98,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.lightMap=e.lightMap,this.lightMapIntensity=e.lightMapIntensity,this.aoMap=e.aoMap,this.aoMapIntensity=e.aoMapIntensity,this.specularMap=e.specularMap,this.alphaMap=e.alphaMap,this.envMap=e.envMap,this.envMapRotation.copy(e.envMapRotation),this.combine=e.combine,this.reflectivity=e.reflectivity,this.refractionRatio=e.refractionRatio,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.wireframeLinecap=e.wireframeLinecap,this.wireframeLinejoin=e.wireframeLinejoin,this.fog=e.fog,this}},nc=new nt,oi=new Ur,or=new Zn,ic=new U,Ar=new U,cr=new U,lr=new U,yo=new U,hr=new U,sc=new U,ur=new U,Je=class extends kt{constructor(e=new Vt,t=new pi){super(),this.isMesh=!0,this.type="Mesh",this.geometry=e,this.material=t,this.morphTargetDictionary=void 0,this.morphTargetInfluences=void 0,this.count=1,this.updateMorphTargets()}copy(e,t){return super.copy(e,t),e.morphTargetInfluences!==void 0&&(this.morphTargetInfluences=e.morphTargetInfluences.slice()),e.morphTargetDictionary!==void 0&&(this.morphTargetDictionary=Object.assign({},e.morphTargetDictionary)),this.material=Array.isArray(e.material)?e.material.slice():e.material,this.geometry=e.geometry,this}updateMorphTargets(){let t=this.geometry.morphAttributes,n=Object.keys(t);if(n.length>0){let s=t[n[0]];if(s!==void 0){this.morphTargetInfluences=[],this.morphTargetDictionary={};for(let r=0,a=s.length;r<a;r++){let o=s[r].name||String(r);this.morphTargetInfluences.push(0),this.morphTargetDictionary[o]=r}}}}getVertexPosition(e,t){let n=this.geometry,s=n.attributes.position,r=n.morphAttributes.position,a=n.morphTargetsRelative;t.fromBufferAttribute(s,e);let o=this.morphTargetInfluences;if(r&&o){hr.set(0,0,0);for(let A=0,c=r.length;A<c;A++){let h=o[A],d=r[A];h!==0&&(yo.fromBufferAttribute(d,e),a?hr.addScaledVector(yo,h):hr.addScaledVector(yo.sub(t),h))}t.add(hr)}return t}raycast(e,t){let n=this.geometry,s=this.material,r=this.matrixWorld;s!==void 0&&(n.boundingSphere===null&&n.computeBoundingSphere(),or.copy(n.boundingSphere),or.applyMatrix4(r),oi.copy(e.ray).recast(e.near),!(or.containsPoint(oi.origin)===!1&&(oi.intersectSphere(or,ic)===null||oi.origin.distanceToSquared(ic)>(e.far-e.near)**2))&&(nc.copy(r).invert(),oi.copy(e.ray).applyMatrix4(nc),!(n.boundingBox!==null&&oi.intersectsBox(n.boundingBox)===!1)&&this._computeIntersections(e,t,oi)))}_computeIntersections(e,t,n){let s,r=this.geometry,a=this.material,o=r.index,A=r.attributes.position,c=r.attributes.uv,h=r.attributes.uv1,d=r.attributes.normal,l=r.groups,f=r.drawRange;if(o!==null)if(Array.isArray(a))for(let v=0,w=l.length;v<w;v++){let m=l[v],u=a[m.materialIndex],_=Math.max(m.start,f.start),T=Math.min(o.count,Math.min(m.start+m.count,f.start+f.count));for(let C=_,b=T;C<b;C+=3){let M=o.getX(C),S=o.getX(C+1),g=o.getX(C+2);s=dr(this,u,e,n,c,h,d,M,S,g),s&&(s.faceIndex=Math.floor(C/3),s.face.materialIndex=m.materialIndex,t.push(s))}}else{let v=Math.max(0,f.start),w=Math.min(o.count,f.start+f.count);for(let m=v,u=w;m<u;m+=3){let _=o.getX(m),T=o.getX(m+1),C=o.getX(m+2);s=dr(this,a,e,n,c,h,d,_,T,C),s&&(s.faceIndex=Math.floor(m/3),t.push(s))}}else if(A!==void 0)if(Array.isArray(a))for(let v=0,w=l.length;v<w;v++){let m=l[v],u=a[m.materialIndex],_=Math.max(m.start,f.start),T=Math.min(A.count,Math.min(m.start+m.count,f.start+f.count));for(let C=_,b=T;C<b;C+=3){let M=C,S=C+1,g=C+2;s=dr(this,u,e,n,c,h,d,M,S,g),s&&(s.faceIndex=Math.floor(C/3),s.face.materialIndex=m.materialIndex,t.push(s))}}else{let v=Math.max(0,f.start),w=Math.min(A.count,f.start+f.count);for(let m=v,u=w;m<u;m+=3){let _=m,T=m+1,C=m+2;s=dr(this,a,e,n,c,h,d,_,T,C),s&&(s.faceIndex=Math.floor(m/3),t.push(s))}}}};function Ih(i,e,t,n,s,r,a,o){let A;if(e.side===gt?A=n.intersectTriangle(a,r,s,!0,o):A=n.intersectTriangle(s,r,a,e.side===Qt,o),A===null)return null;ur.copy(o),ur.applyMatrix4(i.matrixWorld);let c=t.ray.origin.distanceTo(ur);return c<t.near||c>t.far?null:{distance:c,point:ur.clone(),object:i}}function dr(i,e,t,n,s,r,a,o,A,c){i.getVertexPosition(o,Ar),i.getVertexPosition(A,cr),i.getVertexPosition(c,lr);let h=Ih(i,e,t,n,Ar,cr,lr,sc);if(h){let d=new U;Gn.getBarycoord(sc,Ar,cr,lr,d),s&&(h.uv=Gn.getInterpolatedAttribute(s,o,A,c,d,new Ge)),r&&(h.uv1=Gn.getInterpolatedAttribute(r,o,A,c,d,new Ge)),a&&(h.normal=Gn.getInterpolatedAttribute(a,o,A,c,d,new U),h.normal.dot(n.direction)>0&&h.normal.multiplyScalar(-1));let l={a:o,b:A,c,normal:new U,materialIndex:0};Gn.getNormal(Ar,cr,lr,l.normal),h.face=l,h.barycoord=d}return h}var vs=class extends Rt{constructor(e=null,t=1,n=1,s,r,a,o,A,c=bt,h=bt,d,l){super(null,a,o,A,c,h,s,r,d,l),this.isDataTexture=!0,this.image={data:e,width:t,height:n},this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1}};var Ps=class extends Tt{constructor(e,t,n,s=1){super(e,t,n),this.isInstancedBufferAttribute=!0,this.meshPerAttribute=s}copy(e){return super.copy(e),this.meshPerAttribute=e.meshPerAttribute,this}toJSON(){let e=super.toJSON();return e.meshPerAttribute=this.meshPerAttribute,e.isInstancedBufferAttribute=!0,e}},Ri=new nt,rc=new nt,fr=[],ac=new Pn,Dh=new nt,is=new Je,ss=new Zn,ws=class extends Je{constructor(e,t,n){super(e,t),this.isInstancedMesh=!0,this.instanceMatrix=new Ps(new Float32Array(n*16),16),this.instanceColor=null,this.morphTexture=null,this.count=n,this.boundingBox=null,this.boundingSphere=null;for(let s=0;s<n;s++)this.setMatrixAt(s,Dh)}computeBoundingBox(){let e=this.geometry,t=this.count;this.boundingBox===null&&(this.boundingBox=new Pn),e.boundingBox===null&&e.computeBoundingBox(),this.boundingBox.makeEmpty();for(let n=0;n<t;n++)this.getMatrixAt(n,Ri),ac.copy(e.boundingBox).applyMatrix4(Ri),this.boundingBox.union(ac)}computeBoundingSphere(){let e=this.geometry,t=this.count;this.boundingSphere===null&&(this.boundingSphere=new Zn),e.boundingSphere===null&&e.computeBoundingSphere(),this.boundingSphere.makeEmpty();for(let n=0;n<t;n++)this.getMatrixAt(n,Ri),ss.copy(e.boundingSphere).applyMatrix4(Ri),this.boundingSphere.union(ss)}copy(e,t){return super.copy(e,t),this.instanceMatrix.copy(e.instanceMatrix),e.morphTexture!==null&&(this.morphTexture=e.morphTexture.clone()),e.instanceColor!==null&&(this.instanceColor=e.instanceColor.clone()),this.count=e.count,e.boundingBox!==null&&(this.boundingBox=e.boundingBox.clone()),e.boundingSphere!==null&&(this.boundingSphere=e.boundingSphere.clone()),this}getColorAt(e,t){return this.instanceColor===null?t.setRGB(1,1,1):t.fromArray(this.instanceColor.array,e*3)}getMatrixAt(e,t){return t.fromArray(this.instanceMatrix.array,e*16)}getMorphAt(e,t){let n=t.morphTargetInfluences,s=this.morphTexture.source.data.data,r=n.length+1,a=e*r+1;for(let o=0;o<n.length;o++)n[o]=s[a+o]}raycast(e,t){let n=this.matrixWorld,s=this.count;if(is.geometry=this.geometry,is.material=this.material,is.material!==void 0&&(this.boundingSphere===null&&this.computeBoundingSphere(),ss.copy(this.boundingSphere),ss.applyMatrix4(n),e.ray.intersectsSphere(ss)!==!1))for(let r=0;r<s;r++){this.getMatrixAt(r,Ri),rc.multiplyMatrices(n,Ri),is.matrixWorld=rc,is.raycast(e,fr);for(let a=0,o=fr.length;a<o;a++){let A=fr[a];A.instanceId=r,A.object=this,t.push(A)}fr.length=0}}setColorAt(e,t){return this.instanceColor===null&&(this.instanceColor=new Ps(new Float32Array(this.instanceMatrix.count*3).fill(1),3)),t.toArray(this.instanceColor.array,e*3),this}setMatrixAt(e,t){return t.toArray(this.instanceMatrix.array,e*16),this}setMorphAt(e,t){let n=t.morphTargetInfluences,s=n.length+1;this.morphTexture===null&&(this.morphTexture=new vs(new Float32Array(s*this.count),s,this.count,aa,tn));let r=this.morphTexture.source.data.data,a=0;for(let c=0;c<n.length;c++)a+=n[c];let o=this.geometry.morphTargetsRelative?1:1-a,A=s*e;return r[A]=o,r.set(n,A+1),this}updateMorphTargets(){}dispose(){this.dispatchEvent({type:"dispose"}),this.morphTexture!==null&&(this.morphTexture.dispose(),this.morphTexture=null)}},bo=new U,Lh=new U,Rh=new Re,pn=class{constructor(e=new U(1,0,0),t=0){this.isPlane=!0,this.normal=e,this.constant=t}set(e,t){return this.normal.copy(e),this.constant=t,this}setComponents(e,t,n,s){return this.normal.set(e,t,n),this.constant=s,this}setFromNormalAndCoplanarPoint(e,t){return this.normal.copy(e),this.constant=-t.dot(this.normal),this}setFromCoplanarPoints(e,t,n){let s=bo.subVectors(n,t).cross(Lh.subVectors(e,t)).normalize();return this.setFromNormalAndCoplanarPoint(s,e),this}copy(e){return this.normal.copy(e.normal),this.constant=e.constant,this}normalize(){let e=1/this.normal.length();return this.normal.multiplyScalar(e),this.constant*=e,this}negate(){return this.constant*=-1,this.normal.negate(),this}distanceToPoint(e){return this.normal.dot(e)+this.constant}distanceToSphere(e){return this.distanceToPoint(e.center)-e.radius}projectPoint(e,t){return t.copy(e).addScaledVector(this.normal,-this.distanceToPoint(e))}intersectLine(e,t,n=!0){let s=e.delta(bo),r=this.normal.dot(s);if(r===0)return this.distanceToPoint(e.start)===0?t.copy(e.start):null;let a=-(e.start.dot(this.normal)+this.constant)/r;return n===!0&&(a<0||a>1)?null:t.copy(e.start).addScaledVector(s,a)}intersectsLine(e){let t=this.distanceToPoint(e.start),n=this.distanceToPoint(e.end);return t<0&&n>0||n<0&&t>0}intersectsBox(e){return e.intersectsPlane(this)}intersectsSphere(e){return e.intersectsPlane(this)}coplanarPoint(e){return e.copy(this.normal).multiplyScalar(-this.constant)}applyMatrix4(e,t){let n=t||Rh.getNormalMatrix(e),s=this.coplanarPoint(bo).applyMatrix4(e),r=this.normal.applyMatrix3(n).normalize();return this.constant=-s.dot(r),this}translate(e){return this.constant-=e.dot(this.normal),this}equals(e){return e.normal.equals(this.normal)&&e.constant===this.constant}clone(){return new this.constructor().copy(this)}},Ai=new Zn,Uh=new Ge(.5,.5),pr=new U,Gi=class{constructor(e=new pn,t=new pn,n=new pn,s=new pn,r=new pn,a=new pn){this.planes=[e,t,n,s,r,a]}set(e,t,n,s,r,a){let o=this.planes;return o[0].copy(e),o[1].copy(t),o[2].copy(n),o[3].copy(s),o[4].copy(r),o[5].copy(a),this}copy(e){let t=this.planes;for(let n=0;n<6;n++)t[n].copy(e.planes[n]);return this}setFromProjectionMatrix(e,t=cn,n=!1){let s=this.planes,r=e.elements,a=r[0],o=r[1],A=r[2],c=r[3],h=r[4],d=r[5],l=r[6],f=r[7],v=r[8],w=r[9],m=r[10],u=r[11],_=r[12],T=r[13],C=r[14],b=r[15];if(s[0].setComponents(c-a,f-h,u-v,b-_).normalize(),s[1].setComponents(c+a,f+h,u+v,b+_).normalize(),s[2].setComponents(c+o,f+d,u+w,b+T).normalize(),s[3].setComponents(c-o,f-d,u-w,b-T).normalize(),n)s[4].setComponents(A,l,m,C).normalize(),s[5].setComponents(c-A,f-l,u-m,b-C).normalize();else if(s[4].setComponents(c-A,f-l,u-m,b-C).normalize(),t===cn)s[5].setComponents(c+A,f+l,u+m,b+C).normalize();else if(t===Ni)s[5].setComponents(A,l,m,C).normalize();else throw new Error("THREE.Frustum.setFromProjectionMatrix(): Invalid coordinate system: "+t);return this}intersectsObject(e){if(e.boundingSphere!==void 0)e.boundingSphere===null&&e.computeBoundingSphere(),Ai.copy(e.boundingSphere).applyMatrix4(e.matrixWorld);else{let t=e.geometry;t.boundingSphere===null&&t.computeBoundingSphere(),Ai.copy(t.boundingSphere).applyMatrix4(e.matrixWorld)}return this.intersectsSphere(Ai)}intersectsSprite(e){Ai.center.set(0,0,0);let t=Uh.distanceTo(e.center);return Ai.radius=.7071067811865476+t,Ai.applyMatrix4(e.matrixWorld),this.intersectsSphere(Ai)}intersectsSphere(e){let t=this.planes,n=e.center,s=-e.radius;for(let r=0;r<6;r++)if(t[r].distanceToPoint(n)<s)return!1;return!0}intersectsBox(e){let t=this.planes;for(let n=0;n<6;n++){let s=t[n];if(pr.x=s.normal.x>0?e.max.x:e.min.x,pr.y=s.normal.y>0?e.max.y:e.min.y,pr.z=s.normal.z>0?e.max.z:e.min.z,s.distanceToPoint(pr)<0)return!1}return!0}containsPoint(e){let t=this.planes;for(let n=0;n<6;n++)if(t[n].distanceToPoint(e)<0)return!1;return!0}clone(){return new this.constructor().copy(this)}};var Cs=class extends Rt{constructor(e=[],t=Yn,n,s,r,a,o,A,c,h){super(e,t,n,s,r,a,o,A,c,h),this.isCubeTexture=!0,this.flipY=!1}get images(){return this.image}set images(e){this.image=e}};var In=class extends Rt{constructor(e,t,n=ln,s,r,a,o=bt,A=bt,c,h=mn,d=1){if(h!==mn&&h!==qn)throw new Error("THREE.DepthTexture: format must be either THREE.DepthFormat or THREE.DepthStencilFormat");let l={width:e,height:t,depth:d};super(l,s,r,a,o,A,h,n,c),this.isDepthTexture=!0,this.flipY=!1,this.generateMipmaps=!1,this.compareFunction=null}copy(e){return super.copy(e),this.source=new Oi(Object.assign({},e.image)),this.compareFunction=e.compareFunction,this}toJSON(e){let t=super.toJSON(e);return this.compareFunction!==null&&(t.compareFunction=this.compareFunction),t}},Fr=class extends In{constructor(e,t=ln,n=Yn,s,r,a=bt,o=bt,A,c=mn){let h={width:e,height:e,depth:1},d=[h,h,h,h,h,h];super(e,e,t,n,s,r,a,o,A,c),this.image=d,this.isCubeDepthTexture=!0,this.isCubeTexture=!0}get images(){return this.image}set images(e){this.image=e}},xs=class extends Rt{constructor(e=null){super(),this.sourceTexture=e,this.isExternalTexture=!0}copy(e){return super.copy(e),this.sourceTexture=e.sourceTexture,this}},en=class i extends Vt{constructor(e=1,t=1,n=1,s=1,r=1,a=1){super(),this.type="BoxGeometry",this.parameters={width:e,height:t,depth:n,widthSegments:s,heightSegments:r,depthSegments:a};let o=this;s=Math.floor(s),r=Math.floor(r),a=Math.floor(a);let A=[],c=[],h=[],d=[],l=0,f=0;v("z","y","x",-1,-1,n,t,e,a,r,0),v("z","y","x",1,-1,n,t,-e,a,r,1),v("x","z","y",1,1,e,n,t,s,a,2),v("x","z","y",1,-1,e,n,-t,s,a,3),v("x","y","z",1,-1,e,t,n,s,r,4),v("x","y","z",-1,-1,e,t,-n,s,r,5),this.setIndex(A),this.setAttribute("position",new Nt(c,3)),this.setAttribute("normal",new Nt(h,3)),this.setAttribute("uv",new Nt(d,2));function v(w,m,u,_,T,C,b,M,S,g,y){let B=C/S,E=b/g,F=C/2,j=b/2,J=M/2,N=S+1,W=g+1,H=0,K=0,$=new U;for(let oe=0;oe<W;oe++){let le=oe*E-j;for(let me=0;me<N;me++){let We=me*B-F;$[w]=We*_,$[m]=le*T,$[u]=J,c.push($.x,$.y,$.z),$[w]=0,$[m]=0,$[u]=M>0?1:-1,h.push($.x,$.y,$.z),d.push(me/S),d.push(1-oe/g),H+=1}}for(let oe=0;oe<g;oe++)for(let le=0;le<S;le++){let me=l+le+N*oe,We=l+le+N*(oe+1),st=l+(le+1)+N*(oe+1),Ze=l+(le+1)+N*oe;A.push(me,We,Ze),A.push(We,st,Ze),K+=6}o.addGroup(f,K,y),f+=K,l+=H}}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.width,e.height,e.depth,e.widthSegments,e.heightSegments,e.depthSegments)}};var jn=class i extends Vt{constructor(e=1,t=1,n=1,s=1){super(),this.type="PlaneGeometry",this.parameters={width:e,height:t,widthSegments:n,heightSegments:s};let r=e/2,a=t/2,o=Math.floor(n),A=Math.floor(s),c=o+1,h=A+1,d=e/o,l=t/A,f=[],v=[],w=[],m=[];for(let u=0;u<h;u++){let _=u*l-a;for(let T=0;T<c;T++){let C=T*d-r;v.push(C,-_,0),w.push(0,0,1),m.push(T/o),m.push(1-u/A)}}for(let u=0;u<A;u++)for(let _=0;_<o;_++){let T=_+c*u,C=_+c*(u+1),b=_+1+c*(u+1),M=_+1+c*u;f.push(T,C,M),f.push(C,b,M)}this.setIndex(f),this.setAttribute("position",new Nt(v,3)),this.setAttribute("normal",new Nt(w,3)),this.setAttribute("uv",new Nt(m,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.width,e.height,e.widthSegments,e.heightSegments)}};var Ms=class i extends Vt{constructor(e=1,t=32,n=16,s=0,r=Math.PI*2,a=0,o=Math.PI){super(),this.type="SphereGeometry",this.parameters={radius:e,widthSegments:t,heightSegments:n,phiStart:s,phiLength:r,thetaStart:a,thetaLength:o},t=Math.max(3,Math.floor(t)),n=Math.max(2,Math.floor(n));let A=Math.min(a+o,Math.PI),c=0,h=[],d=new U,l=new U,f=[],v=[],w=[],m=[];for(let u=0;u<=n;u++){let _=[],T=u/n,C=a+T*o,b=e*Math.cos(C),M=Math.sqrt(e*e-b*b),S=0;u===0&&a===0?S=.5/t:u===n&&A===Math.PI&&(S=-.5/t);for(let g=0;g<=t;g++){let y=g/t,B=s+y*r;d.x=-M*Math.cos(B),d.y=b,d.z=M*Math.sin(B),v.push(d.x,d.y,d.z),l.copy(d).normalize(),w.push(l.x,l.y,l.z),m.push(y+S,1-T),_.push(c++)}h.push(_)}for(let u=0;u<n;u++)for(let _=0;_<t;_++){let T=h[u][_+1],C=h[u][_],b=h[u+1][_],M=h[u+1][_+1];(u!==0||a>0)&&f.push(T,C,M),(u!==n-1||A<Math.PI)&&f.push(C,b,M)}this.setIndex(f),this.setAttribute("position",new Nt(v,3)),this.setAttribute("normal",new Nt(w,3)),this.setAttribute("uv",new Nt(m,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.radius,e.widthSegments,e.heightSegments,e.phiStart,e.phiLength,e.thetaStart,e.thetaLength)}};function vi(i){let e={};for(let t in i){e[t]={};for(let n in i[t]){let s=i[t][n];if(oc(s))s.isRenderTargetTexture?(Te("UniformsUtils: Textures of render targets cannot be cloned via cloneUniforms() or mergeUniforms()."),e[t][n]=null):e[t][n]=s.clone();else if(Array.isArray(s))if(oc(s[0])){let r=[];for(let a=0,o=s.length;a<o;a++)r[a]=s[a].clone();e[t][n]=r}else e[t][n]=s.slice();else e[t][n]=s}}return e}function Ft(i){let e={};for(let t=0;t<i.length;t++){let n=vi(i[t]);for(let s in n)e[s]=n[s]}return e}function oc(i){return i&&(i.isColor||i.isMatrix3||i.isMatrix4||i.isVector2||i.isVector3||i.isVector4||i.isTexture||i.isQuaternion)}function Fh(i){let e=[];for(let t=0;t<i.length;t++)e.push(i[t].clone());return e}function tA(i){let e=i.getRenderTarget();return e===null?i.outputColorSpace:e.isXRRenderTarget===!0?e.texture.colorSpace:Oe.workingColorSpace}var Kc={clone:vi,merge:Ft},zh=`void main() {
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,Nh=`void main() {
	gl_FragColor = vec4( 1.0, 0.0, 0.0, 1.0 );
}`,Ct=class extends Bn{constructor(e){super(),this.isShaderMaterial=!0,this.type="ShaderMaterial",this.defines={},this.uniforms={},this.uniformsGroups=[],this.vertexShader=zh,this.fragmentShader=Nh,this.linewidth=1,this.wireframe=!1,this.wireframeLinewidth=1,this.fog=!1,this.lights=!1,this.clipping=!1,this.forceSinglePass=!0,this.extensions={clipCullDistance:!1,multiDraw:!1},this.defaultAttributeValues={color:[1,1,1],uv:[0,0],uv1:[0,0]},this.index0AttributeName=void 0,this.uniformsNeedUpdate=!1,this.glslVersion=null,e!==void 0&&this.setValues(e)}copy(e){return super.copy(e),this.fragmentShader=e.fragmentShader,this.vertexShader=e.vertexShader,this.uniforms=vi(e.uniforms),this.uniformsGroups=Fh(e.uniformsGroups),this.defines=Object.assign({},e.defines),this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.fog=e.fog,this.lights=e.lights,this.clipping=e.clipping,this.extensions=Object.assign({},e.extensions),this.glslVersion=e.glslVersion,this.defaultAttributeValues=Object.assign({},e.defaultAttributeValues),this.index0AttributeName=e.index0AttributeName,this.uniformsNeedUpdate=e.uniformsNeedUpdate,this}toJSON(e){let t=super.toJSON(e);t.glslVersion=this.glslVersion,t.uniforms={};for(let s in this.uniforms){let a=this.uniforms[s].value;a&&a.isTexture?t.uniforms[s]={type:"t",value:a.toJSON(e).uuid}:a&&a.isColor?t.uniforms[s]={type:"c",value:a.getHex()}:a&&a.isVector2?t.uniforms[s]={type:"v2",value:a.toArray()}:a&&a.isVector3?t.uniforms[s]={type:"v3",value:a.toArray()}:a&&a.isVector4?t.uniforms[s]={type:"v4",value:a.toArray()}:a&&a.isMatrix3?t.uniforms[s]={type:"m3",value:a.toArray()}:a&&a.isMatrix4?t.uniforms[s]={type:"m4",value:a.toArray()}:t.uniforms[s]={value:a}}Object.keys(this.defines).length>0&&(t.defines=this.defines),t.vertexShader=this.vertexShader,t.fragmentShader=this.fragmentShader,t.lights=this.lights,t.clipping=this.clipping;let n={};for(let s in this.extensions)this.extensions[s]===!0&&(n[s]=!0);return Object.keys(n).length>0&&(t.extensions=n),t}fromJSON(e,t){if(super.fromJSON(e,t),e.uniforms!==void 0)for(let n in e.uniforms){let s=e.uniforms[n];switch(this.uniforms[n]={},s.type){case"t":this.uniforms[n].value=t[s.value]||null;break;case"c":this.uniforms[n].value=new Le().setHex(s.value);break;case"v2":this.uniforms[n].value=new Ge().fromArray(s.value);break;case"v3":this.uniforms[n].value=new U().fromArray(s.value);break;case"v4":this.uniforms[n].value=new ot().fromArray(s.value);break;case"m3":this.uniforms[n].value=new Re().fromArray(s.value);break;case"m4":this.uniforms[n].value=new nt().fromArray(s.value);break;default:this.uniforms[n].value=s.value}}if(e.defines!==void 0&&(this.defines=e.defines),e.vertexShader!==void 0&&(this.vertexShader=e.vertexShader),e.fragmentShader!==void 0&&(this.fragmentShader=e.fragmentShader),e.glslVersion!==void 0&&(this.glslVersion=e.glslVersion),e.extensions!==void 0)for(let n in e.extensions)this.extensions[n]=e.extensions[n];return e.lights!==void 0&&(this.lights=e.lights),e.clipping!==void 0&&(this.clipping=e.clipping),this}},zr=class extends Ct{constructor(e){super(e),this.isRawShaderMaterial=!0,this.type="RawShaderMaterial"}},mi=class extends Bn{constructor(e){super(),this.isMeshStandardMaterial=!0,this.type="MeshStandardMaterial",this.defines={STANDARD:""},this.color=new Le(16777215),this.roughness=1,this.metalness=0,this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.emissive=new Le(0),this.emissiveIntensity=1,this.emissiveMap=null,this.bumpMap=null,this.bumpScale=1,this.normalMap=null,this.normalMapType=Hs,this.normalScale=new Ge(1,1),this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.roughnessMap=null,this.metalnessMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new vn,this.envMapIntensity=1,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.flatShading=!1,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.defines={STANDARD:""},this.color.copy(e.color),this.roughness=e.roughness,this.metalness=e.metalness,this.map=e.map,this.lightMap=e.lightMap,this.lightMapIntensity=e.lightMapIntensity,this.aoMap=e.aoMap,this.aoMapIntensity=e.aoMapIntensity,this.emissive.copy(e.emissive),this.emissiveMap=e.emissiveMap,this.emissiveIntensity=e.emissiveIntensity,this.bumpMap=e.bumpMap,this.bumpScale=e.bumpScale,this.normalMap=e.normalMap,this.normalMapType=e.normalMapType,this.normalScale.copy(e.normalScale),this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.roughnessMap=e.roughnessMap,this.metalnessMap=e.metalnessMap,this.alphaMap=e.alphaMap,this.envMap=e.envMap,this.envMapRotation.copy(e.envMapRotation),this.envMapIntensity=e.envMapIntensity,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.wireframeLinecap=e.wireframeLinecap,this.wireframeLinejoin=e.wireframeLinejoin,this.flatShading=e.flatShading,this.fog=e.fog,this}},ys=class extends mi{constructor(e){super(),this.isMeshPhysicalMaterial=!0,this.defines={STANDARD:"",PHYSICAL:""},this.type="MeshPhysicalMaterial",this.anisotropyRotation=0,this.anisotropyMap=null,this.clearcoatMap=null,this.clearcoatRoughness=0,this.clearcoatRoughnessMap=null,this.clearcoatNormalScale=new Ge(1,1),this.clearcoatNormalMap=null,this.ior=1.5,Object.defineProperty(this,"reflectivity",{get:function(){return He(2.5*(this.ior-1)/(this.ior+1),0,1)},set:function(t){this.ior=(1+.4*t)/(1-.4*t)}}),this.iridescenceMap=null,this.iridescenceIOR=1.3,this.iridescenceThicknessRange=[100,400],this.iridescenceThicknessMap=null,this.sheenColor=new Le(0),this.sheenColorMap=null,this.sheenRoughness=1,this.sheenRoughnessMap=null,this.transmissionMap=null,this.thickness=0,this.thicknessMap=null,this.attenuationDistance=1/0,this.attenuationColor=new Le(1,1,1),this.specularIntensity=1,this.specularIntensityMap=null,this.specularColor=new Le(1,1,1),this.specularColorMap=null,this._anisotropy=0,this._clearcoat=0,this._dispersion=0,this._iridescence=0,this._sheen=0,this._transmission=0,this.setValues(e)}get anisotropy(){return this._anisotropy}set anisotropy(e){this._anisotropy>0!=e>0&&this.version++,this._anisotropy=e}get clearcoat(){return this._clearcoat}set clearcoat(e){this._clearcoat>0!=e>0&&this.version++,this._clearcoat=e}get iridescence(){return this._iridescence}set iridescence(e){this._iridescence>0!=e>0&&this.version++,this._iridescence=e}get dispersion(){return this._dispersion}set dispersion(e){this._dispersion>0!=e>0&&this.version++,this._dispersion=e}get sheen(){return this._sheen}set sheen(e){this._sheen>0!=e>0&&this.version++,this._sheen=e}get transmission(){return this._transmission}set transmission(e){this._transmission>0!=e>0&&this.version++,this._transmission=e}copy(e){return super.copy(e),this.defines={STANDARD:"",PHYSICAL:""},this.anisotropy=e.anisotropy,this.anisotropyRotation=e.anisotropyRotation,this.anisotropyMap=e.anisotropyMap,this.clearcoat=e.clearcoat,this.clearcoatMap=e.clearcoatMap,this.clearcoatRoughness=e.clearcoatRoughness,this.clearcoatRoughnessMap=e.clearcoatRoughnessMap,this.clearcoatNormalMap=e.clearcoatNormalMap,this.clearcoatNormalScale.copy(e.clearcoatNormalScale),this.dispersion=e.dispersion,this.ior=e.ior,this.iridescence=e.iridescence,this.iridescenceMap=e.iridescenceMap,this.iridescenceIOR=e.iridescenceIOR,this.iridescenceThicknessRange=[...e.iridescenceThicknessRange],this.iridescenceThicknessMap=e.iridescenceThicknessMap,this.sheen=e.sheen,this.sheenColor.copy(e.sheenColor),this.sheenColorMap=e.sheenColorMap,this.sheenRoughness=e.sheenRoughness,this.sheenRoughnessMap=e.sheenRoughnessMap,this.transmission=e.transmission,this.transmissionMap=e.transmissionMap,this.thickness=e.thickness,this.thicknessMap=e.thicknessMap,this.attenuationDistance=e.attenuationDistance,this.attenuationColor.copy(e.attenuationColor),this.specularIntensity=e.specularIntensity,this.specularIntensityMap=e.specularIntensityMap,this.specularColor.copy(e.specularColor),this.specularColorMap=e.specularColorMap,this}};var bs=class extends Bn{constructor(e){super(),this.isMeshLambertMaterial=!0,this.type="MeshLambertMaterial",this.color=new Le(16777215),this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.emissive=new Le(0),this.emissiveIntensity=1,this.emissiveMap=null,this.bumpMap=null,this.bumpScale=1,this.normalMap=null,this.normalMapType=Hs,this.normalScale=new Ge(1,1),this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.specularMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new vn,this.combine=$r,this.reflectivity=1,this.envMapIntensity=1,this.refractionRatio=.98,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.flatShading=!1,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.lightMap=e.lightMap,this.lightMapIntensity=e.lightMapIntensity,this.aoMap=e.aoMap,this.aoMapIntensity=e.aoMapIntensity,this.emissive.copy(e.emissive),this.emissiveMap=e.emissiveMap,this.emissiveIntensity=e.emissiveIntensity,this.bumpMap=e.bumpMap,this.bumpScale=e.bumpScale,this.normalMap=e.normalMap,this.normalMapType=e.normalMapType,this.normalScale.copy(e.normalScale),this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.specularMap=e.specularMap,this.alphaMap=e.alphaMap,this.envMap=e.envMap,this.envMapRotation.copy(e.envMapRotation),this.combine=e.combine,this.reflectivity=e.reflectivity,this.envMapIntensity=e.envMapIntensity,this.refractionRatio=e.refractionRatio,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.wireframeLinecap=e.wireframeLinecap,this.wireframeLinejoin=e.wireframeLinejoin,this.flatShading=e.flatShading,this.fog=e.fog,this}},Nr=class extends Bn{constructor(e){super(),this.isMeshDepthMaterial=!0,this.type="MeshDepthMaterial",this.depthPacking=Fc,this.map=null,this.alphaMap=null,this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.wireframe=!1,this.wireframeLinewidth=1,this.setValues(e)}copy(e){return super.copy(e),this.depthPacking=e.depthPacking,this.map=e.map,this.alphaMap=e.alphaMap,this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this}},kr=class extends Bn{constructor(e){super(),this.isMeshDistanceMaterial=!0,this.type="MeshDistanceMaterial",this.map=null,this.alphaMap=null,this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.setValues(e)}copy(e){return super.copy(e),this.map=e.map,this.alphaMap=e.alphaMap,this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this}};function mr(i,e){return!i||i.constructor===e?i:typeof e.BYTES_PER_ELEMENT=="number"?new e(i):Array.prototype.slice.call(i)}var Vn=class{constructor(e,t,n,s){this.parameterPositions=e,this._cachedIndex=0,this.resultBuffer=s!==void 0?s:new t.constructor(n),this.sampleValues=t,this.valueSize=n,this.settings=null,this.DefaultSettings_={}}evaluate(e){let t=this.parameterPositions,n=this._cachedIndex,s=t[n],r=t[n-1];n:{e:{let a;t:{i:if(!(e<s)){for(let o=n+2;;){if(s===void 0){if(e<r)break i;return n=t.length,this._cachedIndex=n,this.copySampleValue_(n-1)}if(n===o)break;if(r=s,s=t[++n],e<s)break e}a=t.length;break t}if(!(e>=r)){let o=t[1];e<o&&(n=2,r=o);for(let A=n-2;;){if(r===void 0)return this._cachedIndex=0,this.copySampleValue_(0);if(n===A)break;if(s=r,r=t[--n-1],e>=r)break e}a=n,n=0;break t}break n}for(;n<a;){let o=n+a>>>1;e<t[o]?a=o:n=o+1}if(s=t[n],r=t[n-1],r===void 0)return this._cachedIndex=0,this.copySampleValue_(0);if(s===void 0)return n=t.length,this._cachedIndex=n,this.copySampleValue_(n-1)}this._cachedIndex=n,this.intervalChanged_(n,r,s)}return this.interpolate_(n,r,e,s)}getSettings_(){return this.settings||this.DefaultSettings_}copySampleValue_(e){let t=this.resultBuffer,n=this.sampleValues,s=this.valueSize,r=e*s;for(let a=0;a!==s;++a)t[a]=n[r+a];return t}interpolate_(){throw new Error("THREE.Interpolant: Call to abstract method.")}intervalChanged_(){}},Qr=class extends Vn{constructor(e,t,n,s){super(e,t,n,s),this._weightPrev=-0,this._offsetPrev=-0,this._weightNext=-0,this._offsetNext=-0,this.DefaultSettings_={endingStart:So,endingEnd:So}}intervalChanged_(e,t,n){let s=this.parameterPositions,r=e-2,a=e+1,o=s[r],A=s[a];if(o===void 0)switch(this.getSettings_().endingStart){case Eo:r=e,o=2*t-n;break;case Bo:r=s.length-2,o=t+s[r]-s[r+1];break;default:r=e,o=n}if(A===void 0)switch(this.getSettings_().endingEnd){case Eo:a=e,A=2*n-t;break;case Bo:a=1,A=n+s[1]-s[0];break;default:a=e-1,A=t}let c=(n-t)*.5,h=this.valueSize;this._weightPrev=c/(t-o),this._weightNext=c/(A-n),this._offsetPrev=r*h,this._offsetNext=a*h}interpolate_(e,t,n,s){let r=this.resultBuffer,a=this.sampleValues,o=this.valueSize,A=e*o,c=A-o,h=this._offsetPrev,d=this._offsetNext,l=this._weightPrev,f=this._weightNext,v=(n-t)/(s-t),w=v*v,m=w*v,u=-l*m+2*l*w-l*v,_=(1+l)*m+(-1.5-2*l)*w+(-.5+l)*v+1,T=(-1-f)*m+(1.5+f)*w+.5*v,C=f*m-f*w;for(let b=0;b!==o;++b)r[b]=u*a[h+b]+_*a[c+b]+T*a[A+b]+C*a[d+b];return r}},Or=class extends Vn{constructor(e,t,n,s){super(e,t,n,s)}interpolate_(e,t,n,s){let r=this.resultBuffer,a=this.sampleValues,o=this.valueSize,A=e*o,c=A-o,h=(n-t)/(s-t),d=1-h;for(let l=0;l!==o;++l)r[l]=a[c+l]*d+a[A+l]*h;return r}},Hr=class extends Vn{constructor(e,t,n,s){super(e,t,n,s)}interpolate_(e){return this.copySampleValue_(e-1)}},Gr=class extends Vn{interpolate_(e,t,n,s){let r=this.resultBuffer,a=this.sampleValues,o=this.valueSize,A=e*o,c=A-o,h=this.inTangents,d=this.outTangents;if(!h||!d){let v=(n-t)/(s-t),w=1-v;for(let m=0;m!==o;++m)r[m]=a[c+m]*w+a[A+m]*v;return r}let l=o*2,f=e-1;for(let v=0;v!==o;++v){let w=a[c+v],m=a[A+v],u=f*l+v*2,_=d[u],T=d[u+1],C=e*l+v*2,b=h[C],M=h[C+1],S=(n-t)/(s-t),g,y,B,E,F;for(let j=0;j<8;j++){g=S*S,y=g*S,B=1-S,E=B*B,F=E*B;let N=F*t+3*E*S*_+3*B*g*b+y*s-n;if(Math.abs(N)<1e-10)break;let W=3*E*(_-t)+6*B*S*(b-_)+3*g*(s-b);if(Math.abs(W)<1e-10)break;S=S-N/W,S=Math.max(0,Math.min(1,S))}r[v]=F*w+3*E*S*T+3*B*g*M+y*m}return r}},Jt=class{constructor(e,t,n,s){if(e===void 0)throw new Error("THREE.KeyframeTrack: track name is undefined");if(t===void 0||t.length===0)throw new Error("THREE.KeyframeTrack: no keyframes in track named "+e);this.name=e,this.times=mr(t,this.TimeBufferType),this.values=mr(n,this.ValueBufferType),this.setInterpolation(s||this.DefaultInterpolation)}static toJSON(e){let t=e.constructor,n;if(t.toJSON!==this.toJSON)n=t.toJSON(e);else{n={name:e.name,times:mr(e.times,Array),values:mr(e.values,Array)};let s=e.getInterpolation();s!==e.DefaultInterpolation&&(n.interpolation=s)}return n.type=e.ValueTypeName,n}InterpolantFactoryMethodDiscrete(e){return new Hr(this.times,this.values,this.getValueSize(),e)}InterpolantFactoryMethodLinear(e){return new Or(this.times,this.values,this.getValueSize(),e)}InterpolantFactoryMethodSmooth(e){return new Qr(this.times,this.values,this.getValueSize(),e)}InterpolantFactoryMethodBezier(e){let t=new Gr(this.times,this.values,this.getValueSize(),e);return this.settings&&(t.inTangents=this.settings.inTangents,t.outTangents=this.settings.outTangents),t}setInterpolation(e){let t;switch(e){case os:t=this.InterpolantFactoryMethodDiscrete;break;case Br:t=this.InterpolantFactoryMethodLinear;break;case Pr:t=this.InterpolantFactoryMethodSmooth;break;case To:t=this.InterpolantFactoryMethodBezier;break}if(t===void 0){let n="unsupported interpolation for "+this.ValueTypeName+" keyframe track named "+this.name;if(this.createInterpolant===void 0)if(e!==this.DefaultInterpolation)this.setInterpolation(this.DefaultInterpolation);else throw new Error(n);return Te("KeyframeTrack:",n),this}return this.createInterpolant=t,this}getInterpolation(){switch(this.createInterpolant){case this.InterpolantFactoryMethodDiscrete:return os;case this.InterpolantFactoryMethodLinear:return Br;case this.InterpolantFactoryMethodSmooth:return Pr;case this.InterpolantFactoryMethodBezier:return To}}getValueSize(){return this.values.length/this.times.length}shift(e){if(e!==0){let t=this.times;for(let n=0,s=t.length;n!==s;++n)t[n]+=e}return this}scale(e){if(e!==1){let t=this.times;for(let n=0,s=t.length;n!==s;++n)t[n]*=e}return this}trim(e,t){let n=this.times,s=n.length,r=0,a=s-1;for(;r!==s&&n[r]<e;)++r;for(;a!==-1&&n[a]>t;)--a;if(++a,r!==0||a!==s){r>=a&&(a=Math.max(a,1),r=a-1);let o=this.getValueSize();this.times=n.slice(r,a),this.values=this.values.slice(r*o,a*o)}return this}validate(){let e=!0,t=this.getValueSize();t-Math.floor(t)!==0&&(Be("KeyframeTrack: Invalid value size in track.",this),e=!1);let n=this.times,s=this.values,r=n.length;r===0&&(Be("KeyframeTrack: Track is empty.",this),e=!1);let a=null;for(let o=0;o!==r;o++){let A=n[o];if(typeof A=="number"&&isNaN(A)){Be("KeyframeTrack: Time is not a valid number.",this,o,A),e=!1;break}if(a!==null&&a>A){Be("KeyframeTrack: Out of order keys.",this,o,A,a),e=!1;break}a=A}if(s!==void 0&&eh(s))for(let o=0,A=s.length;o!==A;++o){let c=s[o];if(isNaN(c)){Be("KeyframeTrack: Value is not a valid number.",this,o,c),e=!1;break}}return e}optimize(){let e=this.times.slice(),t=this.values.slice(),n=this.getValueSize(),s=this.getInterpolation()===Pr,r=e.length-1,a=1;for(let o=1;o<r;++o){let A=!1,c=e[o],h=e[o+1];if(c!==h&&(o!==1||c!==e[0]))if(s)A=!0;else{let d=o*n,l=d-n,f=d+n;for(let v=0;v!==n;++v){let w=t[d+v];if(w!==t[l+v]||w!==t[f+v]){A=!0;break}}}if(A){if(o!==a){e[a]=e[o];let d=o*n,l=a*n;for(let f=0;f!==n;++f)t[l+f]=t[d+f]}++a}}if(r>0){e[a]=e[r];for(let o=r*n,A=a*n,c=0;c!==n;++c)t[A+c]=t[o+c];++a}return a!==e.length?(this.times=e.slice(0,a),this.values=t.slice(0,a*n)):(this.times=e,this.values=t),this}clone(){let e=this.times.slice(),t=this.values.slice(),n=this.constructor,s=new n(this.name,e,t);return s.createInterpolant=this.createInterpolant,s}};Jt.prototype.ValueTypeName="";Jt.prototype.TimeBufferType=Float32Array;Jt.prototype.ValueBufferType=Float32Array;Jt.prototype.DefaultInterpolation=Br;var Jn=class extends Jt{constructor(e,t,n){super(e,t,n)}};Jn.prototype.ValueTypeName="bool";Jn.prototype.ValueBufferType=Array;Jn.prototype.DefaultInterpolation=os;Jn.prototype.InterpolantFactoryMethodLinear=void 0;Jn.prototype.InterpolantFactoryMethodSmooth=void 0;var Wr=class extends Jt{constructor(e,t,n,s){super(e,t,n,s)}};Wr.prototype.ValueTypeName="color";var Zr=class extends Jt{constructor(e,t,n,s){super(e,t,n,s)}};Zr.prototype.ValueTypeName="number";var jr=class extends Vn{constructor(e,t,n,s){super(e,t,n,s)}interpolate_(e,t,n,s){let r=this.resultBuffer,a=this.sampleValues,o=this.valueSize,A=(n-t)/(s-t),c=e*o;for(let h=c+o;c!==h;c+=4)$t.slerpFlat(r,0,a,c-o,a,c,A);return r}},_s=class extends Jt{constructor(e,t,n,s){super(e,t,n,s)}InterpolantFactoryMethodLinear(e){return new jr(this.times,this.values,this.getValueSize(),e)}};_s.prototype.ValueTypeName="quaternion";_s.prototype.InterpolantFactoryMethodSmooth=void 0;var Kn=class extends Jt{constructor(e,t,n){super(e,t,n)}};Kn.prototype.ValueTypeName="string";Kn.prototype.ValueBufferType=Array;Kn.prototype.DefaultInterpolation=os;Kn.prototype.InterpolantFactoryMethodLinear=void 0;Kn.prototype.InterpolantFactoryMethodSmooth=void 0;var Vr=class extends Jt{constructor(e,t,n,s){super(e,t,n,s)}};Vr.prototype.ValueTypeName="vector";var Jr=class{constructor(e,t,n){let s=this,r=!1,a=0,o=0,A,c=[];this.onStart=void 0,this.onLoad=e,this.onProgress=t,this.onError=n,this._abortController=null,this.itemStart=function(h){o++,r===!1&&s.onStart!==void 0&&s.onStart(h,a,o),r=!0},this.itemEnd=function(h){a++,s.onProgress!==void 0&&s.onProgress(h,a,o),a===o&&(r=!1,s.onLoad!==void 0&&s.onLoad())},this.itemError=function(h){s.onError!==void 0&&s.onError(h)},this.resolveURL=function(h){return h=h.normalize("NFC"),A?A(h):h},this.setURLModifier=function(h){return A=h,this},this.addHandler=function(h,d){return c.push(h,d),this},this.removeHandler=function(h){let d=c.indexOf(h);return d!==-1&&c.splice(d,2),this},this.getHandler=function(h){for(let d=0,l=c.length;d<l;d+=2){let f=c[d],v=c[d+1];if(f.global&&(f.lastIndex=0),f.test(h))return v}return null},this.abort=function(){return this.abortController.abort(),this._abortController=null,this}}get abortController(){return this._abortController||(this._abortController=new AbortController),this._abortController}},Yc=new Jr,Kr=class{constructor(e){this.manager=e!==void 0?e:Yc,this.crossOrigin="anonymous",this.withCredentials=!1,this.path="",this.resourcePath="",this.requestHeader={},typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe",{detail:this}))}load(){}loadAsync(e,t){let n=this;return new Promise(function(s,r){n.load(e,s,t,r)})}parse(){}setCrossOrigin(e){return this.crossOrigin=e,this}setWithCredentials(e){return this.withCredentials=e,this}setPath(e){return this.path=e,this}setResourcePath(e){return this.resourcePath=e,this}setRequestHeader(e){return this.requestHeader=e,this}abort(){return this}};Kr.DEFAULT_MATERIAL_NAME="__DEFAULT";var Ts=class extends kt{constructor(e,t=1){super(),this.isLight=!0,this.type="Light",this.color=new Le(e),this.intensity=t}dispose(){this.dispatchEvent({type:"dispose"})}copy(e,t){return super.copy(e,t),this.color.copy(e.color),this.intensity=e.intensity,this}toJSON(e){let t=super.toJSON(e);return t.object.color=this.color.getHex(),t.object.intensity=this.intensity,t}};var _o=new nt,Ac=new U,cc=new U,Do=class{constructor(e){this.camera=e,this.intensity=1,this.bias=0,this.biasNode=null,this.normalBias=0,this.radius=1,this.blurSamples=8,this.mapSize=new Ge(512,512),this.mapType=Ot,this.map=null,this.mapPass=null,this.matrix=new nt,this.autoUpdate=!0,this.needsUpdate=!1,this._frustum=new Gi,this._frameExtents=new Ge(1,1),this._viewportCount=1,this._viewports=[new ot(0,0,1,1)]}getViewportCount(){return this._viewportCount}getFrustum(){return this._frustum}updateMatrices(e){let t=this.camera,n=this.matrix;Ac.setFromMatrixPosition(e.matrixWorld),t.position.copy(Ac),cc.setFromMatrixPosition(e.target.matrixWorld),t.lookAt(cc),t.updateMatrixWorld(),_o.multiplyMatrices(t.projectionMatrix,t.matrixWorldInverse),this._frustum.setFromProjectionMatrix(_o,t.coordinateSystem,t.reversedDepth),t.coordinateSystem===Ni||t.reversedDepth?n.set(.5,0,0,.5,0,.5,0,.5,0,0,1,0,0,0,0,1):n.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),n.multiply(_o)}getViewport(e){return this._viewports[e]}getFrameExtents(){return this._frameExtents}dispose(){this.map&&this.map.dispose(),this.mapPass&&this.mapPass.dispose()}copy(e){return this.camera=e.camera.clone(),this.intensity=e.intensity,this.bias=e.bias,this.radius=e.radius,this.autoUpdate=e.autoUpdate,this.needsUpdate=e.needsUpdate,this.normalBias=e.normalBias,this.blurSamples=e.blurSamples,this.mapSize.copy(e.mapSize),this.biasNode=e.biasNode,this}clone(){return new this.constructor().copy(this)}toJSON(){let e={};return this.intensity!==1&&(e.intensity=this.intensity),this.bias!==0&&(e.bias=this.bias),this.normalBias!==0&&(e.normalBias=this.normalBias),this.radius!==1&&(e.radius=this.radius),(this.mapSize.x!==512||this.mapSize.y!==512)&&(e.mapSize=this.mapSize.toArray()),e.camera=this.camera.toJSON(!1).object,delete e.camera.matrix,e}},gr=new U,vr=new $t,fn=new U,Ss=class extends kt{constructor(){super(),this.isCamera=!0,this.type="Camera",this.matrixWorldInverse=new nt,this.projectionMatrix=new nt,this.projectionMatrixInverse=new nt,this.coordinateSystem=cn,this._reversedDepth=!1}get reversedDepth(){return this._reversedDepth}copy(e,t){return super.copy(e,t),this.matrixWorldInverse.copy(e.matrixWorldInverse),this.projectionMatrix.copy(e.projectionMatrix),this.projectionMatrixInverse.copy(e.projectionMatrixInverse),this.coordinateSystem=e.coordinateSystem,this}getWorldDirection(e){return super.getWorldDirection(e).negate()}updateMatrixWorld(e){super.updateMatrixWorld(e),this.matrixWorld.decompose(gr,vr,fn),fn.x===1&&fn.y===1&&fn.z===1?this.matrixWorldInverse.copy(this.matrixWorld).invert():this.matrixWorldInverse.compose(gr,vr,fn.set(1,1,1)).invert()}updateWorldMatrix(e,t,n=!1){super.updateWorldMatrix(e,t,n),this.matrixWorld.decompose(gr,vr,fn),fn.x===1&&fn.y===1&&fn.z===1?this.matrixWorldInverse.copy(this.matrixWorld).invert():this.matrixWorldInverse.compose(gr,vr,fn.set(1,1,1)).invert()}clone(){return new this.constructor().copy(this)}},Hn=new U,lc=new Ge,hc=new Ge,_t=class extends Ss{constructor(e=50,t=1,n=.1,s=2e3){super(),this.isPerspectiveCamera=!0,this.type="PerspectiveCamera",this.fov=e,this.zoom=1,this.near=n,this.far=s,this.focus=10,this.aspect=t,this.view=null,this.filmGauge=35,this.filmOffset=0,this.updateProjectionMatrix()}copy(e,t){return super.copy(e,t),this.fov=e.fov,this.zoom=e.zoom,this.near=e.near,this.far=e.far,this.focus=e.focus,this.aspect=e.aspect,this.view=e.view===null?null:Object.assign({},e.view),this.filmGauge=e.filmGauge,this.filmOffset=e.filmOffset,this}setFocalLength(e){let t=.5*this.getFilmHeight()/e;this.fov=Qi*2*Math.atan(t),this.updateProjectionMatrix()}getFocalLength(){let e=Math.tan(rs*.5*this.fov);return .5*this.getFilmHeight()/e}getEffectiveFOV(){return Qi*2*Math.atan(Math.tan(rs*.5*this.fov)/this.zoom)}getFilmWidth(){return this.filmGauge*Math.min(this.aspect,1)}getFilmHeight(){return this.filmGauge/Math.max(this.aspect,1)}getViewBounds(e,t,n){Hn.set(-1,-1,.5).applyMatrix4(this.projectionMatrixInverse),t.set(Hn.x,Hn.y).multiplyScalar(-e/Hn.z),Hn.set(1,1,.5).applyMatrix4(this.projectionMatrixInverse),n.set(Hn.x,Hn.y).multiplyScalar(-e/Hn.z)}getViewSize(e,t){return this.getViewBounds(e,lc,hc),t.subVectors(hc,lc)}setViewOffset(e,t,n,s,r,a){this.aspect=e/t,this.view===null&&(this.view={enabled:!0,fullWidth:1,fullHeight:1,offsetX:0,offsetY:0,width:1,height:1}),this.view.enabled=!0,this.view.fullWidth=e,this.view.fullHeight=t,this.view.offsetX=n,this.view.offsetY=s,this.view.width=r,this.view.height=a,this.updateProjectionMatrix()}clearViewOffset(){this.view!==null&&(this.view.enabled=!1),this.updateProjectionMatrix()}updateProjectionMatrix(){let e=this.near,t=e*Math.tan(rs*.5*this.fov)/this.zoom,n=2*t,s=this.aspect*n,r=-.5*s,a=this.view;if(this.view!==null&&this.view.enabled){let A=a.fullWidth,c=a.fullHeight;r+=a.offsetX*s/A,t-=a.offsetY*n/c,s*=a.width/A,n*=a.height/c}let o=this.filmOffset;o!==0&&(r+=e*o/this.getFilmWidth()),this.projectionMatrix.makePerspective(r,r+s,t,t-n,e,this.far,this.coordinateSystem,this.reversedDepth),this.projectionMatrixInverse.copy(this.projectionMatrix).invert()}toJSON(e){let t=super.toJSON(e);return t.object.fov=this.fov,t.object.zoom=this.zoom,t.object.near=this.near,t.object.far=this.far,t.object.focus=this.focus,t.object.aspect=this.aspect,this.view!==null&&(t.object.view=Object.assign({},this.view)),t.object.filmGauge=this.filmGauge,t.object.filmOffset=this.filmOffset,t}};var Lo=class extends Do{constructor(){super(new _t(90,1,.5,500)),this.isPointLightShadow=!0}},Es=class extends Ts{constructor(e,t,n=0,s=2){super(e,t),this.isPointLight=!0,this.type="PointLight",this.distance=n,this.decay=s,this.shadow=new Lo}get power(){return this.intensity*4*Math.PI}set power(e){this.intensity=e/(4*Math.PI)}dispose(){super.dispose(),this.shadow.dispose()}copy(e,t){return super.copy(e,t),this.distance=e.distance,this.decay=e.decay,this.shadow=e.shadow.clone(),this}toJSON(e){let t=super.toJSON(e);return t.object.distance=this.distance,t.object.decay=this.decay,t.object.shadow=this.shadow.toJSON(),t}},Bs=class extends Ss{constructor(e=-1,t=1,n=1,s=-1,r=.1,a=2e3){super(),this.isOrthographicCamera=!0,this.type="OrthographicCamera",this.zoom=1,this.view=null,this.left=e,this.right=t,this.top=n,this.bottom=s,this.near=r,this.far=a,this.updateProjectionMatrix()}copy(e,t){return super.copy(e,t),this.left=e.left,this.right=e.right,this.top=e.top,this.bottom=e.bottom,this.near=e.near,this.far=e.far,this.zoom=e.zoom,this.view=e.view===null?null:Object.assign({},e.view),this}setViewOffset(e,t,n,s,r,a){this.view===null&&(this.view={enabled:!0,fullWidth:1,fullHeight:1,offsetX:0,offsetY:0,width:1,height:1}),this.view.enabled=!0,this.view.fullWidth=e,this.view.fullHeight=t,this.view.offsetX=n,this.view.offsetY=s,this.view.width=r,this.view.height=a,this.updateProjectionMatrix()}clearViewOffset(){this.view!==null&&(this.view.enabled=!1),this.updateProjectionMatrix()}updateProjectionMatrix(){let e=(this.right-this.left)/(2*this.zoom),t=(this.top-this.bottom)/(2*this.zoom),n=(this.right+this.left)/2,s=(this.top+this.bottom)/2,r=n-e,a=n+e,o=s+t,A=s-t;if(this.view!==null&&this.view.enabled){let c=(this.right-this.left)/this.view.fullWidth/this.zoom,h=(this.top-this.bottom)/this.view.fullHeight/this.zoom;r+=c*this.view.offsetX,a=r+c*this.view.width,o-=h*this.view.offsetY,A=o-h*this.view.height}this.projectionMatrix.makeOrthographic(r,a,o,A,this.near,this.far,this.coordinateSystem,this.reversedDepth),this.projectionMatrixInverse.copy(this.projectionMatrix).invert()}toJSON(e){let t=super.toJSON(e);return t.object.zoom=this.zoom,t.object.left=this.left,t.object.right=this.right,t.object.top=this.top,t.object.bottom=this.bottom,t.object.near=this.near,t.object.far=this.far,this.view!==null&&(t.object.view=Object.assign({},this.view)),t}};var Is=class extends Ts{constructor(e,t){super(e,t),this.isAmbientLight=!0,this.type="AmbientLight"}};var Ui=-90,Fi=1,Yr=class extends kt{constructor(e,t,n){super(),this.type="CubeCamera",this.renderTarget=n,this.coordinateSystem=null,this.activeMipmapLevel=0;let s=new _t(Ui,Fi,e,t);s.layers=this.layers,this.add(s);let r=new _t(Ui,Fi,e,t);r.layers=this.layers,this.add(r);let a=new _t(Ui,Fi,e,t);a.layers=this.layers,this.add(a);let o=new _t(Ui,Fi,e,t);o.layers=this.layers,this.add(o);let A=new _t(Ui,Fi,e,t);A.layers=this.layers,this.add(A);let c=new _t(Ui,Fi,e,t);c.layers=this.layers,this.add(c)}updateCoordinateSystem(){let e=this.coordinateSystem,t=this.children.concat(),[n,s,r,a,o,A]=t;for(let c of t)this.remove(c);if(e===cn)n.up.set(0,1,0),n.lookAt(1,0,0),s.up.set(0,1,0),s.lookAt(-1,0,0),r.up.set(0,0,-1),r.lookAt(0,1,0),a.up.set(0,0,1),a.lookAt(0,-1,0),o.up.set(0,1,0),o.lookAt(0,0,1),A.up.set(0,1,0),A.lookAt(0,0,-1);else if(e===Ni)n.up.set(0,-1,0),n.lookAt(-1,0,0),s.up.set(0,-1,0),s.lookAt(1,0,0),r.up.set(0,0,1),r.lookAt(0,1,0),a.up.set(0,0,-1),a.lookAt(0,-1,0),o.up.set(0,-1,0),o.lookAt(0,0,1),A.up.set(0,-1,0),A.lookAt(0,0,-1);else throw new Error("THREE.CubeCamera.updateCoordinateSystem(): Invalid coordinate system: "+e);for(let c of t)this.add(c),c.updateMatrixWorld()}update(e,t){this.parent===null&&this.updateMatrixWorld();let{renderTarget:n,activeMipmapLevel:s}=this;this.coordinateSystem!==e.coordinateSystem&&(this.coordinateSystem=e.coordinateSystem,this.updateCoordinateSystem());let[r,a,o,A,c,h]=this.children,d=e.getRenderTarget(),l=e.getActiveCubeFace(),f=e.getActiveMipmapLevel(),v=e.xr.enabled;e.xr.enabled=!1;let w=n.texture.generateMipmaps;n.texture.generateMipmaps=!1;let m=!1;e.isWebGLRenderer===!0?m=e.state.buffers.depth.getReversed():m=e.reversedDepthBuffer,e.setRenderTarget(n,0,s),m&&e.autoClear===!1&&e.clearDepth(),e.render(t,r),e.setRenderTarget(n,1,s),m&&e.autoClear===!1&&e.clearDepth(),e.render(t,a),e.setRenderTarget(n,2,s),m&&e.autoClear===!1&&e.clearDepth(),e.render(t,o),e.setRenderTarget(n,3,s),m&&e.autoClear===!1&&e.clearDepth(),e.render(t,A),e.setRenderTarget(n,4,s),m&&e.autoClear===!1&&e.clearDepth(),e.render(t,c),n.texture.generateMipmaps=w,e.setRenderTarget(n,5,s),m&&e.autoClear===!1&&e.clearDepth(),e.render(t,h),e.setRenderTarget(d,l,f),e.xr.enabled=v,n.texture.needsPMREMUpdate=!0}},Xr=class extends _t{constructor(e=[]){super(),this.isArrayCamera=!0,this.isMultiViewCamera=!1,this.cameras=e}};var nA="\\[\\]\\.:\\/",kh=new RegExp("["+nA+"]","g"),iA="[^"+nA+"]",Qh="[^"+nA.replace("\\.","")+"]",Oh=/((?:WC+[\/:])*)/.source.replace("WC",iA),Hh=/(WCOD+)?/.source.replace("WCOD",Qh),Gh=/(?:\.(WC+)(?:\[(.+)\])?)?/.source.replace("WC",iA),Wh=/\.(WC+)(?:\[(.+)\])?/.source.replace("WC",iA),Zh=new RegExp("^"+Oh+Hh+Gh+Wh+"$"),jh=["material","materials","bones","map"],Ro=class{constructor(e,t,n){let s=n||it.parseTrackName(t);this._targetGroup=e,this._bindings=e.subscribe_(t,s)}getValue(e,t){this.bind();let n=this._targetGroup.nCachedObjects_,s=this._bindings[n];s!==void 0&&s.getValue(e,t)}setValue(e,t){let n=this._bindings;for(let s=this._targetGroup.nCachedObjects_,r=n.length;s!==r;++s)n[s].setValue(e,t)}bind(){let e=this._bindings;for(let t=this._targetGroup.nCachedObjects_,n=e.length;t!==n;++t)e[t].bind()}unbind(){let e=this._bindings;for(let t=this._targetGroup.nCachedObjects_,n=e.length;t!==n;++t)e[t].unbind()}},it=class i{constructor(e,t,n){this.path=t,this.parsedPath=n||i.parseTrackName(t),this.node=i.findNode(e,this.parsedPath.nodeName),this.rootNode=e,this.getValue=this._getValue_unbound,this.setValue=this._setValue_unbound}static create(e,t,n){return e&&e.isAnimationObjectGroup?new i.Composite(e,t,n):new i(e,t,n)}static sanitizeNodeName(e){return e.replace(/\s/g,"_").replace(kh,"")}static parseTrackName(e){let t=Zh.exec(e);if(t===null)throw new Error("THREE.PropertyBinding: Cannot parse trackName: "+e);let n={nodeName:t[2],objectName:t[3],objectIndex:t[4],propertyName:t[5],propertyIndex:t[6]},s=n.nodeName&&n.nodeName.lastIndexOf(".");if(s!==void 0&&s!==-1){let r=n.nodeName.substring(s+1);jh.indexOf(r)!==-1&&(n.nodeName=n.nodeName.substring(0,s),n.objectName=r)}if(n.propertyName===null||n.propertyName.length===0)throw new Error("THREE.PropertyBinding: can not parse propertyName from trackName: "+e);return n}static findNode(e,t){if(t===void 0||t===""||t==="."||t===-1||t===e.name||t===e.uuid)return e;if(e.skeleton){let n=e.skeleton.getBoneByName(t);if(n!==void 0)return n}if(e.children){let n=function(r){for(let a=0;a<r.length;a++){let o=r[a];if(o.name===t||o.uuid===t)return o;let A=n(o.children);if(A)return A}return null},s=n(e.children);if(s)return s}return null}_getValue_unavailable(){}_setValue_unavailable(){}_getValue_direct(e,t){e[t]=this.targetObject[this.propertyName]}_getValue_array(e,t){let n=this.resolvedProperty;for(let s=0,r=n.length;s!==r;++s)e[t++]=n[s]}_getValue_arrayElement(e,t){e[t]=this.resolvedProperty[this.propertyIndex]}_getValue_toArray(e,t){this.resolvedProperty.toArray(e,t)}_setValue_direct(e,t){this.targetObject[this.propertyName]=e[t]}_setValue_direct_setNeedsUpdate(e,t){this.targetObject[this.propertyName]=e[t],this.targetObject.needsUpdate=!0}_setValue_direct_setMatrixWorldNeedsUpdate(e,t){this.targetObject[this.propertyName]=e[t],this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_array(e,t){let n=this.resolvedProperty;for(let s=0,r=n.length;s!==r;++s)n[s]=e[t++]}_setValue_array_setNeedsUpdate(e,t){let n=this.resolvedProperty;for(let s=0,r=n.length;s!==r;++s)n[s]=e[t++];this.targetObject.needsUpdate=!0}_setValue_array_setMatrixWorldNeedsUpdate(e,t){let n=this.resolvedProperty;for(let s=0,r=n.length;s!==r;++s)n[s]=e[t++];this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_arrayElement(e,t){this.resolvedProperty[this.propertyIndex]=e[t]}_setValue_arrayElement_setNeedsUpdate(e,t){this.resolvedProperty[this.propertyIndex]=e[t],this.targetObject.needsUpdate=!0}_setValue_arrayElement_setMatrixWorldNeedsUpdate(e,t){this.resolvedProperty[this.propertyIndex]=e[t],this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_fromArray(e,t){this.resolvedProperty.fromArray(e,t)}_setValue_fromArray_setNeedsUpdate(e,t){this.resolvedProperty.fromArray(e,t),this.targetObject.needsUpdate=!0}_setValue_fromArray_setMatrixWorldNeedsUpdate(e,t){this.resolvedProperty.fromArray(e,t),this.targetObject.matrixWorldNeedsUpdate=!0}_getValue_unbound(e,t){this.bind(),this.getValue(e,t)}_setValue_unbound(e,t){this.bind(),this.setValue(e,t)}bind(){let e=this.node,t=this.parsedPath,n=t.objectName,s=t.propertyName,r=t.propertyIndex;if(e||(e=i.findNode(this.rootNode,t.nodeName),this.node=e),this.getValue=this._getValue_unavailable,this.setValue=this._setValue_unavailable,!e){Te("PropertyBinding: No target node found for track: "+this.path+".");return}if(n){let c=t.objectIndex;switch(n){case"materials":if(!e.material){Be("PropertyBinding: Can not bind to material as node does not have a material.",this);return}if(!e.material.materials){Be("PropertyBinding: Can not bind to material.materials as node.material does not have a materials array.",this);return}e=e.material.materials;break;case"bones":if(!e.skeleton){Be("PropertyBinding: Can not bind to bones as node does not have a skeleton.",this);return}e=e.skeleton.bones;for(let h=0;h<e.length;h++)if(e[h].name===c){c=h;break}break;case"map":if("map"in e){e=e.map;break}if(!e.material){Be("PropertyBinding: Can not bind to material as node does not have a material.",this);return}if(!e.material.map){Be("PropertyBinding: Can not bind to material.map as node.material does not have a map.",this);return}e=e.material.map;break;default:if(e[n]===void 0){Be("PropertyBinding: Can not bind to objectName of node undefined.",this);return}e=e[n]}if(c!==void 0){if(e[c]===void 0){Be("PropertyBinding: Trying to bind to objectIndex of objectName, but is undefined.",this,e);return}e=e[c]}}let a=e[s];if(a===void 0){let c=t.nodeName;Be("PropertyBinding: Trying to update property for track: "+c+"."+s+" but it wasn't found.",e);return}let o=this.Versioning.None;this.targetObject=e,e.isMaterial===!0?o=this.Versioning.NeedsUpdate:e.isObject3D===!0&&(o=this.Versioning.MatrixWorldNeedsUpdate);let A=this.BindingType.Direct;if(r!==void 0){if(s==="morphTargetInfluences"){if(!e.geometry){Be("PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.",this);return}if(!e.geometry.morphAttributes){Be("PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.morphAttributes.",this);return}e.morphTargetDictionary[r]!==void 0&&(r=e.morphTargetDictionary[r])}A=this.BindingType.ArrayElement,this.resolvedProperty=a,this.propertyIndex=r}else a.fromArray!==void 0&&a.toArray!==void 0?(A=this.BindingType.HasFromToArray,this.resolvedProperty=a):Array.isArray(a)?(A=this.BindingType.EntireArray,this.resolvedProperty=a):this.propertyName=s;this.getValue=this.GetterByBindingType[A],this.setValue=this.SetterByBindingTypeAndVersioning[A][o]}unbind(){this.node=null,this.getValue=this._getValue_unbound,this.setValue=this._setValue_unbound}};it.Composite=Ro;it.prototype.BindingType={Direct:0,EntireArray:1,ArrayElement:2,HasFromToArray:3};it.prototype.Versioning={None:0,NeedsUpdate:1,MatrixWorldNeedsUpdate:2};it.prototype.GetterByBindingType=[it.prototype._getValue_direct,it.prototype._getValue_array,it.prototype._getValue_arrayElement,it.prototype._getValue_toArray];it.prototype.SetterByBindingTypeAndVersioning=[[it.prototype._setValue_direct,it.prototype._setValue_direct_setNeedsUpdate,it.prototype._setValue_direct_setMatrixWorldNeedsUpdate],[it.prototype._setValue_array,it.prototype._setValue_array_setNeedsUpdate,it.prototype._setValue_array_setMatrixWorldNeedsUpdate],[it.prototype._setValue_arrayElement,it.prototype._setValue_arrayElement_setNeedsUpdate,it.prototype._setValue_arrayElement_setMatrixWorldNeedsUpdate],[it.prototype._setValue_fromArray,it.prototype._setValue_fromArray_setNeedsUpdate,it.prototype._setValue_fromArray_setMatrixWorldNeedsUpdate]];var sg=new Float32Array(1);var cA=class cA{constructor(e,t,n,s){this.elements=[1,0,0,1],e!==void 0&&this.set(e,t,n,s)}identity(){return this.set(1,0,0,1),this}fromArray(e,t=0){for(let n=0;n<4;n++)this.elements[n]=e[n+t];return this}set(e,t,n,s){let r=this.elements;return r[0]=e,r[2]=t,r[1]=n,r[3]=s,this}};cA.prototype.isMatrix2=!0;var Uo=cA;function sA(i,e,t,n){let s=Vh(n);switch(t){case Xo:return i*e;case aa:return i*e/s.components*s.byteLength;case oa:return i*e/s.components*s.byteLength;case $n:return i*e*2/s.components*s.byteLength;case Aa:return i*e*2/s.components*s.byteLength;case qo:return i*e*3/s.components*s.byteLength;case sn:return i*e*4/s.components*s.byteLength;case ca:return i*e*4/s.components*s.byteLength;case Fs:case zs:return Math.floor((i+3)/4)*Math.floor((e+3)/4)*8;case Ns:case ks:return Math.floor((i+3)/4)*Math.floor((e+3)/4)*16;case ha:case da:return Math.max(i,16)*Math.max(e,8)/4;case la:case ua:return Math.max(i,8)*Math.max(e,8)/2;case fa:case pa:case ga:case va:return Math.floor((i+3)/4)*Math.floor((e+3)/4)*8;case ma:case Qs:case Pa:return Math.floor((i+3)/4)*Math.floor((e+3)/4)*16;case wa:return Math.floor((i+3)/4)*Math.floor((e+3)/4)*16;case Ca:return Math.floor((i+4)/5)*Math.floor((e+3)/4)*16;case xa:return Math.floor((i+4)/5)*Math.floor((e+4)/5)*16;case Ma:return Math.floor((i+5)/6)*Math.floor((e+4)/5)*16;case ya:return Math.floor((i+5)/6)*Math.floor((e+5)/6)*16;case ba:return Math.floor((i+7)/8)*Math.floor((e+4)/5)*16;case _a:return Math.floor((i+7)/8)*Math.floor((e+5)/6)*16;case Ta:return Math.floor((i+7)/8)*Math.floor((e+7)/8)*16;case Sa:return Math.floor((i+9)/10)*Math.floor((e+4)/5)*16;case Ea:return Math.floor((i+9)/10)*Math.floor((e+5)/6)*16;case Ba:return Math.floor((i+9)/10)*Math.floor((e+7)/8)*16;case Ia:return Math.floor((i+9)/10)*Math.floor((e+9)/10)*16;case Da:return Math.floor((i+11)/12)*Math.floor((e+9)/10)*16;case La:return Math.floor((i+11)/12)*Math.floor((e+11)/12)*16;case Ra:case Ua:case Fa:return Math.ceil(i/4)*Math.ceil(e/4)*16;case za:case Na:return Math.ceil(i/4)*Math.ceil(e/4)*8;case Os:case ka:return Math.ceil(i/4)*Math.ceil(e/4)*16}throw new Error(`Unable to determine texture byte length for ${t} format.`)}function Vh(i){switch(i){case Ot:case Vo:return{byteLength:1,components:1};case Zi:case Jo:case nn:return{byteLength:2,components:1};case sa:case ra:return{byteLength:2,components:4};case ln:case ia:case tn:return{byteLength:4,components:1};case Ko:case Yo:return{byteLength:4,components:3}}throw new Error(`THREE.TextureUtils: Unknown texture type ${i}.`)}typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("register",{detail:{revision:"185"}}));typeof window<"u"&&(window.__THREE__?Te("WARNING: Multiple instances of Three.js being imported."):window.__THREE__="185");function Pl(){let i=null,e=!1,t=null,n=null;function s(r,a){t(r,a),n=i.requestAnimationFrame(s)}return{start:function(){e!==!0&&t!==null&&i!==null&&(n=i.requestAnimationFrame(s),e=!0)},stop:function(){i!==null&&i.cancelAnimationFrame(n),e=!1},setAnimationLoop:function(r){t=r},setContext:function(r){i=r}}}function Kh(i){let e=new WeakMap;function t(o,A){let c=o.array,h=o.usage,d=c.byteLength,l=i.createBuffer();i.bindBuffer(A,l),i.bufferData(A,c,h),o.onUploadCallback();let f;if(c instanceof Float32Array)f=i.FLOAT;else if(typeof Float16Array<"u"&&c instanceof Float16Array)f=i.HALF_FLOAT;else if(c instanceof Uint16Array)o.isFloat16BufferAttribute?f=i.HALF_FLOAT:f=i.UNSIGNED_SHORT;else if(c instanceof Int16Array)f=i.SHORT;else if(c instanceof Uint32Array)f=i.UNSIGNED_INT;else if(c instanceof Int32Array)f=i.INT;else if(c instanceof Int8Array)f=i.BYTE;else if(c instanceof Uint8Array)f=i.UNSIGNED_BYTE;else if(c instanceof Uint8ClampedArray)f=i.UNSIGNED_BYTE;else throw new Error("THREE.WebGLAttributes: Unsupported buffer data format: "+c);return{buffer:l,type:f,bytesPerElement:c.BYTES_PER_ELEMENT,version:o.version,size:d}}function n(o,A,c){let h=A.array,d=A.updateRanges;if(i.bindBuffer(c,o),d.length===0)i.bufferSubData(c,0,h);else{d.sort((f,v)=>f.start-v.start);let l=0;for(let f=1;f<d.length;f++){let v=d[l],w=d[f];w.start<=v.start+v.count+1?v.count=Math.max(v.count,w.start+w.count-v.start):(++l,d[l]=w)}d.length=l+1;for(let f=0,v=d.length;f<v;f++){let w=d[f];i.bufferSubData(c,w.start*h.BYTES_PER_ELEMENT,h,w.start,w.count)}A.clearUpdateRanges()}A.onUploadCallback()}function s(o){return o.isInterleavedBufferAttribute&&(o=o.data),e.get(o)}function r(o){o.isInterleavedBufferAttribute&&(o=o.data);let A=e.get(o);A&&(i.deleteBuffer(A.buffer),e.delete(o))}function a(o,A){if(o.isInterleavedBufferAttribute&&(o=o.data),o.isGLBufferAttribute){let h=e.get(o);(!h||h.version<o.version)&&e.set(o,{buffer:o.buffer,type:o.type,bytesPerElement:o.elementSize,version:o.version});return}let c=e.get(o);if(c===void 0)e.set(o,t(o,A));else if(c.version<o.version){if(c.size!==o.array.byteLength)throw new Error("THREE.WebGLAttributes: The size of the buffer attribute's array buffer does not match the original size. Resizing buffer attributes is not supported.");n(c.buffer,o,A),c.version=o.version}}return{get:s,remove:r,update:a}}var Yh=`#ifdef USE_ALPHAHASH
	if ( diffuseColor.a < getAlphaHashThreshold( vPosition ) ) discard;
#endif`,Xh=`#ifdef USE_ALPHAHASH
	const float ALPHA_HASH_SCALE = 0.05;
	float hash2D( vec2 value ) {
		return fract( 1.0e4 * sin( 17.0 * value.x + 0.1 * value.y ) * ( 0.1 + abs( sin( 13.0 * value.y + value.x ) ) ) );
	}
	float hash3D( vec3 value ) {
		return hash2D( vec2( hash2D( value.xy ), value.z ) );
	}
	float getAlphaHashThreshold( vec3 position ) {
		float maxDeriv = max(
			length( dFdx( position.xyz ) ),
			length( dFdy( position.xyz ) )
		);
		float pixScale = 1.0 / ( ALPHA_HASH_SCALE * maxDeriv );
		vec2 pixScales = vec2(
			exp2( floor( log2( pixScale ) ) ),
			exp2( ceil( log2( pixScale ) ) )
		);
		vec2 alpha = vec2(
			hash3D( floor( pixScales.x * position.xyz ) ),
			hash3D( floor( pixScales.y * position.xyz ) )
		);
		float lerpFactor = fract( log2( pixScale ) );
		float x = ( 1.0 - lerpFactor ) * alpha.x + lerpFactor * alpha.y;
		float a = min( lerpFactor, 1.0 - lerpFactor );
		vec3 cases = vec3(
			x * x / ( 2.0 * a * ( 1.0 - a ) ),
			( x - 0.5 * a ) / ( 1.0 - a ),
			1.0 - ( ( 1.0 - x ) * ( 1.0 - x ) / ( 2.0 * a * ( 1.0 - a ) ) )
		);
		float threshold = ( x < ( 1.0 - a ) )
			? ( ( x < a ) ? cases.x : cases.y )
			: cases.z;
		return clamp( threshold , 1.0e-6, 1.0 );
	}
#endif`,qh=`#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).g;
#endif`,$h=`#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`,eu=`#ifdef USE_ALPHATEST
	#ifdef ALPHA_TO_COVERAGE
	diffuseColor.a = smoothstep( alphaTest, alphaTest + fwidth( diffuseColor.a ), diffuseColor.a );
	if ( diffuseColor.a == 0.0 ) discard;
	#else
	if ( diffuseColor.a < alphaTest ) discard;
	#endif
#endif`,tu=`#ifdef USE_ALPHATEST
	uniform float alphaTest;
#endif`,nu=`#ifdef USE_AOMAP
	float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;
	reflectedLight.indirectDiffuse *= ambientOcclusion;
	#if defined( USE_CLEARCOAT ) 
		clearcoatSpecularIndirect *= ambientOcclusion;
	#endif
	#if defined( USE_SHEEN ) 
		sheenSpecularIndirect *= ambientOcclusion;
	#endif
	#if defined( USE_ENVMAP ) && defined( STANDARD )
		float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
		reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNV, ambientOcclusion, material.roughness );
	#endif
#endif`,iu=`#ifdef USE_AOMAP
	uniform sampler2D aoMap;
	uniform float aoMapIntensity;
#endif`,su=`#ifdef USE_BATCHING
	#if ! defined( GL_ANGLE_multi_draw )
	#define gl_DrawID _gl_DrawID
	uniform int _gl_DrawID;
	#endif
	uniform highp sampler2D batchingTexture;
	uniform highp usampler2D batchingIdTexture;
	mat4 getBatchingMatrix( const in float i ) {
		int size = textureSize( batchingTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( batchingTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( batchingTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( batchingTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( batchingTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
	float getIndirectIndex( const in int i ) {
		int size = textureSize( batchingIdTexture, 0 ).x;
		int x = i % size;
		int y = i / size;
		return float( texelFetch( batchingIdTexture, ivec2( x, y ), 0 ).r );
	}
#endif
#ifdef USE_BATCHING_COLOR
	uniform sampler2D batchingColorTexture;
	vec4 getBatchingColor( const in float i ) {
		int size = textureSize( batchingColorTexture, 0 ).x;
		int j = int( i );
		int x = j % size;
		int y = j / size;
		return texelFetch( batchingColorTexture, ivec2( x, y ), 0 );
	}
#endif`,ru=`#ifdef USE_BATCHING
	mat4 batchingMatrix = getBatchingMatrix( getIndirectIndex( gl_DrawID ) );
#endif`,au=`vec3 transformed = vec3( position );
#ifdef USE_ALPHAHASH
	vPosition = vec3( position );
#endif`,ou=`vec3 objectNormal = vec3( normal );
#ifdef USE_TANGENT
	vec3 objectTangent = vec3( tangent.xyz );
#endif`,Au=`float G_BlinnPhong_Implicit( ) {
	return 0.25;
}
float D_BlinnPhong( const in float shininess, const in float dotNH ) {
	return RECIPROCAL_PI * ( shininess * 0.5 + 1.0 ) * pow( dotNH, shininess );
}
vec3 BRDF_BlinnPhong( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in vec3 specularColor, const in float shininess ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( specularColor, 1.0, dotVH );
	float G = G_BlinnPhong_Implicit( );
	float D = D_BlinnPhong( shininess, dotNH );
	return F * ( G * D );
} // validated`,cu=`#ifdef USE_IRIDESCENCE
	const mat3 XYZ_TO_REC709 = mat3(
		 3.2404542, -0.9692660,  0.0556434,
		-1.5371385,  1.8760108, -0.2040259,
		-0.4985314,  0.0415560,  1.0572252
	);
	vec3 Fresnel0ToIor( vec3 fresnel0 ) {
		vec3 sqrtF0 = sqrt( fresnel0 );
		return ( vec3( 1.0 ) + sqrtF0 ) / ( vec3( 1.0 ) - sqrtF0 );
	}
	vec3 IorToFresnel0( vec3 transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - vec3( incidentIor ) ) / ( transmittedIor + vec3( incidentIor ) ) );
	}
	float IorToFresnel0( float transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - incidentIor ) / ( transmittedIor + incidentIor ));
	}
	vec3 evalSensitivity( float OPD, vec3 shift ) {
		float phase = 2.0 * PI * OPD * 1.0e-9;
		vec3 val = vec3( 5.4856e-13, 4.4201e-13, 5.2481e-13 );
		vec3 pos = vec3( 1.6810e+06, 1.7953e+06, 2.2084e+06 );
		vec3 var = vec3( 4.3278e+09, 9.3046e+09, 6.6121e+09 );
		vec3 xyz = val * sqrt( 2.0 * PI * var ) * cos( pos * phase + shift ) * exp( - pow2( phase ) * var );
		xyz.x += 9.7470e-14 * sqrt( 2.0 * PI * 4.5282e+09 ) * cos( 2.2399e+06 * phase + shift[ 0 ] ) * exp( - 4.5282e+09 * pow2( phase ) );
		xyz /= 1.0685e-7;
		vec3 rgb = XYZ_TO_REC709 * xyz;
		return rgb;
	}
	vec3 evalIridescence( float outsideIOR, float eta2, float cosTheta1, float thinFilmThickness, vec3 baseF0 ) {
		vec3 I;
		float iridescenceIOR = mix( outsideIOR, eta2, smoothstep( 0.0, 0.03, thinFilmThickness ) );
		float sinTheta2Sq = pow2( outsideIOR / iridescenceIOR ) * ( 1.0 - pow2( cosTheta1 ) );
		float cosTheta2Sq = 1.0 - sinTheta2Sq;
		if ( cosTheta2Sq < 0.0 ) {
			return vec3( 1.0 );
		}
		float cosTheta2 = sqrt( cosTheta2Sq );
		float R0 = IorToFresnel0( iridescenceIOR, outsideIOR );
		float R12 = F_Schlick( R0, 1.0, cosTheta1 );
		float T121 = 1.0 - R12;
		float phi12 = 0.0;
		if ( iridescenceIOR < outsideIOR ) phi12 = PI;
		float phi21 = PI - phi12;
		vec3 baseIOR = Fresnel0ToIor( clamp( baseF0, 0.0, 0.9999 ) );		vec3 R1 = IorToFresnel0( baseIOR, iridescenceIOR );
		vec3 R23 = F_Schlick( R1, 1.0, cosTheta2 );
		vec3 phi23 = vec3( 0.0 );
		if ( baseIOR[ 0 ] < iridescenceIOR ) phi23[ 0 ] = PI;
		if ( baseIOR[ 1 ] < iridescenceIOR ) phi23[ 1 ] = PI;
		if ( baseIOR[ 2 ] < iridescenceIOR ) phi23[ 2 ] = PI;
		float OPD = 2.0 * iridescenceIOR * thinFilmThickness * cosTheta2;
		vec3 phi = vec3( phi21 ) + phi23;
		vec3 R123 = clamp( R12 * R23, 1e-5, 0.9999 );
		vec3 r123 = sqrt( R123 );
		vec3 Rs = pow2( T121 ) * R23 / ( vec3( 1.0 ) - R123 );
		vec3 C0 = R12 + Rs;
		I = C0;
		vec3 Cm = Rs - T121;
		for ( int m = 1; m <= 2; ++ m ) {
			Cm *= r123;
			vec3 Sm = 2.0 * evalSensitivity( float( m ) * OPD, float( m ) * phi );
			I += Cm * Sm;
		}
		return max( I, vec3( 0.0 ) );
	}
#endif`,lu=`#ifdef USE_BUMPMAP
	uniform sampler2D bumpMap;
	uniform float bumpScale;
	vec2 dHdxy_fwd() {
		vec2 dSTdx = dFdx( vBumpMapUv );
		vec2 dSTdy = dFdy( vBumpMapUv );
		float Hll = bumpScale * texture2D( bumpMap, vBumpMapUv ).x;
		float dBx = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdx ).x - Hll;
		float dBy = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdy ).x - Hll;
		return vec2( dBx, dBy );
	}
	vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {
		vec3 vSigmaX = normalize( dFdx( surf_pos.xyz ) );
		vec3 vSigmaY = normalize( dFdy( surf_pos.xyz ) );
		vec3 vN = surf_norm;
		vec3 R1 = cross( vSigmaY, vN );
		vec3 R2 = cross( vN, vSigmaX );
		float fDet = dot( vSigmaX, R1 ) * faceDirection;
		vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
		return normalize( abs( fDet ) * surf_norm - vGrad );
	}
#endif`,hu=`#if NUM_CLIPPING_PLANES > 0
	vec4 plane;
	#ifdef ALPHA_TO_COVERAGE
		float distanceToPlane, distanceGradient;
		float clipOpacity = 1.0;
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
			distanceGradient = fwidth( distanceToPlane ) / 2.0;
			clipOpacity *= smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			if ( clipOpacity == 0.0 ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			float unionClipOpacity = 1.0;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
				distanceGradient = fwidth( distanceToPlane ) / 2.0;
				unionClipOpacity *= 1.0 - smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			}
			#pragma unroll_loop_end
			clipOpacity *= 1.0 - unionClipOpacity;
		#endif
		diffuseColor.a *= clipOpacity;
		if ( diffuseColor.a == 0.0 ) discard;
	#else
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			if ( dot( vClipPosition, plane.xyz ) > plane.w ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			bool clipped = true;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				clipped = ( dot( vClipPosition, plane.xyz ) > plane.w ) && clipped;
			}
			#pragma unroll_loop_end
			if ( clipped ) discard;
		#endif
	#endif
#endif`,uu=`#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
	uniform vec4 clippingPlanes[ NUM_CLIPPING_PLANES ];
#endif`,du=`#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
#endif`,fu=`#if NUM_CLIPPING_PLANES > 0
	vClipPosition = - mvPosition.xyz;
#endif`,pu=`#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
	diffuseColor *= vColor;
#endif`,mu=`#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
	varying vec4 vColor;
#endif`,gu=`#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	varying vec4 vColor;
#endif`,vu=`#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	vColor = vec4( 1.0 );
#endif
#ifdef USE_COLOR_ALPHA
	vColor *= color;
#elif defined( USE_COLOR )
	vColor.rgb *= color;
#endif
#ifdef USE_INSTANCING_COLOR
	vColor.rgb *= instanceColor.rgb;
#endif
#ifdef USE_BATCHING_COLOR
	vColor *= getBatchingColor( getIndirectIndex( gl_DrawID ) );
#endif`,Pu=`#define PI 3.141592653589793
#define PI2 6.283185307179586
#define PI_HALF 1.5707963267948966
#define RECIPROCAL_PI 0.3183098861837907
#define RECIPROCAL_PI2 0.15915494309189535
#define EPSILON 1e-6
#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
#define whiteComplement( a ) ( 1.0 - saturate( a ) )
float pow2( const in float x ) { return x*x; }
vec3 pow2( const in vec3 x ) { return x*x; }
float pow3( const in float x ) { return x*x*x; }
float pow4( const in float x ) { float x2 = x*x; return x2*x2; }
float max3( const in vec3 v ) { return max( max( v.x, v.y ), v.z ); }
float average( const in vec3 v ) { return dot( v, vec3( 0.3333333 ) ); }
highp float rand( const in vec2 uv ) {
	const highp float a = 12.9898, b = 78.233, c = 43758.5453;
	highp float dt = dot( uv.xy, vec2( a,b ) ), sn = mod( dt, PI );
	return fract( sin( sn ) * c );
}
#ifdef HIGH_PRECISION
	float precisionSafeLength( vec3 v ) { return length( v ); }
#else
	float precisionSafeLength( vec3 v ) {
		float maxComponent = max3( abs( v ) );
		return length( v / maxComponent ) * maxComponent;
	}
#endif
struct IncidentLight {
	vec3 color;
	vec3 direction;
	bool visible;
};
struct ReflectedLight {
	vec3 directDiffuse;
	vec3 directSpecular;
	vec3 indirectDiffuse;
	vec3 indirectSpecular;
};
#ifdef USE_ALPHAHASH
	varying vec3 vPosition;
#endif
vec3 transformDirection( in vec3 dir, in mat4 matrix ) {
	return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );
}
#define inverseTransformDirection transformDirectionByInverseViewMatrix
vec3 transformNormalByInverseViewMatrix( in vec3 normal, in mat4 viewMatrix ) {
	return normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
}
vec3 transformDirectionByInverseViewMatrix( in vec3 dir, in mat4 viewMatrix ) {
	return normalize( ( vec4( dir, 0.0 ) * viewMatrix ).xyz );
}
bool isPerspectiveMatrix( mat4 m ) {
	return m[ 2 ][ 3 ] == - 1.0;
}
vec2 equirectUv( in vec3 dir ) {
	float u = atan( dir.z, dir.x ) * RECIPROCAL_PI2 + 0.5;
	float v = asin( clamp( dir.y, - 1.0, 1.0 ) ) * RECIPROCAL_PI + 0.5;
	return vec2( u, v );
}
vec3 BRDF_Lambert( const in vec3 diffuseColor ) {
	return RECIPROCAL_PI * diffuseColor;
}
vec3 F_Schlick( const in vec3 f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
}
float F_Schlick( const in float f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
} // validated`,wu=`#ifdef ENVMAP_TYPE_CUBE_UV
	#define cubeUV_minMipLevel 4.0
	#define cubeUV_minTileSize 16.0
	float getFace( vec3 direction ) {
		vec3 absDirection = abs( direction );
		float face = - 1.0;
		if ( absDirection.x > absDirection.z ) {
			if ( absDirection.x > absDirection.y )
				face = direction.x > 0.0 ? 0.0 : 3.0;
			else
				face = direction.y > 0.0 ? 1.0 : 4.0;
		} else {
			if ( absDirection.z > absDirection.y )
				face = direction.z > 0.0 ? 2.0 : 5.0;
			else
				face = direction.y > 0.0 ? 1.0 : 4.0;
		}
		return face;
	}
	vec2 getUV( vec3 direction, float face ) {
		vec2 uv;
		if ( face == 0.0 ) {
			uv = vec2( direction.z, direction.y ) / abs( direction.x );
		} else if ( face == 1.0 ) {
			uv = vec2( - direction.x, - direction.z ) / abs( direction.y );
		} else if ( face == 2.0 ) {
			uv = vec2( - direction.x, direction.y ) / abs( direction.z );
		} else if ( face == 3.0 ) {
			uv = vec2( - direction.z, direction.y ) / abs( direction.x );
		} else if ( face == 4.0 ) {
			uv = vec2( - direction.x, direction.z ) / abs( direction.y );
		} else {
			uv = vec2( direction.x, direction.y ) / abs( direction.z );
		}
		return 0.5 * ( uv + 1.0 );
	}
	vec3 bilinearCubeUV( sampler2D envMap, vec3 direction, float mipInt ) {
		float face = getFace( direction );
		float filterInt = max( cubeUV_minMipLevel - mipInt, 0.0 );
		mipInt = max( mipInt, cubeUV_minMipLevel );
		float faceSize = exp2( mipInt );
		highp vec2 uv = getUV( direction, face ) * ( faceSize - 2.0 ) + 1.0;
		if ( face > 2.0 ) {
			uv.y += faceSize;
			face -= 3.0;
		}
		uv.x += face * faceSize;
		uv.x += filterInt * 3.0 * cubeUV_minTileSize;
		uv.y += 4.0 * ( exp2( CUBEUV_MAX_MIP ) - faceSize );
		uv.x *= CUBEUV_TEXEL_WIDTH;
		uv.y *= CUBEUV_TEXEL_HEIGHT;
		#ifdef texture2DGradEXT
			return texture2DGradEXT( envMap, uv, vec2( 0.0 ), vec2( 0.0 ) ).rgb;
		#else
			return texture2D( envMap, uv ).rgb;
		#endif
	}
	#define cubeUV_r0 1.0
	#define cubeUV_m0 - 2.0
	#define cubeUV_r1 0.8
	#define cubeUV_m1 - 1.0
	#define cubeUV_r4 0.4
	#define cubeUV_m4 2.0
	#define cubeUV_r5 0.305
	#define cubeUV_m5 3.0
	#define cubeUV_r6 0.21
	#define cubeUV_m6 4.0
	float roughnessToMip( float roughness ) {
		float mip = 0.0;
		if ( roughness >= cubeUV_r1 ) {
			mip = ( cubeUV_r0 - roughness ) * ( cubeUV_m1 - cubeUV_m0 ) / ( cubeUV_r0 - cubeUV_r1 ) + cubeUV_m0;
		} else if ( roughness >= cubeUV_r4 ) {
			mip = ( cubeUV_r1 - roughness ) * ( cubeUV_m4 - cubeUV_m1 ) / ( cubeUV_r1 - cubeUV_r4 ) + cubeUV_m1;
		} else if ( roughness >= cubeUV_r5 ) {
			mip = ( cubeUV_r4 - roughness ) * ( cubeUV_m5 - cubeUV_m4 ) / ( cubeUV_r4 - cubeUV_r5 ) + cubeUV_m4;
		} else if ( roughness >= cubeUV_r6 ) {
			mip = ( cubeUV_r5 - roughness ) * ( cubeUV_m6 - cubeUV_m5 ) / ( cubeUV_r5 - cubeUV_r6 ) + cubeUV_m5;
		} else {
			mip = - 2.0 * log2( 1.16 * roughness );		}
		return mip;
	}
	vec4 textureCubeUV( sampler2D envMap, vec3 sampleDir, float roughness ) {
		float mip = clamp( roughnessToMip( roughness ), cubeUV_m0, CUBEUV_MAX_MIP );
		float mipF = fract( mip );
		float mipInt = floor( mip );
		vec3 color0 = bilinearCubeUV( envMap, sampleDir, mipInt );
		if ( mipF == 0.0 ) {
			return vec4( color0, 1.0 );
		} else {
			vec3 color1 = bilinearCubeUV( envMap, sampleDir, mipInt + 1.0 );
			return vec4( mix( color0, color1, mipF ), 1.0 );
		}
	}
#endif`,Cu=`vec3 transformedNormal = objectNormal;
#ifdef USE_TANGENT
	vec3 transformedTangent = objectTangent;
#endif
#ifdef USE_BATCHING
	mat3 bm = mat3( batchingMatrix );
	transformedNormal /= vec3( dot( bm[ 0 ], bm[ 0 ] ), dot( bm[ 1 ], bm[ 1 ] ), dot( bm[ 2 ], bm[ 2 ] ) );
	transformedNormal = bm * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = bm * transformedTangent;
	#endif
#endif
#ifdef USE_INSTANCING
	mat3 im = mat3( instanceMatrix );
	transformedNormal /= vec3( dot( im[ 0 ], im[ 0 ] ), dot( im[ 1 ], im[ 1 ] ), dot( im[ 2 ], im[ 2 ] ) );
	transformedNormal = im * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = im * transformedTangent;
	#endif
#endif
transformedNormal = normalMatrix * transformedNormal;
#ifdef FLIP_SIDED
	transformedNormal = - transformedNormal;
#endif
#ifdef USE_TANGENT
	transformedTangent = ( modelViewMatrix * vec4( transformedTangent, 0.0 ) ).xyz;
#endif`,xu=`#ifdef USE_DISPLACEMENTMAP
	uniform sampler2D displacementMap;
	uniform float displacementScale;
	uniform float displacementBias;
#endif`,Mu=`#ifdef USE_DISPLACEMENTMAP
	transformed += normalize( objectNormal ) * ( texture2D( displacementMap, vDisplacementMapUv ).x * displacementScale + displacementBias );
#endif`,yu=`#ifdef USE_EMISSIVEMAP
	vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
	#ifdef DECODE_VIDEO_TEXTURE_EMISSIVE
		emissiveColor = sRGBTransferEOTF( emissiveColor );
	#endif
	totalEmissiveRadiance *= emissiveColor.rgb;
#endif`,bu=`#ifdef USE_EMISSIVEMAP
	uniform sampler2D emissiveMap;
#endif`,_u="gl_FragColor = linearToOutputTexel( gl_FragColor );",Tu=`vec4 LinearTransferOETF( in vec4 value ) {
	return value;
}
vec4 sRGBTransferEOTF( in vec4 value ) {
	return vec4( mix( pow( value.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), value.rgb * 0.0773993808, vec3( lessThanEqual( value.rgb, vec3( 0.04045 ) ) ) ), value.a );
}
vec4 sRGBTransferOETF( in vec4 value ) {
	return vec4( mix( pow( value.rgb, vec3( 0.41666 ) ) * 1.055 - vec3( 0.055 ), value.rgb * 12.92, vec3( lessThanEqual( value.rgb, vec3( 0.0031308 ) ) ) ), value.a );
}`,Su=`#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vec3 cameraToFrag;
		if ( isOrthographic ) {
			cameraToFrag = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToFrag = normalize( vWorldPosition - cameraPosition );
		}
		vec3 worldNormal = transformNormalByInverseViewMatrix( normal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vec3 reflectVec = reflect( cameraToFrag, worldNormal );
		#else
			vec3 reflectVec = refract( cameraToFrag, worldNormal, refractionRatio );
		#endif
	#else
		vec3 reflectVec = vReflect;
	#endif
	#ifdef ENVMAP_TYPE_CUBE
		vec4 envColor = textureCube( envMap, envMapRotation * reflectVec );
		#ifdef ENVMAP_BLENDING_MULTIPLY
			outgoingLight = mix( outgoingLight, outgoingLight * envColor.xyz, specularStrength * reflectivity );
		#elif defined( ENVMAP_BLENDING_MIX )
			outgoingLight = mix( outgoingLight, envColor.xyz, specularStrength * reflectivity );
		#elif defined( ENVMAP_BLENDING_ADD )
			outgoingLight += envColor.xyz * specularStrength * reflectivity;
		#endif
	#endif
#endif`,Eu=`#ifdef USE_ENVMAP
	uniform float envMapIntensity;
	uniform mat3 envMapRotation;
	#ifdef ENVMAP_TYPE_CUBE
		uniform samplerCube envMap;
	#else
		uniform sampler2D envMap;
	#endif
#endif`,Bu=`#ifdef USE_ENVMAP
	uniform float reflectivity;
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS
		varying vec3 vWorldPosition;
		uniform float refractionRatio;
	#else
		varying vec3 vReflect;
	#endif
#endif`,Iu=`#ifdef USE_ENVMAP
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS
		
		varying vec3 vWorldPosition;
	#else
		varying vec3 vReflect;
		uniform float refractionRatio;
	#endif
#endif`,Du=`#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vWorldPosition = worldPosition.xyz;
	#else
		vec3 cameraToVertex;
		if ( isOrthographic ) {
			cameraToVertex = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToVertex = normalize( worldPosition.xyz - cameraPosition );
		}
		vec3 worldNormal = transformNormalByInverseViewMatrix( transformedNormal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vReflect = reflect( cameraToVertex, worldNormal );
		#else
			vReflect = refract( cameraToVertex, worldNormal, refractionRatio );
		#endif
	#endif
#endif`,Lu=`#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
#endif`,Ru=`#ifdef USE_FOG
	varying float vFogDepth;
#endif`,Uu=`#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`,Fu=`#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif`,zu=`#ifdef USE_GRADIENTMAP
	uniform sampler2D gradientMap;
#endif
vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
	float dotNL = dot( normal, lightDirection );
	vec2 coord = vec2( dotNL * 0.5 + 0.5, 0.0 );
	#ifdef USE_GRADIENTMAP
		return vec3( texture2D( gradientMap, coord ).r );
	#else
		vec2 fw = fwidth( coord ) * 0.5;
		return mix( vec3( 0.7 ), vec3( 1.0 ), smoothstep( 0.7 - fw.x, 0.7 + fw.x, coord.x ) );
	#endif
}`,Nu=`#ifdef USE_LIGHTMAP
	uniform sampler2D lightMap;
	uniform float lightMapIntensity;
#endif`,ku=`LambertMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularStrength = specularStrength;`,Qu=`varying vec3 vViewPosition;
struct LambertMaterial {
	vec3 diffuseColor;
	float specularStrength;
};
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Lambert
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Lambert`,Ou=`uniform bool receiveShadow;
uniform vec3 ambientLightColor;
#if defined( USE_LIGHT_PROBES )
	uniform vec3 lightProbe[ 9 ];
#endif
vec3 shGetIrradianceAt( in vec3 normal, in vec3 shCoefficients[ 9 ] ) {
	float x = normal.x, y = normal.y, z = normal.z;
	vec3 result = shCoefficients[ 0 ] * 0.886227;
	result += shCoefficients[ 1 ] * 2.0 * 0.511664 * y;
	result += shCoefficients[ 2 ] * 2.0 * 0.511664 * z;
	result += shCoefficients[ 3 ] * 2.0 * 0.511664 * x;
	result += shCoefficients[ 4 ] * 2.0 * 0.429043 * x * y;
	result += shCoefficients[ 5 ] * 2.0 * 0.429043 * y * z;
	result += shCoefficients[ 6 ] * ( 0.743125 * z * z - 0.247708 );
	result += shCoefficients[ 7 ] * 2.0 * 0.429043 * x * z;
	result += shCoefficients[ 8 ] * 0.429043 * ( x * x - y * y );
	return result;
}
vec3 getLightProbeIrradiance( const in vec3 lightProbe[ 9 ], const in vec3 normal ) {
	vec3 worldNormal = transformNormalByInverseViewMatrix( normal, viewMatrix );
	vec3 irradiance = shGetIrradianceAt( worldNormal, lightProbe );
	return irradiance;
}
vec3 getAmbientLightIrradiance( const in vec3 ambientLightColor ) {
	vec3 irradiance = ambientLightColor;
	return irradiance;
}
float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {
	float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );
	if ( cutoffDistance > 0.0 ) {
		distanceFalloff *= pow2( saturate( 1.0 - pow4( lightDistance / cutoffDistance ) ) );
	}
	return distanceFalloff;
}
float getSpotAttenuation( const in float coneCosine, const in float penumbraCosine, const in float angleCosine ) {
	return smoothstep( coneCosine, penumbraCosine, angleCosine );
}
#if NUM_DIR_LIGHTS > 0
	struct DirectionalLight {
		vec3 direction;
		vec3 color;
	};
	uniform DirectionalLight directionalLights[ NUM_DIR_LIGHTS ];
	void getDirectionalLightInfo( const in DirectionalLight directionalLight, out IncidentLight light ) {
		light.color = directionalLight.color;
		light.direction = directionalLight.direction;
		light.visible = true;
	}
#endif
#if NUM_POINT_LIGHTS > 0
	struct PointLight {
		vec3 position;
		vec3 color;
		float distance;
		float decay;
	};
	uniform PointLight pointLights[ NUM_POINT_LIGHTS ];
	void getPointLightInfo( const in PointLight pointLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = pointLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float lightDistance = length( lVector );
		light.color = pointLight.color;
		light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );
		light.visible = ( light.color != vec3( 0.0 ) );
	}
#endif
#if NUM_SPOT_LIGHTS > 0
	struct SpotLight {
		vec3 position;
		vec3 direction;
		vec3 color;
		float distance;
		float decay;
		float coneCos;
		float penumbraCos;
	};
	uniform SpotLight spotLights[ NUM_SPOT_LIGHTS ];
	void getSpotLightInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = spotLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float angleCos = dot( light.direction, spotLight.direction );
		float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );
		if ( spotAttenuation > 0.0 ) {
			float lightDistance = length( lVector );
			light.color = spotLight.color * spotAttenuation;
			light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );
			light.visible = ( light.color != vec3( 0.0 ) );
		} else {
			light.color = vec3( 0.0 );
			light.visible = false;
		}
	}
#endif
#if NUM_RECT_AREA_LIGHTS > 0
	struct RectAreaLight {
		vec3 color;
		vec3 position;
		vec3 halfWidth;
		vec3 halfHeight;
	};
	uniform sampler2D ltc_1;	uniform sampler2D ltc_2;
	uniform RectAreaLight rectAreaLights[ NUM_RECT_AREA_LIGHTS ];
#endif
#if NUM_HEMI_LIGHTS > 0
	struct HemisphereLight {
		vec3 direction;
		vec3 skyColor;
		vec3 groundColor;
	};
	uniform HemisphereLight hemisphereLights[ NUM_HEMI_LIGHTS ];
	vec3 getHemisphereLightIrradiance( const in HemisphereLight hemiLight, const in vec3 normal ) {
		float dotNL = dot( normal, hemiLight.direction );
		float hemiDiffuseWeight = 0.5 * dotNL + 0.5;
		vec3 irradiance = mix( hemiLight.groundColor, hemiLight.skyColor, hemiDiffuseWeight );
		return irradiance;
	}
#endif
#include <lightprobes_pars_fragment>`,Hu=`#ifdef USE_ENVMAP
	vec3 getIBLIrradiance( const in vec3 normal ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 worldNormal = transformNormalByInverseViewMatrix( normal, viewMatrix );
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 );
			return PI * envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 reflectVec = reflect( - viewDir, normal );
			reflectVec = normalize( mix( reflectVec, normal, pow4( roughness ) ) );
			reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );
			return envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	#ifdef USE_ANISOTROPY
		vec3 getIBLAnisotropyRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {
			#ifdef ENVMAP_TYPE_CUBE_UV
				vec3 bentNormal = cross( bitangent, viewDir );
				bentNormal = normalize( cross( bentNormal, bitangent ) );
				bentNormal = normalize( mix( bentNormal, normal, pow2( pow2( 1.0 - anisotropy * ( 1.0 - roughness ) ) ) ) );
				return getIBLRadiance( viewDir, bentNormal, roughness );
			#else
				return vec3( 0.0 );
			#endif
		}
	#endif
#endif`,Gu=`ToonMaterial material;
material.diffuseColor = diffuseColor.rgb;`,Wu=`varying vec3 vViewPosition;
struct ToonMaterial {
	vec3 diffuseColor;
};
void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 irradiance = getGradientIrradiance( geometryNormal, directLight.direction ) * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Toon
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Toon`,Zu=`BlinnPhongMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularColor = specular;
material.specularShininess = shininess;
material.specularStrength = specularStrength;`,ju=`varying vec3 vViewPosition;
struct BlinnPhongMaterial {
	vec3 diffuseColor;
	vec3 specularColor;
	float specularShininess;
	float specularStrength;
};
void RE_Direct_BlinnPhong( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
	reflectedLight.directSpecular += irradiance * BRDF_BlinnPhong( directLight.direction, geometryViewDir, geometryNormal, material.specularColor, material.specularShininess ) * material.specularStrength;
}
void RE_IndirectDiffuse_BlinnPhong( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_BlinnPhong
#define RE_IndirectDiffuse		RE_IndirectDiffuse_BlinnPhong`,Vu=`PhysicalMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.diffuseContribution = diffuseColor.rgb * ( 1.0 - metalnessFactor );
material.metalness = metalnessFactor;
vec3 dxy = max( abs( dFdx( nonPerturbedNormal ) ), abs( dFdy( nonPerturbedNormal ) ) );
float geometryRoughness = max( max( dxy.x, dxy.y ), dxy.z );
material.roughness = max( roughnessFactor, 0.0525 );material.roughness += geometryRoughness;
material.roughness = min( material.roughness, 1.0 );
#ifdef IOR
	material.ior = ior;
	#ifdef USE_SPECULAR
		float specularIntensityFactor = specularIntensity;
		vec3 specularColorFactor = specularColor;
		#ifdef USE_SPECULAR_COLORMAP
			specularColorFactor *= texture2D( specularColorMap, vSpecularColorMapUv ).rgb;
		#endif
		#ifdef USE_SPECULAR_INTENSITYMAP
			specularIntensityFactor *= texture2D( specularIntensityMap, vSpecularIntensityMapUv ).a;
		#endif
		material.specularF90 = mix( specularIntensityFactor, 1.0, metalnessFactor );
	#else
		float specularIntensityFactor = 1.0;
		vec3 specularColorFactor = vec3( 1.0 );
		material.specularF90 = 1.0;
	#endif
	material.specularColor = min( pow2( ( material.ior - 1.0 ) / ( material.ior + 1.0 ) ) * specularColorFactor, vec3( 1.0 ) ) * specularIntensityFactor;
	material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, metalnessFactor );
#else
	material.specularColor = vec3( 0.04 );
	material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, metalnessFactor );
	material.specularF90 = 1.0;
#endif
#ifdef USE_CLEARCOAT
	material.clearcoat = clearcoat;
	material.clearcoatRoughness = clearcoatRoughness;
	material.clearcoatF0 = vec3( 0.04 );
	material.clearcoatF90 = 1.0;
	#ifdef USE_CLEARCOATMAP
		material.clearcoat *= texture2D( clearcoatMap, vClearcoatMapUv ).x;
	#endif
	#ifdef USE_CLEARCOAT_ROUGHNESSMAP
		material.clearcoatRoughness *= texture2D( clearcoatRoughnessMap, vClearcoatRoughnessMapUv ).y;
	#endif
	material.clearcoat = saturate( material.clearcoat );	material.clearcoatRoughness = max( material.clearcoatRoughness, 0.0525 );
	material.clearcoatRoughness += geometryRoughness;
	material.clearcoatRoughness = min( material.clearcoatRoughness, 1.0 );
#endif
#ifdef USE_DISPERSION
	material.dispersion = dispersion;
#endif
#ifdef USE_IRIDESCENCE
	material.iridescence = iridescence;
	material.iridescenceIOR = iridescenceIOR;
	#ifdef USE_IRIDESCENCEMAP
		material.iridescence *= texture2D( iridescenceMap, vIridescenceMapUv ).r;
	#endif
	#ifdef USE_IRIDESCENCE_THICKNESSMAP
		material.iridescenceThickness = (iridescenceThicknessMaximum - iridescenceThicknessMinimum) * texture2D( iridescenceThicknessMap, vIridescenceThicknessMapUv ).g + iridescenceThicknessMinimum;
	#else
		material.iridescenceThickness = iridescenceThicknessMaximum;
	#endif
#endif
#ifdef USE_SHEEN
	material.sheenColor = sheenColor;
	#ifdef USE_SHEEN_COLORMAP
		material.sheenColor *= texture2D( sheenColorMap, vSheenColorMapUv ).rgb;
	#endif
	material.sheenRoughness = clamp( sheenRoughness, 0.0001, 1.0 );
	#ifdef USE_SHEEN_ROUGHNESSMAP
		material.sheenRoughness *= texture2D( sheenRoughnessMap, vSheenRoughnessMapUv ).a;
	#endif
#endif
#ifdef USE_ANISOTROPY
	#ifdef USE_ANISOTROPYMAP
		mat2 anisotropyMat = mat2( anisotropyVector.x, anisotropyVector.y, - anisotropyVector.y, anisotropyVector.x );
		vec3 anisotropyPolar = texture2D( anisotropyMap, vAnisotropyMapUv ).rgb;
		vec2 anisotropyV = anisotropyMat * normalize( 2.0 * anisotropyPolar.rg - vec2( 1.0 ) ) * anisotropyPolar.b;
	#else
		vec2 anisotropyV = anisotropyVector;
	#endif
	material.anisotropy = length( anisotropyV );
	if( material.anisotropy == 0.0 ) {
		anisotropyV = vec2( 1.0, 0.0 );
	} else {
		anisotropyV /= material.anisotropy;
		material.anisotropy = saturate( material.anisotropy );
	}
	material.alphaT = mix( pow2( material.roughness ), 1.0, pow2( material.anisotropy ) );
	material.anisotropyT = tbn[ 0 ] * anisotropyV.x + tbn[ 1 ] * anisotropyV.y;
	material.anisotropyB = tbn[ 1 ] * anisotropyV.x - tbn[ 0 ] * anisotropyV.y;
#endif`,Ju=`uniform sampler2D dfgLUT;
struct PhysicalMaterial {
	vec3 diffuseColor;
	vec3 diffuseContribution;
	vec3 specularColor;
	vec3 specularColorBlended;
	float roughness;
	float metalness;
	float specularF90;
	float dispersion;
	#ifdef USE_CLEARCOAT
		float clearcoat;
		float clearcoatRoughness;
		vec3 clearcoatF0;
		float clearcoatF90;
	#endif
	#ifdef USE_IRIDESCENCE
		float iridescence;
		float iridescenceIOR;
		float iridescenceThickness;
		vec3 iridescenceFresnel;
		vec3 iridescenceF0;
		vec3 iridescenceFresnelDielectric;
		vec3 iridescenceFresnelMetallic;
	#endif
	#ifdef USE_SHEEN
		vec3 sheenColor;
		float sheenRoughness;
	#endif
	#ifdef IOR
		float ior;
	#endif
	#ifdef USE_TRANSMISSION
		float transmission;
		float transmissionAlpha;
		float thickness;
		float attenuationDistance;
		vec3 attenuationColor;
	#endif
	#ifdef USE_ANISOTROPY
		float anisotropy;
		float alphaT;
		vec3 anisotropyT;
		vec3 anisotropyB;
	#endif
};
vec3 clearcoatSpecularDirect = vec3( 0.0 );
vec3 clearcoatSpecularIndirect = vec3( 0.0 );
vec3 sheenSpecularDirect = vec3( 0.0 );
vec3 sheenSpecularIndirect = vec3(0.0 );
vec3 Schlick_to_F0( const in vec3 f, const in float f90, const in float dotVH ) {
    float x = clamp( 1.0 - dotVH, 0.0, 1.0 );
    float x2 = x * x;
    float x5 = clamp( x * x2 * x2, 0.0, 0.9999 );
    return ( f - vec3( f90 ) * x5 ) / ( 1.0 - x5 );
}
float V_GGX_SmithCorrelated( const in float alpha, const in float dotNL, const in float dotNV ) {
	float a2 = pow2( alpha );
	float gv = dotNL * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNV ) );
	float gl = dotNV * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNL ) );
	return 0.5 / max( gv + gl, EPSILON );
}
float D_GGX( const in float alpha, const in float dotNH ) {
	float a2 = pow2( alpha );
	float denom = pow2( dotNH ) * ( a2 - 1.0 ) + 1.0;
	return RECIPROCAL_PI * a2 / pow2( denom );
}
#ifdef USE_ANISOTROPY
	float V_GGX_SmithCorrelated_Anisotropic( const in float alphaT, const in float alphaB, const in float dotTV, const in float dotBV, const in float dotTL, const in float dotBL, const in float dotNV, const in float dotNL ) {
		float gv = dotNL * length( vec3( alphaT * dotTV, alphaB * dotBV, dotNV ) );
		float gl = dotNV * length( vec3( alphaT * dotTL, alphaB * dotBL, dotNL ) );
		return 0.5 / max( gv + gl, EPSILON );
	}
	float D_GGX_Anisotropic( const in float alphaT, const in float alphaB, const in float dotNH, const in float dotTH, const in float dotBH ) {
		float a2 = alphaT * alphaB;
		highp vec3 v = vec3( alphaB * dotTH, alphaT * dotBH, a2 * dotNH );
		highp float v2 = dot( v, v );
		float w2 = a2 / v2;
		return RECIPROCAL_PI * a2 * pow2 ( w2 );
	}
#endif
#ifdef USE_CLEARCOAT
	vec3 BRDF_GGX_Clearcoat( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material) {
		vec3 f0 = material.clearcoatF0;
		float f90 = material.clearcoatF90;
		float roughness = material.clearcoatRoughness;
		float alpha = pow2( roughness );
		vec3 halfDir = normalize( lightDir + viewDir );
		float dotNL = saturate( dot( normal, lightDir ) );
		float dotNV = saturate( dot( normal, viewDir ) );
		float dotNH = saturate( dot( normal, halfDir ) );
		float dotVH = saturate( dot( viewDir, halfDir ) );
		vec3 F = F_Schlick( f0, f90, dotVH );
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
		return F * ( V * D );
	}
#endif
vec3 BRDF_GGX( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material ) {
	vec3 f0 = material.specularColorBlended;
	float f90 = material.specularF90;
	float roughness = material.roughness;
	float alpha = pow2( roughness );
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( f0, f90, dotVH );
	#ifdef USE_IRIDESCENCE
		F = mix( F, material.iridescenceFresnel, material.iridescence );
	#endif
	#ifdef USE_ANISOTROPY
		float dotTL = dot( material.anisotropyT, lightDir );
		float dotTV = dot( material.anisotropyT, viewDir );
		float dotTH = dot( material.anisotropyT, halfDir );
		float dotBL = dot( material.anisotropyB, lightDir );
		float dotBV = dot( material.anisotropyB, viewDir );
		float dotBH = dot( material.anisotropyB, halfDir );
		float V = V_GGX_SmithCorrelated_Anisotropic( material.alphaT, alpha, dotTV, dotBV, dotTL, dotBL, dotNV, dotNL );
		float D = D_GGX_Anisotropic( material.alphaT, alpha, dotNH, dotTH, dotBH );
	#else
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
	#endif
	return F * ( V * D );
}
vec2 LTC_Uv( const in vec3 N, const in vec3 V, const in float roughness ) {
	const float LUT_SIZE = 64.0;
	const float LUT_SCALE = ( LUT_SIZE - 1.0 ) / LUT_SIZE;
	const float LUT_BIAS = 0.5 / LUT_SIZE;
	float dotNV = saturate( dot( N, V ) );
	vec2 uv = vec2( roughness, sqrt( 1.0 - dotNV ) );
	uv = uv * LUT_SCALE + LUT_BIAS;
	return uv;
}
float LTC_ClippedSphereFormFactor( const in vec3 f ) {
	float l = length( f );
	return max( ( l * l + f.z ) / ( l + 1.0 ), 0.0 );
}
vec3 LTC_EdgeVectorFormFactor( const in vec3 v1, const in vec3 v2 ) {
	float x = dot( v1, v2 );
	float y = abs( x );
	float a = 0.8543985 + ( 0.4965155 + 0.0145206 * y ) * y;
	float b = 3.4175940 + ( 4.1616724 + y ) * y;
	float v = a / b;
	float theta_sintheta = ( x > 0.0 ) ? v : 0.5 * inversesqrt( max( 1.0 - x * x, 1e-7 ) ) - v;
	return cross( v1, v2 ) * theta_sintheta;
}
vec3 LTC_Evaluate( const in vec3 N, const in vec3 V, const in vec3 P, const in mat3 mInv, const in vec3 rectCoords[ 4 ] ) {
	vec3 v1 = rectCoords[ 1 ] - rectCoords[ 0 ];
	vec3 v2 = rectCoords[ 3 ] - rectCoords[ 0 ];
	vec3 lightNormal = cross( v1, v2 );
	if( dot( lightNormal, P - rectCoords[ 0 ] ) < 0.0 ) return vec3( 0.0 );
	vec3 T1, T2;
	T1 = normalize( V - N * dot( V, N ) );
	T2 = - cross( N, T1 );
	mat3 mat = mInv * transpose( mat3( T1, T2, N ) );
	vec3 coords[ 4 ];
	coords[ 0 ] = mat * ( rectCoords[ 0 ] - P );
	coords[ 1 ] = mat * ( rectCoords[ 1 ] - P );
	coords[ 2 ] = mat * ( rectCoords[ 2 ] - P );
	coords[ 3 ] = mat * ( rectCoords[ 3 ] - P );
	coords[ 0 ] = normalize( coords[ 0 ] );
	coords[ 1 ] = normalize( coords[ 1 ] );
	coords[ 2 ] = normalize( coords[ 2 ] );
	coords[ 3 ] = normalize( coords[ 3 ] );
	vec3 vectorFormFactor = vec3( 0.0 );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 0 ], coords[ 1 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 1 ], coords[ 2 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 2 ], coords[ 3 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 3 ], coords[ 0 ] );
	float result = LTC_ClippedSphereFormFactor( vectorFormFactor );
	return vec3( result );
}
#if defined( USE_SHEEN )
float D_Charlie( float roughness, float dotNH ) {
	float alpha = pow2( roughness );
	float invAlpha = 1.0 / alpha;
	float cos2h = dotNH * dotNH;
	float sin2h = max( 1.0 - cos2h, 0.0078125 );
	return ( 2.0 + invAlpha ) * pow( sin2h, invAlpha * 0.5 ) / ( 2.0 * PI );
}
float V_Neubelt( float dotNV, float dotNL ) {
	return saturate( 1.0 / ( 4.0 * ( dotNL + dotNV - dotNL * dotNV ) ) );
}
vec3 BRDF_Sheen( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, vec3 sheenColor, const in float sheenRoughness ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float D = D_Charlie( sheenRoughness, dotNH );
	float V = V_Neubelt( dotNV, dotNL );
	return sheenColor * ( D * V );
}
#endif
float IBLSheenBRDF( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	float r2 = roughness * roughness;
	float rInv = 1.0 / ( roughness + 0.1 );
	float a = -1.9362 + 1.0678 * roughness + 0.4573 * r2 - 0.8469 * rInv;
	float b = -0.6014 + 0.5538 * roughness - 0.4670 * r2 - 0.1255 * rInv;
	float DG = exp( a * dotNV + b );
	return saturate( DG );
}
vec3 EnvironmentBRDF( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	vec2 fab = texture2D( dfgLUT, vec2( roughness, dotNV ) ).rg;
	return specularColor * fab.x + specularF90 * fab.y;
}
#ifdef USE_IRIDESCENCE
void computeMultiscatteringIridescence( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float iridescence, const in vec3 iridescenceF0, const in float roughness, inout vec3 singleScatter, inout vec3 multiScatter ) {
#else
void computeMultiscattering( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness, inout vec3 singleScatter, inout vec3 multiScatter ) {
#endif
	float dotNV = saturate( dot( normal, viewDir ) );
	vec2 fab = texture2D( dfgLUT, vec2( roughness, dotNV ) ).rg;
	#ifdef USE_IRIDESCENCE
		vec3 Fr = mix( specularColor, iridescenceF0, iridescence );
	#else
		vec3 Fr = specularColor;
	#endif
	vec3 FssEss = Fr * fab.x + specularF90 * fab.y;
	float Ess = fab.x + fab.y;
	float Ems = 1.0 - Ess;
	vec3 Favg = Fr + ( 1.0 - Fr ) * 0.047619;	vec3 Fms = FssEss * Favg / ( 1.0 - Ems * Favg );
	singleScatter += FssEss;
	multiScatter += Fms * Ems;
}
vec3 BRDF_GGX_Multiscatter( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material ) {
	vec3 singleScatter = BRDF_GGX( lightDir, viewDir, normal, material );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	vec2 dfgV = texture2D( dfgLUT, vec2( material.roughness, dotNV ) ).rg;
	vec2 dfgL = texture2D( dfgLUT, vec2( material.roughness, dotNL ) ).rg;
	vec3 FssEss_V = material.specularColorBlended * dfgV.x + material.specularF90 * dfgV.y;
	vec3 FssEss_L = material.specularColorBlended * dfgL.x + material.specularF90 * dfgL.y;
	float Ess_V = dfgV.x + dfgV.y;
	float Ess_L = dfgL.x + dfgL.y;
	float Ems_V = 1.0 - Ess_V;
	float Ems_L = 1.0 - Ess_L;
	vec3 Favg = material.specularColorBlended + ( 1.0 - material.specularColorBlended ) * 0.047619;
	vec3 Fms = FssEss_V * FssEss_L * Favg / ( 1.0 - Ems_V * Ems_L * Favg + EPSILON );
	float compensationFactor = Ems_V * Ems_L;
	vec3 multiScatter = Fms * compensationFactor;
	return singleScatter + multiScatter;
}
#if NUM_RECT_AREA_LIGHTS > 0
	void RE_Direct_RectArea_Physical( const in RectAreaLight rectAreaLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
		vec3 normal = geometryNormal;
		vec3 viewDir = geometryViewDir;
		vec3 position = geometryPosition;
		vec3 lightPos = rectAreaLight.position;
		vec3 halfWidth = rectAreaLight.halfWidth;
		vec3 halfHeight = rectAreaLight.halfHeight;
		vec3 lightColor = rectAreaLight.color;
		float roughness = material.roughness;
		vec3 rectCoords[ 4 ];
		rectCoords[ 0 ] = lightPos + halfWidth - halfHeight;		rectCoords[ 1 ] = lightPos - halfWidth - halfHeight;
		rectCoords[ 2 ] = lightPos - halfWidth + halfHeight;
		rectCoords[ 3 ] = lightPos + halfWidth + halfHeight;
		vec2 uv = LTC_Uv( normal, viewDir, roughness );
		vec4 t1 = texture2D( ltc_1, uv );
		vec4 t2 = texture2D( ltc_2, uv );
		mat3 mInv = mat3(
			vec3( t1.x, 0, t1.y ),
			vec3(    0, 1,    0 ),
			vec3( t1.z, 0, t1.w )
		);
		vec3 fresnel = ( material.specularColorBlended * t2.x + ( material.specularF90 - material.specularColorBlended ) * t2.y );
		reflectedLight.directSpecular += lightColor * fresnel * LTC_Evaluate( normal, viewDir, position, mInv, rectCoords );
		reflectedLight.directDiffuse += lightColor * material.diffuseContribution * LTC_Evaluate( normal, viewDir, position, mat3( 1.0 ), rectCoords );
		#ifdef USE_CLEARCOAT
			vec3 Ncc = geometryClearcoatNormal;
			vec2 uvClearcoat = LTC_Uv( Ncc, viewDir, material.clearcoatRoughness );
			vec4 t1Clearcoat = texture2D( ltc_1, uvClearcoat );
			vec4 t2Clearcoat = texture2D( ltc_2, uvClearcoat );
			mat3 mInvClearcoat = mat3(
				vec3( t1Clearcoat.x, 0, t1Clearcoat.y ),
				vec3(             0, 1,             0 ),
				vec3( t1Clearcoat.z, 0, t1Clearcoat.w )
			);
			vec3 fresnelClearcoat = material.clearcoatF0 * t2Clearcoat.x + ( material.clearcoatF90 - material.clearcoatF0 ) * t2Clearcoat.y;
			clearcoatSpecularDirect += lightColor * fresnelClearcoat * LTC_Evaluate( Ncc, viewDir, position, mInvClearcoat, rectCoords );
		#endif
	}
#endif
void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	#ifdef USE_CLEARCOAT
		float dotNLcc = saturate( dot( geometryClearcoatNormal, directLight.direction ) );
		vec3 ccIrradiance = dotNLcc * directLight.color;
		clearcoatSpecularDirect += ccIrradiance * BRDF_GGX_Clearcoat( directLight.direction, geometryViewDir, geometryClearcoatNormal, material );
	#endif
	#ifdef USE_SHEEN
 
 		sheenSpecularDirect += irradiance * BRDF_Sheen( directLight.direction, geometryViewDir, geometryNormal, material.sheenColor, material.sheenRoughness );
 
 		float sheenAlbedoV = IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
 		float sheenAlbedoL = IBLSheenBRDF( geometryNormal, directLight.direction, material.sheenRoughness );
 
 		float sheenEnergyComp = 1.0 - max3( material.sheenColor ) * max( sheenAlbedoV, sheenAlbedoL );
 
 		irradiance *= sheenEnergyComp;
 
 	#endif
	reflectedLight.directSpecular += irradiance * BRDF_GGX_Multiscatter( directLight.direction, geometryViewDir, geometryNormal, material );
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution );
}
void RE_IndirectDiffuse_Physical( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 diffuse = irradiance * BRDF_Lambert( material.diffuseContribution );
	#ifdef USE_SHEEN
		float sheenAlbedo = IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
		float sheenEnergyComp = 1.0 - max3( material.sheenColor ) * sheenAlbedo;
		diffuse *= sheenEnergyComp;
	#endif
	reflectedLight.indirectDiffuse += diffuse;
}
void RE_IndirectSpecular_Physical( const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
	#ifdef USE_CLEARCOAT
		clearcoatSpecularIndirect += clearcoatRadiance * EnvironmentBRDF( geometryClearcoatNormal, geometryViewDir, material.clearcoatF0, material.clearcoatF90, material.clearcoatRoughness );
	#endif
	#ifdef USE_SHEEN
		sheenSpecularIndirect += irradiance * material.sheenColor * IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness ) * RECIPROCAL_PI;
 	#endif
	vec3 singleScatteringDielectric = vec3( 0.0 );
	vec3 multiScatteringDielectric = vec3( 0.0 );
	vec3 singleScatteringMetallic = vec3( 0.0 );
	vec3 multiScatteringMetallic = vec3( 0.0 );
	#ifdef USE_IRIDESCENCE
		computeMultiscatteringIridescence( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.iridescence, material.iridescenceFresnelDielectric, material.roughness, singleScatteringDielectric, multiScatteringDielectric );
		computeMultiscatteringIridescence( geometryNormal, geometryViewDir, material.diffuseColor, material.specularF90, material.iridescence, material.iridescenceFresnelMetallic, material.roughness, singleScatteringMetallic, multiScatteringMetallic );
	#else
		computeMultiscattering( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.roughness, singleScatteringDielectric, multiScatteringDielectric );
		computeMultiscattering( geometryNormal, geometryViewDir, material.diffuseColor, material.specularF90, material.roughness, singleScatteringMetallic, multiScatteringMetallic );
	#endif
	vec3 singleScattering = mix( singleScatteringDielectric, singleScatteringMetallic, material.metalness );
	vec3 multiScattering = mix( multiScatteringDielectric, multiScatteringMetallic, material.metalness );
	vec3 totalScatteringDielectric = singleScatteringDielectric + multiScatteringDielectric;
	vec3 diffuse = material.diffuseContribution * ( 1.0 - totalScatteringDielectric );
	vec3 cosineWeightedIrradiance = irradiance * RECIPROCAL_PI;
	vec3 indirectSpecular = radiance * singleScattering;
	indirectSpecular += multiScattering * cosineWeightedIrradiance;
	vec3 indirectDiffuse = diffuse * cosineWeightedIrradiance;
	#ifdef USE_SHEEN
		float sheenAlbedo = IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
		float sheenEnergyComp = 1.0 - max3( material.sheenColor ) * sheenAlbedo;
		indirectSpecular *= sheenEnergyComp;
		indirectDiffuse *= sheenEnergyComp;
	#endif
	reflectedLight.indirectSpecular += indirectSpecular;
	reflectedLight.indirectDiffuse += indirectDiffuse;
}
#define RE_Direct				RE_Direct_Physical
#define RE_Direct_RectArea		RE_Direct_RectArea_Physical
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Physical
#define RE_IndirectSpecular		RE_IndirectSpecular_Physical
float computeSpecularOcclusion( const in float dotNV, const in float ambientOcclusion, const in float roughness ) {
	return saturate( pow( dotNV + ambientOcclusion, exp2( - 16.0 * roughness - 1.0 ) ) - 1.0 + ambientOcclusion );
}`,Ku=`
vec3 geometryPosition = - vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = ( isOrthographic ) ? vec3( 0, 0, 1 ) : normalize( vViewPosition );
vec3 geometryClearcoatNormal = vec3( 0.0 );
#ifdef USE_CLEARCOAT
	geometryClearcoatNormal = clearcoatNormal;
#endif
#ifdef USE_IRIDESCENCE
	float dotNVi = saturate( dot( normal, geometryViewDir ) );
	if ( material.iridescenceThickness == 0.0 ) {
		material.iridescence = 0.0;
	} else {
		material.iridescence = saturate( material.iridescence );
	}
	if ( material.iridescence > 0.0 ) {
		material.iridescenceFresnelDielectric = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.specularColor );
		material.iridescenceFresnelMetallic = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.diffuseColor );
		material.iridescenceFresnel = mix( material.iridescenceFresnelDielectric, material.iridescenceFresnelMetallic, material.metalness );
		material.iridescenceF0 = Schlick_to_F0( material.iridescenceFresnel, 1.0, dotNVi );
	}
#endif
IncidentLight directLight;
#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )
	PointLight pointLight;
	#if defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0
	PointLightShadow pointLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
		pointLight = pointLights[ i ];
		getPointLightInfo( pointLight, geometryPosition, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS ) && ( defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_BASIC ) )
		pointLightShadow = pointLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )
	SpotLight spotLight;
	vec4 spotColor;
	vec3 spotLightCoord;
	bool inSpotLightMap;
	#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
		spotLight = spotLights[ i ];
		getSpotLightInfo( spotLight, geometryPosition, directLight );
		#if ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#define SPOT_LIGHT_MAP_INDEX UNROLLED_LOOP_INDEX
		#elif ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		#define SPOT_LIGHT_MAP_INDEX NUM_SPOT_LIGHT_MAPS
		#else
		#define SPOT_LIGHT_MAP_INDEX ( UNROLLED_LOOP_INDEX - NUM_SPOT_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#endif
		#if ( SPOT_LIGHT_MAP_INDEX < NUM_SPOT_LIGHT_MAPS )
			spotLightCoord = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;
			inSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) );
			spotColor = texture2D( spotLightMap[ SPOT_LIGHT_MAP_INDEX ], spotLightCoord.xy );
			directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;
		#endif
		#undef SPOT_LIGHT_MAP_INDEX
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		spotLightShadow = spotLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	DirectionalLight directionalLight;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		directionalLightShadow = directionalLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )
	RectAreaLight rectAreaLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_RECT_AREA_LIGHTS; i ++ ) {
		rectAreaLight = rectAreaLights[ i ];
		RE_Direct_RectArea( rectAreaLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if defined( RE_IndirectDiffuse )
	vec3 iblIrradiance = vec3( 0.0 );
	vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );
	#if defined( USE_LIGHT_PROBES )
		irradiance += getLightProbeIrradiance( lightProbe, geometryNormal );
	#endif
	#if ( NUM_HEMI_LIGHTS > 0 )
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
			irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );
		}
		#pragma unroll_loop_end
	#endif
	#ifdef USE_LIGHT_PROBES_GRID
		vec3 probeWorldPos = ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
		vec3 probeWorldNormal = transformNormalByInverseViewMatrix( geometryNormal, viewMatrix );
		irradiance += getLightProbeGridIrradiance( probeWorldPos, probeWorldNormal );
	#endif
#endif
#if defined( RE_IndirectSpecular )
	vec3 radiance = vec3( 0.0 );
	vec3 clearcoatRadiance = vec3( 0.0 );
#endif`,Yu=`#if defined( RE_IndirectDiffuse )
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;
		irradiance += lightMapIrradiance;
	#endif
	#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
		#if defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG )
			iblIrradiance += getIBLIrradiance( geometryNormal );
		#endif
	#endif
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
	#ifdef USE_ANISOTROPY
		radiance += getIBLAnisotropyRadiance( geometryViewDir, geometryNormal, material.roughness, material.anisotropyB, material.anisotropy );
	#else
		radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
	#endif
	#ifdef USE_CLEARCOAT
		clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );
	#endif
#endif`,Xu=`#if defined( RE_IndirectDiffuse )
	#if defined( LAMBERT ) || defined( PHONG )
		irradiance += iblIrradiance;
	#endif
	RE_IndirectDiffuse( irradiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
#if defined( RE_IndirectSpecular )
	RE_IndirectSpecular( radiance, iblIrradiance, clearcoatRadiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif`,qu=`#ifdef USE_LIGHT_PROBES_GRID
uniform highp sampler3D probesSH;
uniform vec3 probesMin;
uniform vec3 probesMax;
uniform vec3 probesResolution;
vec3 getLightProbeGridIrradiance( vec3 worldPos, vec3 worldNormal ) {
	vec3 res = probesResolution;
	vec3 gridRange = probesMax - probesMin;
	vec3 resMinusOne = res - 1.0;
	vec3 probeSpacing = gridRange / resMinusOne;
	vec3 samplePos = worldPos + worldNormal * probeSpacing * 0.5;
	vec3 uvw = clamp( ( samplePos - probesMin ) / gridRange, 0.0, 1.0 );
	uvw = uvw * resMinusOne / res + 0.5 / res;
	float nz          = res.z;
	float paddedSlices = nz + 2.0;
	float atlasDepth  = 7.0 * paddedSlices;
	float uvZBase     = uvw.z * nz + 1.0;
	vec4 s0 = texture( probesSH, vec3( uvw.xy, ( uvZBase                       ) / atlasDepth ) );
	vec4 s1 = texture( probesSH, vec3( uvw.xy, ( uvZBase +       paddedSlices   ) / atlasDepth ) );
	vec4 s2 = texture( probesSH, vec3( uvw.xy, ( uvZBase + 2.0 * paddedSlices   ) / atlasDepth ) );
	vec4 s3 = texture( probesSH, vec3( uvw.xy, ( uvZBase + 3.0 * paddedSlices   ) / atlasDepth ) );
	vec4 s4 = texture( probesSH, vec3( uvw.xy, ( uvZBase + 4.0 * paddedSlices   ) / atlasDepth ) );
	vec4 s5 = texture( probesSH, vec3( uvw.xy, ( uvZBase + 5.0 * paddedSlices   ) / atlasDepth ) );
	vec4 s6 = texture( probesSH, vec3( uvw.xy, ( uvZBase + 6.0 * paddedSlices   ) / atlasDepth ) );
	vec3 c0 = s0.xyz;
	vec3 c1 = vec3( s0.w, s1.xy );
	vec3 c2 = vec3( s1.zw, s2.x );
	vec3 c3 = s2.yzw;
	vec3 c4 = s3.xyz;
	vec3 c5 = vec3( s3.w, s4.xy );
	vec3 c6 = vec3( s4.zw, s5.x );
	vec3 c7 = s5.yzw;
	vec3 c8 = s6.xyz;
	float x = worldNormal.x, y = worldNormal.y, z = worldNormal.z;
	vec3 result = c0 * 0.886227;
	result += c1 * 2.0 * 0.511664 * y;
	result += c2 * 2.0 * 0.511664 * z;
	result += c3 * 2.0 * 0.511664 * x;
	result += c4 * 2.0 * 0.429043 * x * y;
	result += c5 * 2.0 * 0.429043 * y * z;
	result += c6 * ( 0.743125 * z * z - 0.247708 );
	result += c7 * 2.0 * 0.429043 * x * z;
	result += c8 * 0.429043 * ( x * x - y * y );
	return max( result, vec3( 0.0 ) );
}
#endif`,$u=`#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
	gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( vFragDepth ) * logDepthBufFC * 0.5;
#endif`,ed=`#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
	uniform float logDepthBufFC;
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`,td=`#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`,nd=`#ifdef USE_LOGARITHMIC_DEPTH_BUFFER
	vFragDepth = 1.0 + gl_Position.w;
	vIsPerspective = float( isPerspectiveMatrix( projectionMatrix ) );
#endif`,id=`#ifdef USE_MAP
	vec4 sampledDiffuseColor = texture2D( map, vMapUv );
	#ifdef DECODE_VIDEO_TEXTURE
		sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
	#endif
	diffuseColor *= sampledDiffuseColor;
#endif`,sd=`#ifdef USE_MAP
	uniform sampler2D map;
#endif`,rd=`#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
	#if defined( USE_POINTS_UV )
		vec2 uv = vUv;
	#else
		vec2 uv = ( uvTransform * vec3( gl_PointCoord.x, 1.0 - gl_PointCoord.y, 1 ) ).xy;
	#endif
#endif
#ifdef USE_MAP
	diffuseColor *= texture2D( map, uv );
#endif
#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, uv ).g;
#endif`,ad=`#if defined( USE_POINTS_UV )
	varying vec2 vUv;
#else
	#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
		uniform mat3 uvTransform;
	#endif
#endif
#ifdef USE_MAP
	uniform sampler2D map;
#endif
#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`,od=`float metalnessFactor = metalness;
#ifdef USE_METALNESSMAP
	vec4 texelMetalness = texture2D( metalnessMap, vMetalnessMapUv );
	metalnessFactor *= texelMetalness.b;
#endif`,Ad=`#ifdef USE_METALNESSMAP
	uniform sampler2D metalnessMap;
#endif`,cd=`#ifdef USE_INSTANCING_MORPH
	float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	float morphTargetBaseInfluence = texelFetch( morphTexture, ivec2( 0, gl_InstanceID ), 0 ).r;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		morphTargetInfluences[i] =  texelFetch( morphTexture, ivec2( i + 1, gl_InstanceID ), 0 ).r;
	}
#endif`,ld=`#if defined( USE_MORPHCOLORS )
	vColor *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		#if defined( USE_COLOR_ALPHA )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ) * morphTargetInfluences[ i ];
		#elif defined( USE_COLOR )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ).rgb * morphTargetInfluences[ i ];
		#endif
	}
#endif`,hd=`#ifdef USE_MORPHNORMALS
	objectNormal *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) objectNormal += getMorph( gl_VertexID, i, 1 ).xyz * morphTargetInfluences[ i ];
	}
#endif`,ud=`#ifdef USE_MORPHTARGETS
	#ifndef USE_INSTANCING_MORPH
		uniform float morphTargetBaseInfluence;
		uniform float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	#endif
	uniform sampler2DArray morphTargetsTexture;
	uniform ivec2 morphTargetsTextureSize;
	vec4 getMorph( const in int vertexIndex, const in int morphTargetIndex, const in int offset ) {
		int texelIndex = vertexIndex * MORPHTARGETS_TEXTURE_STRIDE + offset;
		int y = texelIndex / morphTargetsTextureSize.x;
		int x = texelIndex - y * morphTargetsTextureSize.x;
		ivec3 morphUV = ivec3( x, y, morphTargetIndex );
		return texelFetch( morphTargetsTexture, morphUV, 0 );
	}
#endif`,dd=`#ifdef USE_MORPHTARGETS
	transformed *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) transformed += getMorph( gl_VertexID, i, 0 ).xyz * morphTargetInfluences[ i ];
	}
#endif`,fd=`float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
#ifdef FLAT_SHADED
	vec3 fdx = dFdx( vViewPosition );
	vec3 fdy = dFdy( vViewPosition );
	vec3 normal = normalize( cross( fdx, fdy ) );
#else
	vec3 normal = normalize( vNormal );
	#ifdef DOUBLE_SIDED
		normal *= faceDirection;
	#endif
#endif
#if defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY )
	#ifdef USE_TANGENT
		mat3 tbn = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn = getTangentFrame( - vViewPosition, normal,
		#if defined( USE_NORMALMAP )
			vNormalMapUv
		#elif defined( USE_CLEARCOAT_NORMALMAP )
			vClearcoatNormalMapUv
		#else
			vUv
		#endif
		);
	#endif
	#ifdef DOUBLE_SIDED
		tbn[0] *= faceDirection;
		tbn[1] *= faceDirection;
	#endif
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	#ifdef USE_TANGENT
		mat3 tbn2 = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn2 = getTangentFrame( - vViewPosition, normal, vClearcoatNormalMapUv );
	#endif
	#ifdef DOUBLE_SIDED
		tbn2[0] *= faceDirection;
		tbn2[1] *= faceDirection;
	#endif
#endif
vec3 nonPerturbedNormal = normal;`,pd=`#ifdef USE_NORMALMAP_OBJECTSPACE
	normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	#ifdef FLIP_SIDED
		normal = - normal;
	#endif
	#ifdef DOUBLE_SIDED
		normal = normal * faceDirection;
	#endif
	normal = normalize( normalMatrix * normal );
#elif defined( USE_NORMALMAP_TANGENTSPACE )
	vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	#if defined( USE_PACKED_NORMALMAP )
		mapN = vec3( mapN.xy, sqrt( saturate( 1.0 - dot( mapN.xy, mapN.xy ) ) ) );
	#endif
	mapN.xy *= normalScale;
	normal = normalize( tbn * mapN );
#elif defined( USE_BUMPMAP )
	normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
#endif`,md=`#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`,gd=`#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`,vd=`#ifndef FLAT_SHADED
	vNormal = normalize( transformedNormal );
	#ifdef USE_TANGENT
		vTangent = normalize( transformedTangent );
		vBitangent = normalize( cross( vNormal, vTangent ) * tangent.w );
		#ifdef FLIP_SIDED
			vBitangent = - vBitangent;
		#endif
	#endif
#endif`,Pd=`#ifdef USE_NORMALMAP
	uniform sampler2D normalMap;
	uniform vec2 normalScale;
#endif
#ifdef USE_NORMALMAP_OBJECTSPACE
	uniform mat3 normalMatrix;
#endif
#if ! defined ( USE_TANGENT ) && ( defined ( USE_NORMALMAP_TANGENTSPACE ) || defined ( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY ) )
	mat3 getTangentFrame( vec3 eye_pos, vec3 surf_norm, vec2 uv ) {
		vec3 q0 = dFdx( eye_pos.xyz );
		vec3 q1 = dFdy( eye_pos.xyz );
		vec2 st0 = dFdx( uv.st );
		vec2 st1 = dFdy( uv.st );
		vec3 N = surf_norm;
		vec3 q1perp = cross( q1, N );
		vec3 q0perp = cross( N, q0 );
		vec3 T = q1perp * st0.x + q0perp * st1.x;
		vec3 B = q1perp * st0.y + q0perp * st1.y;
		float det = max( dot( T, T ), dot( B, B ) );
		float scale = ( det == 0.0 ) ? 0.0 : inversesqrt( det );
		return mat3( T * scale, B * scale, N );
	}
#endif`,wd=`#ifdef USE_CLEARCOAT
	vec3 clearcoatNormal = nonPerturbedNormal;
#endif`,Cd=`#ifdef USE_CLEARCOAT_NORMALMAP
	vec3 clearcoatMapN = texture2D( clearcoatNormalMap, vClearcoatNormalMapUv ).xyz * 2.0 - 1.0;
	clearcoatMapN.xy *= clearcoatNormalScale;
	clearcoatNormal = normalize( tbn2 * clearcoatMapN );
#endif`,xd=`#ifdef USE_CLEARCOATMAP
	uniform sampler2D clearcoatMap;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform sampler2D clearcoatNormalMap;
	uniform vec2 clearcoatNormalScale;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform sampler2D clearcoatRoughnessMap;
#endif`,Md=`#ifdef USE_IRIDESCENCEMAP
	uniform sampler2D iridescenceMap;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform sampler2D iridescenceThicknessMap;
#endif`,yd=`#ifdef OPAQUE
diffuseColor.a = 1.0;
#endif
#ifdef USE_TRANSMISSION
diffuseColor.a *= material.transmissionAlpha;
#endif
gl_FragColor = vec4( outgoingLight, diffuseColor.a );`,bd=`vec3 packNormalToRGB( const in vec3 normal ) {
	return normalize( normal ) * 0.5 + 0.5;
}
vec3 unpackRGBToNormal( const in vec3 rgb ) {
	return 2.0 * rgb.xyz - 1.0;
}
const float PackUpscale = 256. / 255.;const float UnpackDownscale = 255. / 256.;const float ShiftRight8 = 1. / 256.;
const float Inv255 = 1. / 255.;
const vec4 PackFactors = vec4( 1.0, 256.0, 256.0 * 256.0, 256.0 * 256.0 * 256.0 );
const vec2 UnpackFactors2 = vec2( UnpackDownscale, 1.0 / PackFactors.g );
const vec3 UnpackFactors3 = vec3( UnpackDownscale / PackFactors.rg, 1.0 / PackFactors.b );
const vec4 UnpackFactors4 = vec4( UnpackDownscale / PackFactors.rgb, 1.0 / PackFactors.a );
vec4 packDepthToRGBA( const in float v ) {
	if( v <= 0.0 )
		return vec4( 0., 0., 0., 0. );
	if( v >= 1.0 )
		return vec4( 1., 1., 1., 1. );
	float vuf;
	float af = modf( v * PackFactors.a, vuf );
	float bf = modf( vuf * ShiftRight8, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec4( vuf * Inv255, gf * PackUpscale, bf * PackUpscale, af );
}
vec3 packDepthToRGB( const in float v ) {
	if( v <= 0.0 )
		return vec3( 0., 0., 0. );
	if( v >= 1.0 )
		return vec3( 1., 1., 1. );
	float vuf;
	float bf = modf( v * PackFactors.b, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec3( vuf * Inv255, gf * PackUpscale, bf );
}
vec2 packDepthToRG( const in float v ) {
	if( v <= 0.0 )
		return vec2( 0., 0. );
	if( v >= 1.0 )
		return vec2( 1., 1. );
	float vuf;
	float gf = modf( v * 256., vuf );
	return vec2( vuf * Inv255, gf );
}
float unpackRGBAToDepth( const in vec4 v ) {
	return dot( v, UnpackFactors4 );
}
float unpackRGBToDepth( const in vec3 v ) {
	return dot( v, UnpackFactors3 );
}
float unpackRGToDepth( const in vec2 v ) {
	return v.r * UnpackFactors2.r + v.g * UnpackFactors2.g;
}
vec4 pack2HalfToRGBA( const in vec2 v ) {
	vec4 r = vec4( v.x, fract( v.x * 255.0 ), v.y, fract( v.y * 255.0 ) );
	return vec4( r.x - r.y / 255.0, r.y, r.z - r.w / 255.0, r.w );
}
vec2 unpackRGBATo2Half( const in vec4 v ) {
	return vec2( v.x + ( v.y / 255.0 ), v.z + ( v.w / 255.0 ) );
}
float viewZToOrthographicDepth( const in float viewZ, const in float near, const in float far ) {
	return ( viewZ + near ) / ( near - far );
}
float orthographicDepthToViewZ( const in float depth, const in float near, const in float far ) {
	#ifdef USE_REVERSED_DEPTH_BUFFER
	
		return depth * ( far - near ) - far;
	#else
		return depth * ( near - far ) - near;
	#endif
}
float viewZToPerspectiveDepth( const in float viewZ, const in float near, const in float far ) {
	return ( ( near + viewZ ) * far ) / ( ( far - near ) * viewZ );
}
float perspectiveDepthToViewZ( const in float depth, const in float near, const in float far ) {
	
	#ifdef USE_REVERSED_DEPTH_BUFFER
		return ( near * far ) / ( ( near - far ) * depth - near );
	#else
		return ( near * far ) / ( ( far - near ) * depth - far );
	#endif
}`,_d=`#ifdef PREMULTIPLIED_ALPHA
	gl_FragColor.rgb *= gl_FragColor.a;
#endif`,Td=`vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`,Sd=`#ifdef DITHERING
	gl_FragColor.rgb = dithering( gl_FragColor.rgb );
#endif`,Ed=`#ifdef DITHERING
	vec3 dithering( vec3 color ) {
		float grid_position = rand( gl_FragCoord.xy );
		vec3 dither_shift_RGB = vec3( 0.25 / 255.0, -0.25 / 255.0, 0.25 / 255.0 );
		dither_shift_RGB = mix( 2.0 * dither_shift_RGB, -2.0 * dither_shift_RGB, grid_position );
		return color + dither_shift_RGB;
	}
#endif`,Bd=`float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
	vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
	roughnessFactor *= texelRoughness.g;
#endif`,Id=`#ifdef USE_ROUGHNESSMAP
	uniform sampler2D roughnessMap;
#endif`,Dd=`#if NUM_SPOT_LIGHT_COORDS > 0
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#if NUM_SPOT_LIGHT_MAPS > 0
	uniform sampler2D spotLightMap[ NUM_SPOT_LIGHT_MAPS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
		#if defined( SHADOWMAP_TYPE_PCF )
			uniform sampler2DShadow directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
		#else
			uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
		#endif
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		#if defined( SHADOWMAP_TYPE_PCF )
			uniform sampler2DShadow spotShadowMap[ NUM_SPOT_LIGHT_SHADOWS ];
		#else
			uniform sampler2D spotShadowMap[ NUM_SPOT_LIGHT_SHADOWS ];
		#endif
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		#if defined( SHADOWMAP_TYPE_PCF )
			uniform samplerCubeShadow pointShadowMap[ NUM_POINT_LIGHT_SHADOWS ];
		#elif defined( SHADOWMAP_TYPE_BASIC )
			uniform samplerCube pointShadowMap[ NUM_POINT_LIGHT_SHADOWS ];
		#endif
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
	#if defined( SHADOWMAP_TYPE_PCF )
		float interleavedGradientNoise( vec2 position ) {
			return fract( 52.9829189 * fract( dot( position, vec2( 0.06711056, 0.00583715 ) ) ) );
		}
		vec2 vogelDiskSample( int sampleIndex, int samplesCount, float phi ) {
			const float goldenAngle = 2.399963229728653;
			float r = sqrt( ( float( sampleIndex ) + 0.5 ) / float( samplesCount ) );
			float theta = float( sampleIndex ) * goldenAngle + phi;
			return vec2( cos( theta ), sin( theta ) ) * r;
		}
	#endif
	#if defined( SHADOWMAP_TYPE_PCF )
		float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
			float shadow = 1.0;
			shadowCoord.xyz /= shadowCoord.w;
			shadowCoord.z += shadowBias;
			bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
			bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
			if ( frustumTest ) {
				vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
				float radius = shadowRadius * texelSize.x;
				float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
				shadow = (
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 1, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 2, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 3, 5, phi ) * radius, shadowCoord.z ) ) +
					texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 4, 5, phi ) * radius, shadowCoord.z ) )
				) * 0.2;
			}
			return mix( 1.0, shadow, shadowIntensity );
		}
	#elif defined( SHADOWMAP_TYPE_VSM )
		float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
			float shadow = 1.0;
			shadowCoord.xyz /= shadowCoord.w;
			#ifdef USE_REVERSED_DEPTH_BUFFER
				shadowCoord.z -= shadowBias;
			#else
				shadowCoord.z += shadowBias;
			#endif
			bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
			bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
			if ( frustumTest ) {
				vec2 distribution = texture2D( shadowMap, shadowCoord.xy ).rg;
				float mean = distribution.x;
				float variance = distribution.y * distribution.y;
				#ifdef USE_REVERSED_DEPTH_BUFFER
					float hard_shadow = step( mean, shadowCoord.z );
				#else
					float hard_shadow = step( shadowCoord.z, mean );
				#endif
				
				if ( hard_shadow == 1.0 ) {
					shadow = 1.0;
				} else {
					variance = max( variance, 0.0000001 );
					float d = shadowCoord.z - mean;
					float p_max = variance / ( variance + d * d );
					p_max = clamp( ( p_max - 0.3 ) / 0.65, 0.0, 1.0 );
					shadow = max( hard_shadow, p_max );
				}
			}
			return mix( 1.0, shadow, shadowIntensity );
		}
	#else
		float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
			float shadow = 1.0;
			shadowCoord.xyz /= shadowCoord.w;
			#ifdef USE_REVERSED_DEPTH_BUFFER
				shadowCoord.z -= shadowBias;
			#else
				shadowCoord.z += shadowBias;
			#endif
			bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
			bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
			if ( frustumTest ) {
				float depth = texture2D( shadowMap, shadowCoord.xy ).r;
				#ifdef USE_REVERSED_DEPTH_BUFFER
					shadow = step( depth, shadowCoord.z );
				#else
					shadow = step( shadowCoord.z, depth );
				#endif
			}
			return mix( 1.0, shadow, shadowIntensity );
		}
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
	#if defined( SHADOWMAP_TYPE_PCF )
	float getPointShadow( samplerCubeShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord, float shadowCameraNear, float shadowCameraFar ) {
		float shadow = 1.0;
		vec3 lightToPosition = shadowCoord.xyz;
		vec3 bd3D = normalize( lightToPosition );
		vec3 absVec = abs( lightToPosition );
		float viewSpaceZ = max( max( absVec.x, absVec.y ), absVec.z );
		if ( viewSpaceZ - shadowCameraFar <= 0.0 && viewSpaceZ - shadowCameraNear >= 0.0 ) {
			#ifdef USE_REVERSED_DEPTH_BUFFER
				float dp = ( shadowCameraNear * ( shadowCameraFar - viewSpaceZ ) ) / ( viewSpaceZ * ( shadowCameraFar - shadowCameraNear ) );
				dp -= shadowBias;
			#else
				float dp = ( shadowCameraFar * ( viewSpaceZ - shadowCameraNear ) ) / ( viewSpaceZ * ( shadowCameraFar - shadowCameraNear ) );
				dp += shadowBias;
			#endif
			float texelSize = shadowRadius / shadowMapSize.x;
			vec3 absDir = abs( bd3D );
			vec3 tangent = absDir.x > absDir.z ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 );
			tangent = normalize( cross( bd3D, tangent ) );
			vec3 bitangent = cross( bd3D, tangent );
			float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
			vec2 sample0 = vogelDiskSample( 0, 5, phi );
			vec2 sample1 = vogelDiskSample( 1, 5, phi );
			vec2 sample2 = vogelDiskSample( 2, 5, phi );
			vec2 sample3 = vogelDiskSample( 3, 5, phi );
			vec2 sample4 = vogelDiskSample( 4, 5, phi );
			shadow = (
				texture( shadowMap, vec4( bd3D + ( tangent * sample0.x + bitangent * sample0.y ) * texelSize, dp ) ) +
				texture( shadowMap, vec4( bd3D + ( tangent * sample1.x + bitangent * sample1.y ) * texelSize, dp ) ) +
				texture( shadowMap, vec4( bd3D + ( tangent * sample2.x + bitangent * sample2.y ) * texelSize, dp ) ) +
				texture( shadowMap, vec4( bd3D + ( tangent * sample3.x + bitangent * sample3.y ) * texelSize, dp ) ) +
				texture( shadowMap, vec4( bd3D + ( tangent * sample4.x + bitangent * sample4.y ) * texelSize, dp ) )
			) * 0.2;
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
	#elif defined( SHADOWMAP_TYPE_BASIC )
	float getPointShadow( samplerCube shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord, float shadowCameraNear, float shadowCameraFar ) {
		float shadow = 1.0;
		vec3 lightToPosition = shadowCoord.xyz;
		vec3 absVec = abs( lightToPosition );
		float viewSpaceZ = max( max( absVec.x, absVec.y ), absVec.z );
		if ( viewSpaceZ - shadowCameraFar <= 0.0 && viewSpaceZ - shadowCameraNear >= 0.0 ) {
			float dp = ( shadowCameraFar * ( viewSpaceZ - shadowCameraNear ) ) / ( viewSpaceZ * ( shadowCameraFar - shadowCameraNear ) );
			dp += shadowBias;
			vec3 bd3D = normalize( lightToPosition );
			float depth = textureCube( shadowMap, bd3D ).r;
			#ifdef USE_REVERSED_DEPTH_BUFFER
				depth = 1.0 - depth;
			#endif
			shadow = step( dp, depth );
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
	#endif
	#endif
#endif`,Ld=`#if NUM_SPOT_LIGHT_COORDS > 0
	uniform mat4 spotLightMatrix[ NUM_SPOT_LIGHT_COORDS ];
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
		uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		uniform mat4 pointShadowMatrix[ NUM_POINT_LIGHT_SHADOWS ];
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
#endif`,Rd=`#if ( defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 || NUM_POINT_LIGHT_SHADOWS > 0 ) ) || ( NUM_SPOT_LIGHT_COORDS > 0 )
	#ifdef HAS_NORMAL
		vec3 shadowWorldNormal = transformNormalByInverseViewMatrix( transformedNormal, viewMatrix );
	#else
		vec3 shadowWorldNormal = vec3( 0.0 );
	#endif
	vec4 shadowWorldPosition;
#endif
#if defined( USE_SHADOWMAP )
	#if NUM_DIR_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );
			vDirectionalShadowCoord[ i ] = directionalShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * pointLightShadows[ i ].shadowNormalBias, 0 );
			vPointShadowCoord[ i ] = pointShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
#endif
#if NUM_SPOT_LIGHT_COORDS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_COORDS; i ++ ) {
		shadowWorldPosition = worldPosition;
		#if ( defined( USE_SHADOWMAP ) && UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
			shadowWorldPosition.xyz += shadowWorldNormal * spotLightShadows[ i ].shadowNormalBias;
		#endif
		vSpotLightCoord[ i ] = spotLightMatrix[ i ] * shadowWorldPosition;
	}
	#pragma unroll_loop_end
#endif`,Ud=`float getShadowMask() {
	float shadow = 1.0;
	#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
		directionalLight = directionalLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( directionalShadowMap[ i ], directionalLight.shadowMapSize, directionalLight.shadowIntensity, directionalLight.shadowBias, directionalLight.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {
		spotLight = spotLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( spotShadowMap[ i ], spotLight.shadowMapSize, spotLight.shadowIntensity, spotLight.shadowBias, spotLight.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0 && ( defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_BASIC ) )
	PointLightShadow pointLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
		pointLight = pointLightShadows[ i ];
		shadow *= receiveShadow ? getPointShadow( pointShadowMap[ i ], pointLight.shadowMapSize, pointLight.shadowIntensity, pointLight.shadowBias, pointLight.shadowRadius, vPointShadowCoord[ i ], pointLight.shadowCameraNear, pointLight.shadowCameraFar ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#endif
	return shadow;
}`,Fd=`#ifdef USE_SKINNING
	mat4 boneMatX = getBoneMatrix( skinIndex.x );
	mat4 boneMatY = getBoneMatrix( skinIndex.y );
	mat4 boneMatZ = getBoneMatrix( skinIndex.z );
	mat4 boneMatW = getBoneMatrix( skinIndex.w );
#endif`,zd=`#ifdef USE_SKINNING
	uniform mat4 bindMatrix;
	uniform mat4 bindMatrixInverse;
	uniform highp sampler2D boneTexture;
	mat4 getBoneMatrix( const in float i ) {
		int size = textureSize( boneTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( boneTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( boneTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( boneTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( boneTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
#endif`,Nd=`#ifdef USE_SKINNING
	vec4 skinVertex = bindMatrix * vec4( transformed, 1.0 );
	vec4 skinned = vec4( 0.0 );
	skinned += boneMatX * skinVertex * skinWeight.x;
	skinned += boneMatY * skinVertex * skinWeight.y;
	skinned += boneMatZ * skinVertex * skinWeight.z;
	skinned += boneMatW * skinVertex * skinWeight.w;
	transformed = ( bindMatrixInverse * skinned ).xyz;
#endif`,kd=`#ifdef USE_SKINNING
	mat4 skinMatrix = mat4( 0.0 );
	skinMatrix += skinWeight.x * boneMatX;
	skinMatrix += skinWeight.y * boneMatY;
	skinMatrix += skinWeight.z * boneMatZ;
	skinMatrix += skinWeight.w * boneMatW;
	skinMatrix = bindMatrixInverse * skinMatrix * bindMatrix;
	objectNormal = vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;
	#ifdef USE_TANGENT
		objectTangent = vec4( skinMatrix * vec4( objectTangent, 0.0 ) ).xyz;
	#endif
#endif`,Qd=`float specularStrength;
#ifdef USE_SPECULARMAP
	vec4 texelSpecular = texture2D( specularMap, vSpecularMapUv );
	specularStrength = texelSpecular.r;
#else
	specularStrength = 1.0;
#endif`,Od=`#ifdef USE_SPECULARMAP
	uniform sampler2D specularMap;
#endif`,Hd=`#if defined( TONE_MAPPING )
	gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
#endif`,Gd=`#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
uniform float toneMappingExposure;
vec3 LinearToneMapping( vec3 color ) {
	return saturate( toneMappingExposure * color );
}
vec3 ReinhardToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	return saturate( color / ( vec3( 1.0 ) + color ) );
}
vec3 CineonToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	color = max( vec3( 0.0 ), color - 0.004 );
	return pow( ( color * ( 6.2 * color + 0.5 ) ) / ( color * ( 6.2 * color + 1.7 ) + 0.06 ), vec3( 2.2 ) );
}
vec3 RRTAndODTFit( vec3 v ) {
	vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
	vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
	return a / b;
}
vec3 ACESFilmicToneMapping( vec3 color ) {
	const mat3 ACESInputMat = mat3(
		vec3( 0.59719, 0.07600, 0.02840 ),		vec3( 0.35458, 0.90834, 0.13383 ),
		vec3( 0.04823, 0.01566, 0.83777 )
	);
	const mat3 ACESOutputMat = mat3(
		vec3(  1.60475, -0.10208, -0.00327 ),		vec3( -0.53108,  1.10813, -0.07276 ),
		vec3( -0.07367, -0.00605,  1.07602 )
	);
	color *= toneMappingExposure / 0.6;
	color = ACESInputMat * color;
	color = RRTAndODTFit( color );
	color = ACESOutputMat * color;
	return saturate( color );
}
const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(
	vec3( 1.6605, - 0.1246, - 0.0182 ),
	vec3( - 0.5876, 1.1329, - 0.1006 ),
	vec3( - 0.0728, - 0.0083, 1.1187 )
);
const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(
	vec3( 0.6274, 0.0691, 0.0164 ),
	vec3( 0.3293, 0.9195, 0.0880 ),
	vec3( 0.0433, 0.0113, 0.8956 )
);
vec3 agxDefaultContrastApprox( vec3 x ) {
	vec3 x2 = x * x;
	vec3 x4 = x2 * x2;
	return + 15.5 * x4 * x2
		- 40.14 * x4 * x
		+ 31.96 * x4
		- 6.868 * x2 * x
		+ 0.4298 * x2
		+ 0.1191 * x
		- 0.00232;
}
vec3 AgXToneMapping( vec3 color ) {
	const mat3 AgXInsetMatrix = mat3(
		vec3( 0.856627153315983, 0.137318972929847, 0.11189821299995 ),
		vec3( 0.0951212405381588, 0.761241990602591, 0.0767994186031903 ),
		vec3( 0.0482516061458583, 0.101439036467562, 0.811302368396859 )
	);
	const mat3 AgXOutsetMatrix = mat3(
		vec3( 1.1271005818144368, - 0.1413297634984383, - 0.14132976349843826 ),
		vec3( - 0.11060664309660323, 1.157823702216272, - 0.11060664309660294 ),
		vec3( - 0.016493938717834573, - 0.016493938717834257, 1.2519364065950405 )
	);
	const float AgxMinEv = - 12.47393;	const float AgxMaxEv = 4.026069;
	color *= toneMappingExposure;
	color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
	color = AgXInsetMatrix * color;
	color = max( color, 1e-10 );	color = log2( color );
	color = ( color - AgxMinEv ) / ( AgxMaxEv - AgxMinEv );
	color = clamp( color, 0.0, 1.0 );
	color = agxDefaultContrastApprox( color );
	color = AgXOutsetMatrix * color;
	color = pow( max( vec3( 0.0 ), color ), vec3( 2.2 ) );
	color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
	color = clamp( color, 0.0, 1.0 );
	return color;
}
vec3 NeutralToneMapping( vec3 color ) {
	const float StartCompression = 0.8 - 0.04;
	const float Desaturation = 0.15;
	color *= toneMappingExposure;
	float x = min( color.r, min( color.g, color.b ) );
	float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
	color -= offset;
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak < StartCompression ) return color;
	float d = 1. - StartCompression;
	float newPeak = 1. - d * d / ( peak + d - StartCompression );
	color *= newPeak / peak;
	float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );
	return mix( color, vec3( newPeak ), g );
}
vec3 CustomToneMapping( vec3 color ) { return color; }`,Wd=`#ifdef USE_TRANSMISSION
	material.transmission = transmission;
	material.transmissionAlpha = 1.0;
	material.thickness = thickness;
	material.attenuationDistance = attenuationDistance;
	material.attenuationColor = attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		material.transmission *= texture2D( transmissionMap, vTransmissionMapUv ).r;
	#endif
	#ifdef USE_THICKNESSMAP
		material.thickness *= texture2D( thicknessMap, vThicknessMapUv ).g;
	#endif
	vec3 pos = vWorldPosition;
	vec3 v = normalize( cameraPosition - pos );
	vec3 n = transformNormalByInverseViewMatrix( normal, viewMatrix );
	vec4 transmitted = getIBLVolumeRefraction(
		n, v, material.roughness, material.diffuseContribution, material.specularColorBlended, material.specularF90,
		pos, modelMatrix, viewMatrix, projectionMatrix, material.dispersion, material.ior, material.thickness,
		material.attenuationColor, material.attenuationDistance );
	material.transmissionAlpha = mix( material.transmissionAlpha, transmitted.a, material.transmission );
	totalDiffuse = mix( totalDiffuse, transmitted.rgb, material.transmission );
#endif`,Zd=`#ifdef USE_TRANSMISSION
	uniform float transmission;
	uniform float thickness;
	uniform float attenuationDistance;
	uniform vec3 attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		uniform sampler2D transmissionMap;
	#endif
	#ifdef USE_THICKNESSMAP
		uniform sampler2D thicknessMap;
	#endif
	uniform vec2 transmissionSamplerSize;
	uniform sampler2D transmissionSamplerMap;
	uniform mat4 modelMatrix;
	uniform mat4 projectionMatrix;
	varying vec3 vWorldPosition;
	float w0( float a ) {
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - a + 3.0 ) - 3.0 ) + 1.0 );
	}
	float w1( float a ) {
		return ( 1.0 / 6.0 ) * ( a *  a * ( 3.0 * a - 6.0 ) + 4.0 );
	}
	float w2( float a ){
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - 3.0 * a + 3.0 ) + 3.0 ) + 1.0 );
	}
	float w3( float a ) {
		return ( 1.0 / 6.0 ) * ( a * a * a );
	}
	float g0( float a ) {
		return w0( a ) + w1( a );
	}
	float g1( float a ) {
		return w2( a ) + w3( a );
	}
	float h0( float a ) {
		return - 1.0 + w1( a ) / ( w0( a ) + w1( a ) );
	}
	float h1( float a ) {
		return 1.0 + w3( a ) / ( w2( a ) + w3( a ) );
	}
	vec4 bicubic( sampler2D tex, vec2 uv, vec4 texelSize, float lod ) {
		uv = uv * texelSize.zw + 0.5;
		vec2 iuv = floor( uv );
		vec2 fuv = fract( uv );
		float g0x = g0( fuv.x );
		float g1x = g1( fuv.x );
		float h0x = h0( fuv.x );
		float h1x = h1( fuv.x );
		float h0y = h0( fuv.y );
		float h1y = h1( fuv.y );
		vec2 p0 = ( vec2( iuv.x + h0x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p1 = ( vec2( iuv.x + h1x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p2 = ( vec2( iuv.x + h0x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		vec2 p3 = ( vec2( iuv.x + h1x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		return g0( fuv.y ) * ( g0x * textureLod( tex, p0, lod ) + g1x * textureLod( tex, p1, lod ) ) +
			g1( fuv.y ) * ( g0x * textureLod( tex, p2, lod ) + g1x * textureLod( tex, p3, lod ) );
	}
	vec4 textureBicubic( sampler2D sampler, vec2 uv, float lod ) {
		vec2 fLodSize = vec2( textureSize( sampler, int( lod ) ) );
		vec2 cLodSize = vec2( textureSize( sampler, int( lod + 1.0 ) ) );
		vec2 fLodSizeInv = 1.0 / fLodSize;
		vec2 cLodSizeInv = 1.0 / cLodSize;
		vec4 fSample = bicubic( sampler, uv, vec4( fLodSizeInv, fLodSize ), floor( lod ) );
		vec4 cSample = bicubic( sampler, uv, vec4( cLodSizeInv, cLodSize ), ceil( lod ) );
		return mix( fSample, cSample, fract( lod ) );
	}
	vec3 getVolumeTransmissionRay( const in vec3 n, const in vec3 v, const in float thickness, const in float ior, const in mat4 modelMatrix ) {
		vec3 refractionVector = refract( - v, normalize( n ), 1.0 / ior );
		vec3 modelScale;
		modelScale.x = length( vec3( modelMatrix[ 0 ].xyz ) );
		modelScale.y = length( vec3( modelMatrix[ 1 ].xyz ) );
		modelScale.z = length( vec3( modelMatrix[ 2 ].xyz ) );
		return normalize( refractionVector ) * thickness * modelScale;
	}
	float applyIorToRoughness( const in float roughness, const in float ior ) {
		return roughness * clamp( ior * 2.0 - 2.0, 0.0, 1.0 );
	}
	vec4 getTransmissionSample( const in vec2 fragCoord, const in float roughness, const in float ior ) {
		float lod = log2( transmissionSamplerSize.x ) * applyIorToRoughness( roughness, ior );
		return textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );
	}
	vec3 volumeAttenuation( const in float transmissionDistance, const in vec3 attenuationColor, const in float attenuationDistance ) {
		if ( isinf( attenuationDistance ) ) {
			return vec3( 1.0 );
		} else {
			vec3 attenuationCoefficient = -log( attenuationColor ) / attenuationDistance;
			vec3 transmittance = exp( - attenuationCoefficient * transmissionDistance );			return transmittance;
		}
	}
	vec4 getIBLVolumeRefraction( const in vec3 n, const in vec3 v, const in float roughness, const in vec3 diffuseColor,
		const in vec3 specularColor, const in float specularF90, const in vec3 position, const in mat4 modelMatrix,
		const in mat4 viewMatrix, const in mat4 projMatrix, const in float dispersion, const in float ior, const in float thickness,
		const in vec3 attenuationColor, const in float attenuationDistance ) {
		vec4 transmittedLight;
		vec3 transmittance;
		#ifdef USE_DISPERSION
			float halfSpread = ( ior - 1.0 ) * 0.025 * dispersion;
			vec3 iors = vec3( ior - halfSpread, ior, ior + halfSpread );
			for ( int i = 0; i < 3; i ++ ) {
				vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, iors[ i ], modelMatrix );
				vec3 refractedRayExit = position + transmissionRay;
				vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
				vec2 refractionCoords = ndcPos.xy / ndcPos.w;
				refractionCoords += 1.0;
				refractionCoords /= 2.0;
				vec4 transmissionSample = getTransmissionSample( refractionCoords, roughness, iors[ i ] );
				transmittedLight[ i ] = transmissionSample[ i ];
				transmittedLight.a += transmissionSample.a;
				transmittance[ i ] = diffuseColor[ i ] * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance )[ i ];
			}
			transmittedLight.a /= 3.0;
		#else
			vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, ior, modelMatrix );
			vec3 refractedRayExit = position + transmissionRay;
			vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
			vec2 refractionCoords = ndcPos.xy / ndcPos.w;
			refractionCoords += 1.0;
			refractionCoords /= 2.0;
			transmittedLight = getTransmissionSample( refractionCoords, roughness, ior );
			transmittance = diffuseColor * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance );
		#endif
		vec3 attenuatedColor = transmittance * transmittedLight.rgb;
		vec3 F = EnvironmentBRDF( n, v, specularColor, specularF90, roughness );
		float transmittanceFactor = ( transmittance.r + transmittance.g + transmittance.b ) / 3.0;
		return vec4( ( 1.0 - F ) * attenuatedColor, 1.0 - ( 1.0 - transmittedLight.a ) * transmittanceFactor );
	}
#endif`,jd=`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_SPECULARMAP
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`,Vd=`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	uniform mat3 mapTransform;
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	uniform mat3 alphaMapTransform;
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	uniform mat3 lightMapTransform;
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	uniform mat3 aoMapTransform;
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	uniform mat3 bumpMapTransform;
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	uniform mat3 normalMapTransform;
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_DISPLACEMENTMAP
	uniform mat3 displacementMapTransform;
	varying vec2 vDisplacementMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	uniform mat3 emissiveMapTransform;
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	uniform mat3 metalnessMapTransform;
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	uniform mat3 roughnessMapTransform;
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	uniform mat3 anisotropyMapTransform;
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	uniform mat3 clearcoatMapTransform;
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform mat3 clearcoatNormalMapTransform;
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform mat3 clearcoatRoughnessMapTransform;
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	uniform mat3 sheenColorMapTransform;
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	uniform mat3 sheenRoughnessMapTransform;
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	uniform mat3 iridescenceMapTransform;
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform mat3 iridescenceThicknessMapTransform;
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SPECULARMAP
	uniform mat3 specularMapTransform;
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	uniform mat3 specularColorMapTransform;
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	uniform mat3 specularIntensityMapTransform;
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`,Jd=`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	vUv = vec3( uv, 1 ).xy;
#endif
#ifdef USE_MAP
	vMapUv = ( mapTransform * vec3( MAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ALPHAMAP
	vAlphaMapUv = ( alphaMapTransform * vec3( ALPHAMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_LIGHTMAP
	vLightMapUv = ( lightMapTransform * vec3( LIGHTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_AOMAP
	vAoMapUv = ( aoMapTransform * vec3( AOMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_BUMPMAP
	vBumpMapUv = ( bumpMapTransform * vec3( BUMPMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_NORMALMAP
	vNormalMapUv = ( normalMapTransform * vec3( NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_DISPLACEMENTMAP
	vDisplacementMapUv = ( displacementMapTransform * vec3( DISPLACEMENTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_EMISSIVEMAP
	vEmissiveMapUv = ( emissiveMapTransform * vec3( EMISSIVEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_METALNESSMAP
	vMetalnessMapUv = ( metalnessMapTransform * vec3( METALNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ROUGHNESSMAP
	vRoughnessMapUv = ( roughnessMapTransform * vec3( ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ANISOTROPYMAP
	vAnisotropyMapUv = ( anisotropyMapTransform * vec3( ANISOTROPYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOATMAP
	vClearcoatMapUv = ( clearcoatMapTransform * vec3( CLEARCOATMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	vClearcoatNormalMapUv = ( clearcoatNormalMapTransform * vec3( CLEARCOAT_NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	vClearcoatRoughnessMapUv = ( clearcoatRoughnessMapTransform * vec3( CLEARCOAT_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCEMAP
	vIridescenceMapUv = ( iridescenceMapTransform * vec3( IRIDESCENCEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	vIridescenceThicknessMapUv = ( iridescenceThicknessMapTransform * vec3( IRIDESCENCE_THICKNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_COLORMAP
	vSheenColorMapUv = ( sheenColorMapTransform * vec3( SHEEN_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	vSheenRoughnessMapUv = ( sheenRoughnessMapTransform * vec3( SHEEN_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULARMAP
	vSpecularMapUv = ( specularMapTransform * vec3( SPECULARMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_COLORMAP
	vSpecularColorMapUv = ( specularColorMapTransform * vec3( SPECULAR_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	vSpecularIntensityMapUv = ( specularIntensityMapTransform * vec3( SPECULAR_INTENSITYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_TRANSMISSIONMAP
	vTransmissionMapUv = ( transmissionMapTransform * vec3( TRANSMISSIONMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_THICKNESSMAP
	vThicknessMapUv = ( thicknessMapTransform * vec3( THICKNESSMAP_UV, 1 ) ).xy;
#endif`,Kd=`#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
	vec4 worldPosition = vec4( transformed, 1.0 );
	#ifdef USE_BATCHING
		worldPosition = batchingMatrix * worldPosition;
	#endif
	#ifdef USE_INSTANCING
		worldPosition = instanceMatrix * worldPosition;
	#endif
	worldPosition = modelMatrix * worldPosition;
#endif`,Yd=`varying vec2 vUv;
uniform mat3 uvTransform;
void main() {
	vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	gl_Position = vec4( position.xy, 1.0, 1.0 );
}`,Xd=`uniform sampler2D t2D;
uniform float backgroundIntensity;
varying vec2 vUv;
void main() {
	vec4 texColor = texture2D( t2D, vUv );
	#ifdef DECODE_VIDEO_TEXTURE
		texColor = vec4( mix( pow( texColor.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), texColor.rgb * 0.0773993808, vec3( lessThanEqual( texColor.rgb, vec3( 0.04045 ) ) ) ), texColor.w );
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,qd=`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`,$d=`#ifdef ENVMAP_TYPE_CUBE
	uniform samplerCube envMap;
#elif defined( ENVMAP_TYPE_CUBE_UV )
	uniform sampler2D envMap;
#endif
uniform float backgroundBlurriness;
uniform float backgroundIntensity;
uniform mat3 backgroundRotation;
varying vec3 vWorldDirection;
#include <cube_uv_reflection_fragment>
void main() {
	#ifdef ENVMAP_TYPE_CUBE
		vec4 texColor = textureCube( envMap, backgroundRotation * vWorldDirection );
	#elif defined( ENVMAP_TYPE_CUBE_UV )
		vec4 texColor = textureCubeUV( envMap, backgroundRotation * vWorldDirection, backgroundBlurriness );
	#else
		vec4 texColor = vec4( 0.0, 0.0, 0.0, 1.0 );
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,ef=`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`,tf=`uniform samplerCube tCube;
uniform float tFlip;
uniform float opacity;
varying vec3 vWorldDirection;
void main() {
	vec4 texColor = textureCube( tCube, vec3( tFlip * vWorldDirection.x, vWorldDirection.yz ) );
	gl_FragColor = texColor;
	gl_FragColor.a *= opacity;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,nf=`#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
varying vec2 vHighPrecisionZW;
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vHighPrecisionZW = gl_Position.zw;
}`,sf=`#if DEPTH_PACKING == 3200
	uniform float opacity;
#endif
#include <common>
#include <packing>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
varying vec2 vHighPrecisionZW;
void main() {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#if DEPTH_PACKING == 3200
		diffuseColor.a = opacity;
	#endif
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <logdepthbuf_fragment>
	#ifdef USE_REVERSED_DEPTH_BUFFER
		float fragCoordZ = vHighPrecisionZW[ 0 ] / vHighPrecisionZW[ 1 ];
	#else
		float fragCoordZ = 0.5 * vHighPrecisionZW[ 0 ] / vHighPrecisionZW[ 1 ] + 0.5;
	#endif
	#if DEPTH_PACKING == 3200
		gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );
	#elif DEPTH_PACKING == 3201
		gl_FragColor = packDepthToRGBA( fragCoordZ );
	#elif DEPTH_PACKING == 3202
		gl_FragColor = vec4( packDepthToRGB( fragCoordZ ), 1.0 );
	#elif DEPTH_PACKING == 3203
		gl_FragColor = vec4( packDepthToRG( fragCoordZ ), 0.0, 1.0 );
	#endif
}`,rf=`#define DISTANCE
varying vec3 vWorldPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <worldpos_vertex>
	#include <clipping_planes_vertex>
	vWorldPosition = worldPosition.xyz;
}`,af=`#define DISTANCE
uniform vec3 referencePosition;
uniform float nearDistance;
uniform float farDistance;
varying vec3 vWorldPosition;
#include <common>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	float dist = length( vWorldPosition - referencePosition );
	dist = ( dist - nearDistance ) / ( farDistance - nearDistance );
	dist = saturate( dist );
	gl_FragColor = vec4( dist, 0.0, 0.0, 1.0 );
}`,of=`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
}`,Af=`uniform sampler2D tEquirect;
varying vec3 vWorldDirection;
#include <common>
void main() {
	vec3 direction = normalize( vWorldDirection );
	vec2 sampleUV = equirectUv( direction );
	gl_FragColor = texture2D( tEquirect, sampleUV );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,cf=`uniform float scale;
attribute float lineDistance;
varying float vLineDistance;
#include <common>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	vLineDistance = scale * lineDistance;
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`,lf=`uniform vec3 diffuse;
uniform float opacity;
uniform float dashSize;
uniform float totalSize;
varying float vLineDistance;
#include <common>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	if ( mod( vLineDistance, totalSize ) > dashSize ) {
		discard;
	}
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,hf=`#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinbase_vertex>
		#include <skinnormal_vertex>
		#include <defaultnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <fog_vertex>
}`,uf=`uniform vec3 diffuse;
uniform float opacity;
#ifndef FLAT_SHADED
	varying vec3 vNormal;
#endif
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;
	#else
		reflectedLight.indirectDiffuse += vec3( 1.0 );
	#endif
	#include <aomap_fragment>
	reflectedLight.indirectDiffuse *= diffuseColor.rgb;
	vec3 outgoingLight = reflectedLight.indirectDiffuse;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,df=`#define LAMBERT
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,ff=`#define LAMBERT
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <cube_uv_reflection_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_lambert_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_lambert_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,pf=`#define MATCAP
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <displacementmap_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
	vViewPosition = - mvPosition.xyz;
}`,mf=`#define MATCAP
uniform vec3 diffuse;
uniform float opacity;
uniform sampler2D matcap;
varying vec3 vViewPosition;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	vec3 viewDir = normalize( vViewPosition );
	vec3 x = normalize( vec3( viewDir.z, 0.0, - viewDir.x ) );
	vec3 y = cross( viewDir, x );
	vec2 uv = vec2( dot( x, normal ), dot( y, normal ) ) * 0.495 + 0.5;
	#ifdef USE_MATCAP
		vec4 matcapColor = texture2D( matcap, uv );
	#else
		vec4 matcapColor = vec4( vec3( mix( 0.2, 0.8, uv.y ) ), 1.0 );
	#endif
	vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,gf=`#define NORMAL
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	vViewPosition = - mvPosition.xyz;
#endif
}`,vf=`#define NORMAL
uniform float opacity;
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <uv_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( 0.0, 0.0, 0.0, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	gl_FragColor = vec4( normalize( normal ) * 0.5 + 0.5, diffuseColor.a );
	#ifdef OPAQUE
		gl_FragColor.a = 1.0;
	#endif
}`,Pf=`#define PHONG
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,wf=`#define PHONG
uniform vec3 diffuse;
uniform vec3 emissive;
uniform vec3 specular;
uniform float shininess;
uniform float opacity;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <cube_uv_reflection_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_phong_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_phong_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,Cf=`#define STANDARD
varying vec3 vViewPosition;
#ifdef USE_TRANSMISSION
	varying vec3 vWorldPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
#ifdef USE_TRANSMISSION
	vWorldPosition = worldPosition.xyz;
#endif
}`,xf=`#define STANDARD
#ifdef PHYSICAL
	#define IOR
	#define USE_SPECULAR
#endif
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float roughness;
uniform float metalness;
uniform float opacity;
#ifdef IOR
	uniform float ior;
#endif
#ifdef USE_SPECULAR
	uniform float specularIntensity;
	uniform vec3 specularColor;
	#ifdef USE_SPECULAR_COLORMAP
		uniform sampler2D specularColorMap;
	#endif
	#ifdef USE_SPECULAR_INTENSITYMAP
		uniform sampler2D specularIntensityMap;
	#endif
#endif
#ifdef USE_CLEARCOAT
	uniform float clearcoat;
	uniform float clearcoatRoughness;
#endif
#ifdef USE_DISPERSION
	uniform float dispersion;
#endif
#ifdef USE_IRIDESCENCE
	uniform float iridescence;
	uniform float iridescenceIOR;
	uniform float iridescenceThicknessMinimum;
	uniform float iridescenceThicknessMaximum;
#endif
#ifdef USE_SHEEN
	uniform vec3 sheenColor;
	uniform float sheenRoughness;
	#ifdef USE_SHEEN_COLORMAP
		uniform sampler2D sheenColorMap;
	#endif
	#ifdef USE_SHEEN_ROUGHNESSMAP
		uniform sampler2D sheenRoughnessMap;
	#endif
#endif
#ifdef USE_ANISOTROPY
	uniform vec2 anisotropyVector;
	#ifdef USE_ANISOTROPYMAP
		uniform sampler2D anisotropyMap;
	#endif
#endif
varying vec3 vViewPosition;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <iridescence_fragment>
#include <cube_uv_reflection_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_physical_pars_fragment>
#include <transmission_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <clearcoat_pars_fragment>
#include <iridescence_pars_fragment>
#include <roughnessmap_pars_fragment>
#include <metalnessmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <roughnessmap_fragment>
	#include <metalnessmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <clearcoat_normal_fragment_begin>
	#include <clearcoat_normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_physical_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
	vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
	#include <transmission_fragment>
	vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
	#ifdef USE_SHEEN
 
		outgoingLight = outgoingLight + sheenSpecularDirect + sheenSpecularIndirect;
 
 	#endif
	#ifdef USE_CLEARCOAT
		float dotNVcc = saturate( dot( geometryClearcoatNormal, geometryViewDir ) );
		vec3 Fcc = F_Schlick( material.clearcoatF0, material.clearcoatF90, dotNVcc );
		outgoingLight = outgoingLight * ( 1.0 - material.clearcoat * Fcc ) + ( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat;
	#endif
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,Mf=`#define TOON
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,yf=`#define TOON
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <gradientmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_toon_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_toon_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,bf=`uniform float size;
uniform float scale;
#include <common>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
#ifdef USE_POINTS_UV
	varying vec2 vUv;
	uniform mat3 uvTransform;
#endif
void main() {
	#ifdef USE_POINTS_UV
		vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	#endif
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	gl_PointSize = size;
	#ifdef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) gl_PointSize *= ( scale / - mvPosition.z );
	#endif
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <fog_vertex>
}`,_f=`uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <color_pars_fragment>
#include <map_particle_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_particle_fragment>
	#include <color_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,Tf=`#include <common>
#include <batching_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <shadowmap_pars_vertex>
void main() {
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,Sf=`uniform vec3 color;
uniform float opacity;
#include <common>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <logdepthbuf_pars_fragment>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
void main() {
	#include <logdepthbuf_fragment>
	gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,Ef=`uniform float rotation;
uniform vec2 center;
#include <common>
#include <uv_pars_vertex>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	vec4 mvPosition = modelViewMatrix[ 3 ];
	vec2 scale = vec2( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ) );
	#ifndef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) scale *= - mvPosition.z;
	#endif
	vec2 alignedPosition = ( position.xy - ( center - vec2( 0.5 ) ) ) * scale;
	vec2 rotatedPosition;
	rotatedPosition.x = cos( rotation ) * alignedPosition.x - sin( rotation ) * alignedPosition.y;
	rotatedPosition.y = sin( rotation ) * alignedPosition.x + cos( rotation ) * alignedPosition.y;
	mvPosition.xy += rotatedPosition;
	gl_Position = projectionMatrix * mvPosition;
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`,Bf=`uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`,ke={alphahash_fragment:Yh,alphahash_pars_fragment:Xh,alphamap_fragment:qh,alphamap_pars_fragment:$h,alphatest_fragment:eu,alphatest_pars_fragment:tu,aomap_fragment:nu,aomap_pars_fragment:iu,batching_pars_vertex:su,batching_vertex:ru,begin_vertex:au,beginnormal_vertex:ou,bsdfs:Au,iridescence_fragment:cu,bumpmap_pars_fragment:lu,clipping_planes_fragment:hu,clipping_planes_pars_fragment:uu,clipping_planes_pars_vertex:du,clipping_planes_vertex:fu,color_fragment:pu,color_pars_fragment:mu,color_pars_vertex:gu,color_vertex:vu,common:Pu,cube_uv_reflection_fragment:wu,defaultnormal_vertex:Cu,displacementmap_pars_vertex:xu,displacementmap_vertex:Mu,emissivemap_fragment:yu,emissivemap_pars_fragment:bu,colorspace_fragment:_u,colorspace_pars_fragment:Tu,envmap_fragment:Su,envmap_common_pars_fragment:Eu,envmap_pars_fragment:Bu,envmap_pars_vertex:Iu,envmap_physical_pars_fragment:Hu,envmap_vertex:Du,fog_vertex:Lu,fog_pars_vertex:Ru,fog_fragment:Uu,fog_pars_fragment:Fu,gradientmap_pars_fragment:zu,lightmap_pars_fragment:Nu,lights_lambert_fragment:ku,lights_lambert_pars_fragment:Qu,lights_pars_begin:Ou,lights_toon_fragment:Gu,lights_toon_pars_fragment:Wu,lights_phong_fragment:Zu,lights_phong_pars_fragment:ju,lights_physical_fragment:Vu,lights_physical_pars_fragment:Ju,lights_fragment_begin:Ku,lights_fragment_maps:Yu,lights_fragment_end:Xu,lightprobes_pars_fragment:qu,logdepthbuf_fragment:$u,logdepthbuf_pars_fragment:ed,logdepthbuf_pars_vertex:td,logdepthbuf_vertex:nd,map_fragment:id,map_pars_fragment:sd,map_particle_fragment:rd,map_particle_pars_fragment:ad,metalnessmap_fragment:od,metalnessmap_pars_fragment:Ad,morphinstance_vertex:cd,morphcolor_vertex:ld,morphnormal_vertex:hd,morphtarget_pars_vertex:ud,morphtarget_vertex:dd,normal_fragment_begin:fd,normal_fragment_maps:pd,normal_pars_fragment:md,normal_pars_vertex:gd,normal_vertex:vd,normalmap_pars_fragment:Pd,clearcoat_normal_fragment_begin:wd,clearcoat_normal_fragment_maps:Cd,clearcoat_pars_fragment:xd,iridescence_pars_fragment:Md,opaque_fragment:yd,packing:bd,premultiplied_alpha_fragment:_d,project_vertex:Td,dithering_fragment:Sd,dithering_pars_fragment:Ed,roughnessmap_fragment:Bd,roughnessmap_pars_fragment:Id,shadowmap_pars_fragment:Dd,shadowmap_pars_vertex:Ld,shadowmap_vertex:Rd,shadowmask_pars_fragment:Ud,skinbase_vertex:Fd,skinning_pars_vertex:zd,skinning_vertex:Nd,skinnormal_vertex:kd,specularmap_fragment:Qd,specularmap_pars_fragment:Od,tonemapping_fragment:Hd,tonemapping_pars_fragment:Gd,transmission_fragment:Wd,transmission_pars_fragment:Zd,uv_pars_fragment:jd,uv_pars_vertex:Vd,uv_vertex:Jd,worldpos_vertex:Kd,background_vert:Yd,background_frag:Xd,backgroundCube_vert:qd,backgroundCube_frag:$d,cube_vert:ef,cube_frag:tf,depth_vert:nf,depth_frag:sf,distance_vert:rf,distance_frag:af,equirect_vert:of,equirect_frag:Af,linedashed_vert:cf,linedashed_frag:lf,meshbasic_vert:hf,meshbasic_frag:uf,meshlambert_vert:df,meshlambert_frag:ff,meshmatcap_vert:pf,meshmatcap_frag:mf,meshnormal_vert:gf,meshnormal_frag:vf,meshphong_vert:Pf,meshphong_frag:wf,meshphysical_vert:Cf,meshphysical_frag:xf,meshtoon_vert:Mf,meshtoon_frag:yf,points_vert:bf,points_frag:_f,shadow_vert:Tf,shadow_frag:Sf,sprite_vert:Ef,sprite_frag:Bf},ue={common:{diffuse:{value:new Le(16777215)},opacity:{value:1},map:{value:null},mapTransform:{value:new Re},alphaMap:{value:null},alphaMapTransform:{value:new Re},alphaTest:{value:0}},specularmap:{specularMap:{value:null},specularMapTransform:{value:new Re}},envmap:{envMap:{value:null},envMapRotation:{value:new Re},reflectivity:{value:1},ior:{value:1.5},refractionRatio:{value:.98},dfgLUT:{value:null}},aomap:{aoMap:{value:null},aoMapIntensity:{value:1},aoMapTransform:{value:new Re}},lightmap:{lightMap:{value:null},lightMapIntensity:{value:1},lightMapTransform:{value:new Re}},bumpmap:{bumpMap:{value:null},bumpMapTransform:{value:new Re},bumpScale:{value:1}},normalmap:{normalMap:{value:null},normalMapTransform:{value:new Re},normalScale:{value:new Ge(1,1)}},displacementmap:{displacementMap:{value:null},displacementMapTransform:{value:new Re},displacementScale:{value:1},displacementBias:{value:0}},emissivemap:{emissiveMap:{value:null},emissiveMapTransform:{value:new Re}},metalnessmap:{metalnessMap:{value:null},metalnessMapTransform:{value:new Re}},roughnessmap:{roughnessMap:{value:null},roughnessMapTransform:{value:new Re}},gradientmap:{gradientMap:{value:null}},fog:{fogDensity:{value:25e-5},fogNear:{value:1},fogFar:{value:2e3},fogColor:{value:new Le(16777215)}},lights:{ambientLightColor:{value:[]},lightProbe:{value:[]},directionalLights:{value:[],properties:{direction:{},color:{}}},directionalLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},directionalShadowMatrix:{value:[]},spotLights:{value:[],properties:{color:{},position:{},direction:{},distance:{},coneCos:{},penumbraCos:{},decay:{}}},spotLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},spotLightMap:{value:[]},spotLightMatrix:{value:[]},pointLights:{value:[],properties:{color:{},position:{},decay:{},distance:{}}},pointLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{},shadowCameraNear:{},shadowCameraFar:{}}},pointShadowMatrix:{value:[]},hemisphereLights:{value:[],properties:{direction:{},skyColor:{},groundColor:{}}},rectAreaLights:{value:[],properties:{color:{},position:{},width:{},height:{}}},ltc_1:{value:null},ltc_2:{value:null},probesSH:{value:null},probesMin:{value:new U},probesMax:{value:new U},probesResolution:{value:new U}},points:{diffuse:{value:new Le(16777215)},opacity:{value:1},size:{value:1},scale:{value:1},map:{value:null},alphaMap:{value:null},alphaMapTransform:{value:new Re},alphaTest:{value:0},uvTransform:{value:new Re}},sprite:{diffuse:{value:new Le(16777215)},opacity:{value:1},center:{value:new Ge(.5,.5)},rotation:{value:0},map:{value:null},mapTransform:{value:new Re},alphaMap:{value:null},alphaMapTransform:{value:new Re},alphaTest:{value:0}}},xn={basic:{uniforms:Ft([ue.common,ue.specularmap,ue.envmap,ue.aomap,ue.lightmap,ue.fog]),vertexShader:ke.meshbasic_vert,fragmentShader:ke.meshbasic_frag},lambert:{uniforms:Ft([ue.common,ue.specularmap,ue.envmap,ue.aomap,ue.lightmap,ue.emissivemap,ue.bumpmap,ue.normalmap,ue.displacementmap,ue.fog,ue.lights,{emissive:{value:new Le(0)},envMapIntensity:{value:1}}]),vertexShader:ke.meshlambert_vert,fragmentShader:ke.meshlambert_frag},phong:{uniforms:Ft([ue.common,ue.specularmap,ue.envmap,ue.aomap,ue.lightmap,ue.emissivemap,ue.bumpmap,ue.normalmap,ue.displacementmap,ue.fog,ue.lights,{emissive:{value:new Le(0)},specular:{value:new Le(1118481)},shininess:{value:30},envMapIntensity:{value:1}}]),vertexShader:ke.meshphong_vert,fragmentShader:ke.meshphong_frag},standard:{uniforms:Ft([ue.common,ue.envmap,ue.aomap,ue.lightmap,ue.emissivemap,ue.bumpmap,ue.normalmap,ue.displacementmap,ue.roughnessmap,ue.metalnessmap,ue.fog,ue.lights,{emissive:{value:new Le(0)},roughness:{value:1},metalness:{value:0},envMapIntensity:{value:1}}]),vertexShader:ke.meshphysical_vert,fragmentShader:ke.meshphysical_frag},toon:{uniforms:Ft([ue.common,ue.aomap,ue.lightmap,ue.emissivemap,ue.bumpmap,ue.normalmap,ue.displacementmap,ue.gradientmap,ue.fog,ue.lights,{emissive:{value:new Le(0)}}]),vertexShader:ke.meshtoon_vert,fragmentShader:ke.meshtoon_frag},matcap:{uniforms:Ft([ue.common,ue.bumpmap,ue.normalmap,ue.displacementmap,ue.fog,{matcap:{value:null}}]),vertexShader:ke.meshmatcap_vert,fragmentShader:ke.meshmatcap_frag},points:{uniforms:Ft([ue.points,ue.fog]),vertexShader:ke.points_vert,fragmentShader:ke.points_frag},dashed:{uniforms:Ft([ue.common,ue.fog,{scale:{value:1},dashSize:{value:1},totalSize:{value:2}}]),vertexShader:ke.linedashed_vert,fragmentShader:ke.linedashed_frag},depth:{uniforms:Ft([ue.common,ue.displacementmap]),vertexShader:ke.depth_vert,fragmentShader:ke.depth_frag},normal:{uniforms:Ft([ue.common,ue.bumpmap,ue.normalmap,ue.displacementmap,{opacity:{value:1}}]),vertexShader:ke.meshnormal_vert,fragmentShader:ke.meshnormal_frag},sprite:{uniforms:Ft([ue.sprite,ue.fog]),vertexShader:ke.sprite_vert,fragmentShader:ke.sprite_frag},background:{uniforms:{uvTransform:{value:new Re},t2D:{value:null},backgroundIntensity:{value:1}},vertexShader:ke.background_vert,fragmentShader:ke.background_frag},backgroundCube:{uniforms:{envMap:{value:null},backgroundBlurriness:{value:0},backgroundIntensity:{value:1},backgroundRotation:{value:new Re}},vertexShader:ke.backgroundCube_vert,fragmentShader:ke.backgroundCube_frag},cube:{uniforms:{tCube:{value:null},tFlip:{value:-1},opacity:{value:1}},vertexShader:ke.cube_vert,fragmentShader:ke.cube_frag},equirect:{uniforms:{tEquirect:{value:null}},vertexShader:ke.equirect_vert,fragmentShader:ke.equirect_frag},distance:{uniforms:Ft([ue.common,ue.displacementmap,{referencePosition:{value:new U},nearDistance:{value:1},farDistance:{value:1e3}}]),vertexShader:ke.distance_vert,fragmentShader:ke.distance_frag},shadow:{uniforms:Ft([ue.lights,ue.fog,{color:{value:new Le(0)},opacity:{value:1}}]),vertexShader:ke.shadow_vert,fragmentShader:ke.shadow_frag}};xn.physical={uniforms:Ft([xn.standard.uniforms,{clearcoat:{value:0},clearcoatMap:{value:null},clearcoatMapTransform:{value:new Re},clearcoatNormalMap:{value:null},clearcoatNormalMapTransform:{value:new Re},clearcoatNormalScale:{value:new Ge(1,1)},clearcoatRoughness:{value:0},clearcoatRoughnessMap:{value:null},clearcoatRoughnessMapTransform:{value:new Re},dispersion:{value:0},iridescence:{value:0},iridescenceMap:{value:null},iridescenceMapTransform:{value:new Re},iridescenceIOR:{value:1.3},iridescenceThicknessMinimum:{value:100},iridescenceThicknessMaximum:{value:400},iridescenceThicknessMap:{value:null},iridescenceThicknessMapTransform:{value:new Re},sheen:{value:0},sheenColor:{value:new Le(0)},sheenColorMap:{value:null},sheenColorMapTransform:{value:new Re},sheenRoughness:{value:1},sheenRoughnessMap:{value:null},sheenRoughnessMapTransform:{value:new Re},transmission:{value:0},transmissionMap:{value:null},transmissionMapTransform:{value:new Re},transmissionSamplerSize:{value:new Ge},transmissionSamplerMap:{value:null},thickness:{value:0},thicknessMap:{value:null},thicknessMapTransform:{value:new Re},attenuationDistance:{value:0},attenuationColor:{value:new Le(0)},specularColor:{value:new Le(1,1,1)},specularColorMap:{value:null},specularColorMapTransform:{value:new Re},specularIntensity:{value:1},specularIntensityMap:{value:null},specularIntensityMapTransform:{value:new Re},anisotropyVector:{value:new Ge},anisotropyMap:{value:null},anisotropyMapTransform:{value:new Re}}]),vertexShader:ke.meshphysical_vert,fragmentShader:ke.meshphysical_frag};var Ha={r:0,b:0,g:0},If=new nt,wl=new Re;wl.set(-1,0,0,0,1,0,0,0,1);function Df(i,e,t,n,s,r){let a=new Le(0),o=s===!0?0:1,A,c,h=null,d=0,l=null;function f(_){let T=_.isScene===!0?_.background:null;if(T&&T.isTexture){let C=_.backgroundBlurriness>0;T=e.get(T,C)}return T}function v(_){let T=!1,C=f(_);C===null?m(a,o):C&&C.isColor&&(m(C,1),T=!0);let b=i.xr.getEnvironmentBlendMode();b==="additive"?t.buffers.color.setClear(0,0,0,1,r):b==="alpha-blend"&&t.buffers.color.setClear(0,0,0,0,r),(i.autoClear||T)&&(t.buffers.depth.setTest(!0),t.buffers.depth.setMask(!0),t.buffers.color.setMask(!0),i.clear(i.autoClearColor,i.autoClearDepth,i.autoClearStencil))}function w(_,T){let C=f(T);C&&(C.isCubeTexture||C.mapping===Rs)?(c===void 0&&(c=new Je(new en(1,1,1),new Ct({name:"BackgroundCubeMaterial",uniforms:vi(xn.backgroundCube.uniforms),vertexShader:xn.backgroundCube.vertexShader,fragmentShader:xn.backgroundCube.fragmentShader,side:gt,depthTest:!1,depthWrite:!1,fog:!1,allowOverride:!1})),c.geometry.deleteAttribute("normal"),c.geometry.deleteAttribute("uv"),c.onBeforeRender=function(b,M,S){this.matrixWorld.copyPosition(S.matrixWorld)},Object.defineProperty(c.material,"envMap",{get:function(){return this.uniforms.envMap.value}}),n.update(c)),c.material.uniforms.envMap.value=C,c.material.uniforms.backgroundBlurriness.value=T.backgroundBlurriness,c.material.uniforms.backgroundIntensity.value=T.backgroundIntensity,c.material.uniforms.backgroundRotation.value.setFromMatrix4(If.makeRotationFromEuler(T.backgroundRotation)).transpose(),C.isCubeTexture&&C.isRenderTargetTexture===!1&&c.material.uniforms.backgroundRotation.value.premultiply(wl),c.material.toneMapped=Oe.getTransfer(C.colorSpace)!==Ke,(h!==C||d!==C.version||l!==i.toneMapping)&&(c.material.needsUpdate=!0,h=C,d=C.version,l=i.toneMapping),c.layers.enableAll(),_.unshift(c,c.geometry,c.material,0,0,null)):C&&C.isTexture&&(A===void 0&&(A=new Je(new jn(2,2),new Ct({name:"BackgroundMaterial",uniforms:vi(xn.background.uniforms),vertexShader:xn.background.vertexShader,fragmentShader:xn.background.fragmentShader,side:Qt,depthTest:!1,depthWrite:!1,fog:!1,allowOverride:!1})),A.geometry.deleteAttribute("normal"),Object.defineProperty(A.material,"map",{get:function(){return this.uniforms.t2D.value}}),n.update(A)),A.material.uniforms.t2D.value=C,A.material.uniforms.backgroundIntensity.value=T.backgroundIntensity,A.material.toneMapped=Oe.getTransfer(C.colorSpace)!==Ke,C.matrixAutoUpdate===!0&&C.updateMatrix(),A.material.uniforms.uvTransform.value.copy(C.matrix),(h!==C||d!==C.version||l!==i.toneMapping)&&(A.material.needsUpdate=!0,h=C,d=C.version,l=i.toneMapping),A.layers.enableAll(),_.unshift(A,A.geometry,A.material,0,0,null))}function m(_,T){_.getRGB(Ha,tA(i)),t.buffers.color.setClear(Ha.r,Ha.g,Ha.b,T,r)}function u(){c!==void 0&&(c.geometry.dispose(),c.material.dispose(),c=void 0),A!==void 0&&(A.geometry.dispose(),A.material.dispose(),A=void 0)}return{getClearColor:function(){return a},setClearColor:function(_,T=1){a.set(_),o=T,m(a,o)},getClearAlpha:function(){return o},setClearAlpha:function(_){o=_,m(a,o)},render:v,addToRenderList:w,dispose:u}}function Lf(i,e){let t=i.getParameter(i.MAX_VERTEX_ATTRIBS),n={},s=l(null),r=s,a=!1;function o(E,F,j,J,N){let W=!1,H=d(E,J,j,F);r!==H&&(r=H,c(r.object)),W=f(E,J,j,N),W&&v(E,J,j,N),N!==null&&e.update(N,i.ELEMENT_ARRAY_BUFFER),(W||a)&&(a=!1,C(E,F,j,J),N!==null&&i.bindBuffer(i.ELEMENT_ARRAY_BUFFER,e.get(N).buffer))}function A(){return i.createVertexArray()}function c(E){return i.bindVertexArray(E)}function h(E){return i.deleteVertexArray(E)}function d(E,F,j,J){let N=J.wireframe===!0,W=n[F.id];W===void 0&&(W={},n[F.id]=W);let H=E.isInstancedMesh===!0?E.id:0,K=W[H];K===void 0&&(K={},W[H]=K);let $=K[j.id];$===void 0&&($={},K[j.id]=$);let oe=$[N];return oe===void 0&&(oe=l(A()),$[N]=oe),oe}function l(E){let F=[],j=[],J=[];for(let N=0;N<t;N++)F[N]=0,j[N]=0,J[N]=0;return{geometry:null,program:null,wireframe:!1,newAttributes:F,enabledAttributes:j,attributeDivisors:J,object:E,attributes:{},index:null}}function f(E,F,j,J){let N=r.attributes,W=F.attributes,H=0,K=j.getAttributes();for(let $ in K)if(K[$].location>=0){let le=N[$],me=W[$];if(me===void 0&&($==="instanceMatrix"&&E.instanceMatrix&&(me=E.instanceMatrix),$==="instanceColor"&&E.instanceColor&&(me=E.instanceColor)),le===void 0||le.attribute!==me||me&&le.data!==me.data)return!0;H++}return r.attributesNum!==H||r.index!==J}function v(E,F,j,J){let N={},W=F.attributes,H=0,K=j.getAttributes();for(let $ in K)if(K[$].location>=0){let le=W[$];le===void 0&&($==="instanceMatrix"&&E.instanceMatrix&&(le=E.instanceMatrix),$==="instanceColor"&&E.instanceColor&&(le=E.instanceColor));let me={};me.attribute=le,le&&le.data&&(me.data=le.data),N[$]=me,H++}r.attributes=N,r.attributesNum=H,r.index=J}function w(){let E=r.newAttributes;for(let F=0,j=E.length;F<j;F++)E[F]=0}function m(E){u(E,0)}function u(E,F){let j=r.newAttributes,J=r.enabledAttributes,N=r.attributeDivisors;j[E]=1,J[E]===0&&(i.enableVertexAttribArray(E),J[E]=1),N[E]!==F&&(i.vertexAttribDivisor(E,F),N[E]=F)}function _(){let E=r.newAttributes,F=r.enabledAttributes;for(let j=0,J=F.length;j<J;j++)F[j]!==E[j]&&(i.disableVertexAttribArray(j),F[j]=0)}function T(E,F,j,J,N,W,H){H===!0?i.vertexAttribIPointer(E,F,j,N,W):i.vertexAttribPointer(E,F,j,J,N,W)}function C(E,F,j,J){w();let N=J.attributes,W=j.getAttributes(),H=F.defaultAttributeValues;for(let K in W){let $=W[K];if($.location>=0){let oe=N[K];if(oe===void 0&&(K==="instanceMatrix"&&E.instanceMatrix&&(oe=E.instanceMatrix),K==="instanceColor"&&E.instanceColor&&(oe=E.instanceColor)),oe!==void 0){let le=oe.normalized,me=oe.itemSize,We=e.get(oe);if(We===void 0)continue;let st=We.buffer,Ze=We.type,Y=We.bytesPerElement,ie=Ze===i.INT||Ze===i.UNSIGNED_INT||oe.gpuType===ia;if(oe.isInterleavedBufferAttribute){let ee=oe.data,Ee=ee.stride,Ie=oe.offset;if(ee.isInstancedInterleavedBuffer){for(let _e=0;_e<$.locationSize;_e++)u($.location+_e,ee.meshPerAttribute);E.isInstancedMesh!==!0&&J._maxInstanceCount===void 0&&(J._maxInstanceCount=ee.meshPerAttribute*ee.count)}else for(let _e=0;_e<$.locationSize;_e++)m($.location+_e);i.bindBuffer(i.ARRAY_BUFFER,st);for(let _e=0;_e<$.locationSize;_e++)T($.location+_e,me/$.locationSize,Ze,le,Ee*Y,(Ie+me/$.locationSize*_e)*Y,ie)}else{if(oe.isInstancedBufferAttribute){for(let ee=0;ee<$.locationSize;ee++)u($.location+ee,oe.meshPerAttribute);E.isInstancedMesh!==!0&&J._maxInstanceCount===void 0&&(J._maxInstanceCount=oe.meshPerAttribute*oe.count)}else for(let ee=0;ee<$.locationSize;ee++)m($.location+ee);i.bindBuffer(i.ARRAY_BUFFER,st);for(let ee=0;ee<$.locationSize;ee++)T($.location+ee,me/$.locationSize,Ze,le,me*Y,me/$.locationSize*ee*Y,ie)}}else if(H!==void 0){let le=H[K];if(le!==void 0)switch(le.length){case 2:i.vertexAttrib2fv($.location,le);break;case 3:i.vertexAttrib3fv($.location,le);break;case 4:i.vertexAttrib4fv($.location,le);break;default:i.vertexAttrib1fv($.location,le)}}}}_()}function b(){y();for(let E in n){let F=n[E];for(let j in F){let J=F[j];for(let N in J){let W=J[N];for(let H in W)h(W[H].object),delete W[H];delete J[N]}}delete n[E]}}function M(E){if(n[E.id]===void 0)return;let F=n[E.id];for(let j in F){let J=F[j];for(let N in J){let W=J[N];for(let H in W)h(W[H].object),delete W[H];delete J[N]}}delete n[E.id]}function S(E){for(let F in n){let j=n[F];for(let J in j){let N=j[J];if(N[E.id]===void 0)continue;let W=N[E.id];for(let H in W)h(W[H].object),delete W[H];delete N[E.id]}}}function g(E){for(let F in n){let j=n[F],J=E.isInstancedMesh===!0?E.id:0,N=j[J];if(N!==void 0){for(let W in N){let H=N[W];for(let K in H)h(H[K].object),delete H[K];delete N[W]}delete j[J],Object.keys(j).length===0&&delete n[F]}}}function y(){B(),a=!0,r!==s&&(r=s,c(r.object))}function B(){s.geometry=null,s.program=null,s.wireframe=!1}return{setup:o,reset:y,resetDefaultState:B,dispose:b,releaseStatesOfGeometry:M,releaseStatesOfObject:g,releaseStatesOfProgram:S,initAttributes:w,enableAttribute:m,disableUnusedAttributes:_}}function Rf(i,e,t){let n;function s(A){n=A}function r(A,c){i.drawArrays(n,A,c),t.update(c,n,1)}function a(A,c,h){h!==0&&(i.drawArraysInstanced(n,A,c,h),t.update(c,n,h))}function o(A,c,h){if(h===0)return;e.get("WEBGL_multi_draw").multiDrawArraysWEBGL(n,A,0,c,0,h);let l=0;for(let f=0;f<h;f++)l+=c[f];t.update(l,n,1)}this.setMode=s,this.render=r,this.renderInstances=a,this.renderMultiDraw=o}function Uf(i,e,t,n){let s;function r(){if(s!==void 0)return s;if(e.has("EXT_texture_filter_anisotropic")===!0){let S=e.get("EXT_texture_filter_anisotropic");s=i.getParameter(S.MAX_TEXTURE_MAX_ANISOTROPY_EXT)}else s=0;return s}function a(S){return!(S!==sn&&n.convert(S)!==i.getParameter(i.IMPLEMENTATION_COLOR_READ_FORMAT))}function o(S){let g=S===nn&&(e.has("EXT_color_buffer_half_float")||e.has("EXT_color_buffer_float"));return!(S!==Ot&&n.convert(S)!==i.getParameter(i.IMPLEMENTATION_COLOR_READ_TYPE)&&S!==tn&&!g)}function A(S){if(S==="highp"){if(i.getShaderPrecisionFormat(i.VERTEX_SHADER,i.HIGH_FLOAT).precision>0&&i.getShaderPrecisionFormat(i.FRAGMENT_SHADER,i.HIGH_FLOAT).precision>0)return"highp";S="mediump"}return S==="mediump"&&i.getShaderPrecisionFormat(i.VERTEX_SHADER,i.MEDIUM_FLOAT).precision>0&&i.getShaderPrecisionFormat(i.FRAGMENT_SHADER,i.MEDIUM_FLOAT).precision>0?"mediump":"lowp"}let c=t.precision!==void 0?t.precision:"highp",h=A(c);h!==c&&(Te("WebGLRenderer:",c,"not supported, using",h,"instead."),c=h);let d=t.logarithmicDepthBuffer===!0,l=t.reversedDepthBuffer===!0&&e.has("EXT_clip_control");t.reversedDepthBuffer===!0&&l===!1&&Te("WebGLRenderer: Unable to use reversed depth buffer due to missing EXT_clip_control extension. Fallback to default depth buffer.");let f=i.getParameter(i.MAX_TEXTURE_IMAGE_UNITS),v=i.getParameter(i.MAX_VERTEX_TEXTURE_IMAGE_UNITS),w=i.getParameter(i.MAX_TEXTURE_SIZE),m=i.getParameter(i.MAX_CUBE_MAP_TEXTURE_SIZE),u=i.getParameter(i.MAX_VERTEX_ATTRIBS),_=i.getParameter(i.MAX_VERTEX_UNIFORM_VECTORS),T=i.getParameter(i.MAX_VARYING_VECTORS),C=i.getParameter(i.MAX_FRAGMENT_UNIFORM_VECTORS),b=i.getParameter(i.MAX_SAMPLES),M=i.getParameter(i.SAMPLES);return{isWebGL2:!0,getMaxAnisotropy:r,getMaxPrecision:A,textureFormatReadable:a,textureTypeReadable:o,precision:c,logarithmicDepthBuffer:d,reversedDepthBuffer:l,maxTextures:f,maxVertexTextures:v,maxTextureSize:w,maxCubemapSize:m,maxAttributes:u,maxVertexUniforms:_,maxVaryings:T,maxFragmentUniforms:C,maxSamples:b,samples:M}}function Ff(i){let e=this,t=null,n=0,s=!1,r=!1,a=new pn,o=new Re,A={value:null,needsUpdate:!1};this.uniform=A,this.numPlanes=0,this.numIntersection=0,this.init=function(d,l){let f=d.length!==0||l||n!==0||s;return s=l,n=d.length,f},this.beginShadows=function(){r=!0,h(null)},this.endShadows=function(){r=!1},this.setGlobalState=function(d,l){t=h(d,l,0)},this.setState=function(d,l,f){let v=d.clippingPlanes,w=d.clipIntersection,m=d.clipShadows,u=i.get(d);if(!s||v===null||v.length===0||r&&!m)r?h(null):c();else{let _=r?0:n,T=_*4,C=u.clippingState||null;A.value=C,C=h(v,l,T,f);for(let b=0;b!==T;++b)C[b]=t[b];u.clippingState=C,this.numIntersection=w?this.numPlanes:0,this.numPlanes+=_}};function c(){A.value!==t&&(A.value=t,A.needsUpdate=n>0),e.numPlanes=n,e.numIntersection=0}function h(d,l,f,v){let w=d!==null?d.length:0,m=null;if(w!==0){if(m=A.value,v!==!0||m===null){let u=f+w*4,_=l.matrixWorldInverse;o.getNormalMatrix(_),(m===null||m.length<u)&&(m=new Float32Array(u));for(let T=0,C=f;T!==w;++T,C+=4)a.copy(d[T]).applyMatrix4(_,o),a.normal.toArray(m,C),m[C+3]=a.constant}A.value=m,A.needsUpdate=!0}return e.numPlanes=w,e.numIntersection=0,m}}var ei=4,Xc=[.125,.215,.35,.446,.526,.582],Pi=20,zf=256,Ws=new Bs,qc=new Le,lA=null,hA=0,uA=0,dA=!1,Nf=new U,Ki=class{constructor(e){this._renderer=e,this._pingPongRenderTarget=null,this._lodMax=0,this._cubeSize=0,this._sizeLods=[],this._sigmas=[],this._lodMeshes=[],this._backgroundBox=null,this._cubemapMaterial=null,this._equirectMaterial=null,this._blurMaterial=null,this._ggxMaterial=null}fromScene(e,t=0,n=.1,s=100,r={}){let{size:a=256,position:o=Nf}=r;lA=this._renderer.getRenderTarget(),hA=this._renderer.getActiveCubeFace(),uA=this._renderer.getActiveMipmapLevel(),dA=this._renderer.xr.enabled,this._renderer.xr.enabled=!1,this._setSize(a);let A=this._allocateTargets();return A.depthBuffer=!0,this._sceneToCubeUV(e,n,s,A,o),t>0&&this._blur(A,0,0,t),this._applyPMREM(A),this._cleanup(A),A}fromEquirectangular(e,t=null){return this._fromTexture(e,t)}fromCubemap(e,t=null){return this._fromTexture(e,t)}compileCubemapShader(){this._cubemapMaterial===null&&(this._cubemapMaterial=tl(),this._compileMaterial(this._cubemapMaterial))}compileEquirectangularShader(){this._equirectMaterial===null&&(this._equirectMaterial=el(),this._compileMaterial(this._equirectMaterial))}dispose(){this._dispose(),this._cubemapMaterial!==null&&this._cubemapMaterial.dispose(),this._equirectMaterial!==null&&this._equirectMaterial.dispose(),this._backgroundBox!==null&&(this._backgroundBox.geometry.dispose(),this._backgroundBox.material.dispose())}_setSize(e){this._lodMax=Math.floor(Math.log2(e)),this._cubeSize=Math.pow(2,this._lodMax)}_dispose(){this._blurMaterial!==null&&this._blurMaterial.dispose(),this._ggxMaterial!==null&&this._ggxMaterial.dispose(),this._pingPongRenderTarget!==null&&this._pingPongRenderTarget.dispose();for(let e=0;e<this._lodMeshes.length;e++)this._lodMeshes[e].geometry.dispose()}_cleanup(e){this._renderer.setRenderTarget(lA,hA,uA),this._renderer.xr.enabled=dA,e.scissorTest=!1,Vi(e,0,0,e.width,e.height)}_fromTexture(e,t){e.mapping===Yn||e.mapping===gi?this._setSize(e.image.length===0?16:e.image[0].width||e.image[0].image.width):this._setSize(e.image.width/4),lA=this._renderer.getRenderTarget(),hA=this._renderer.getActiveCubeFace(),uA=this._renderer.getActiveMipmapLevel(),dA=this._renderer.xr.enabled,this._renderer.xr.enabled=!1;let n=t||this._allocateTargets();return this._textureToCubeUV(e,n),this._applyPMREM(n),this._cleanup(n),n}_allocateTargets(){let e=3*Math.max(this._cubeSize,112),t=4*this._cubeSize,n={magFilter:dt,minFilter:dt,generateMipmaps:!1,type:nn,format:sn,colorSpace:As,depthBuffer:!1},s=$c(e,t,n);if(this._pingPongRenderTarget===null||this._pingPongRenderTarget.width!==e||this._pingPongRenderTarget.height!==t){this._pingPongRenderTarget!==null&&this._dispose(),this._pingPongRenderTarget=$c(e,t,n);let{_lodMax:r}=this;({lodMeshes:this._lodMeshes,sizeLods:this._sizeLods,sigmas:this._sigmas}=kf(r)),this._blurMaterial=Of(r,e,t),this._ggxMaterial=Qf(r,e,t)}return s}_compileMaterial(e){let t=new Je(new Vt,e);this._renderer.compile(t,Ws)}_sceneToCubeUV(e,t,n,s,r){let A=new _t(90,1,t,n),c=[1,-1,1,1,1,1],h=[1,1,1,-1,-1,-1],d=this._renderer,l=d.autoClear,f=d.toneMapping;d.getClearColor(qc),d.toneMapping=Yt,d.autoClear=!1,d.state.buffers.depth.getReversed()&&(d.setRenderTarget(s),d.clearDepth(),d.setRenderTarget(null)),this._backgroundBox===null&&(this._backgroundBox=new Je(new en,new pi({name:"PMREM.Background",side:gt,depthWrite:!1,depthTest:!1})));let w=this._backgroundBox,m=w.material,u=!1,_=e.background;_?_.isColor&&(m.color.copy(_),e.background=null,u=!0):(m.color.copy(qc),u=!0);for(let T=0;T<6;T++){let C=T%3;C===0?(A.up.set(0,c[T],0),A.position.set(r.x,r.y,r.z),A.lookAt(r.x+h[T],r.y,r.z)):C===1?(A.up.set(0,0,c[T]),A.position.set(r.x,r.y,r.z),A.lookAt(r.x,r.y+h[T],r.z)):(A.up.set(0,c[T],0),A.position.set(r.x,r.y,r.z),A.lookAt(r.x,r.y,r.z+h[T]));let b=this._cubeSize;Vi(s,C*b,T>2?b:0,b,b),d.setRenderTarget(s),u&&d.render(w,A),d.render(e,A)}d.toneMapping=f,d.autoClear=l,e.background=_}_textureToCubeUV(e,t){let n=this._renderer,s=e.mapping===Yn||e.mapping===gi;s?(this._cubemapMaterial===null&&(this._cubemapMaterial=tl()),this._cubemapMaterial.uniforms.flipEnvMap.value=e.isRenderTargetTexture===!1?-1:1):this._equirectMaterial===null&&(this._equirectMaterial=el());let r=s?this._cubemapMaterial:this._equirectMaterial,a=this._lodMeshes[0];a.material=r;let o=r.uniforms;o.envMap.value=e;let A=this._cubeSize;Vi(t,0,0,3*A,2*A),n.setRenderTarget(t),n.render(a,Ws)}_applyPMREM(e){let t=this._renderer,n=t.autoClear;t.autoClear=!1;let s=this._lodMeshes.length;for(let r=1;r<s;r++)this._applyGGXFilter(e,r-1,r);t.autoClear=n}_applyGGXFilter(e,t,n){let s=this._renderer,r=this._pingPongRenderTarget,a=this._ggxMaterial,o=this._lodMeshes[n];o.material=a;let A=a.uniforms,c=n/(this._lodMeshes.length-1),h=t/(this._lodMeshes.length-1),d=Math.sqrt(c*c-h*h),l=0+c*1.25,f=d*l,{_lodMax:v}=this,w=this._sizeLods[n],m=3*w*(n>v-ei?n-v+ei:0),u=4*(this._cubeSize-w);A.envMap.value=e.texture,A.roughness.value=f,A.mipInt.value=v-t,Vi(r,m,u,3*w,2*w),s.setRenderTarget(r),s.render(o,Ws),A.envMap.value=r.texture,A.roughness.value=0,A.mipInt.value=v-n,Vi(e,m,u,3*w,2*w),s.setRenderTarget(e),s.render(o,Ws)}_blur(e,t,n,s,r){let a=this._pingPongRenderTarget;this._halfBlur(e,a,t,n,s,"latitudinal",r),this._halfBlur(a,e,n,n,s,"longitudinal",r)}_halfBlur(e,t,n,s,r,a,o){let A=this._renderer,c=this._blurMaterial;a!=="latitudinal"&&a!=="longitudinal"&&Be("blur direction must be either latitudinal or longitudinal!");let h=3,d=this._lodMeshes[s];d.material=c;let l=c.uniforms,f=this._sizeLods[n]-1,v=isFinite(r)?Math.PI/(2*f):2*Math.PI/(2*Pi-1),w=r/v,m=isFinite(r)?1+Math.floor(h*w):Pi;m>Pi&&Te(`sigmaRadians, ${r}, is too large and will clip, as it requested ${m} samples when the maximum is set to ${Pi}`);let u=[],_=0;for(let S=0;S<Pi;++S){let g=S/w,y=Math.exp(-g*g/2);u.push(y),S===0?_+=y:S<m&&(_+=2*y)}for(let S=0;S<u.length;S++)u[S]=u[S]/_;l.envMap.value=e.texture,l.samples.value=m,l.weights.value=u,l.latitudinal.value=a==="latitudinal",o&&(l.poleAxis.value=o);let{_lodMax:T}=this;l.dTheta.value=v,l.mipInt.value=T-n;let C=this._sizeLods[s],b=3*C*(s>T-ei?s-T+ei:0),M=4*(this._cubeSize-C);Vi(t,b,M,3*C,2*C),A.setRenderTarget(t),A.render(d,Ws)}};function kf(i){let e=[],t=[],n=[],s=i,r=i-ei+1+Xc.length;for(let a=0;a<r;a++){let o=Math.pow(2,s);e.push(o);let A=1/o;a>i-ei?A=Xc[a-i+ei-1]:a===0&&(A=0),t.push(A);let c=1/(o-2),h=-c,d=1+c,l=[h,h,d,h,d,d,h,h,d,d,h,d],f=6,v=6,w=3,m=2,u=1,_=new Float32Array(w*v*f),T=new Float32Array(m*v*f),C=new Float32Array(u*v*f);for(let M=0;M<f;M++){let S=M%3*2/3-1,g=M>2?0:-1,y=[S,g,0,S+2/3,g,0,S+2/3,g+1,0,S,g,0,S+2/3,g+1,0,S,g+1,0];_.set(y,w*v*M),T.set(l,m*v*M);let B=[M,M,M,M,M,M];C.set(B,u*v*M)}let b=new Vt;b.setAttribute("position",new Tt(_,w)),b.setAttribute("uv",new Tt(T,m)),b.setAttribute("faceIndex",new Tt(C,u)),n.push(new Je(b,null)),s>ei&&s--}return{lodMeshes:n,sizeLods:e,sigmas:t}}function $c(i,e,t){let n=new Ut(i,e,t);return n.texture.mapping=Rs,n.texture.name="PMREM.cubeUv",n.scissorTest=!0,n}function Vi(i,e,t,n,s){i.viewport.set(e,t,n,s),i.scissor.set(e,t,n,s)}function Qf(i,e,t){return new Ct({name:"PMREMGGXConvolution",defines:{GGX_SAMPLES:zf,CUBEUV_TEXEL_WIDTH:1/e,CUBEUV_TEXEL_HEIGHT:1/t,CUBEUV_MAX_MIP:`${i}.0`},uniforms:{envMap:{value:null},roughness:{value:0},mipInt:{value:0}},vertexShader:ja(),fragmentShader:`

			precision highp float;
			precision highp int;

			varying vec3 vOutputDirection;

			uniform sampler2D envMap;
			uniform float roughness;
			uniform float mipInt;

			#define ENVMAP_TYPE_CUBE_UV
			#include <cube_uv_reflection_fragment>

			#define PI 3.14159265359

			// Van der Corput radical inverse
			float radicalInverse_VdC(uint bits) {
				bits = (bits << 16u) | (bits >> 16u);
				bits = ((bits & 0x55555555u) << 1u) | ((bits & 0xAAAAAAAAu) >> 1u);
				bits = ((bits & 0x33333333u) << 2u) | ((bits & 0xCCCCCCCCu) >> 2u);
				bits = ((bits & 0x0F0F0F0Fu) << 4u) | ((bits & 0xF0F0F0F0u) >> 4u);
				bits = ((bits & 0x00FF00FFu) << 8u) | ((bits & 0xFF00FF00u) >> 8u);
				return float(bits) * 2.3283064365386963e-10; // / 0x100000000
			}

			// Hammersley sequence
			vec2 hammersley(uint i, uint N) {
				return vec2(float(i) / float(N), radicalInverse_VdC(i));
			}

			// GGX VNDF importance sampling (Eric Heitz 2018)
			// "Sampling the GGX Distribution of Visible Normals"
			// https://jcgt.org/published/0007/04/01/
			vec3 importanceSampleGGX_VNDF(vec2 Xi, vec3 V, float roughness) {
				float alpha = roughness * roughness;

				// Section 4.1: Orthonormal basis
				vec3 T1 = vec3(1.0, 0.0, 0.0);
				vec3 T2 = cross(V, T1);

				// Section 4.2: Parameterization of projected area
				float r = sqrt(Xi.x);
				float phi = 2.0 * PI * Xi.y;
				float t1 = r * cos(phi);
				float t2 = r * sin(phi);
				float s = 0.5 * (1.0 + V.z);
				t2 = (1.0 - s) * sqrt(1.0 - t1 * t1) + s * t2;

				// Section 4.3: Reprojection onto hemisphere
				vec3 Nh = t1 * T1 + t2 * T2 + sqrt(max(0.0, 1.0 - t1 * t1 - t2 * t2)) * V;

				// Section 3.4: Transform back to ellipsoid configuration
				return normalize(vec3(alpha * Nh.x, alpha * Nh.y, max(0.0, Nh.z)));
			}

			void main() {
				vec3 N = normalize(vOutputDirection);
				vec3 V = N; // Assume view direction equals normal for pre-filtering

				vec3 prefilteredColor = vec3(0.0);
				float totalWeight = 0.0;

				// For very low roughness, just sample the environment directly
				if (roughness < 0.001) {
					gl_FragColor = vec4(bilinearCubeUV(envMap, N, mipInt), 1.0);
					return;
				}

				// Tangent space basis for VNDF sampling
				vec3 up = abs(N.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
				vec3 tangent = normalize(cross(up, N));
				vec3 bitangent = cross(N, tangent);

				for(uint i = 0u; i < uint(GGX_SAMPLES); i++) {
					vec2 Xi = hammersley(i, uint(GGX_SAMPLES));

					// For PMREM, V = N, so in tangent space V is always (0, 0, 1)
					vec3 H_tangent = importanceSampleGGX_VNDF(Xi, vec3(0.0, 0.0, 1.0), roughness);

					// Transform H back to world space
					vec3 H = normalize(tangent * H_tangent.x + bitangent * H_tangent.y + N * H_tangent.z);
					vec3 L = normalize(2.0 * dot(V, H) * H - V);

					float NdotL = max(dot(N, L), 0.0);

					if(NdotL > 0.0) {
						// Sample environment at fixed mip level
						// VNDF importance sampling handles the distribution filtering
						vec3 sampleColor = bilinearCubeUV(envMap, L, mipInt);

						// Weight by NdotL for the split-sum approximation
						// VNDF PDF naturally accounts for the visible microfacet distribution
						prefilteredColor += sampleColor * NdotL;
						totalWeight += NdotL;
					}
				}

				if (totalWeight > 0.0) {
					prefilteredColor = prefilteredColor / totalWeight;
				}

				gl_FragColor = vec4(prefilteredColor, 1.0);
			}
		`,blending:wn,depthTest:!1,depthWrite:!1})}function Of(i,e,t){let n=new Float32Array(Pi),s=new U(0,1,0);return new Ct({name:"SphericalGaussianBlur",defines:{n:Pi,CUBEUV_TEXEL_WIDTH:1/e,CUBEUV_TEXEL_HEIGHT:1/t,CUBEUV_MAX_MIP:`${i}.0`},uniforms:{envMap:{value:null},samples:{value:1},weights:{value:n},latitudinal:{value:!1},dTheta:{value:0},mipInt:{value:0},poleAxis:{value:s}},vertexShader:ja(),fragmentShader:`

			precision mediump float;
			precision mediump int;

			varying vec3 vOutputDirection;

			uniform sampler2D envMap;
			uniform int samples;
			uniform float weights[ n ];
			uniform bool latitudinal;
			uniform float dTheta;
			uniform float mipInt;
			uniform vec3 poleAxis;

			#define ENVMAP_TYPE_CUBE_UV
			#include <cube_uv_reflection_fragment>

			vec3 getSample( float theta, vec3 axis ) {

				float cosTheta = cos( theta );
				// Rodrigues' axis-angle rotation
				vec3 sampleDirection = vOutputDirection * cosTheta
					+ cross( axis, vOutputDirection ) * sin( theta )
					+ axis * dot( axis, vOutputDirection ) * ( 1.0 - cosTheta );

				return bilinearCubeUV( envMap, sampleDirection, mipInt );

			}

			void main() {

				vec3 axis = latitudinal ? poleAxis : cross( poleAxis, vOutputDirection );

				if ( all( equal( axis, vec3( 0.0 ) ) ) ) {

					axis = vec3( vOutputDirection.z, 0.0, - vOutputDirection.x );

				}

				axis = normalize( axis );

				gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 );
				gl_FragColor.rgb += weights[ 0 ] * getSample( 0.0, axis );

				for ( int i = 1; i < n; i++ ) {

					if ( i >= samples ) {

						break;

					}

					float theta = dTheta * float( i );
					gl_FragColor.rgb += weights[ i ] * getSample( -1.0 * theta, axis );
					gl_FragColor.rgb += weights[ i ] * getSample( theta, axis );

				}

			}
		`,blending:wn,depthTest:!1,depthWrite:!1})}function el(){return new Ct({name:"EquirectangularToCubeUV",uniforms:{envMap:{value:null}},vertexShader:ja(),fragmentShader:`

			precision mediump float;
			precision mediump int;

			varying vec3 vOutputDirection;

			uniform sampler2D envMap;

			#include <common>

			void main() {

				vec3 outputDirection = normalize( vOutputDirection );
				vec2 uv = equirectUv( outputDirection );

				gl_FragColor = vec4( texture2D ( envMap, uv ).rgb, 1.0 );

			}
		`,blending:wn,depthTest:!1,depthWrite:!1})}function tl(){return new Ct({name:"CubemapToCubeUV",uniforms:{envMap:{value:null},flipEnvMap:{value:-1}},vertexShader:ja(),fragmentShader:`

			precision mediump float;
			precision mediump int;

			uniform float flipEnvMap;

			varying vec3 vOutputDirection;

			uniform samplerCube envMap;

			void main() {

				gl_FragColor = textureCube( envMap, vec3( flipEnvMap * vOutputDirection.x, vOutputDirection.yz ) );

			}
		`,blending:wn,depthTest:!1,depthWrite:!1})}function ja(){return`

		precision mediump float;
		precision mediump int;

		attribute float faceIndex;

		varying vec3 vOutputDirection;

		// RH coordinate system; PMREM face-indexing convention
		vec3 getDirection( vec2 uv, float face ) {

			uv = 2.0 * uv - 1.0;

			vec3 direction = vec3( uv, 1.0 );

			if ( face == 0.0 ) {

				direction = direction.zyx; // ( 1, v, u ) pos x

			} else if ( face == 1.0 ) {

				direction = direction.xzy;
				direction.xz *= -1.0; // ( -u, 1, -v ) pos y

			} else if ( face == 2.0 ) {

				direction.x *= -1.0; // ( -u, v, 1 ) pos z

			} else if ( face == 3.0 ) {

				direction = direction.zyx;
				direction.xz *= -1.0; // ( -1, v, -u ) neg x

			} else if ( face == 4.0 ) {

				direction = direction.xzy;
				direction.xy *= -1.0; // ( -u, -1, v ) neg y

			} else if ( face == 5.0 ) {

				direction.z *= -1.0; // ( u, v, -1 ) neg z

			}

			return direction;

		}

		void main() {

			vOutputDirection = getDirection( uv, faceIndex );
			gl_Position = vec4( position, 1.0 );

		}
	`}var Wa=class extends Ut{constructor(e=1,t={}){super(e,e,t),this.isWebGLCubeRenderTarget=!0;let n={width:e,height:e,depth:1},s=[n,n,n,n,n,n];this.texture=new Cs(s),this._setTextureOptions(t),this.texture.isRenderTargetTexture=!0}fromEquirectangularTexture(e,t){this.texture.type=t.type,this.texture.colorSpace=t.colorSpace,this.texture.generateMipmaps=t.generateMipmaps,this.texture.minFilter=t.minFilter,this.texture.magFilter=t.magFilter;let n={uniforms:{tEquirect:{value:null}},vertexShader:`

				varying vec3 vWorldDirection;

				vec3 transformDirection( in vec3 dir, in mat4 matrix ) {

					return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );

				}

				void main() {

					vWorldDirection = transformDirection( position, modelMatrix );

					#include <begin_vertex>
					#include <project_vertex>

				}
			`,fragmentShader:`

				uniform sampler2D tEquirect;

				varying vec3 vWorldDirection;

				#include <common>

				void main() {

					vec3 direction = normalize( vWorldDirection );

					vec2 sampleUV = equirectUv( direction );

					gl_FragColor = texture2D( tEquirect, sampleUV );

				}
			`},s=new en(5,5,5),r=new Ct({name:"CubemapFromEquirect",uniforms:vi(n.uniforms),vertexShader:n.vertexShader,fragmentShader:n.fragmentShader,side:gt,blending:wn});r.uniforms.tEquirect.value=t;let a=new Je(s,r),o=t.minFilter;return t.minFilter===Xn&&(t.minFilter=dt),new Yr(1,10,this).update(e,a),t.minFilter=o,a.geometry.dispose(),a.material.dispose(),this}clear(e,t=!0,n=!0,s=!0){let r=e.getRenderTarget();for(let a=0;a<6;a++)e.setRenderTarget(this,a),e.clear(t,n,s);e.setRenderTarget(r)}};function Hf(i){let e=new WeakMap,t=new WeakMap,n=null;function s(l,f=!1){return l==null?null:f?a(l):r(l)}function r(l){if(l&&l.isTexture){let f=l.mapping;if(f===ea||f===ta)if(e.has(l)){let v=e.get(l).texture;return o(v,l.mapping)}else{let v=l.image;if(v&&v.height>0){let w=new Wa(v.height);return w.fromEquirectangularTexture(i,l),e.set(l,w),l.addEventListener("dispose",c),o(w.texture,l.mapping)}else return null}}return l}function a(l){if(l&&l.isTexture){let f=l.mapping,v=f===ea||f===ta,w=f===Yn||f===gi;if(v||w){let m=t.get(l),u=m!==void 0?m.texture.pmremVersion:0;if(l.isRenderTargetTexture&&l.pmremVersion!==u)return n===null&&(n=new Ki(i)),m=v?n.fromEquirectangular(l,m):n.fromCubemap(l,m),m.texture.pmremVersion=l.pmremVersion,t.set(l,m),m.texture;if(m!==void 0)return m.texture;{let _=l.image;return v&&_&&_.height>0||w&&_&&A(_)?(n===null&&(n=new Ki(i)),m=v?n.fromEquirectangular(l):n.fromCubemap(l),m.texture.pmremVersion=l.pmremVersion,t.set(l,m),l.addEventListener("dispose",h),m.texture):null}}}return l}function o(l,f){return f===ea?l.mapping=Yn:f===ta&&(l.mapping=gi),l}function A(l){let f=0,v=6;for(let w=0;w<v;w++)l[w]!==void 0&&f++;return f===v}function c(l){let f=l.target;f.removeEventListener("dispose",c);let v=e.get(f);v!==void 0&&(e.delete(f),v.dispose())}function h(l){let f=l.target;f.removeEventListener("dispose",h);let v=t.get(f);v!==void 0&&(t.delete(f),v.dispose())}function d(){e=new WeakMap,t=new WeakMap,n!==null&&(n.dispose(),n=null)}return{get:s,dispose:d}}function Gf(i){let e={};function t(n){if(e[n]!==void 0)return e[n];let s=i.getExtension(n);return e[n]=s,s}return{has:function(n){return t(n)!==null},init:function(){t("EXT_color_buffer_float"),t("WEBGL_clip_cull_distance"),t("OES_texture_float_linear"),t("EXT_color_buffer_half_float"),t("WEBGL_multisampled_render_to_texture"),t("WEBGL_render_shared_exponent")},get:function(n){let s=t(n);return s===null&&li("WebGLRenderer: "+n+" extension not supported."),s}}}function Wf(i,e,t,n){let s={},r=new WeakMap;function a(d){let l=d.target;l.index!==null&&e.remove(l.index);for(let v in l.attributes)e.remove(l.attributes[v]);l.removeEventListener("dispose",a),delete s[l.id];let f=r.get(l);f&&(e.remove(f),r.delete(l)),n.releaseStatesOfGeometry(l),l.isInstancedBufferGeometry===!0&&delete l._maxInstanceCount,t.memory.geometries--}function o(d,l){return s[l.id]===!0||(l.addEventListener("dispose",a),s[l.id]=!0,t.memory.geometries++),l}function A(d){let l=d.attributes;for(let f in l)e.update(l[f],i.ARRAY_BUFFER)}function c(d){let l=[],f=d.index,v=d.attributes.position,w=0;if(v===void 0)return;if(f!==null){let _=f.array;w=f.version;for(let T=0,C=_.length;T<C;T+=3){let b=_[T+0],M=_[T+1],S=_[T+2];l.push(b,M,M,S,S,b)}}else{let _=v.array;w=v.version;for(let T=0,C=_.length/3-1;T<C;T+=3){let b=T+0,M=T+1,S=T+2;l.push(b,M,M,S,S,b)}}let m=new(v.count>=65535?ps:fs)(l,1);m.version=w;let u=r.get(d);u&&e.remove(u),r.set(d,m)}function h(d){let l=r.get(d);if(l){let f=d.index;f!==null&&l.version<f.version&&c(d)}else c(d);return r.get(d)}return{get:o,update:A,getWireframeAttribute:h}}function Zf(i,e,t){let n;function s(d){n=d}let r,a;function o(d){r=d.type,a=d.bytesPerElement}function A(d,l){i.drawElements(n,l,r,d*a),t.update(l,n,1)}function c(d,l,f){f!==0&&(i.drawElementsInstanced(n,l,r,d*a,f),t.update(l,n,f))}function h(d,l,f){if(f===0)return;e.get("WEBGL_multi_draw").multiDrawElementsWEBGL(n,l,0,r,d,0,f);let w=0;for(let m=0;m<f;m++)w+=l[m];t.update(w,n,1)}this.setMode=s,this.setIndex=o,this.render=A,this.renderInstances=c,this.renderMultiDraw=h}function jf(i){let e={geometries:0,textures:0},t={frame:0,calls:0,triangles:0,points:0,lines:0};function n(r,a,o){switch(t.calls++,a){case i.TRIANGLES:t.triangles+=o*(r/3);break;case i.LINES:t.lines+=o*(r/2);break;case i.LINE_STRIP:t.lines+=o*(r-1);break;case i.LINE_LOOP:t.lines+=o*r;break;case i.POINTS:t.points+=o*r;break;default:Be("WebGLInfo: Unknown draw mode:",a);break}}function s(){t.calls=0,t.triangles=0,t.points=0,t.lines=0}return{memory:e,render:t,programs:null,autoReset:!0,reset:s,update:n}}function Vf(i,e,t){let n=new WeakMap,s=new ot;function r(a,o,A){let c=a.morphTargetInfluences,h=o.morphAttributes.position||o.morphAttributes.normal||o.morphAttributes.color,d=h!==void 0?h.length:0,l=n.get(o);if(l===void 0||l.count!==d){let y=function(){S.dispose(),n.delete(o),o.removeEventListener("dispose",y)};l!==void 0&&l.texture.dispose();let f=o.morphAttributes.position!==void 0,v=o.morphAttributes.normal!==void 0,w=o.morphAttributes.color!==void 0,m=o.morphAttributes.position||[],u=o.morphAttributes.normal||[],_=o.morphAttributes.color||[],T=0;f===!0&&(T=1),v===!0&&(T=2),w===!0&&(T=3);let C=o.attributes.position.count*T,b=1;C>e.maxTextureSize&&(b=Math.ceil(C/e.maxTextureSize),C=e.maxTextureSize);let M=new Float32Array(C*b*4*d),S=new us(M,C,b,d);S.type=tn,S.needsUpdate=!0;let g=T*4;for(let B=0;B<d;B++){let E=m[B],F=u[B],j=_[B],J=C*b*4*B;for(let N=0;N<E.count;N++){let W=N*g;f===!0&&(s.fromBufferAttribute(E,N),M[J+W+0]=s.x,M[J+W+1]=s.y,M[J+W+2]=s.z,M[J+W+3]=0),v===!0&&(s.fromBufferAttribute(F,N),M[J+W+4]=s.x,M[J+W+5]=s.y,M[J+W+6]=s.z,M[J+W+7]=0),w===!0&&(s.fromBufferAttribute(j,N),M[J+W+8]=s.x,M[J+W+9]=s.y,M[J+W+10]=s.z,M[J+W+11]=j.itemSize===4?s.w:1)}}l={count:d,texture:S,size:new Ge(C,b)},n.set(o,l),o.addEventListener("dispose",y)}if(a.isInstancedMesh===!0&&a.morphTexture!==null)A.getUniforms().setValue(i,"morphTexture",a.morphTexture,t);else{let f=0;for(let w=0;w<c.length;w++)f+=c[w];let v=o.morphTargetsRelative?1:1-f;A.getUniforms().setValue(i,"morphTargetBaseInfluence",v),A.getUniforms().setValue(i,"morphTargetInfluences",c)}A.getUniforms().setValue(i,"morphTargetsTexture",l.texture,t),A.getUniforms().setValue(i,"morphTargetsTextureSize",l.size)}return{update:r}}function Jf(i,e,t,n,s){let r=new WeakMap;function a(c){let h=s.render.frame,d=c.geometry,l=e.get(c,d);if(r.get(l)!==h&&(e.update(l),r.set(l,h)),c.isInstancedMesh&&(c.hasEventListener("dispose",A)===!1&&c.addEventListener("dispose",A),r.get(c)!==h&&(t.update(c.instanceMatrix,i.ARRAY_BUFFER),c.instanceColor!==null&&t.update(c.instanceColor,i.ARRAY_BUFFER),r.set(c,h))),c.isSkinnedMesh){let f=c.skeleton;r.get(f)!==h&&(f.update(),r.set(f,h))}return l}function o(){r=new WeakMap}function A(c){let h=c.target;h.removeEventListener("dispose",A),n.releaseStatesOfObject(h),t.remove(h.instanceMatrix),h.instanceColor!==null&&t.remove(h.instanceColor)}return{update:a,dispose:o}}var Kf={[Qo]:"LINEAR_TONE_MAPPING",[Oo]:"REINHARD_TONE_MAPPING",[Ho]:"CINEON_TONE_MAPPING",[Ls]:"ACES_FILMIC_TONE_MAPPING",[Wo]:"AGX_TONE_MAPPING",[Zo]:"NEUTRAL_TONE_MAPPING",[Go]:"CUSTOM_TONE_MAPPING"};function Yf(i,e,t,n,s,r){let a=new Ut(e,t,{type:i,depthBuffer:s,stencilBuffer:r,samples:n?4:0,depthTexture:s?new In(e,t):void 0}),o=new Ut(e,t,{type:nn,depthBuffer:!1,stencilBuffer:!1}),A=new Vt;A.setAttribute("position",new Nt([-1,3,0,-1,-1,0,3,-1,0],3)),A.setAttribute("uv",new Nt([0,2,0,0,2,0],2));let c=new zr({uniforms:{tDiffuse:{value:null}},vertexShader:`
			precision highp float;

			uniform mat4 modelViewMatrix;
			uniform mat4 projectionMatrix;

			attribute vec3 position;
			attribute vec2 uv;

			varying vec2 vUv;

			void main() {
				vUv = uv;
				gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
			}`,fragmentShader:`
			precision highp float;

			uniform sampler2D tDiffuse;

			varying vec2 vUv;

			#include <tonemapping_pars_fragment>
			#include <colorspace_pars_fragment>

			void main() {
				gl_FragColor = texture2D( tDiffuse, vUv );

				#ifdef LINEAR_TONE_MAPPING
					gl_FragColor.rgb = LinearToneMapping( gl_FragColor.rgb );
				#elif defined( REINHARD_TONE_MAPPING )
					gl_FragColor.rgb = ReinhardToneMapping( gl_FragColor.rgb );
				#elif defined( CINEON_TONE_MAPPING )
					gl_FragColor.rgb = CineonToneMapping( gl_FragColor.rgb );
				#elif defined( ACES_FILMIC_TONE_MAPPING )
					gl_FragColor.rgb = ACESFilmicToneMapping( gl_FragColor.rgb );
				#elif defined( AGX_TONE_MAPPING )
					gl_FragColor.rgb = AgXToneMapping( gl_FragColor.rgb );
				#elif defined( NEUTRAL_TONE_MAPPING )
					gl_FragColor.rgb = NeutralToneMapping( gl_FragColor.rgb );
				#elif defined( CUSTOM_TONE_MAPPING )
					gl_FragColor.rgb = CustomToneMapping( gl_FragColor.rgb );
				#endif

				#ifdef SRGB_TRANSFER
					gl_FragColor = sRGBTransferOETF( gl_FragColor );
				#endif
			}`,depthTest:!1,depthWrite:!1}),h=new Je(A,c),d=new Bs(-1,1,1,-1,0,1),l=null,f=null,v=!1,w,m=null,u=[],_=!1;this.setSize=function(T,C){a.setSize(T,C),o.setSize(T,C);for(let b=0;b<u.length;b++){let M=u[b];M.setSize&&M.setSize(T,C)}},this.setEffects=function(T){u=T,_=u.length>0&&u[0].isRenderPass===!0;let C=a.width,b=a.height;for(let M=0;M<u.length;M++){let S=u[M];S.setSize&&S.setSize(C,b)}},this.begin=function(T,C){if(v||T.toneMapping===Yt&&u.length===0)return!1;if(m=C,C!==null){let b=C.width,M=C.height;(a.width!==b||a.height!==M)&&this.setSize(b,M)}return _===!1&&T.setRenderTarget(a),w=T.toneMapping,T.toneMapping=Yt,!0},this.hasRenderPass=function(){return _},this.end=function(T,C){T.toneMapping=w,v=!0;let b=a,M=o;for(let S=0;S<u.length;S++){let g=u[S];if(g.enabled!==!1&&(g.render(T,M,b,C),g.needsSwap!==!1)){let y=b;b=M,M=y}}if(l!==T.outputColorSpace||f!==T.toneMapping){l=T.outputColorSpace,f=T.toneMapping,c.defines={},Oe.getTransfer(l)===Ke&&(c.defines.SRGB_TRANSFER="");let S=Kf[f];S&&(c.defines[S]=""),c.needsUpdate=!0}c.uniforms.tDiffuse.value=b.texture,T.setRenderTarget(m),T.render(h,d),m=null,v=!1},this.isCompositing=function(){return v},this.dispose=function(){a.depthTexture&&a.depthTexture.dispose(),a.dispose(),o.dispose(),A.dispose(),c.dispose()}}var Cl=new Rt,mA=new In(1,1),xl=new us,Ml=new Rr,yl=new Cs,nl=[],il=[],sl=new Float32Array(16),rl=new Float32Array(9),al=new Float32Array(4);function Yi(i,e,t){let n=i[0];if(n<=0||n>0)return i;let s=e*t,r=nl[s];if(r===void 0&&(r=new Float32Array(s),nl[s]=r),e!==0){n.toArray(r,0);for(let a=1,o=0;a!==e;++a)o+=t,i[a].toArray(r,o)}return r}function xt(i,e){if(i.length!==e.length)return!1;for(let t=0,n=i.length;t<n;t++)if(i[t]!==e[t])return!1;return!0}function Mt(i,e){for(let t=0,n=e.length;t<n;t++)i[t]=e[t]}function Va(i,e){let t=il[e];t===void 0&&(t=new Int32Array(e),il[e]=t);for(let n=0;n!==e;++n)t[n]=i.allocateTextureUnit();return t}function Xf(i,e){let t=this.cache;t[0]!==e&&(i.uniform1f(this.addr,e),t[0]=e)}function qf(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y)&&(i.uniform2f(this.addr,e.x,e.y),t[0]=e.x,t[1]=e.y);else{if(xt(t,e))return;i.uniform2fv(this.addr,e),Mt(t,e)}}function $f(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z)&&(i.uniform3f(this.addr,e.x,e.y,e.z),t[0]=e.x,t[1]=e.y,t[2]=e.z);else if(e.r!==void 0)(t[0]!==e.r||t[1]!==e.g||t[2]!==e.b)&&(i.uniform3f(this.addr,e.r,e.g,e.b),t[0]=e.r,t[1]=e.g,t[2]=e.b);else{if(xt(t,e))return;i.uniform3fv(this.addr,e),Mt(t,e)}}function ep(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z||t[3]!==e.w)&&(i.uniform4f(this.addr,e.x,e.y,e.z,e.w),t[0]=e.x,t[1]=e.y,t[2]=e.z,t[3]=e.w);else{if(xt(t,e))return;i.uniform4fv(this.addr,e),Mt(t,e)}}function tp(i,e){let t=this.cache,n=e.elements;if(n===void 0){if(xt(t,e))return;i.uniformMatrix2fv(this.addr,!1,e),Mt(t,e)}else{if(xt(t,n))return;al.set(n),i.uniformMatrix2fv(this.addr,!1,al),Mt(t,n)}}function np(i,e){let t=this.cache,n=e.elements;if(n===void 0){if(xt(t,e))return;i.uniformMatrix3fv(this.addr,!1,e),Mt(t,e)}else{if(xt(t,n))return;rl.set(n),i.uniformMatrix3fv(this.addr,!1,rl),Mt(t,n)}}function ip(i,e){let t=this.cache,n=e.elements;if(n===void 0){if(xt(t,e))return;i.uniformMatrix4fv(this.addr,!1,e),Mt(t,e)}else{if(xt(t,n))return;sl.set(n),i.uniformMatrix4fv(this.addr,!1,sl),Mt(t,n)}}function sp(i,e){let t=this.cache;t[0]!==e&&(i.uniform1i(this.addr,e),t[0]=e)}function rp(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y)&&(i.uniform2i(this.addr,e.x,e.y),t[0]=e.x,t[1]=e.y);else{if(xt(t,e))return;i.uniform2iv(this.addr,e),Mt(t,e)}}function ap(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z)&&(i.uniform3i(this.addr,e.x,e.y,e.z),t[0]=e.x,t[1]=e.y,t[2]=e.z);else{if(xt(t,e))return;i.uniform3iv(this.addr,e),Mt(t,e)}}function op(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z||t[3]!==e.w)&&(i.uniform4i(this.addr,e.x,e.y,e.z,e.w),t[0]=e.x,t[1]=e.y,t[2]=e.z,t[3]=e.w);else{if(xt(t,e))return;i.uniform4iv(this.addr,e),Mt(t,e)}}function Ap(i,e){let t=this.cache;t[0]!==e&&(i.uniform1ui(this.addr,e),t[0]=e)}function cp(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y)&&(i.uniform2ui(this.addr,e.x,e.y),t[0]=e.x,t[1]=e.y);else{if(xt(t,e))return;i.uniform2uiv(this.addr,e),Mt(t,e)}}function lp(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z)&&(i.uniform3ui(this.addr,e.x,e.y,e.z),t[0]=e.x,t[1]=e.y,t[2]=e.z);else{if(xt(t,e))return;i.uniform3uiv(this.addr,e),Mt(t,e)}}function hp(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z||t[3]!==e.w)&&(i.uniform4ui(this.addr,e.x,e.y,e.z,e.w),t[0]=e.x,t[1]=e.y,t[2]=e.z,t[3]=e.w);else{if(xt(t,e))return;i.uniform4uiv(this.addr,e),Mt(t,e)}}function up(i,e,t){let n=this.cache,s=t.allocateTextureUnit();n[0]!==s&&(i.uniform1i(this.addr,s),n[0]=s);let r;this.type===i.SAMPLER_2D_SHADOW?(mA.compareFunction=t.isReversedDepthBuffer()?Oa:Qa,r=mA):r=Cl,t.setTexture2D(e||r,s)}function dp(i,e,t){let n=this.cache,s=t.allocateTextureUnit();n[0]!==s&&(i.uniform1i(this.addr,s),n[0]=s),t.setTexture3D(e||Ml,s)}function fp(i,e,t){let n=this.cache,s=t.allocateTextureUnit();n[0]!==s&&(i.uniform1i(this.addr,s),n[0]=s),t.setTextureCube(e||yl,s)}function pp(i,e,t){let n=this.cache,s=t.allocateTextureUnit();n[0]!==s&&(i.uniform1i(this.addr,s),n[0]=s),t.setTexture2DArray(e||xl,s)}function mp(i){switch(i){case 5126:return Xf;case 35664:return qf;case 35665:return $f;case 35666:return ep;case 35674:return tp;case 35675:return np;case 35676:return ip;case 5124:case 35670:return sp;case 35667:case 35671:return rp;case 35668:case 35672:return ap;case 35669:case 35673:return op;case 5125:return Ap;case 36294:return cp;case 36295:return lp;case 36296:return hp;case 35678:case 36198:case 36298:case 36306:case 35682:return up;case 35679:case 36299:case 36307:return dp;case 35680:case 36300:case 36308:case 36293:return fp;case 36289:case 36303:case 36311:case 36292:return pp}}function gp(i,e){i.uniform1fv(this.addr,e)}function vp(i,e){let t=Yi(e,this.size,2);i.uniform2fv(this.addr,t)}function Pp(i,e){let t=Yi(e,this.size,3);i.uniform3fv(this.addr,t)}function wp(i,e){let t=Yi(e,this.size,4);i.uniform4fv(this.addr,t)}function Cp(i,e){let t=Yi(e,this.size,4);i.uniformMatrix2fv(this.addr,!1,t)}function xp(i,e){let t=Yi(e,this.size,9);i.uniformMatrix3fv(this.addr,!1,t)}function Mp(i,e){let t=Yi(e,this.size,16);i.uniformMatrix4fv(this.addr,!1,t)}function yp(i,e){i.uniform1iv(this.addr,e)}function bp(i,e){i.uniform2iv(this.addr,e)}function _p(i,e){i.uniform3iv(this.addr,e)}function Tp(i,e){i.uniform4iv(this.addr,e)}function Sp(i,e){i.uniform1uiv(this.addr,e)}function Ep(i,e){i.uniform2uiv(this.addr,e)}function Bp(i,e){i.uniform3uiv(this.addr,e)}function Ip(i,e){i.uniform4uiv(this.addr,e)}function Dp(i,e,t){let n=this.cache,s=e.length,r=Va(t,s);xt(n,r)||(i.uniform1iv(this.addr,r),Mt(n,r));let a;this.type===i.SAMPLER_2D_SHADOW?a=mA:a=Cl;for(let o=0;o!==s;++o)t.setTexture2D(e[o]||a,r[o])}function Lp(i,e,t){let n=this.cache,s=e.length,r=Va(t,s);xt(n,r)||(i.uniform1iv(this.addr,r),Mt(n,r));for(let a=0;a!==s;++a)t.setTexture3D(e[a]||Ml,r[a])}function Rp(i,e,t){let n=this.cache,s=e.length,r=Va(t,s);xt(n,r)||(i.uniform1iv(this.addr,r),Mt(n,r));for(let a=0;a!==s;++a)t.setTextureCube(e[a]||yl,r[a])}function Up(i,e,t){let n=this.cache,s=e.length,r=Va(t,s);xt(n,r)||(i.uniform1iv(this.addr,r),Mt(n,r));for(let a=0;a!==s;++a)t.setTexture2DArray(e[a]||xl,r[a])}function Fp(i){switch(i){case 5126:return gp;case 35664:return vp;case 35665:return Pp;case 35666:return wp;case 35674:return Cp;case 35675:return xp;case 35676:return Mp;case 5124:case 35670:return yp;case 35667:case 35671:return bp;case 35668:case 35672:return _p;case 35669:case 35673:return Tp;case 5125:return Sp;case 36294:return Ep;case 36295:return Bp;case 36296:return Ip;case 35678:case 36198:case 36298:case 36306:case 35682:return Dp;case 35679:case 36299:case 36307:return Lp;case 35680:case 36300:case 36308:case 36293:return Rp;case 36289:case 36303:case 36311:case 36292:return Up}}var gA=class{constructor(e,t,n){this.id=e,this.addr=n,this.cache=[],this.type=t.type,this.setValue=mp(t.type)}},vA=class{constructor(e,t,n){this.id=e,this.addr=n,this.cache=[],this.type=t.type,this.size=t.size,this.setValue=Fp(t.type)}},PA=class{constructor(e){this.id=e,this.seq=[],this.map={}}setValue(e,t,n){let s=this.seq;for(let r=0,a=s.length;r!==a;++r){let o=s[r];o.setValue(e,t[o.id],n)}}},fA=/(\w+)(\])?(\[|\.)?/g;function ol(i,e){i.seq.push(e),i.map[e.id]=e}function zp(i,e,t){let n=i.name,s=n.length;for(fA.lastIndex=0;;){let r=fA.exec(n),a=fA.lastIndex,o=r[1],A=r[2]==="]",c=r[3];if(A&&(o=o|0),c===void 0||c==="["&&a+2===s){ol(t,c===void 0?new gA(o,i,e):new vA(o,i,e));break}else{let d=t.map[o];d===void 0&&(d=new PA(o),ol(t,d)),t=d}}}var Ji=class{constructor(e,t){this.seq=[],this.map={};let n=e.getProgramParameter(t,e.ACTIVE_UNIFORMS);for(let a=0;a<n;++a){let o=e.getActiveUniform(t,a),A=e.getUniformLocation(t,o.name);zp(o,A,this)}let s=[],r=[];for(let a of this.seq)a.type===e.SAMPLER_2D_SHADOW||a.type===e.SAMPLER_CUBE_SHADOW||a.type===e.SAMPLER_2D_ARRAY_SHADOW?s.push(a):r.push(a);s.length>0&&(this.seq=s.concat(r))}setValue(e,t,n,s){let r=this.map[t];r!==void 0&&r.setValue(e,n,s)}setOptional(e,t,n){let s=t[n];s!==void 0&&this.setValue(e,n,s)}static upload(e,t,n,s){for(let r=0,a=t.length;r!==a;++r){let o=t[r],A=n[o.id];A.needsUpdate!==!1&&o.setValue(e,A.value,s)}}static seqWithValue(e,t){let n=[];for(let s=0,r=e.length;s!==r;++s){let a=e[s];a.id in t&&n.push(a)}return n}};function Al(i,e,t){let n=i.createShader(e);return i.shaderSource(n,t),i.compileShader(n),n}var Np=37297,kp=0;function Qp(i,e){let t=i.split(`
`),n=[],s=Math.max(e-6,0),r=Math.min(e+6,t.length);for(let a=s;a<r;a++){let o=a+1;n.push(`${o===e?">":" "} ${o}: ${t[a]}`)}return n.join(`
`)}var cl=new Re;function Op(i){Oe._getMatrix(cl,Oe.workingColorSpace,i);let e=`mat3( ${cl.elements.map(t=>t.toFixed(4))} )`;switch(Oe.getTransfer(i)){case cs:return[e,"LinearTransferOETF"];case Ke:return[e,"sRGBTransferOETF"];default:return Te("WebGLProgram: Unsupported color space: ",i),[e,"LinearTransferOETF"]}}function ll(i,e,t){let n=i.getShaderParameter(e,i.COMPILE_STATUS),r=(i.getShaderInfoLog(e)||"").trim();if(n&&r==="")return"";let a=/ERROR: 0:(\d+)/.exec(r);if(a){let o=parseInt(a[1]);return t.toUpperCase()+`

`+r+`

`+Qp(i.getShaderSource(e),o)}else return r}function Hp(i,e){let t=Op(e);return[`vec4 ${i}( vec4 value ) {`,`	return ${t[1]}( vec4( value.rgb * ${t[0]}, value.a ) );`,"}"].join(`
`)}var Gp={[Qo]:"Linear",[Oo]:"Reinhard",[Ho]:"Cineon",[Ls]:"ACESFilmic",[Wo]:"AgX",[Zo]:"Neutral",[Go]:"Custom"};function Wp(i,e){let t=Gp[e];return t===void 0?(Te("WebGLProgram: Unsupported toneMapping:",e),"vec3 "+i+"( vec3 color ) { return LinearToneMapping( color ); }"):"vec3 "+i+"( vec3 color ) { return "+t+"ToneMapping( color ); }"}var Ga=new U;function Zp(){Oe.getLuminanceCoefficients(Ga);let i=Ga.x.toFixed(4),e=Ga.y.toFixed(4),t=Ga.z.toFixed(4);return["float luminance( const in vec3 rgb ) {",`	const vec3 weights = vec3( ${i}, ${e}, ${t} );`,"	return dot( weights, rgb );","}"].join(`
`)}function jp(i){return[i.extensionClipCullDistance?"#extension GL_ANGLE_clip_cull_distance : require":"",i.extensionMultiDraw?"#extension GL_ANGLE_multi_draw : require":""].filter(js).join(`
`)}function Vp(i){let e=[];for(let t in i){let n=i[t];n!==!1&&e.push("#define "+t+" "+n)}return e.join(`
`)}function Jp(i,e){let t={},n=i.getProgramParameter(e,i.ACTIVE_ATTRIBUTES);for(let s=0;s<n;s++){let r=i.getActiveAttrib(e,s),a=r.name,o=1;r.type===i.FLOAT_MAT2&&(o=2),r.type===i.FLOAT_MAT3&&(o=3),r.type===i.FLOAT_MAT4&&(o=4),t[a]={type:r.type,location:i.getAttribLocation(e,a),locationSize:o}}return t}function js(i){return i!==""}function hl(i,e){let t=e.numSpotLightShadows+e.numSpotLightMaps-e.numSpotLightShadowsWithMaps;return i.replace(/NUM_DIR_LIGHTS/g,e.numDirLights).replace(/NUM_SPOT_LIGHTS/g,e.numSpotLights).replace(/NUM_SPOT_LIGHT_MAPS/g,e.numSpotLightMaps).replace(/NUM_SPOT_LIGHT_COORDS/g,t).replace(/NUM_RECT_AREA_LIGHTS/g,e.numRectAreaLights).replace(/NUM_POINT_LIGHTS/g,e.numPointLights).replace(/NUM_HEMI_LIGHTS/g,e.numHemiLights).replace(/NUM_DIR_LIGHT_SHADOWS/g,e.numDirLightShadows).replace(/NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS/g,e.numSpotLightShadowsWithMaps).replace(/NUM_SPOT_LIGHT_SHADOWS/g,e.numSpotLightShadows).replace(/NUM_POINT_LIGHT_SHADOWS/g,e.numPointLightShadows)}function ul(i,e){return i.replace(/NUM_CLIPPING_PLANES/g,e.numClippingPlanes).replace(/UNION_CLIPPING_PLANES/g,e.numClippingPlanes-e.numClipIntersection)}var Kp=/^[ \t]*#include +<([\w\d./]+)>/gm;function wA(i){return i.replace(Kp,Xp)}var Yp=new Map;function Xp(i,e){let t=ke[e];if(t===void 0){let n=Yp.get(e);if(n!==void 0)t=ke[n],Te('WebGLRenderer: Shader chunk "%s" has been deprecated. Use "%s" instead.',e,n);else throw new Error("THREE.WebGLProgram: Can not resolve #include <"+e+">")}return wA(t)}var qp=/#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g;function dl(i){return i.replace(qp,$p)}function $p(i,e,t,n){let s="";for(let r=parseInt(e);r<parseInt(t);r++)s+=n.replace(/\[\s*i\s*\]/g,"[ "+r+" ]").replace(/UNROLLED_LOOP_INDEX/g,r);return s}function fl(i){let e=`precision ${i.precision} float;
	precision ${i.precision} int;
	precision ${i.precision} sampler2D;
	precision ${i.precision} samplerCube;
	precision ${i.precision} sampler3D;
	precision ${i.precision} sampler2DArray;
	precision ${i.precision} sampler2DShadow;
	precision ${i.precision} samplerCubeShadow;
	precision ${i.precision} sampler2DArrayShadow;
	precision ${i.precision} isampler2D;
	precision ${i.precision} isampler3D;
	precision ${i.precision} isamplerCube;
	precision ${i.precision} isampler2DArray;
	precision ${i.precision} usampler2D;
	precision ${i.precision} usampler3D;
	precision ${i.precision} usamplerCube;
	precision ${i.precision} usampler2DArray;
	`;return i.precision==="highp"?e+=`
#define HIGH_PRECISION`:i.precision==="mediump"?e+=`
#define MEDIUM_PRECISION`:i.precision==="lowp"&&(e+=`
#define LOW_PRECISION`),e}var em={[Ds]:"SHADOWMAP_TYPE_PCF",[Wi]:"SHADOWMAP_TYPE_VSM"};function tm(i){return em[i.shadowMapType]||"SHADOWMAP_TYPE_BASIC"}var nm={[Yn]:"ENVMAP_TYPE_CUBE",[gi]:"ENVMAP_TYPE_CUBE",[Rs]:"ENVMAP_TYPE_CUBE_UV"};function im(i){return i.envMap===!1?"ENVMAP_TYPE_CUBE":nm[i.envMapMode]||"ENVMAP_TYPE_CUBE"}var sm={[gi]:"ENVMAP_MODE_REFRACTION"};function rm(i){return i.envMap===!1?"ENVMAP_MODE_REFLECTION":sm[i.envMapMode]||"ENVMAP_MODE_REFLECTION"}var am={[$r]:"ENVMAP_BLENDING_MULTIPLY",[Lc]:"ENVMAP_BLENDING_MIX",[Rc]:"ENVMAP_BLENDING_ADD"};function om(i){return i.envMap===!1?"ENVMAP_BLENDING_NONE":am[i.combine]||"ENVMAP_BLENDING_NONE"}function Am(i){let e=i.envMapCubeUVHeight;if(e===null)return null;let t=Math.log2(e)-2,n=1/e;return{texelWidth:1/(3*Math.max(Math.pow(2,t),112)),texelHeight:n,maxMip:t}}function cm(i,e,t,n){let s=i.getContext(),r=t.defines,a=t.vertexShader,o=t.fragmentShader,A=tm(t),c=im(t),h=rm(t),d=om(t),l=Am(t),f=jp(t),v=Vp(r),w=s.createProgram(),m,u,_=t.glslVersion?"#version "+t.glslVersion+`
`:"";t.isRawShaderMaterial?(m=["#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,v].filter(js).join(`
`),m.length>0&&(m+=`
`),u=["#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,v].filter(js).join(`
`),u.length>0&&(u+=`
`)):(m=[fl(t),"#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,v,t.extensionClipCullDistance?"#define USE_CLIP_DISTANCE":"",t.batching?"#define USE_BATCHING":"",t.batchingColor?"#define USE_BATCHING_COLOR":"",t.instancing?"#define USE_INSTANCING":"",t.instancingColor?"#define USE_INSTANCING_COLOR":"",t.instancingMorph?"#define USE_INSTANCING_MORPH":"",t.useFog&&t.fog?"#define USE_FOG":"",t.useFog&&t.fogExp2?"#define FOG_EXP2":"",t.map?"#define USE_MAP":"",t.envMap?"#define USE_ENVMAP":"",t.envMap?"#define "+h:"",t.lightMap?"#define USE_LIGHTMAP":"",t.aoMap?"#define USE_AOMAP":"",t.bumpMap?"#define USE_BUMPMAP":"",t.normalMap?"#define USE_NORMALMAP":"",t.normalMapObjectSpace?"#define USE_NORMALMAP_OBJECTSPACE":"",t.normalMapTangentSpace?"#define USE_NORMALMAP_TANGENTSPACE":"",t.displacementMap?"#define USE_DISPLACEMENTMAP":"",t.emissiveMap?"#define USE_EMISSIVEMAP":"",t.anisotropy?"#define USE_ANISOTROPY":"",t.anisotropyMap?"#define USE_ANISOTROPYMAP":"",t.clearcoatMap?"#define USE_CLEARCOATMAP":"",t.clearcoatRoughnessMap?"#define USE_CLEARCOAT_ROUGHNESSMAP":"",t.clearcoatNormalMap?"#define USE_CLEARCOAT_NORMALMAP":"",t.iridescenceMap?"#define USE_IRIDESCENCEMAP":"",t.iridescenceThicknessMap?"#define USE_IRIDESCENCE_THICKNESSMAP":"",t.specularMap?"#define USE_SPECULARMAP":"",t.specularColorMap?"#define USE_SPECULAR_COLORMAP":"",t.specularIntensityMap?"#define USE_SPECULAR_INTENSITYMAP":"",t.roughnessMap?"#define USE_ROUGHNESSMAP":"",t.metalnessMap?"#define USE_METALNESSMAP":"",t.alphaMap?"#define USE_ALPHAMAP":"",t.alphaHash?"#define USE_ALPHAHASH":"",t.transmission?"#define USE_TRANSMISSION":"",t.transmissionMap?"#define USE_TRANSMISSIONMAP":"",t.thicknessMap?"#define USE_THICKNESSMAP":"",t.sheenColorMap?"#define USE_SHEEN_COLORMAP":"",t.sheenRoughnessMap?"#define USE_SHEEN_ROUGHNESSMAP":"",t.mapUv?"#define MAP_UV "+t.mapUv:"",t.alphaMapUv?"#define ALPHAMAP_UV "+t.alphaMapUv:"",t.lightMapUv?"#define LIGHTMAP_UV "+t.lightMapUv:"",t.aoMapUv?"#define AOMAP_UV "+t.aoMapUv:"",t.emissiveMapUv?"#define EMISSIVEMAP_UV "+t.emissiveMapUv:"",t.bumpMapUv?"#define BUMPMAP_UV "+t.bumpMapUv:"",t.normalMapUv?"#define NORMALMAP_UV "+t.normalMapUv:"",t.displacementMapUv?"#define DISPLACEMENTMAP_UV "+t.displacementMapUv:"",t.metalnessMapUv?"#define METALNESSMAP_UV "+t.metalnessMapUv:"",t.roughnessMapUv?"#define ROUGHNESSMAP_UV "+t.roughnessMapUv:"",t.anisotropyMapUv?"#define ANISOTROPYMAP_UV "+t.anisotropyMapUv:"",t.clearcoatMapUv?"#define CLEARCOATMAP_UV "+t.clearcoatMapUv:"",t.clearcoatNormalMapUv?"#define CLEARCOAT_NORMALMAP_UV "+t.clearcoatNormalMapUv:"",t.clearcoatRoughnessMapUv?"#define CLEARCOAT_ROUGHNESSMAP_UV "+t.clearcoatRoughnessMapUv:"",t.iridescenceMapUv?"#define IRIDESCENCEMAP_UV "+t.iridescenceMapUv:"",t.iridescenceThicknessMapUv?"#define IRIDESCENCE_THICKNESSMAP_UV "+t.iridescenceThicknessMapUv:"",t.sheenColorMapUv?"#define SHEEN_COLORMAP_UV "+t.sheenColorMapUv:"",t.sheenRoughnessMapUv?"#define SHEEN_ROUGHNESSMAP_UV "+t.sheenRoughnessMapUv:"",t.specularMapUv?"#define SPECULARMAP_UV "+t.specularMapUv:"",t.specularColorMapUv?"#define SPECULAR_COLORMAP_UV "+t.specularColorMapUv:"",t.specularIntensityMapUv?"#define SPECULAR_INTENSITYMAP_UV "+t.specularIntensityMapUv:"",t.transmissionMapUv?"#define TRANSMISSIONMAP_UV "+t.transmissionMapUv:"",t.thicknessMapUv?"#define THICKNESSMAP_UV "+t.thicknessMapUv:"",t.vertexTangents&&t.flatShading===!1?"#define USE_TANGENT":"",t.vertexNormals?"#define HAS_NORMAL":"",t.vertexColors?"#define USE_COLOR":"",t.vertexAlphas?"#define USE_COLOR_ALPHA":"",t.vertexUv1s?"#define USE_UV1":"",t.vertexUv2s?"#define USE_UV2":"",t.vertexUv3s?"#define USE_UV3":"",t.pointsUvs?"#define USE_POINTS_UV":"",t.flatShading?"#define FLAT_SHADED":"",t.skinning?"#define USE_SKINNING":"",t.morphTargets?"#define USE_MORPHTARGETS":"",t.morphNormals&&t.flatShading===!1?"#define USE_MORPHNORMALS":"",t.morphColors?"#define USE_MORPHCOLORS":"",t.morphTargetsCount>0?"#define MORPHTARGETS_TEXTURE_STRIDE "+t.morphTextureStride:"",t.morphTargetsCount>0?"#define MORPHTARGETS_COUNT "+t.morphTargetsCount:"",t.doubleSided?"#define DOUBLE_SIDED":"",t.flipSided?"#define FLIP_SIDED":"",t.shadowMapEnabled?"#define USE_SHADOWMAP":"",t.shadowMapEnabled?"#define "+A:"",t.sizeAttenuation?"#define USE_SIZEATTENUATION":"",t.numLightProbes>0?"#define USE_LIGHT_PROBES":"",t.logarithmicDepthBuffer?"#define USE_LOGARITHMIC_DEPTH_BUFFER":"",t.reversedDepthBuffer?"#define USE_REVERSED_DEPTH_BUFFER":"","uniform mat4 modelMatrix;","uniform mat4 modelViewMatrix;","uniform mat4 projectionMatrix;","uniform mat4 viewMatrix;","uniform mat3 normalMatrix;","uniform vec3 cameraPosition;","uniform bool isOrthographic;","#ifdef USE_INSTANCING","	attribute mat4 instanceMatrix;","#endif","#ifdef USE_INSTANCING_COLOR","	attribute vec3 instanceColor;","#endif","#ifdef USE_INSTANCING_MORPH","	uniform sampler2D morphTexture;","#endif","attribute vec3 position;","attribute vec3 normal;","attribute vec2 uv;","#ifdef USE_UV1","	attribute vec2 uv1;","#endif","#ifdef USE_UV2","	attribute vec2 uv2;","#endif","#ifdef USE_UV3","	attribute vec2 uv3;","#endif","#ifdef USE_TANGENT","	attribute vec4 tangent;","#endif","#if defined( USE_COLOR_ALPHA )","	attribute vec4 color;","#elif defined( USE_COLOR )","	attribute vec3 color;","#endif","#ifdef USE_SKINNING","	attribute vec4 skinIndex;","	attribute vec4 skinWeight;","#endif",`
`].filter(js).join(`
`),u=[fl(t),"#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,v,t.useFog&&t.fog?"#define USE_FOG":"",t.useFog&&t.fogExp2?"#define FOG_EXP2":"",t.alphaToCoverage?"#define ALPHA_TO_COVERAGE":"",t.map?"#define USE_MAP":"",t.matcap?"#define USE_MATCAP":"",t.envMap?"#define USE_ENVMAP":"",t.envMap?"#define "+c:"",t.envMap?"#define "+h:"",t.envMap?"#define "+d:"",l?"#define CUBEUV_TEXEL_WIDTH "+l.texelWidth:"",l?"#define CUBEUV_TEXEL_HEIGHT "+l.texelHeight:"",l?"#define CUBEUV_MAX_MIP "+l.maxMip+".0":"",t.lightMap?"#define USE_LIGHTMAP":"",t.aoMap?"#define USE_AOMAP":"",t.bumpMap?"#define USE_BUMPMAP":"",t.normalMap?"#define USE_NORMALMAP":"",t.normalMapObjectSpace?"#define USE_NORMALMAP_OBJECTSPACE":"",t.normalMapTangentSpace?"#define USE_NORMALMAP_TANGENTSPACE":"",t.packedNormalMap?"#define USE_PACKED_NORMALMAP":"",t.emissiveMap?"#define USE_EMISSIVEMAP":"",t.anisotropy?"#define USE_ANISOTROPY":"",t.anisotropyMap?"#define USE_ANISOTROPYMAP":"",t.clearcoat?"#define USE_CLEARCOAT":"",t.clearcoatMap?"#define USE_CLEARCOATMAP":"",t.clearcoatRoughnessMap?"#define USE_CLEARCOAT_ROUGHNESSMAP":"",t.clearcoatNormalMap?"#define USE_CLEARCOAT_NORMALMAP":"",t.dispersion?"#define USE_DISPERSION":"",t.iridescence?"#define USE_IRIDESCENCE":"",t.iridescenceMap?"#define USE_IRIDESCENCEMAP":"",t.iridescenceThicknessMap?"#define USE_IRIDESCENCE_THICKNESSMAP":"",t.specularMap?"#define USE_SPECULARMAP":"",t.specularColorMap?"#define USE_SPECULAR_COLORMAP":"",t.specularIntensityMap?"#define USE_SPECULAR_INTENSITYMAP":"",t.roughnessMap?"#define USE_ROUGHNESSMAP":"",t.metalnessMap?"#define USE_METALNESSMAP":"",t.alphaMap?"#define USE_ALPHAMAP":"",t.alphaTest?"#define USE_ALPHATEST":"",t.alphaHash?"#define USE_ALPHAHASH":"",t.sheen?"#define USE_SHEEN":"",t.sheenColorMap?"#define USE_SHEEN_COLORMAP":"",t.sheenRoughnessMap?"#define USE_SHEEN_ROUGHNESSMAP":"",t.transmission?"#define USE_TRANSMISSION":"",t.transmissionMap?"#define USE_TRANSMISSIONMAP":"",t.thicknessMap?"#define USE_THICKNESSMAP":"",t.vertexTangents&&t.flatShading===!1?"#define USE_TANGENT":"",t.vertexColors||t.instancingColor?"#define USE_COLOR":"",t.vertexAlphas||t.batchingColor?"#define USE_COLOR_ALPHA":"",t.vertexUv1s?"#define USE_UV1":"",t.vertexUv2s?"#define USE_UV2":"",t.vertexUv3s?"#define USE_UV3":"",t.pointsUvs?"#define USE_POINTS_UV":"",t.gradientMap?"#define USE_GRADIENTMAP":"",t.flatShading?"#define FLAT_SHADED":"",t.doubleSided?"#define DOUBLE_SIDED":"",t.flipSided?"#define FLIP_SIDED":"",t.shadowMapEnabled?"#define USE_SHADOWMAP":"",t.shadowMapEnabled?"#define "+A:"",t.premultipliedAlpha?"#define PREMULTIPLIED_ALPHA":"",t.numLightProbes>0?"#define USE_LIGHT_PROBES":"",t.numLightProbeGrids>0?"#define USE_LIGHT_PROBES_GRID":"",t.decodeVideoTexture?"#define DECODE_VIDEO_TEXTURE":"",t.decodeVideoTextureEmissive?"#define DECODE_VIDEO_TEXTURE_EMISSIVE":"",t.logarithmicDepthBuffer?"#define USE_LOGARITHMIC_DEPTH_BUFFER":"",t.reversedDepthBuffer?"#define USE_REVERSED_DEPTH_BUFFER":"","uniform mat4 viewMatrix;","uniform vec3 cameraPosition;","uniform bool isOrthographic;",t.toneMapping!==Yt?"#define TONE_MAPPING":"",t.toneMapping!==Yt?ke.tonemapping_pars_fragment:"",t.toneMapping!==Yt?Wp("toneMapping",t.toneMapping):"",t.dithering?"#define DITHERING":"",t.opaque?"#define OPAQUE":"",ke.colorspace_pars_fragment,Hp("linearToOutputTexel",t.outputColorSpace),Zp(),t.useDepthPacking?"#define DEPTH_PACKING "+t.depthPacking:"",`
`].filter(js).join(`
`)),a=wA(a),a=hl(a,t),a=ul(a,t),o=wA(o),o=hl(o,t),o=ul(o,t),a=dl(a),o=dl(o),t.isRawShaderMaterial!==!0&&(_=`#version 300 es
`,m=[f,"#define attribute in","#define varying out","#define texture2D texture"].join(`
`)+`
`+m,u=["#define varying in",t.glslVersion===$o?"":"layout(location = 0) out highp vec4 pc_fragColor;",t.glslVersion===$o?"":"#define gl_FragColor pc_fragColor","#define gl_FragDepthEXT gl_FragDepth","#define texture2D texture","#define textureCube texture","#define texture2DProj textureProj","#define texture2DLodEXT textureLod","#define texture2DProjLodEXT textureProjLod","#define textureCubeLodEXT textureLod","#define texture2DGradEXT textureGrad","#define texture2DProjGradEXT textureProjGrad","#define textureCubeGradEXT textureGrad"].join(`
`)+`
`+u);let T=_+m+a,C=_+u+o,b=Al(s,s.VERTEX_SHADER,T),M=Al(s,s.FRAGMENT_SHADER,C);s.attachShader(w,b),s.attachShader(w,M),t.index0AttributeName!==void 0?s.bindAttribLocation(w,0,t.index0AttributeName):t.hasPositionAttribute===!0&&s.bindAttribLocation(w,0,"position"),s.linkProgram(w);function S(E){if(i.debug.checkShaderErrors){let F=s.getProgramInfoLog(w)||"",j=s.getShaderInfoLog(b)||"",J=s.getShaderInfoLog(M)||"",N=F.trim(),W=j.trim(),H=J.trim(),K=!0,$=!0;if(s.getProgramParameter(w,s.LINK_STATUS)===!1)if(K=!1,typeof i.debug.onShaderError=="function")i.debug.onShaderError(s,w,b,M);else{let oe=ll(s,b,"vertex"),le=ll(s,M,"fragment");Be("WebGLProgram: Shader Error "+s.getError()+" - VALIDATE_STATUS "+s.getProgramParameter(w,s.VALIDATE_STATUS)+`

Material Name: `+E.name+`
Material Type: `+E.type+`

Program Info Log: `+N+`
`+oe+`
`+le)}else N!==""?Te("WebGLProgram: Program Info Log:",N):(W===""||H==="")&&($=!1);$&&(E.diagnostics={runnable:K,programLog:N,vertexShader:{log:W,prefix:m},fragmentShader:{log:H,prefix:u}})}s.deleteShader(b),s.deleteShader(M),g=new Ji(s,w),y=Jp(s,w)}let g;this.getUniforms=function(){return g===void 0&&S(this),g};let y;this.getAttributes=function(){return y===void 0&&S(this),y};let B=t.rendererExtensionParallelShaderCompile===!1;return this.isReady=function(){return B===!1&&(B=s.getProgramParameter(w,Np)),B},this.destroy=function(){n.releaseStatesOfProgram(this),s.deleteProgram(w),this.program=void 0},this.type=t.shaderType,this.name=t.shaderName,this.id=kp++,this.cacheKey=e,this.usedTimes=1,this.program=w,this.vertexShader=b,this.fragmentShader=M,this}var lm=0,CA=class{constructor(){this.shaderCache=new Map,this.materialCache=new Map}update(e,t,n){let s=this._getShaderCacheForMaterial(e);return s.has(t)===!1&&(s.add(t),t.usedTimes++),s.has(n)===!1&&(s.add(n),n.usedTimes++),this}remove(e){let t=this.materialCache.get(e);for(let n of t)n.usedTimes--,n.usedTimes===0&&this.shaderCache.delete(n.code);return this.materialCache.delete(e),this}getVertexShaderStage(e){return this._getShaderStage(e.vertexShader)}getFragmentShaderStage(e){return this._getShaderStage(e.fragmentShader)}dispose(){this.shaderCache.clear(),this.materialCache.clear()}_getShaderCacheForMaterial(e){let t=this.materialCache,n=t.get(e);return n===void 0&&(n=new Set,t.set(e,n)),n}_getShaderStage(e){let t=this.shaderCache,n=t.get(e);return n===void 0&&(n=new xA(e),t.set(e,n)),n}},xA=class{constructor(e){this.id=lm++,this.code=e,this.usedTimes=0}};function hm(i){return i===$n||i===Qs||i===Os}function um(i,e,t,n,s,r){let a=new ds,o=new CA,A=new Set,c=[],h=new Map,d=n.logarithmicDepthBuffer,l=n.precision,f={MeshDepthMaterial:"depth",MeshDistanceMaterial:"distance",MeshNormalMaterial:"normal",MeshBasicMaterial:"basic",MeshLambertMaterial:"lambert",MeshPhongMaterial:"phong",MeshToonMaterial:"toon",MeshStandardMaterial:"physical",MeshPhysicalMaterial:"physical",MeshMatcapMaterial:"matcap",LineBasicMaterial:"basic",LineDashedMaterial:"dashed",PointsMaterial:"points",ShadowMaterial:"shadow",SpriteMaterial:"sprite"};function v(g){return A.add(g),g===0?"uv":`uv${g}`}function w(g,y,B,E,F,j){let J=E.fog,N=F.geometry,W=g.isMeshStandardMaterial||g.isMeshLambertMaterial||g.isMeshPhongMaterial?E.environment:null,H=g.isMeshStandardMaterial||g.isMeshLambertMaterial&&!g.envMap||g.isMeshPhongMaterial&&!g.envMap,K=e.get(g.envMap||W,H),$=K&&K.mapping===Rs?K.image.height:null,oe=f[g.type];g.precision!==null&&(l=n.getMaxPrecision(g.precision),l!==g.precision&&Te("WebGLProgram.getParameters:",g.precision,"not supported, using",l,"instead."));let le=N.morphAttributes.position||N.morphAttributes.normal||N.morphAttributes.color,me=le!==void 0?le.length:0,We=0;N.morphAttributes.position!==void 0&&(We=1),N.morphAttributes.normal!==void 0&&(We=2),N.morphAttributes.color!==void 0&&(We=3);let st,Ze,Y,ie;if(oe){let Pe=xn[oe];st=Pe.vertexShader,Ze=Pe.fragmentShader}else{st=g.vertexShader,Ze=g.fragmentShader;let Pe=o.getVertexShaderStage(g),ht=o.getFragmentShaderStage(g);o.update(g,Pe,ht),Y=Pe.id,ie=ht.id}let ee=i.getRenderTarget(),Ee=i.state.buffers.depth.getReversed(),Ie=F.isInstancedMesh===!0,_e=F.isBatchedMesh===!0,rt=!!g.map,se=!!g.matcap,De=!!K,ze=!!g.aoMap,Ne=!!g.lightMap,ct=!!g.bumpMap&&g.wireframe===!1,ft=!!g.normalMap,lt=!!g.displacementMap,wt=!!g.emissiveMap,at=!!g.metalnessMap,At=!!g.roughnessMap,D=g.anisotropy>0,St=g.clearcoat>0,Ve=g.dispersion>0,x=g.iridescence>0,p=g.sheen>0,R=g.transmission>0,Q=D&&!!g.anisotropyMap,G=St&&!!g.clearcoatMap,ne=St&&!!g.clearcoatNormalMap,re=St&&!!g.clearcoatRoughnessMap,Z=x&&!!g.iridescenceMap,V=x&&!!g.iridescenceThicknessMap,te=p&&!!g.sheenColorMap,xe=p&&!!g.sheenRoughnessMap,he=!!g.specularMap,Ae=!!g.specularColorMap,be=!!g.specularIntensityMap,Se=R&&!!g.transmissionMap,Ue=R&&!!g.thicknessMap,I=!!g.gradientMap,ae=!!g.alphaMap,X=g.alphaTest>0,ce=!!g.alphaHash,pe=!!g.extensions,q=Yt;g.toneMapped&&(ee===null||ee.isXRRenderTarget===!0)&&(q=i.toneMapping);let Ce={shaderID:oe,shaderType:g.type,shaderName:g.name,vertexShader:st,fragmentShader:Ze,defines:g.defines,customVertexShaderID:Y,customFragmentShaderID:ie,isRawShaderMaterial:g.isRawShaderMaterial===!0,glslVersion:g.glslVersion,precision:l,batching:_e,batchingColor:_e&&F._colorsTexture!==null,instancing:Ie,instancingColor:Ie&&F.instanceColor!==null,instancingMorph:Ie&&F.morphTexture!==null,outputColorSpace:ee===null?i.outputColorSpace:ee.isXRRenderTarget===!0?ee.texture.colorSpace:Oe.workingColorSpace,alphaToCoverage:!!g.alphaToCoverage,map:rt,matcap:se,envMap:De,envMapMode:De&&K.mapping,envMapCubeUVHeight:$,aoMap:ze,lightMap:Ne,bumpMap:ct,normalMap:ft,displacementMap:lt,emissiveMap:wt,normalMapObjectSpace:ft&&g.normalMapType===zc,normalMapTangentSpace:ft&&g.normalMapType===Hs,packedNormalMap:ft&&g.normalMapType===Hs&&hm(g.normalMap.format),metalnessMap:at,roughnessMap:At,anisotropy:D,anisotropyMap:Q,clearcoat:St,clearcoatMap:G,clearcoatNormalMap:ne,clearcoatRoughnessMap:re,dispersion:Ve,iridescence:x,iridescenceMap:Z,iridescenceThicknessMap:V,sheen:p,sheenColorMap:te,sheenRoughnessMap:xe,specularMap:he,specularColorMap:Ae,specularIntensityMap:be,transmission:R,transmissionMap:Se,thicknessMap:Ue,gradientMap:I,opaque:g.transparent===!1&&g.blending===hi&&g.alphaToCoverage===!1,alphaMap:ae,alphaTest:X,alphaHash:ce,combine:g.combine,mapUv:rt&&v(g.map.channel),aoMapUv:ze&&v(g.aoMap.channel),lightMapUv:Ne&&v(g.lightMap.channel),bumpMapUv:ct&&v(g.bumpMap.channel),normalMapUv:ft&&v(g.normalMap.channel),displacementMapUv:lt&&v(g.displacementMap.channel),emissiveMapUv:wt&&v(g.emissiveMap.channel),metalnessMapUv:at&&v(g.metalnessMap.channel),roughnessMapUv:At&&v(g.roughnessMap.channel),anisotropyMapUv:Q&&v(g.anisotropyMap.channel),clearcoatMapUv:G&&v(g.clearcoatMap.channel),clearcoatNormalMapUv:ne&&v(g.clearcoatNormalMap.channel),clearcoatRoughnessMapUv:re&&v(g.clearcoatRoughnessMap.channel),iridescenceMapUv:Z&&v(g.iridescenceMap.channel),iridescenceThicknessMapUv:V&&v(g.iridescenceThicknessMap.channel),sheenColorMapUv:te&&v(g.sheenColorMap.channel),sheenRoughnessMapUv:xe&&v(g.sheenRoughnessMap.channel),specularMapUv:he&&v(g.specularMap.channel),specularColorMapUv:Ae&&v(g.specularColorMap.channel),specularIntensityMapUv:be&&v(g.specularIntensityMap.channel),transmissionMapUv:Se&&v(g.transmissionMap.channel),thicknessMapUv:Ue&&v(g.thicknessMap.channel),alphaMapUv:ae&&v(g.alphaMap.channel),vertexTangents:!!N.attributes.tangent&&(ft||D),vertexNormals:!!N.attributes.normal,vertexColors:g.vertexColors,vertexAlphas:g.vertexColors===!0&&!!N.attributes.color&&N.attributes.color.itemSize===4,pointsUvs:F.isPoints===!0&&!!N.attributes.uv&&(rt||ae),fog:!!J,useFog:g.fog===!0,fogExp2:!!J&&J.isFogExp2,flatShading:g.wireframe===!1&&(g.flatShading===!0||N.attributes.normal===void 0&&ft===!1&&(g.isMeshLambertMaterial||g.isMeshPhongMaterial||g.isMeshStandardMaterial||g.isMeshPhysicalMaterial)),sizeAttenuation:g.sizeAttenuation===!0,logarithmicDepthBuffer:d,reversedDepthBuffer:Ee,skinning:F.isSkinnedMesh===!0,hasPositionAttribute:N.attributes.position!==void 0,morphTargets:N.morphAttributes.position!==void 0,morphNormals:N.morphAttributes.normal!==void 0,morphColors:N.morphAttributes.color!==void 0,morphTargetsCount:me,morphTextureStride:We,numDirLights:y.directional.length,numPointLights:y.point.length,numSpotLights:y.spot.length,numSpotLightMaps:y.spotLightMap.length,numRectAreaLights:y.rectArea.length,numHemiLights:y.hemi.length,numDirLightShadows:y.directionalShadowMap.length,numPointLightShadows:y.pointShadowMap.length,numSpotLightShadows:y.spotShadowMap.length,numSpotLightShadowsWithMaps:y.numSpotLightShadowsWithMaps,numLightProbes:y.numLightProbes,numLightProbeGrids:j.length,numClippingPlanes:r.numPlanes,numClipIntersection:r.numIntersection,dithering:g.dithering,shadowMapEnabled:i.shadowMap.enabled&&B.length>0,shadowMapType:i.shadowMap.type,toneMapping:q,decodeVideoTexture:rt&&g.map.isVideoTexture===!0&&Oe.getTransfer(g.map.colorSpace)===Ke,decodeVideoTextureEmissive:wt&&g.emissiveMap.isVideoTexture===!0&&Oe.getTransfer(g.emissiveMap.colorSpace)===Ke,premultipliedAlpha:g.premultipliedAlpha,doubleSided:g.side===Kt,flipSided:g.side===gt,useDepthPacking:g.depthPacking>=0,depthPacking:g.depthPacking||0,index0AttributeName:g.index0AttributeName,extensionClipCullDistance:pe&&g.extensions.clipCullDistance===!0&&t.has("WEBGL_clip_cull_distance"),extensionMultiDraw:(pe&&g.extensions.multiDraw===!0||_e)&&t.has("WEBGL_multi_draw"),rendererExtensionParallelShaderCompile:t.has("KHR_parallel_shader_compile"),customProgramCacheKey:g.customProgramCacheKey()};return Ce.vertexUv1s=A.has(1),Ce.vertexUv2s=A.has(2),Ce.vertexUv3s=A.has(3),A.clear(),Ce}function m(g){let y=[];if(g.shaderID?y.push(g.shaderID):(y.push(g.customVertexShaderID),y.push(g.customFragmentShaderID)),g.defines!==void 0)for(let B in g.defines)y.push(B),y.push(g.defines[B]);return g.isRawShaderMaterial===!1&&(u(y,g),_(y,g),y.push(i.outputColorSpace)),y.push(g.customProgramCacheKey),y.join()}function u(g,y){g.push(y.precision),g.push(y.outputColorSpace),g.push(y.envMapMode),g.push(y.envMapCubeUVHeight),g.push(y.mapUv),g.push(y.alphaMapUv),g.push(y.lightMapUv),g.push(y.aoMapUv),g.push(y.bumpMapUv),g.push(y.normalMapUv),g.push(y.displacementMapUv),g.push(y.emissiveMapUv),g.push(y.metalnessMapUv),g.push(y.roughnessMapUv),g.push(y.anisotropyMapUv),g.push(y.clearcoatMapUv),g.push(y.clearcoatNormalMapUv),g.push(y.clearcoatRoughnessMapUv),g.push(y.iridescenceMapUv),g.push(y.iridescenceThicknessMapUv),g.push(y.sheenColorMapUv),g.push(y.sheenRoughnessMapUv),g.push(y.specularMapUv),g.push(y.specularColorMapUv),g.push(y.specularIntensityMapUv),g.push(y.transmissionMapUv),g.push(y.thicknessMapUv),g.push(y.combine),g.push(y.fogExp2),g.push(y.sizeAttenuation),g.push(y.morphTargetsCount),g.push(y.morphAttributeCount),g.push(y.numDirLights),g.push(y.numPointLights),g.push(y.numSpotLights),g.push(y.numSpotLightMaps),g.push(y.numHemiLights),g.push(y.numRectAreaLights),g.push(y.numDirLightShadows),g.push(y.numPointLightShadows),g.push(y.numSpotLightShadows),g.push(y.numSpotLightShadowsWithMaps),g.push(y.numLightProbes),g.push(y.shadowMapType),g.push(y.toneMapping),g.push(y.numClippingPlanes),g.push(y.numClipIntersection),g.push(y.depthPacking)}function _(g,y){a.disableAll(),y.instancing&&a.enable(0),y.instancingColor&&a.enable(1),y.instancingMorph&&a.enable(2),y.matcap&&a.enable(3),y.envMap&&a.enable(4),y.normalMapObjectSpace&&a.enable(5),y.normalMapTangentSpace&&a.enable(6),y.clearcoat&&a.enable(7),y.iridescence&&a.enable(8),y.alphaTest&&a.enable(9),y.vertexColors&&a.enable(10),y.vertexAlphas&&a.enable(11),y.vertexUv1s&&a.enable(12),y.vertexUv2s&&a.enable(13),y.vertexUv3s&&a.enable(14),y.vertexTangents&&a.enable(15),y.anisotropy&&a.enable(16),y.alphaHash&&a.enable(17),y.batching&&a.enable(18),y.dispersion&&a.enable(19),y.batchingColor&&a.enable(20),y.gradientMap&&a.enable(21),y.packedNormalMap&&a.enable(22),y.vertexNormals&&a.enable(23),g.push(a.mask),a.disableAll(),y.fog&&a.enable(0),y.useFog&&a.enable(1),y.flatShading&&a.enable(2),y.logarithmicDepthBuffer&&a.enable(3),y.reversedDepthBuffer&&a.enable(4),y.skinning&&a.enable(5),y.morphTargets&&a.enable(6),y.morphNormals&&a.enable(7),y.morphColors&&a.enable(8),y.premultipliedAlpha&&a.enable(9),y.shadowMapEnabled&&a.enable(10),y.doubleSided&&a.enable(11),y.flipSided&&a.enable(12),y.useDepthPacking&&a.enable(13),y.dithering&&a.enable(14),y.transmission&&a.enable(15),y.sheen&&a.enable(16),y.opaque&&a.enable(17),y.pointsUvs&&a.enable(18),y.decodeVideoTexture&&a.enable(19),y.decodeVideoTextureEmissive&&a.enable(20),y.alphaToCoverage&&a.enable(21),y.numLightProbeGrids>0&&a.enable(22),y.hasPositionAttribute&&a.enable(23),g.push(a.mask)}function T(g){let y=f[g.type],B;if(y){let E=xn[y];B=Kc.clone(E.uniforms)}else B=g.uniforms;return B}function C(g,y){let B=h.get(y);return B!==void 0?++B.usedTimes:(B=new cm(i,y,g,s),c.push(B),h.set(y,B)),B}function b(g){if(--g.usedTimes===0){let y=c.indexOf(g);c[y]=c[c.length-1],c.pop(),h.delete(g.cacheKey),g.destroy()}}function M(g){o.remove(g)}function S(){o.dispose()}return{getParameters:w,getProgramCacheKey:m,getUniforms:T,acquireProgram:C,releaseProgram:b,releaseShaderCache:M,programs:c,dispose:S}}function dm(){let i=new WeakMap;function e(a){return i.has(a)}function t(a){let o=i.get(a);return o===void 0&&(o={},i.set(a,o)),o}function n(a){i.delete(a)}function s(a,o,A){i.get(a)[o]=A}function r(){i=new WeakMap}return{has:e,get:t,remove:n,update:s,dispose:r}}function fm(i,e){return i.groupOrder!==e.groupOrder?i.groupOrder-e.groupOrder:i.renderOrder!==e.renderOrder?i.renderOrder-e.renderOrder:i.material.id!==e.material.id?i.material.id-e.material.id:i.materialVariant!==e.materialVariant?i.materialVariant-e.materialVariant:i.z!==e.z?i.z-e.z:i.id-e.id}function pl(i,e){return i.groupOrder!==e.groupOrder?i.groupOrder-e.groupOrder:i.renderOrder!==e.renderOrder?i.renderOrder-e.renderOrder:i.z!==e.z?e.z-i.z:i.id-e.id}function ml(){let i=[],e=0,t=[],n=[],s=[];function r(){e=0,t.length=0,n.length=0,s.length=0}function a(l){let f=0;return l.isInstancedMesh&&(f+=2),l.isSkinnedMesh&&(f+=1),f}function o(l,f,v,w,m,u){let _=i[e];return _===void 0?(_={id:l.id,object:l,geometry:f,material:v,materialVariant:a(l),groupOrder:w,renderOrder:l.renderOrder,z:m,group:u},i[e]=_):(_.id=l.id,_.object=l,_.geometry=f,_.material=v,_.materialVariant=a(l),_.groupOrder=w,_.renderOrder=l.renderOrder,_.z=m,_.group=u),e++,_}function A(l,f,v,w,m,u){let _=o(l,f,v,w,m,u);v.transmission>0?n.push(_):v.transparent===!0?s.push(_):t.push(_)}function c(l,f,v,w,m,u){let _=o(l,f,v,w,m,u);v.transmission>0?n.unshift(_):v.transparent===!0?s.unshift(_):t.unshift(_)}function h(l,f,v){t.length>1&&t.sort(l||fm),n.length>1&&n.sort(f||pl),s.length>1&&s.sort(f||pl),v&&(t.reverse(),n.reverse(),s.reverse())}function d(){for(let l=e,f=i.length;l<f;l++){let v=i[l];if(v.id===null)break;v.id=null,v.object=null,v.geometry=null,v.material=null,v.group=null}}return{opaque:t,transmissive:n,transparent:s,init:r,push:A,unshift:c,finish:d,sort:h}}function pm(){let i=new WeakMap;function e(n,s){let r=i.get(n),a;return r===void 0?(a=new ml,i.set(n,[a])):s>=r.length?(a=new ml,r.push(a)):a=r[s],a}function t(){i=new WeakMap}return{get:e,dispose:t}}function mm(){let i={};return{get:function(e){if(i[e.id]!==void 0)return i[e.id];let t;switch(e.type){case"DirectionalLight":t={direction:new U,color:new Le};break;case"SpotLight":t={position:new U,direction:new U,color:new Le,distance:0,coneCos:0,penumbraCos:0,decay:0};break;case"PointLight":t={position:new U,color:new Le,distance:0,decay:0};break;case"HemisphereLight":t={direction:new U,skyColor:new Le,groundColor:new Le};break;case"RectAreaLight":t={color:new Le,position:new U,halfWidth:new U,halfHeight:new U};break}return i[e.id]=t,t}}}function gm(){let i={};return{get:function(e){if(i[e.id]!==void 0)return i[e.id];let t;switch(e.type){case"DirectionalLight":t={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new Ge};break;case"SpotLight":t={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new Ge};break;case"PointLight":t={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new Ge,shadowCameraNear:1,shadowCameraFar:1e3};break}return i[e.id]=t,t}}}var vm=0;function Pm(i,e){return(e.castShadow?2:0)-(i.castShadow?2:0)+(e.map?1:0)-(i.map?1:0)}function wm(i){let e=new mm,t=gm(),n={version:0,hash:{directionalLength:-1,pointLength:-1,spotLength:-1,rectAreaLength:-1,hemiLength:-1,numDirectionalShadows:-1,numPointShadows:-1,numSpotShadows:-1,numSpotMaps:-1,numLightProbes:-1},ambient:[0,0,0],probe:[],directional:[],directionalShadow:[],directionalShadowMap:[],directionalShadowMatrix:[],spot:[],spotLightMap:[],spotShadow:[],spotShadowMap:[],spotLightMatrix:[],rectArea:[],rectAreaLTC1:null,rectAreaLTC2:null,point:[],pointShadow:[],pointShadowMap:[],pointShadowMatrix:[],hemi:[],numSpotLightShadowsWithMaps:0,numLightProbes:0};for(let c=0;c<9;c++)n.probe.push(new U);let s=new U,r=new nt,a=new nt;function o(c){let h=0,d=0,l=0;for(let y=0;y<9;y++)n.probe[y].set(0,0,0);let f=0,v=0,w=0,m=0,u=0,_=0,T=0,C=0,b=0,M=0,S=0;c.sort(Pm);for(let y=0,B=c.length;y<B;y++){let E=c[y],F=E.color,j=E.intensity,J=E.distance,N=null;if(E.shadow&&E.shadow.map&&(E.shadow.map.texture.format===$n?N=E.shadow.map.texture:N=E.shadow.map.depthTexture||E.shadow.map.texture),E.isAmbientLight)h+=F.r*j,d+=F.g*j,l+=F.b*j;else if(E.isLightProbe){for(let W=0;W<9;W++)n.probe[W].addScaledVector(E.sh.coefficients[W],j);S++}else if(E.isDirectionalLight){let W=e.get(E);if(W.color.copy(E.color).multiplyScalar(E.intensity),E.castShadow){let H=E.shadow,K=t.get(E);K.shadowIntensity=H.intensity,K.shadowBias=H.bias,K.shadowNormalBias=H.normalBias,K.shadowRadius=H.radius,K.shadowMapSize=H.mapSize,n.directionalShadow[f]=K,n.directionalShadowMap[f]=N,n.directionalShadowMatrix[f]=E.shadow.matrix,_++}n.directional[f]=W,f++}else if(E.isSpotLight){let W=e.get(E);W.position.setFromMatrixPosition(E.matrixWorld),W.color.copy(F).multiplyScalar(j),W.distance=J,W.coneCos=Math.cos(E.angle),W.penumbraCos=Math.cos(E.angle*(1-E.penumbra)),W.decay=E.decay,n.spot[w]=W;let H=E.shadow;if(E.map&&(n.spotLightMap[b]=E.map,b++,H.updateMatrices(E),E.castShadow&&M++),n.spotLightMatrix[w]=H.matrix,E.castShadow){let K=t.get(E);K.shadowIntensity=H.intensity,K.shadowBias=H.bias,K.shadowNormalBias=H.normalBias,K.shadowRadius=H.radius,K.shadowMapSize=H.mapSize,n.spotShadow[w]=K,n.spotShadowMap[w]=N,C++}w++}else if(E.isRectAreaLight){let W=e.get(E);W.color.copy(F).multiplyScalar(j),W.halfWidth.set(E.width*.5,0,0),W.halfHeight.set(0,E.height*.5,0),n.rectArea[m]=W,m++}else if(E.isPointLight){let W=e.get(E);if(W.color.copy(E.color).multiplyScalar(E.intensity),W.distance=E.distance,W.decay=E.decay,E.castShadow){let H=E.shadow,K=t.get(E);K.shadowIntensity=H.intensity,K.shadowBias=H.bias,K.shadowNormalBias=H.normalBias,K.shadowRadius=H.radius,K.shadowMapSize=H.mapSize,K.shadowCameraNear=H.camera.near,K.shadowCameraFar=H.camera.far,n.pointShadow[v]=K,n.pointShadowMap[v]=N,n.pointShadowMatrix[v]=E.shadow.matrix,T++}n.point[v]=W,v++}else if(E.isHemisphereLight){let W=e.get(E);W.skyColor.copy(E.color).multiplyScalar(j),W.groundColor.copy(E.groundColor).multiplyScalar(j),n.hemi[u]=W,u++}}m>0&&(i.has("OES_texture_float_linear")===!0?(n.rectAreaLTC1=ue.LTC_FLOAT_1,n.rectAreaLTC2=ue.LTC_FLOAT_2):(n.rectAreaLTC1=ue.LTC_HALF_1,n.rectAreaLTC2=ue.LTC_HALF_2)),n.ambient[0]=h,n.ambient[1]=d,n.ambient[2]=l;let g=n.hash;(g.directionalLength!==f||g.pointLength!==v||g.spotLength!==w||g.rectAreaLength!==m||g.hemiLength!==u||g.numDirectionalShadows!==_||g.numPointShadows!==T||g.numSpotShadows!==C||g.numSpotMaps!==b||g.numLightProbes!==S)&&(n.directional.length=f,n.spot.length=w,n.rectArea.length=m,n.point.length=v,n.hemi.length=u,n.directionalShadow.length=_,n.directionalShadowMap.length=_,n.pointShadow.length=T,n.pointShadowMap.length=T,n.spotShadow.length=C,n.spotShadowMap.length=C,n.directionalShadowMatrix.length=_,n.pointShadowMatrix.length=T,n.spotLightMatrix.length=C+b-M,n.spotLightMap.length=b,n.numSpotLightShadowsWithMaps=M,n.numLightProbes=S,g.directionalLength=f,g.pointLength=v,g.spotLength=w,g.rectAreaLength=m,g.hemiLength=u,g.numDirectionalShadows=_,g.numPointShadows=T,g.numSpotShadows=C,g.numSpotMaps=b,g.numLightProbes=S,n.version=vm++)}function A(c,h){let d=0,l=0,f=0,v=0,w=0,m=h.matrixWorldInverse;for(let u=0,_=c.length;u<_;u++){let T=c[u];if(T.isDirectionalLight){let C=n.directional[d];C.direction.setFromMatrixPosition(T.matrixWorld),s.setFromMatrixPosition(T.target.matrixWorld),C.direction.sub(s),C.direction.transformDirection(m),d++}else if(T.isSpotLight){let C=n.spot[f];C.position.setFromMatrixPosition(T.matrixWorld),C.position.applyMatrix4(m),C.direction.setFromMatrixPosition(T.matrixWorld),s.setFromMatrixPosition(T.target.matrixWorld),C.direction.sub(s),C.direction.transformDirection(m),f++}else if(T.isRectAreaLight){let C=n.rectArea[v];C.position.setFromMatrixPosition(T.matrixWorld),C.position.applyMatrix4(m),a.identity(),r.copy(T.matrixWorld),r.premultiply(m),a.extractRotation(r),C.halfWidth.set(T.width*.5,0,0),C.halfHeight.set(0,T.height*.5,0),C.halfWidth.applyMatrix4(a),C.halfHeight.applyMatrix4(a),v++}else if(T.isPointLight){let C=n.point[l];C.position.setFromMatrixPosition(T.matrixWorld),C.position.applyMatrix4(m),l++}else if(T.isHemisphereLight){let C=n.hemi[w];C.direction.setFromMatrixPosition(T.matrixWorld),C.direction.transformDirection(m),w++}}}return{setup:o,setupView:A,state:n}}function gl(i){let e=new wm(i),t=[],n=[],s=[];function r(l){d.camera=l,t.length=0,n.length=0,s.length=0}function a(l){t.push(l)}function o(l){n.push(l)}function A(l){s.push(l)}function c(){e.setup(t)}function h(l){e.setupView(t,l)}let d={lightsArray:t,shadowsArray:n,lightProbeGridArray:s,camera:null,lights:e,transmissionRenderTarget:{},textureUnits:0};return{init:r,state:d,setupLights:c,setupLightsView:h,pushLight:a,pushShadow:o,pushLightProbeGrid:A}}function Cm(i){let e=new WeakMap;function t(s,r=0){let a=e.get(s),o;return a===void 0?(o=new gl(i),e.set(s,[o])):r>=a.length?(o=new gl(i),a.push(o)):o=a[r],o}function n(){e=new WeakMap}return{get:t,dispose:n}}var xm=`void main() {
	gl_Position = vec4( position, 1.0 );
}`,Mm=`uniform sampler2D shadow_pass;
uniform vec2 resolution;
uniform float radius;
void main() {
	const float samples = float( VSM_SAMPLES );
	float mean = 0.0;
	float squared_mean = 0.0;
	float uvStride = samples <= 1.0 ? 0.0 : 2.0 / ( samples - 1.0 );
	float uvStart = samples <= 1.0 ? 0.0 : - 1.0;
	for ( float i = 0.0; i < samples; i ++ ) {
		float uvOffset = uvStart + i * uvStride;
		#ifdef HORIZONTAL_PASS
			vec2 distribution = texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( uvOffset, 0.0 ) * radius ) / resolution ).rg;
			mean += distribution.x;
			squared_mean += distribution.y * distribution.y + distribution.x * distribution.x;
		#else
			float depth = texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( 0.0, uvOffset ) * radius ) / resolution ).r;
			mean += depth;
			squared_mean += depth * depth;
		#endif
	}
	mean = mean / samples;
	squared_mean = squared_mean / samples;
	float std_dev = sqrt( max( 0.0, squared_mean - mean * mean ) );
	gl_FragColor = vec4( mean, std_dev, 0.0, 1.0 );
}`,ym=[new U(1,0,0),new U(-1,0,0),new U(0,1,0),new U(0,-1,0),new U(0,0,1),new U(0,0,-1)],bm=[new U(0,-1,0),new U(0,-1,0),new U(0,0,1),new U(0,0,-1),new U(0,-1,0),new U(0,-1,0)],vl=new nt,Zs=new U,pA=new U;function _m(i,e,t){let n=new Gi,s=new Ge,r=new Ge,a=new ot,o=new Nr,A=new kr,c={},h=t.maxTextureSize,d={[Qt]:gt,[gt]:Qt,[Kt]:Kt},l=new Ct({defines:{VSM_SAMPLES:8},uniforms:{shadow_pass:{value:null},resolution:{value:new Ge},radius:{value:4}},vertexShader:xm,fragmentShader:Mm}),f=l.clone();f.defines.HORIZONTAL_PASS=1;let v=new Vt;v.setAttribute("position",new Tt(new Float32Array([-1,-1,.5,3,-1,.5,-1,3,.5]),3));let w=new Je(v,l),m=this;this.enabled=!1,this.autoUpdate=!0,this.needsUpdate=!1,this.type=Ds;let u=this.type;this.render=function(M,S,g){if(m.enabled===!1||m.autoUpdate===!1&&m.needsUpdate===!1||M.length===0)return;this.type===fc&&(Te("WebGLShadowMap: PCFSoftShadowMap has been deprecated. Using PCFShadowMap instead."),this.type=Ds);let y=i.getRenderTarget(),B=i.getActiveCubeFace(),E=i.getActiveMipmapLevel(),F=i.state;F.setBlending(wn),F.buffers.depth.getReversed()===!0?F.buffers.color.setClear(0,0,0,0):F.buffers.color.setClear(1,1,1,1),F.buffers.depth.setTest(!0),F.setScissorTest(!1);let j=u!==this.type;j&&S.traverse(function(J){J.material&&(Array.isArray(J.material)?J.material.forEach(N=>N.needsUpdate=!0):J.material.needsUpdate=!0)});for(let J=0,N=M.length;J<N;J++){let W=M[J],H=W.shadow;if(H===void 0){Te("WebGLShadowMap:",W,"has no shadow.");continue}if(H.autoUpdate===!1&&H.needsUpdate===!1)continue;s.copy(H.mapSize);let K=H.getFrameExtents();s.multiply(K),r.copy(H.mapSize),(s.x>h||s.y>h)&&(s.x>h&&(r.x=Math.floor(h/K.x),s.x=r.x*K.x,H.mapSize.x=r.x),s.y>h&&(r.y=Math.floor(h/K.y),s.y=r.y*K.y,H.mapSize.y=r.y));let $=i.state.buffers.depth.getReversed();if(H.camera._reversedDepth=$,H.map===null||j===!0){if(H.map!==null&&(H.map.depthTexture!==null&&(H.map.depthTexture.dispose(),H.map.depthTexture=null),H.map.dispose()),this.type===Wi){if(W.isPointLight){Te("WebGLShadowMap: VSM shadow maps are not supported for PointLights. Use PCF or BasicShadowMap instead.");continue}H.map=new Ut(s.x,s.y,{format:$n,type:nn,minFilter:dt,magFilter:dt,generateMipmaps:!1}),H.map.texture.name=W.name+".shadowMap",H.map.depthTexture=new In(s.x,s.y,tn),H.map.depthTexture.name=W.name+".shadowMapDepth",H.map.depthTexture.format=mn,H.map.depthTexture.compareFunction=null,H.map.depthTexture.minFilter=bt,H.map.depthTexture.magFilter=bt}else W.isPointLight?(H.map=new Wa(s.x),H.map.depthTexture=new Fr(s.x,ln)):(H.map=new Ut(s.x,s.y),H.map.depthTexture=new In(s.x,s.y,ln)),H.map.depthTexture.name=W.name+".shadowMap",H.map.depthTexture.format=mn,this.type===Ds?(H.map.depthTexture.compareFunction=$?Oa:Qa,H.map.depthTexture.minFilter=dt,H.map.depthTexture.magFilter=dt):(H.map.depthTexture.compareFunction=null,H.map.depthTexture.minFilter=bt,H.map.depthTexture.magFilter=bt);H.camera.updateProjectionMatrix()}let oe=H.map.isWebGLCubeRenderTarget?6:1;for(let le=0;le<oe;le++){if(H.map.isWebGLCubeRenderTarget)i.setRenderTarget(H.map,le),i.clear();else{le===0&&(i.setRenderTarget(H.map),i.clear());let me=H.getViewport(le);a.set(r.x*me.x,r.y*me.y,r.x*me.z,r.y*me.w),F.viewport(a)}if(W.isPointLight){let me=H.camera,We=H.matrix,st=W.distance||me.far;st!==me.far&&(me.far=st,me.updateProjectionMatrix()),Zs.setFromMatrixPosition(W.matrixWorld),me.position.copy(Zs),pA.copy(me.position),pA.add(ym[le]),me.up.copy(bm[le]),me.lookAt(pA),me.updateMatrixWorld(),We.makeTranslation(-Zs.x,-Zs.y,-Zs.z),vl.multiplyMatrices(me.projectionMatrix,me.matrixWorldInverse),H._frustum.setFromProjectionMatrix(vl,me.coordinateSystem,me.reversedDepth)}else H.updateMatrices(W);n=H.getFrustum(),C(S,g,H.camera,W,this.type)}H.isPointLightShadow!==!0&&this.type===Wi&&_(H,g),H.needsUpdate=!1}u=this.type,m.needsUpdate=!1,i.setRenderTarget(y,B,E)};function _(M,S){let g=e.update(w);l.defines.VSM_SAMPLES!==M.blurSamples&&(l.defines.VSM_SAMPLES=M.blurSamples,f.defines.VSM_SAMPLES=M.blurSamples,l.needsUpdate=!0,f.needsUpdate=!0),M.mapPass===null&&(M.mapPass=new Ut(s.x,s.y,{format:$n,type:nn})),l.uniforms.shadow_pass.value=M.map.depthTexture,l.uniforms.resolution.value=M.mapSize,l.uniforms.radius.value=M.radius,i.setRenderTarget(M.mapPass),i.clear(),i.renderBufferDirect(S,null,g,l,w,null),f.uniforms.shadow_pass.value=M.mapPass.texture,f.uniforms.resolution.value=M.mapSize,f.uniforms.radius.value=M.radius,i.setRenderTarget(M.map),i.clear(),i.renderBufferDirect(S,null,g,f,w,null)}function T(M,S,g,y){let B=null,E=g.isPointLight===!0?M.customDistanceMaterial:M.customDepthMaterial;if(E!==void 0)B=E;else if(B=g.isPointLight===!0?A:o,i.localClippingEnabled&&S.clipShadows===!0&&Array.isArray(S.clippingPlanes)&&S.clippingPlanes.length!==0||S.displacementMap&&S.displacementScale!==0||S.alphaMap&&S.alphaTest>0||S.map&&S.alphaTest>0||S.alphaToCoverage===!0){let F=B.uuid,j=S.uuid,J=c[F];J===void 0&&(J={},c[F]=J);let N=J[j];N===void 0&&(N=B.clone(),J[j]=N,S.addEventListener("dispose",b)),B=N}if(B.visible=S.visible,B.wireframe=S.wireframe,y===Wi?B.side=S.shadowSide!==null?S.shadowSide:S.side:B.side=S.shadowSide!==null?S.shadowSide:d[S.side],B.alphaMap=S.alphaMap,B.alphaTest=S.alphaToCoverage===!0?.5:S.alphaTest,B.map=S.map,B.clipShadows=S.clipShadows,B.clippingPlanes=S.clippingPlanes,B.clipIntersection=S.clipIntersection,B.displacementMap=S.displacementMap,B.displacementScale=S.displacementScale,B.displacementBias=S.displacementBias,B.wireframeLinewidth=S.wireframeLinewidth,B.linewidth=S.linewidth,g.isPointLight===!0&&B.isMeshDistanceMaterial===!0){let F=i.properties.get(B);F.light=g}return B}function C(M,S,g,y,B){if(M.visible===!1)return;if(M.layers.test(S.layers)&&(M.isMesh||M.isLine||M.isPoints)&&(M.castShadow||M.receiveShadow&&B===Wi)&&(!M.frustumCulled||n.intersectsObject(M))){M.modelViewMatrix.multiplyMatrices(g.matrixWorldInverse,M.matrixWorld);let j=e.update(M),J=M.material;if(Array.isArray(J)){let N=j.groups;for(let W=0,H=N.length;W<H;W++){let K=N[W],$=J[K.materialIndex];if($&&$.visible){let oe=T(M,$,y,B);M.onBeforeShadow(i,M,S,g,j,oe,K),i.renderBufferDirect(g,null,j,oe,M,K),M.onAfterShadow(i,M,S,g,j,oe,K)}}}else if(J.visible){let N=T(M,J,y,B);M.onBeforeShadow(i,M,S,g,j,N,null),i.renderBufferDirect(g,null,j,N,M,null),M.onAfterShadow(i,M,S,g,j,N,null)}}let F=M.children;for(let j=0,J=F.length;j<J;j++)C(F[j],S,g,y,B)}function b(M){M.target.removeEventListener("dispose",b);for(let g in c){let y=c[g],B=M.target.uuid;B in y&&(y[B].dispose(),delete y[B])}}}function Tm(i,e){function t(){let I=!1,ae=new ot,X=null,ce=new ot(0,0,0,0);return{setMask:function(pe){X!==pe&&!I&&(i.colorMask(pe,pe,pe,pe),X=pe)},setLocked:function(pe){I=pe},setClear:function(pe,q,Ce,Pe,ht){ht===!0&&(pe*=Pe,q*=Pe,Ce*=Pe),ae.set(pe,q,Ce,Pe),ce.equals(ae)===!1&&(i.clearColor(pe,q,Ce,Pe),ce.copy(ae))},reset:function(){I=!1,X=null,ce.set(-1,0,0,0)}}}function n(){let I=!1,ae=!1,X=null,ce=null,pe=null;return{setReversed:function(q){if(ae!==q){let Ce=e.get("EXT_clip_control");q?Ce.clipControlEXT(Ce.LOWER_LEFT_EXT,Ce.ZERO_TO_ONE_EXT):Ce.clipControlEXT(Ce.LOWER_LEFT_EXT,Ce.NEGATIVE_ONE_TO_ONE_EXT),ae=q;let Pe=pe;pe=null,this.setClear(Pe)}},getReversed:function(){return ae},setTest:function(q){q?ee(i.DEPTH_TEST):Ee(i.DEPTH_TEST)},setMask:function(q){X!==q&&!I&&(i.depthMask(q),X=q)},setFunc:function(q){if(ae&&(q=Vc[q]),ce!==q){switch(q){case xr:i.depthFunc(i.NEVER);break;case Mr:i.depthFunc(i.ALWAYS);break;case yr:i.depthFunc(i.LESS);break;case ui:i.depthFunc(i.LEQUAL);break;case br:i.depthFunc(i.EQUAL);break;case _r:i.depthFunc(i.GEQUAL);break;case Tr:i.depthFunc(i.GREATER);break;case Sr:i.depthFunc(i.NOTEQUAL);break;default:i.depthFunc(i.LEQUAL)}ce=q}},setLocked:function(q){I=q},setClear:function(q){pe!==q&&(pe=q,ae&&(q=1-q),i.clearDepth(q))},reset:function(){I=!1,X=null,ce=null,pe=null,ae=!1}}}function s(){let I=!1,ae=null,X=null,ce=null,pe=null,q=null,Ce=null,Pe=null,ht=null;return{setTest:function(et){I||(et?ee(i.STENCIL_TEST):Ee(i.STENCIL_TEST))},setMask:function(et){ae!==et&&!I&&(i.stencilMask(et),ae=et)},setFunc:function(et,hn,un){(X!==et||ce!==hn||pe!==un)&&(i.stencilFunc(et,hn,un),X=et,ce=hn,pe=un)},setOp:function(et,hn,un){(q!==et||Ce!==hn||Pe!==un)&&(i.stencilOp(et,hn,un),q=et,Ce=hn,Pe=un)},setLocked:function(et){I=et},setClear:function(et){ht!==et&&(i.clearStencil(et),ht=et)},reset:function(){I=!1,ae=null,X=null,ce=null,pe=null,q=null,Ce=null,Pe=null,ht=null}}}let r=new t,a=new n,o=new s,A=new WeakMap,c=new WeakMap,h={},d={},l={},f=new WeakMap,v=[],w=null,m=!1,u=null,_=null,T=null,C=null,b=null,M=null,S=null,g=new Le(0,0,0),y=0,B=!1,E=null,F=null,j=null,J=null,N=null,W=i.getParameter(i.MAX_COMBINED_TEXTURE_IMAGE_UNITS),H=!1,K=0,$=i.getParameter(i.VERSION);$.indexOf("WebGL")!==-1?(K=parseFloat(/^WebGL (\d)/.exec($)[1]),H=K>=1):$.indexOf("OpenGL ES")!==-1&&(K=parseFloat(/^OpenGL ES (\d)/.exec($)[1]),H=K>=2);let oe=null,le={},me=i.getParameter(i.SCISSOR_BOX),We=i.getParameter(i.VIEWPORT),st=new ot().fromArray(me),Ze=new ot().fromArray(We);function Y(I,ae,X,ce){let pe=new Uint8Array(4),q=i.createTexture();i.bindTexture(I,q),i.texParameteri(I,i.TEXTURE_MIN_FILTER,i.NEAREST),i.texParameteri(I,i.TEXTURE_MAG_FILTER,i.NEAREST);for(let Ce=0;Ce<X;Ce++)I===i.TEXTURE_3D||I===i.TEXTURE_2D_ARRAY?i.texImage3D(ae,0,i.RGBA,1,1,ce,0,i.RGBA,i.UNSIGNED_BYTE,pe):i.texImage2D(ae+Ce,0,i.RGBA,1,1,0,i.RGBA,i.UNSIGNED_BYTE,pe);return q}let ie={};ie[i.TEXTURE_2D]=Y(i.TEXTURE_2D,i.TEXTURE_2D,1),ie[i.TEXTURE_CUBE_MAP]=Y(i.TEXTURE_CUBE_MAP,i.TEXTURE_CUBE_MAP_POSITIVE_X,6),ie[i.TEXTURE_2D_ARRAY]=Y(i.TEXTURE_2D_ARRAY,i.TEXTURE_2D_ARRAY,1,1),ie[i.TEXTURE_3D]=Y(i.TEXTURE_3D,i.TEXTURE_3D,1,1),r.setClear(0,0,0,1),a.setClear(1),o.setClear(0),ee(i.DEPTH_TEST),a.setFunc(ui),ct(!1),ft(Fo),ee(i.CULL_FACE),ze(wn);function ee(I){h[I]!==!0&&(i.enable(I),h[I]=!0)}function Ee(I){h[I]!==!1&&(i.disable(I),h[I]=!1)}function Ie(I,ae){return l[I]!==ae?(i.bindFramebuffer(I,ae),l[I]=ae,I===i.DRAW_FRAMEBUFFER&&(l[i.FRAMEBUFFER]=ae),I===i.FRAMEBUFFER&&(l[i.DRAW_FRAMEBUFFER]=ae),!0):!1}function _e(I,ae){let X=v,ce=!1;if(I){X=f.get(ae),X===void 0&&(X=[],f.set(ae,X));let pe=I.textures;if(X.length!==pe.length||X[0]!==i.COLOR_ATTACHMENT0){for(let q=0,Ce=pe.length;q<Ce;q++)X[q]=i.COLOR_ATTACHMENT0+q;X.length=pe.length,ce=!0}}else X[0]!==i.BACK&&(X[0]=i.BACK,ce=!0);ce&&i.drawBuffers(X)}function rt(I){return w!==I?(i.useProgram(I),w=I,!0):!1}let se={[Wn]:i.FUNC_ADD,[mc]:i.FUNC_SUBTRACT,[gc]:i.FUNC_REVERSE_SUBTRACT};se[vc]=i.MIN,se[Pc]=i.MAX;let De={[wc]:i.ZERO,[Cc]:i.ONE,[xc]:i.SRC_COLOR,[wr]:i.SRC_ALPHA,[Sc]:i.SRC_ALPHA_SATURATE,[_c]:i.DST_COLOR,[yc]:i.DST_ALPHA,[Mc]:i.ONE_MINUS_SRC_COLOR,[Cr]:i.ONE_MINUS_SRC_ALPHA,[Tc]:i.ONE_MINUS_DST_COLOR,[bc]:i.ONE_MINUS_DST_ALPHA,[Ec]:i.CONSTANT_COLOR,[Bc]:i.ONE_MINUS_CONSTANT_COLOR,[Ic]:i.CONSTANT_ALPHA,[Dc]:i.ONE_MINUS_CONSTANT_ALPHA};function ze(I,ae,X,ce,pe,q,Ce,Pe,ht,et){if(I===wn){m===!0&&(Ee(i.BLEND),m=!1);return}if(m===!1&&(ee(i.BLEND),m=!0),I!==pc){if(I!==u||et!==B){if((_!==Wn||b!==Wn)&&(i.blendEquation(i.FUNC_ADD),_=Wn,b=Wn),et)switch(I){case hi:i.blendFuncSeparate(i.ONE,i.ONE_MINUS_SRC_ALPHA,i.ONE,i.ONE_MINUS_SRC_ALPHA);break;case zo:i.blendFunc(i.ONE,i.ONE);break;case No:i.blendFuncSeparate(i.ZERO,i.ONE_MINUS_SRC_COLOR,i.ZERO,i.ONE);break;case ko:i.blendFuncSeparate(i.DST_COLOR,i.ONE_MINUS_SRC_ALPHA,i.ZERO,i.ONE);break;default:Be("WebGLState: Invalid blending: ",I);break}else switch(I){case hi:i.blendFuncSeparate(i.SRC_ALPHA,i.ONE_MINUS_SRC_ALPHA,i.ONE,i.ONE_MINUS_SRC_ALPHA);break;case zo:i.blendFuncSeparate(i.SRC_ALPHA,i.ONE,i.ONE,i.ONE);break;case No:Be("WebGLState: SubtractiveBlending requires material.premultipliedAlpha = true");break;case ko:Be("WebGLState: MultiplyBlending requires material.premultipliedAlpha = true");break;default:Be("WebGLState: Invalid blending: ",I);break}T=null,C=null,M=null,S=null,g.set(0,0,0),y=0,u=I,B=et}return}pe=pe||ae,q=q||X,Ce=Ce||ce,(ae!==_||pe!==b)&&(i.blendEquationSeparate(se[ae],se[pe]),_=ae,b=pe),(X!==T||ce!==C||q!==M||Ce!==S)&&(i.blendFuncSeparate(De[X],De[ce],De[q],De[Ce]),T=X,C=ce,M=q,S=Ce),(Pe.equals(g)===!1||ht!==y)&&(i.blendColor(Pe.r,Pe.g,Pe.b,ht),g.copy(Pe),y=ht),u=I,B=!1}function Ne(I,ae){I.side===Kt?Ee(i.CULL_FACE):ee(i.CULL_FACE);let X=I.side===gt;ae&&(X=!X),ct(X),I.blending===hi&&I.transparent===!1?ze(wn):ze(I.blending,I.blendEquation,I.blendSrc,I.blendDst,I.blendEquationAlpha,I.blendSrcAlpha,I.blendDstAlpha,I.blendColor,I.blendAlpha,I.premultipliedAlpha),a.setFunc(I.depthFunc),a.setTest(I.depthTest),a.setMask(I.depthWrite),r.setMask(I.colorWrite);let ce=I.stencilWrite;o.setTest(ce),ce&&(o.setMask(I.stencilWriteMask),o.setFunc(I.stencilFunc,I.stencilRef,I.stencilFuncMask),o.setOp(I.stencilFail,I.stencilZFail,I.stencilZPass)),wt(I.polygonOffset,I.polygonOffsetFactor,I.polygonOffsetUnits),I.alphaToCoverage===!0?ee(i.SAMPLE_ALPHA_TO_COVERAGE):Ee(i.SAMPLE_ALPHA_TO_COVERAGE)}function ct(I){E!==I&&(I?i.frontFace(i.CW):i.frontFace(i.CCW),E=I)}function ft(I){I!==uc?(ee(i.CULL_FACE),I!==F&&(I===Fo?i.cullFace(i.BACK):I===dc?i.cullFace(i.FRONT):i.cullFace(i.FRONT_AND_BACK))):Ee(i.CULL_FACE),F=I}function lt(I){I!==j&&(H&&i.lineWidth(I),j=I)}function wt(I,ae,X){I?(ee(i.POLYGON_OFFSET_FILL),(J!==ae||N!==X)&&(J=ae,N=X,a.getReversed()&&(ae=-ae),i.polygonOffset(ae,X))):Ee(i.POLYGON_OFFSET_FILL)}function at(I){I?ee(i.SCISSOR_TEST):Ee(i.SCISSOR_TEST)}function At(I){I===void 0&&(I=i.TEXTURE0+W-1),oe!==I&&(i.activeTexture(I),oe=I)}function D(I,ae,X){X===void 0&&(oe===null?X=i.TEXTURE0+W-1:X=oe);let ce=le[X];ce===void 0&&(ce={type:void 0,texture:void 0},le[X]=ce),(ce.type!==I||ce.texture!==ae)&&(oe!==X&&(i.activeTexture(X),oe=X),i.bindTexture(I,ae||ie[I]),ce.type=I,ce.texture=ae)}function St(){let I=le[oe];I!==void 0&&I.type!==void 0&&(i.bindTexture(I.type,null),I.type=void 0,I.texture=void 0)}function Ve(){try{i.compressedTexImage2D(...arguments)}catch(I){Be("WebGLState:",I)}}function x(){try{i.compressedTexImage3D(...arguments)}catch(I){Be("WebGLState:",I)}}function p(){try{i.texSubImage2D(...arguments)}catch(I){Be("WebGLState:",I)}}function R(){try{i.texSubImage3D(...arguments)}catch(I){Be("WebGLState:",I)}}function Q(){try{i.compressedTexSubImage2D(...arguments)}catch(I){Be("WebGLState:",I)}}function G(){try{i.compressedTexSubImage3D(...arguments)}catch(I){Be("WebGLState:",I)}}function ne(){try{i.texStorage2D(...arguments)}catch(I){Be("WebGLState:",I)}}function re(){try{i.texStorage3D(...arguments)}catch(I){Be("WebGLState:",I)}}function Z(){try{i.texImage2D(...arguments)}catch(I){Be("WebGLState:",I)}}function V(){try{i.texImage3D(...arguments)}catch(I){Be("WebGLState:",I)}}function te(I){return d[I]!==void 0?d[I]:i.getParameter(I)}function xe(I,ae){d[I]!==ae&&(i.pixelStorei(I,ae),d[I]=ae)}function he(I){st.equals(I)===!1&&(i.scissor(I.x,I.y,I.z,I.w),st.copy(I))}function Ae(I){Ze.equals(I)===!1&&(i.viewport(I.x,I.y,I.z,I.w),Ze.copy(I))}function be(I,ae){let X=c.get(ae);X===void 0&&(X=new WeakMap,c.set(ae,X));let ce=X.get(I);ce===void 0&&(ce=i.getUniformBlockIndex(ae,I.name),X.set(I,ce))}function Se(I,ae){let ce=c.get(ae).get(I);A.get(ae)!==ce&&(i.uniformBlockBinding(ae,ce,I.__bindingPointIndex),A.set(ae,ce))}function Ue(){i.disable(i.BLEND),i.disable(i.CULL_FACE),i.disable(i.DEPTH_TEST),i.disable(i.POLYGON_OFFSET_FILL),i.disable(i.SCISSOR_TEST),i.disable(i.STENCIL_TEST),i.disable(i.SAMPLE_ALPHA_TO_COVERAGE),i.blendEquation(i.FUNC_ADD),i.blendFunc(i.ONE,i.ZERO),i.blendFuncSeparate(i.ONE,i.ZERO,i.ONE,i.ZERO),i.blendColor(0,0,0,0),i.colorMask(!0,!0,!0,!0),i.clearColor(0,0,0,0),i.depthMask(!0),i.depthFunc(i.LESS),a.setReversed(!1),i.clearDepth(1),i.stencilMask(4294967295),i.stencilFunc(i.ALWAYS,0,4294967295),i.stencilOp(i.KEEP,i.KEEP,i.KEEP),i.clearStencil(0),i.cullFace(i.BACK),i.frontFace(i.CCW),i.polygonOffset(0,0),i.activeTexture(i.TEXTURE0),i.bindFramebuffer(i.FRAMEBUFFER,null),i.bindFramebuffer(i.DRAW_FRAMEBUFFER,null),i.bindFramebuffer(i.READ_FRAMEBUFFER,null),i.useProgram(null),i.lineWidth(1),i.scissor(0,0,i.canvas.width,i.canvas.height),i.viewport(0,0,i.canvas.width,i.canvas.height),i.pixelStorei(i.PACK_ALIGNMENT,4),i.pixelStorei(i.UNPACK_ALIGNMENT,4),i.pixelStorei(i.UNPACK_FLIP_Y_WEBGL,!1),i.pixelStorei(i.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),i.pixelStorei(i.UNPACK_COLORSPACE_CONVERSION_WEBGL,i.BROWSER_DEFAULT_WEBGL),i.pixelStorei(i.PACK_ROW_LENGTH,0),i.pixelStorei(i.PACK_SKIP_PIXELS,0),i.pixelStorei(i.PACK_SKIP_ROWS,0),i.pixelStorei(i.UNPACK_ROW_LENGTH,0),i.pixelStorei(i.UNPACK_IMAGE_HEIGHT,0),i.pixelStorei(i.UNPACK_SKIP_PIXELS,0),i.pixelStorei(i.UNPACK_SKIP_ROWS,0),i.pixelStorei(i.UNPACK_SKIP_IMAGES,0),h={},d={},oe=null,le={},l={},f=new WeakMap,v=[],w=null,m=!1,u=null,_=null,T=null,C=null,b=null,M=null,S=null,g=new Le(0,0,0),y=0,B=!1,E=null,F=null,j=null,J=null,N=null,st.set(0,0,i.canvas.width,i.canvas.height),Ze.set(0,0,i.canvas.width,i.canvas.height),r.reset(),a.reset(),o.reset()}return{buffers:{color:r,depth:a,stencil:o},enable:ee,disable:Ee,bindFramebuffer:Ie,drawBuffers:_e,useProgram:rt,setBlending:ze,setMaterial:Ne,setFlipSided:ct,setCullFace:ft,setLineWidth:lt,setPolygonOffset:wt,setScissorTest:at,activeTexture:At,bindTexture:D,unbindTexture:St,compressedTexImage2D:Ve,compressedTexImage3D:x,texImage2D:Z,texImage3D:V,pixelStorei:xe,getParameter:te,updateUBOMapping:be,uniformBlockBinding:Se,texStorage2D:ne,texStorage3D:re,texSubImage2D:p,texSubImage3D:R,compressedTexSubImage2D:Q,compressedTexSubImage3D:G,scissor:he,viewport:Ae,reset:Ue}}function Sm(i,e,t,n,s,r,a){let o=e.has("WEBGL_multisampled_render_to_texture")?e.get("WEBGL_multisampled_render_to_texture"):null,A=typeof navigator>"u"?!1:/OculusBrowser/g.test(navigator.userAgent),c=new Ge,h=new WeakMap,d=new Set,l,f=new WeakMap,v=!1;try{v=typeof OffscreenCanvas<"u"&&new OffscreenCanvas(1,1).getContext("2d")!==null}catch{}function w(x,p){return v?new OffscreenCanvas(x,p):ls("canvas")}function m(x,p,R){let Q=1,G=Ve(x);if((G.width>R||G.height>R)&&(Q=R/Math.max(G.width,G.height)),Q<1)if(typeof HTMLImageElement<"u"&&x instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&x instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&x instanceof ImageBitmap||typeof VideoFrame<"u"&&x instanceof VideoFrame){let ne=Math.floor(Q*G.width),re=Math.floor(Q*G.height);l===void 0&&(l=w(ne,re));let Z=p?w(ne,re):l;return Z.width=ne,Z.height=re,Z.getContext("2d").drawImage(x,0,0,ne,re),Te("WebGLRenderer: Texture has been resized from ("+G.width+"x"+G.height+") to ("+ne+"x"+re+")."),Z}else return"data"in x&&Te("WebGLRenderer: Image in DataTexture is too big ("+G.width+"x"+G.height+")."),x;return x}function u(x){return x.generateMipmaps}function _(x){i.generateMipmap(x)}function T(x){return x.isWebGLCubeRenderTarget?i.TEXTURE_CUBE_MAP:x.isWebGL3DRenderTarget?i.TEXTURE_3D:x.isWebGLArrayRenderTarget||x.isCompressedArrayTexture?i.TEXTURE_2D_ARRAY:i.TEXTURE_2D}function C(x,p,R,Q,G,ne=!1){if(x!==null){if(i[x]!==void 0)return i[x];Te("WebGLRenderer: Attempt to use non-existing WebGL internal format '"+x+"'")}let re;Q&&(re=e.get("EXT_texture_norm16"),re||Te("WebGLRenderer: Unable to use normalized textures without EXT_texture_norm16 extension"));let Z=p;if(p===i.RED&&(R===i.FLOAT&&(Z=i.R32F),R===i.HALF_FLOAT&&(Z=i.R16F),R===i.UNSIGNED_BYTE&&(Z=i.R8),R===i.UNSIGNED_SHORT&&re&&(Z=re.R16_EXT),R===i.SHORT&&re&&(Z=re.R16_SNORM_EXT)),p===i.RED_INTEGER&&(R===i.UNSIGNED_BYTE&&(Z=i.R8UI),R===i.UNSIGNED_SHORT&&(Z=i.R16UI),R===i.UNSIGNED_INT&&(Z=i.R32UI),R===i.BYTE&&(Z=i.R8I),R===i.SHORT&&(Z=i.R16I),R===i.INT&&(Z=i.R32I)),p===i.RG&&(R===i.FLOAT&&(Z=i.RG32F),R===i.HALF_FLOAT&&(Z=i.RG16F),R===i.UNSIGNED_BYTE&&(Z=i.RG8),R===i.UNSIGNED_SHORT&&re&&(Z=re.RG16_EXT),R===i.SHORT&&re&&(Z=re.RG16_SNORM_EXT)),p===i.RG_INTEGER&&(R===i.UNSIGNED_BYTE&&(Z=i.RG8UI),R===i.UNSIGNED_SHORT&&(Z=i.RG16UI),R===i.UNSIGNED_INT&&(Z=i.RG32UI),R===i.BYTE&&(Z=i.RG8I),R===i.SHORT&&(Z=i.RG16I),R===i.INT&&(Z=i.RG32I)),p===i.RGB_INTEGER&&(R===i.UNSIGNED_BYTE&&(Z=i.RGB8UI),R===i.UNSIGNED_SHORT&&(Z=i.RGB16UI),R===i.UNSIGNED_INT&&(Z=i.RGB32UI),R===i.BYTE&&(Z=i.RGB8I),R===i.SHORT&&(Z=i.RGB16I),R===i.INT&&(Z=i.RGB32I)),p===i.RGBA_INTEGER&&(R===i.UNSIGNED_BYTE&&(Z=i.RGBA8UI),R===i.UNSIGNED_SHORT&&(Z=i.RGBA16UI),R===i.UNSIGNED_INT&&(Z=i.RGBA32UI),R===i.BYTE&&(Z=i.RGBA8I),R===i.SHORT&&(Z=i.RGBA16I),R===i.INT&&(Z=i.RGBA32I)),p===i.RGB&&(R===i.UNSIGNED_SHORT&&re&&(Z=re.RGB16_EXT),R===i.SHORT&&re&&(Z=re.RGB16_SNORM_EXT),R===i.UNSIGNED_INT_5_9_9_9_REV&&(Z=i.RGB9_E5),R===i.UNSIGNED_INT_10F_11F_11F_REV&&(Z=i.R11F_G11F_B10F)),p===i.RGBA){let V=ne?cs:Oe.getTransfer(G);R===i.FLOAT&&(Z=i.RGBA32F),R===i.HALF_FLOAT&&(Z=i.RGBA16F),R===i.UNSIGNED_BYTE&&(Z=V===Ke?i.SRGB8_ALPHA8:i.RGBA8),R===i.UNSIGNED_SHORT&&re&&(Z=re.RGBA16_EXT),R===i.SHORT&&re&&(Z=re.RGBA16_SNORM_EXT),R===i.UNSIGNED_SHORT_4_4_4_4&&(Z=i.RGBA4),R===i.UNSIGNED_SHORT_5_5_5_1&&(Z=i.RGB5_A1)}return(Z===i.R16F||Z===i.R32F||Z===i.RG16F||Z===i.RG32F||Z===i.RGBA16F||Z===i.RGBA32F)&&e.get("EXT_color_buffer_float"),Z}function b(x,p){let R;return x?p===null||p===ln||p===ji?R=i.DEPTH24_STENCIL8:p===tn?R=i.DEPTH32F_STENCIL8:p===Zi&&(R=i.DEPTH24_STENCIL8,Te("DepthTexture: 16 bit depth attachment is not supported with stencil. Using 24-bit attachment.")):p===null||p===ln||p===ji?R=i.DEPTH_COMPONENT24:p===tn?R=i.DEPTH_COMPONENT32F:p===Zi&&(R=i.DEPTH_COMPONENT16),R}function M(x,p){return u(x)===!0||x.isFramebufferTexture&&x.minFilter!==bt&&x.minFilter!==dt?Math.log2(Math.max(p.width,p.height))+1:x.mipmaps!==void 0&&x.mipmaps.length>0?x.mipmaps.length:x.isCompressedTexture&&Array.isArray(x.image)?p.mipmaps.length:1}function S(x){let p=x.target;p.removeEventListener("dispose",S),y(p),p.isVideoTexture&&h.delete(p),p.isHTMLTexture&&d.delete(p)}function g(x){let p=x.target;p.removeEventListener("dispose",g),E(p)}function y(x){let p=n.get(x);if(p.__webglInit===void 0)return;let R=x.source,Q=f.get(R);if(Q){let G=Q[p.__cacheKey];G.usedTimes--,G.usedTimes===0&&B(x),Object.keys(Q).length===0&&f.delete(R)}n.remove(x)}function B(x){let p=n.get(x);i.deleteTexture(p.__webglTexture);let R=x.source,Q=f.get(R);delete Q[p.__cacheKey],a.memory.textures--}function E(x){let p=n.get(x);if(x.depthTexture&&(x.depthTexture.dispose(),n.remove(x.depthTexture)),x.isWebGLCubeRenderTarget)for(let Q=0;Q<6;Q++){if(Array.isArray(p.__webglFramebuffer[Q]))for(let G=0;G<p.__webglFramebuffer[Q].length;G++)i.deleteFramebuffer(p.__webglFramebuffer[Q][G]);else i.deleteFramebuffer(p.__webglFramebuffer[Q]);p.__webglDepthbuffer&&i.deleteRenderbuffer(p.__webglDepthbuffer[Q])}else{if(Array.isArray(p.__webglFramebuffer))for(let Q=0;Q<p.__webglFramebuffer.length;Q++)i.deleteFramebuffer(p.__webglFramebuffer[Q]);else i.deleteFramebuffer(p.__webglFramebuffer);if(p.__webglDepthbuffer&&i.deleteRenderbuffer(p.__webglDepthbuffer),p.__webglMultisampledFramebuffer&&i.deleteFramebuffer(p.__webglMultisampledFramebuffer),p.__webglColorRenderbuffer)for(let Q=0;Q<p.__webglColorRenderbuffer.length;Q++)p.__webglColorRenderbuffer[Q]&&i.deleteRenderbuffer(p.__webglColorRenderbuffer[Q]);p.__webglDepthRenderbuffer&&i.deleteRenderbuffer(p.__webglDepthRenderbuffer)}let R=x.textures;for(let Q=0,G=R.length;Q<G;Q++){let ne=n.get(R[Q]);ne.__webglTexture&&(i.deleteTexture(ne.__webglTexture),a.memory.textures--),n.remove(R[Q])}n.remove(x)}let F=0;function j(){F=0}function J(){return F}function N(x){F=x}function W(){let x=F;return x>=s.maxTextures&&Te("WebGLTextures: Trying to use "+x+" texture units while this GPU supports only "+s.maxTextures),F+=1,x}function H(x){let p=[];return p.push(x.wrapS),p.push(x.wrapT),p.push(x.wrapR||0),p.push(x.magFilter),p.push(x.minFilter),p.push(x.anisotropy),p.push(x.internalFormat),p.push(x.format),p.push(x.type),p.push(x.generateMipmaps),p.push(x.premultiplyAlpha),p.push(x.flipY),p.push(x.unpackAlignment),p.push(x.colorSpace),p.join()}function K(x,p){let R=n.get(x);if(x.isVideoTexture&&D(x),x.isRenderTargetTexture===!1&&x.isExternalTexture!==!0&&x.version>0&&R.__version!==x.version){let Q=x.image;if(Q===null)Te("WebGLRenderer: Texture marked for update but no image data found.");else if(Q.complete===!1)Te("WebGLRenderer: Texture marked for update but image is incomplete");else{Ee(R,x,p);return}}else x.isExternalTexture&&(R.__webglTexture=x.sourceTexture?x.sourceTexture:null);t.bindTexture(i.TEXTURE_2D,R.__webglTexture,i.TEXTURE0+p)}function $(x,p){let R=n.get(x);if(x.isRenderTargetTexture===!1&&x.version>0&&R.__version!==x.version){Ee(R,x,p);return}else x.isExternalTexture&&(R.__webglTexture=x.sourceTexture?x.sourceTexture:null);t.bindTexture(i.TEXTURE_2D_ARRAY,R.__webglTexture,i.TEXTURE0+p)}function oe(x,p){let R=n.get(x);if(x.isRenderTargetTexture===!1&&x.version>0&&R.__version!==x.version){Ee(R,x,p);return}t.bindTexture(i.TEXTURE_3D,R.__webglTexture,i.TEXTURE0+p)}function le(x,p){let R=n.get(x);if(x.isCubeDepthTexture!==!0&&x.version>0&&R.__version!==x.version){Ie(R,x,p);return}t.bindTexture(i.TEXTURE_CUBE_MAP,R.__webglTexture,i.TEXTURE0+p)}let me={[di]:i.REPEAT,[jt]:i.CLAMP_TO_EDGE,[Er]:i.MIRRORED_REPEAT},We={[bt]:i.NEAREST,[Uc]:i.NEAREST_MIPMAP_NEAREST,[Us]:i.NEAREST_MIPMAP_LINEAR,[dt]:i.LINEAR,[na]:i.LINEAR_MIPMAP_NEAREST,[Xn]:i.LINEAR_MIPMAP_LINEAR},st={[Nc]:i.NEVER,[Gc]:i.ALWAYS,[kc]:i.LESS,[Qa]:i.LEQUAL,[Qc]:i.EQUAL,[Oa]:i.GEQUAL,[Oc]:i.GREATER,[Hc]:i.NOTEQUAL};function Ze(x,p){if(p.type===tn&&e.has("OES_texture_float_linear")===!1&&(p.magFilter===dt||p.magFilter===na||p.magFilter===Us||p.magFilter===Xn||p.minFilter===dt||p.minFilter===na||p.minFilter===Us||p.minFilter===Xn)&&Te("WebGLRenderer: Unable to use linear filtering with floating point textures. OES_texture_float_linear not supported on this device."),i.texParameteri(x,i.TEXTURE_WRAP_S,me[p.wrapS]),i.texParameteri(x,i.TEXTURE_WRAP_T,me[p.wrapT]),(x===i.TEXTURE_3D||x===i.TEXTURE_2D_ARRAY)&&i.texParameteri(x,i.TEXTURE_WRAP_R,me[p.wrapR]),i.texParameteri(x,i.TEXTURE_MAG_FILTER,We[p.magFilter]),i.texParameteri(x,i.TEXTURE_MIN_FILTER,We[p.minFilter]),p.compareFunction&&(i.texParameteri(x,i.TEXTURE_COMPARE_MODE,i.COMPARE_REF_TO_TEXTURE),i.texParameteri(x,i.TEXTURE_COMPARE_FUNC,st[p.compareFunction])),e.has("EXT_texture_filter_anisotropic")===!0){if(p.magFilter===bt||p.minFilter!==Us&&p.minFilter!==Xn||p.type===tn&&e.has("OES_texture_float_linear")===!1)return;if(p.anisotropy>1||n.get(p).__currentAnisotropy){let R=e.get("EXT_texture_filter_anisotropic");i.texParameterf(x,R.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(p.anisotropy,s.getMaxAnisotropy())),n.get(p).__currentAnisotropy=p.anisotropy}}}function Y(x,p){let R=!1;x.__webglInit===void 0&&(x.__webglInit=!0,p.addEventListener("dispose",S));let Q=p.source,G=f.get(Q);G===void 0&&(G={},f.set(Q,G));let ne=H(p);if(ne!==x.__cacheKey){G[ne]===void 0&&(G[ne]={texture:i.createTexture(),usedTimes:0},a.memory.textures++,R=!0),G[ne].usedTimes++;let re=G[x.__cacheKey];re!==void 0&&(G[x.__cacheKey].usedTimes--,re.usedTimes===0&&B(p)),x.__cacheKey=ne,x.__webglTexture=G[ne].texture}return R}function ie(x,p,R){return Math.floor(Math.floor(x/R)/p)}function ee(x,p,R,Q){let ne=x.updateRanges;if(ne.length===0)t.texSubImage2D(i.TEXTURE_2D,0,0,0,p.width,p.height,R,Q,p.data);else{ne.sort((xe,he)=>xe.start-he.start);let re=0;for(let xe=1;xe<ne.length;xe++){let he=ne[re],Ae=ne[xe],be=he.start+he.count,Se=ie(Ae.start,p.width,4),Ue=ie(he.start,p.width,4);Ae.start<=be+1&&Se===Ue&&ie(Ae.start+Ae.count-1,p.width,4)===Se?he.count=Math.max(he.count,Ae.start+Ae.count-he.start):(++re,ne[re]=Ae)}ne.length=re+1;let Z=t.getParameter(i.UNPACK_ROW_LENGTH),V=t.getParameter(i.UNPACK_SKIP_PIXELS),te=t.getParameter(i.UNPACK_SKIP_ROWS);t.pixelStorei(i.UNPACK_ROW_LENGTH,p.width);for(let xe=0,he=ne.length;xe<he;xe++){let Ae=ne[xe],be=Math.floor(Ae.start/4),Se=Math.ceil(Ae.count/4),Ue=be%p.width,I=Math.floor(be/p.width),ae=Se,X=1;t.pixelStorei(i.UNPACK_SKIP_PIXELS,Ue),t.pixelStorei(i.UNPACK_SKIP_ROWS,I),t.texSubImage2D(i.TEXTURE_2D,0,Ue,I,ae,X,R,Q,p.data)}x.clearUpdateRanges(),t.pixelStorei(i.UNPACK_ROW_LENGTH,Z),t.pixelStorei(i.UNPACK_SKIP_PIXELS,V),t.pixelStorei(i.UNPACK_SKIP_ROWS,te)}}function Ee(x,p,R){let Q=i.TEXTURE_2D;(p.isDataArrayTexture||p.isCompressedArrayTexture)&&(Q=i.TEXTURE_2D_ARRAY),p.isData3DTexture&&(Q=i.TEXTURE_3D);let G=Y(x,p),ne=p.source;t.bindTexture(Q,x.__webglTexture,i.TEXTURE0+R);let re=n.get(ne);if(ne.version!==re.__version||G===!0){if(t.activeTexture(i.TEXTURE0+R),(typeof ImageBitmap<"u"&&p.image instanceof ImageBitmap)===!1){let X=Oe.getPrimaries(Oe.workingColorSpace),ce=p.colorSpace===Dn?null:Oe.getPrimaries(p.colorSpace),pe=p.colorSpace===Dn||X===ce?i.NONE:i.BROWSER_DEFAULT_WEBGL;t.pixelStorei(i.UNPACK_FLIP_Y_WEBGL,p.flipY),t.pixelStorei(i.UNPACK_PREMULTIPLY_ALPHA_WEBGL,p.premultiplyAlpha),t.pixelStorei(i.UNPACK_COLORSPACE_CONVERSION_WEBGL,pe)}t.pixelStorei(i.UNPACK_ALIGNMENT,p.unpackAlignment);let V=m(p.image,!1,s.maxTextureSize);V=St(p,V);let te=r.convert(p.format,p.colorSpace),xe=r.convert(p.type),he=C(p.internalFormat,te,xe,p.normalized,p.colorSpace,p.isVideoTexture);Ze(Q,p);let Ae,be=p.mipmaps,Se=p.isVideoTexture!==!0,Ue=re.__version===void 0||G===!0,I=ne.dataReady,ae=M(p,V);if(p.isDepthTexture)he=b(p.format===qn,p.type),Ue&&(Se?t.texStorage2D(i.TEXTURE_2D,1,he,V.width,V.height):t.texImage2D(i.TEXTURE_2D,0,he,V.width,V.height,0,te,xe,null));else if(p.isDataTexture)if(be.length>0){Se&&Ue&&t.texStorage2D(i.TEXTURE_2D,ae,he,be[0].width,be[0].height);for(let X=0,ce=be.length;X<ce;X++)Ae=be[X],Se?I&&t.texSubImage2D(i.TEXTURE_2D,X,0,0,Ae.width,Ae.height,te,xe,Ae.data):t.texImage2D(i.TEXTURE_2D,X,he,Ae.width,Ae.height,0,te,xe,Ae.data);p.generateMipmaps=!1}else Se?(Ue&&t.texStorage2D(i.TEXTURE_2D,ae,he,V.width,V.height),I&&ee(p,V,te,xe)):t.texImage2D(i.TEXTURE_2D,0,he,V.width,V.height,0,te,xe,V.data);else if(p.isCompressedTexture)if(p.isCompressedArrayTexture){Se&&Ue&&t.texStorage3D(i.TEXTURE_2D_ARRAY,ae,he,be[0].width,be[0].height,V.depth);for(let X=0,ce=be.length;X<ce;X++)if(Ae=be[X],p.format!==sn)if(te!==null)if(Se){if(I)if(p.layerUpdates.size>0){let pe=sA(Ae.width,Ae.height,p.format,p.type);for(let q of p.layerUpdates){let Ce=Ae.data.subarray(q*pe/Ae.data.BYTES_PER_ELEMENT,(q+1)*pe/Ae.data.BYTES_PER_ELEMENT);t.compressedTexSubImage3D(i.TEXTURE_2D_ARRAY,X,0,0,q,Ae.width,Ae.height,1,te,Ce)}p.clearLayerUpdates()}else t.compressedTexSubImage3D(i.TEXTURE_2D_ARRAY,X,0,0,0,Ae.width,Ae.height,V.depth,te,Ae.data)}else t.compressedTexImage3D(i.TEXTURE_2D_ARRAY,X,he,Ae.width,Ae.height,V.depth,0,Ae.data,0,0);else Te("WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()");else Se?I&&t.texSubImage3D(i.TEXTURE_2D_ARRAY,X,0,0,0,Ae.width,Ae.height,V.depth,te,xe,Ae.data):t.texImage3D(i.TEXTURE_2D_ARRAY,X,he,Ae.width,Ae.height,V.depth,0,te,xe,Ae.data)}else{Se&&Ue&&t.texStorage2D(i.TEXTURE_2D,ae,he,be[0].width,be[0].height);for(let X=0,ce=be.length;X<ce;X++)Ae=be[X],p.format!==sn?te!==null?Se?I&&t.compressedTexSubImage2D(i.TEXTURE_2D,X,0,0,Ae.width,Ae.height,te,Ae.data):t.compressedTexImage2D(i.TEXTURE_2D,X,he,Ae.width,Ae.height,0,Ae.data):Te("WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()"):Se?I&&t.texSubImage2D(i.TEXTURE_2D,X,0,0,Ae.width,Ae.height,te,xe,Ae.data):t.texImage2D(i.TEXTURE_2D,X,he,Ae.width,Ae.height,0,te,xe,Ae.data)}else if(p.isDataArrayTexture)if(Se){if(Ue&&t.texStorage3D(i.TEXTURE_2D_ARRAY,ae,he,V.width,V.height,V.depth),I)if(p.layerUpdates.size>0){let X=sA(V.width,V.height,p.format,p.type);for(let ce of p.layerUpdates){let pe=V.data.subarray(ce*X/V.data.BYTES_PER_ELEMENT,(ce+1)*X/V.data.BYTES_PER_ELEMENT);t.texSubImage3D(i.TEXTURE_2D_ARRAY,0,0,0,ce,V.width,V.height,1,te,xe,pe)}p.clearLayerUpdates()}else t.texSubImage3D(i.TEXTURE_2D_ARRAY,0,0,0,0,V.width,V.height,V.depth,te,xe,V.data)}else t.texImage3D(i.TEXTURE_2D_ARRAY,0,he,V.width,V.height,V.depth,0,te,xe,V.data);else if(p.isData3DTexture)Se?(Ue&&t.texStorage3D(i.TEXTURE_3D,ae,he,V.width,V.height,V.depth),I&&t.texSubImage3D(i.TEXTURE_3D,0,0,0,0,V.width,V.height,V.depth,te,xe,V.data)):t.texImage3D(i.TEXTURE_3D,0,he,V.width,V.height,V.depth,0,te,xe,V.data);else if(p.isFramebufferTexture){if(Ue)if(Se)t.texStorage2D(i.TEXTURE_2D,ae,he,V.width,V.height);else{let X=V.width,ce=V.height;for(let pe=0;pe<ae;pe++)t.texImage2D(i.TEXTURE_2D,pe,he,X,ce,0,te,xe,null),X>>=1,ce>>=1}}else if(p.isHTMLTexture){if("texElementImage2D"in i){let X=i.canvas;if(X.hasAttribute("layoutsubtree")||X.setAttribute("layoutsubtree","true"),V.parentNode!==X){X.appendChild(V),d.add(p),X.onpaint=ce=>{let pe=ce.changedElements;for(let q of d)pe.includes(q.image)&&(q.needsUpdate=!0)},X.requestPaint();return}if(i.texElementImage2D.length===3)i.texElementImage2D(i.TEXTURE_2D,i.RGBA8,V);else{let pe=i.RGBA,q=i.RGBA,Ce=i.UNSIGNED_BYTE;i.texElementImage2D(i.TEXTURE_2D,0,pe,q,Ce,V)}i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MIN_FILTER,i.LINEAR),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_WRAP_S,i.CLAMP_TO_EDGE),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_WRAP_T,i.CLAMP_TO_EDGE)}}else if(be.length>0){if(Se&&Ue){let X=Ve(be[0]);t.texStorage2D(i.TEXTURE_2D,ae,he,X.width,X.height)}for(let X=0,ce=be.length;X<ce;X++)Ae=be[X],Se?I&&t.texSubImage2D(i.TEXTURE_2D,X,0,0,te,xe,Ae):t.texImage2D(i.TEXTURE_2D,X,he,te,xe,Ae);p.generateMipmaps=!1}else if(Se){if(Ue){let X=Ve(V);t.texStorage2D(i.TEXTURE_2D,ae,he,X.width,X.height)}I&&t.texSubImage2D(i.TEXTURE_2D,0,0,0,te,xe,V)}else t.texImage2D(i.TEXTURE_2D,0,he,te,xe,V);u(p)&&_(Q),re.__version=ne.version,p.onUpdate&&p.onUpdate(p)}x.__version=p.version}function Ie(x,p,R){if(p.image.length!==6)return;let Q=Y(x,p),G=p.source;t.bindTexture(i.TEXTURE_CUBE_MAP,x.__webglTexture,i.TEXTURE0+R);let ne=n.get(G);if(G.version!==ne.__version||Q===!0){t.activeTexture(i.TEXTURE0+R);let re=Oe.getPrimaries(Oe.workingColorSpace),Z=p.colorSpace===Dn?null:Oe.getPrimaries(p.colorSpace),V=p.colorSpace===Dn||re===Z?i.NONE:i.BROWSER_DEFAULT_WEBGL;t.pixelStorei(i.UNPACK_FLIP_Y_WEBGL,p.flipY),t.pixelStorei(i.UNPACK_PREMULTIPLY_ALPHA_WEBGL,p.premultiplyAlpha),t.pixelStorei(i.UNPACK_ALIGNMENT,p.unpackAlignment),t.pixelStorei(i.UNPACK_COLORSPACE_CONVERSION_WEBGL,V);let te=p.isCompressedTexture||p.image[0].isCompressedTexture,xe=p.image[0]&&p.image[0].isDataTexture,he=[];for(let q=0;q<6;q++)!te&&!xe?he[q]=m(p.image[q],!0,s.maxCubemapSize):he[q]=xe?p.image[q].image:p.image[q],he[q]=St(p,he[q]);let Ae=he[0],be=r.convert(p.format,p.colorSpace),Se=r.convert(p.type),Ue=C(p.internalFormat,be,Se,p.normalized,p.colorSpace),I=p.isVideoTexture!==!0,ae=ne.__version===void 0||Q===!0,X=G.dataReady,ce=M(p,Ae);Ze(i.TEXTURE_CUBE_MAP,p);let pe;if(te){I&&ae&&t.texStorage2D(i.TEXTURE_CUBE_MAP,ce,Ue,Ae.width,Ae.height);for(let q=0;q<6;q++){pe=he[q].mipmaps;for(let Ce=0;Ce<pe.length;Ce++){let Pe=pe[Ce];p.format!==sn?be!==null?I?X&&t.compressedTexSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+q,Ce,0,0,Pe.width,Pe.height,be,Pe.data):t.compressedTexImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+q,Ce,Ue,Pe.width,Pe.height,0,Pe.data):Te("WebGLRenderer: Attempt to load unsupported compressed texture format in .setTextureCube()"):I?X&&t.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+q,Ce,0,0,Pe.width,Pe.height,be,Se,Pe.data):t.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+q,Ce,Ue,Pe.width,Pe.height,0,be,Se,Pe.data)}}}else{if(pe=p.mipmaps,I&&ae){pe.length>0&&ce++;let q=Ve(he[0]);t.texStorage2D(i.TEXTURE_CUBE_MAP,ce,Ue,q.width,q.height)}for(let q=0;q<6;q++)if(xe){I?X&&t.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+q,0,0,0,he[q].width,he[q].height,be,Se,he[q].data):t.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+q,0,Ue,he[q].width,he[q].height,0,be,Se,he[q].data);for(let Ce=0;Ce<pe.length;Ce++){let ht=pe[Ce].image[q].image;I?X&&t.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+q,Ce+1,0,0,ht.width,ht.height,be,Se,ht.data):t.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+q,Ce+1,Ue,ht.width,ht.height,0,be,Se,ht.data)}}else{I?X&&t.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+q,0,0,0,be,Se,he[q]):t.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+q,0,Ue,be,Se,he[q]);for(let Ce=0;Ce<pe.length;Ce++){let Pe=pe[Ce];I?X&&t.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+q,Ce+1,0,0,be,Se,Pe.image[q]):t.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+q,Ce+1,Ue,be,Se,Pe.image[q])}}}u(p)&&_(i.TEXTURE_CUBE_MAP),ne.__version=G.version,p.onUpdate&&p.onUpdate(p)}x.__version=p.version}function _e(x,p,R,Q,G,ne){let re=r.convert(R.format,R.colorSpace),Z=r.convert(R.type),V=C(R.internalFormat,re,Z,R.normalized,R.colorSpace),te=n.get(p),xe=n.get(R);if(xe.__renderTarget=p,!te.__hasExternalTextures){let he=Math.max(1,p.width>>ne),Ae=Math.max(1,p.height>>ne);G===i.TEXTURE_3D||G===i.TEXTURE_2D_ARRAY?t.texImage3D(G,ne,V,he,Ae,p.depth,0,re,Z,null):t.texImage2D(G,ne,V,he,Ae,0,re,Z,null)}t.bindFramebuffer(i.FRAMEBUFFER,x),At(p)?o.framebufferTexture2DMultisampleEXT(i.FRAMEBUFFER,Q,G,xe.__webglTexture,0,at(p)):(G===i.TEXTURE_2D||G>=i.TEXTURE_CUBE_MAP_POSITIVE_X&&G<=i.TEXTURE_CUBE_MAP_NEGATIVE_Z)&&i.framebufferTexture2D(i.FRAMEBUFFER,Q,G,xe.__webglTexture,ne),t.bindFramebuffer(i.FRAMEBUFFER,null)}function rt(x,p,R){if(i.bindRenderbuffer(i.RENDERBUFFER,x),p.depthBuffer){let Q=p.depthTexture,G=Q&&Q.isDepthTexture?Q.type:null,ne=b(p.stencilBuffer,G),re=p.stencilBuffer?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT;At(p)?o.renderbufferStorageMultisampleEXT(i.RENDERBUFFER,at(p),ne,p.width,p.height):R?i.renderbufferStorageMultisample(i.RENDERBUFFER,at(p),ne,p.width,p.height):i.renderbufferStorage(i.RENDERBUFFER,ne,p.width,p.height),i.framebufferRenderbuffer(i.FRAMEBUFFER,re,i.RENDERBUFFER,x)}else{let Q=p.textures;for(let G=0;G<Q.length;G++){let ne=Q[G],re=r.convert(ne.format,ne.colorSpace),Z=r.convert(ne.type),V=C(ne.internalFormat,re,Z,ne.normalized,ne.colorSpace);At(p)?o.renderbufferStorageMultisampleEXT(i.RENDERBUFFER,at(p),V,p.width,p.height):R?i.renderbufferStorageMultisample(i.RENDERBUFFER,at(p),V,p.width,p.height):i.renderbufferStorage(i.RENDERBUFFER,V,p.width,p.height)}}i.bindRenderbuffer(i.RENDERBUFFER,null)}function se(x,p,R){let Q=p.isWebGLCubeRenderTarget===!0;if(t.bindFramebuffer(i.FRAMEBUFFER,x),!(p.depthTexture&&p.depthTexture.isDepthTexture))throw new Error("THREE.WebGLTextures: renderTarget.depthTexture must be an instance of THREE.DepthTexture.");let G=n.get(p.depthTexture);if(G.__renderTarget=p,(!G.__webglTexture||p.depthTexture.image.width!==p.width||p.depthTexture.image.height!==p.height)&&(p.depthTexture.image.width=p.width,p.depthTexture.image.height=p.height,p.depthTexture.needsUpdate=!0),Q){if(G.__webglInit===void 0&&(G.__webglInit=!0,p.depthTexture.addEventListener("dispose",S)),G.__webglTexture===void 0){G.__webglTexture=i.createTexture(),t.bindTexture(i.TEXTURE_CUBE_MAP,G.__webglTexture),Ze(i.TEXTURE_CUBE_MAP,p.depthTexture);let te=r.convert(p.depthTexture.format),xe=r.convert(p.depthTexture.type),he;p.depthTexture.format===mn?he=i.DEPTH_COMPONENT24:p.depthTexture.format===qn&&(he=i.DEPTH24_STENCIL8);for(let Ae=0;Ae<6;Ae++)i.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+Ae,0,he,p.width,p.height,0,te,xe,null)}}else K(p.depthTexture,0);let ne=G.__webglTexture,re=at(p),Z=Q?i.TEXTURE_CUBE_MAP_POSITIVE_X+R:i.TEXTURE_2D,V=p.depthTexture.format===qn?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT;if(p.depthTexture.format===mn)At(p)?o.framebufferTexture2DMultisampleEXT(i.FRAMEBUFFER,V,Z,ne,0,re):i.framebufferTexture2D(i.FRAMEBUFFER,V,Z,ne,0);else if(p.depthTexture.format===qn)At(p)?o.framebufferTexture2DMultisampleEXT(i.FRAMEBUFFER,V,Z,ne,0,re):i.framebufferTexture2D(i.FRAMEBUFFER,V,Z,ne,0);else throw new Error("THREE.WebGLTextures: Unknown depthTexture format.")}function De(x){let p=n.get(x),R=x.isWebGLCubeRenderTarget===!0;if(p.__boundDepthTexture!==x.depthTexture){let Q=x.depthTexture;if(p.__depthDisposeCallback&&p.__depthDisposeCallback(),Q){let G=()=>{delete p.__boundDepthTexture,delete p.__depthDisposeCallback,Q.removeEventListener("dispose",G)};Q.addEventListener("dispose",G),p.__depthDisposeCallback=G}p.__boundDepthTexture=Q}if(x.depthTexture&&!p.__autoAllocateDepthBuffer)if(R)for(let Q=0;Q<6;Q++)se(p.__webglFramebuffer[Q],x,Q);else{let Q=x.texture.mipmaps;Q&&Q.length>0?se(p.__webglFramebuffer[0],x,0):se(p.__webglFramebuffer,x,0)}else if(R){p.__webglDepthbuffer=[];for(let Q=0;Q<6;Q++)if(t.bindFramebuffer(i.FRAMEBUFFER,p.__webglFramebuffer[Q]),p.__webglDepthbuffer[Q]===void 0)p.__webglDepthbuffer[Q]=i.createRenderbuffer(),rt(p.__webglDepthbuffer[Q],x,!1);else{let G=x.stencilBuffer?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT,ne=p.__webglDepthbuffer[Q];i.bindRenderbuffer(i.RENDERBUFFER,ne),i.framebufferRenderbuffer(i.FRAMEBUFFER,G,i.RENDERBUFFER,ne)}}else{let Q=x.texture.mipmaps;if(Q&&Q.length>0?t.bindFramebuffer(i.FRAMEBUFFER,p.__webglFramebuffer[0]):t.bindFramebuffer(i.FRAMEBUFFER,p.__webglFramebuffer),p.__webglDepthbuffer===void 0)p.__webglDepthbuffer=i.createRenderbuffer(),rt(p.__webglDepthbuffer,x,!1);else{let G=x.stencilBuffer?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT,ne=p.__webglDepthbuffer;i.bindRenderbuffer(i.RENDERBUFFER,ne),i.framebufferRenderbuffer(i.FRAMEBUFFER,G,i.RENDERBUFFER,ne)}}t.bindFramebuffer(i.FRAMEBUFFER,null)}function ze(x,p,R){let Q=n.get(x);p!==void 0&&_e(Q.__webglFramebuffer,x,x.texture,i.COLOR_ATTACHMENT0,i.TEXTURE_2D,0),R!==void 0&&De(x)}function Ne(x){let p=x.texture,R=n.get(x),Q=n.get(p);x.addEventListener("dispose",g);let G=x.textures,ne=x.isWebGLCubeRenderTarget===!0,re=G.length>1;if(re||(Q.__webglTexture===void 0&&(Q.__webglTexture=i.createTexture()),Q.__version=p.version,a.memory.textures++),ne){R.__webglFramebuffer=[];for(let Z=0;Z<6;Z++)if(p.mipmaps&&p.mipmaps.length>0){R.__webglFramebuffer[Z]=[];for(let V=0;V<p.mipmaps.length;V++)R.__webglFramebuffer[Z][V]=i.createFramebuffer()}else R.__webglFramebuffer[Z]=i.createFramebuffer()}else{if(p.mipmaps&&p.mipmaps.length>0){R.__webglFramebuffer=[];for(let Z=0;Z<p.mipmaps.length;Z++)R.__webglFramebuffer[Z]=i.createFramebuffer()}else R.__webglFramebuffer=i.createFramebuffer();if(re)for(let Z=0,V=G.length;Z<V;Z++){let te=n.get(G[Z]);te.__webglTexture===void 0&&(te.__webglTexture=i.createTexture(),a.memory.textures++)}if(x.samples>0&&At(x)===!1){R.__webglMultisampledFramebuffer=i.createFramebuffer(),R.__webglColorRenderbuffer=[],t.bindFramebuffer(i.FRAMEBUFFER,R.__webglMultisampledFramebuffer);for(let Z=0;Z<G.length;Z++){let V=G[Z];R.__webglColorRenderbuffer[Z]=i.createRenderbuffer(),i.bindRenderbuffer(i.RENDERBUFFER,R.__webglColorRenderbuffer[Z]);let te=r.convert(V.format,V.colorSpace),xe=r.convert(V.type),he=C(V.internalFormat,te,xe,V.normalized,V.colorSpace,x.isXRRenderTarget===!0),Ae=at(x);i.renderbufferStorageMultisample(i.RENDERBUFFER,Ae,he,x.width,x.height),i.framebufferRenderbuffer(i.FRAMEBUFFER,i.COLOR_ATTACHMENT0+Z,i.RENDERBUFFER,R.__webglColorRenderbuffer[Z])}i.bindRenderbuffer(i.RENDERBUFFER,null),x.depthBuffer&&(R.__webglDepthRenderbuffer=i.createRenderbuffer(),rt(R.__webglDepthRenderbuffer,x,!0)),t.bindFramebuffer(i.FRAMEBUFFER,null)}}if(ne){t.bindTexture(i.TEXTURE_CUBE_MAP,Q.__webglTexture),Ze(i.TEXTURE_CUBE_MAP,p);for(let Z=0;Z<6;Z++)if(p.mipmaps&&p.mipmaps.length>0)for(let V=0;V<p.mipmaps.length;V++)_e(R.__webglFramebuffer[Z][V],x,p,i.COLOR_ATTACHMENT0,i.TEXTURE_CUBE_MAP_POSITIVE_X+Z,V);else _e(R.__webglFramebuffer[Z],x,p,i.COLOR_ATTACHMENT0,i.TEXTURE_CUBE_MAP_POSITIVE_X+Z,0);u(p)&&_(i.TEXTURE_CUBE_MAP),t.unbindTexture()}else if(re){for(let Z=0,V=G.length;Z<V;Z++){let te=G[Z],xe=n.get(te),he=i.TEXTURE_2D;(x.isWebGL3DRenderTarget||x.isWebGLArrayRenderTarget)&&(he=x.isWebGL3DRenderTarget?i.TEXTURE_3D:i.TEXTURE_2D_ARRAY),t.bindTexture(he,xe.__webglTexture),Ze(he,te),_e(R.__webglFramebuffer,x,te,i.COLOR_ATTACHMENT0+Z,he,0),u(te)&&_(he)}t.unbindTexture()}else{let Z=i.TEXTURE_2D;if((x.isWebGL3DRenderTarget||x.isWebGLArrayRenderTarget)&&(Z=x.isWebGL3DRenderTarget?i.TEXTURE_3D:i.TEXTURE_2D_ARRAY),t.bindTexture(Z,Q.__webglTexture),Ze(Z,p),p.mipmaps&&p.mipmaps.length>0)for(let V=0;V<p.mipmaps.length;V++)_e(R.__webglFramebuffer[V],x,p,i.COLOR_ATTACHMENT0,Z,V);else _e(R.__webglFramebuffer,x,p,i.COLOR_ATTACHMENT0,Z,0);u(p)&&_(Z),t.unbindTexture()}x.depthBuffer&&De(x)}function ct(x){let p=x.textures;for(let R=0,Q=p.length;R<Q;R++){let G=p[R];if(u(G)){let ne=T(x),re=n.get(G).__webglTexture;t.bindTexture(ne,re),_(ne),t.unbindTexture()}}}let ft=[],lt=[];function wt(x){if(x.samples>0){if(At(x)===!1){let p=x.textures,R=x.width,Q=x.height,G=i.COLOR_BUFFER_BIT,ne=x.stencilBuffer?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT,re=n.get(x),Z=p.length>1;if(Z)for(let te=0;te<p.length;te++)t.bindFramebuffer(i.FRAMEBUFFER,re.__webglMultisampledFramebuffer),i.framebufferRenderbuffer(i.FRAMEBUFFER,i.COLOR_ATTACHMENT0+te,i.RENDERBUFFER,null),t.bindFramebuffer(i.FRAMEBUFFER,re.__webglFramebuffer),i.framebufferTexture2D(i.DRAW_FRAMEBUFFER,i.COLOR_ATTACHMENT0+te,i.TEXTURE_2D,null,0);t.bindFramebuffer(i.READ_FRAMEBUFFER,re.__webglMultisampledFramebuffer);let V=x.texture.mipmaps;V&&V.length>0?t.bindFramebuffer(i.DRAW_FRAMEBUFFER,re.__webglFramebuffer[0]):t.bindFramebuffer(i.DRAW_FRAMEBUFFER,re.__webglFramebuffer);for(let te=0;te<p.length;te++){if(x.resolveDepthBuffer&&(x.depthBuffer&&(G|=i.DEPTH_BUFFER_BIT),x.stencilBuffer&&x.resolveStencilBuffer&&(G|=i.STENCIL_BUFFER_BIT)),Z){i.framebufferRenderbuffer(i.READ_FRAMEBUFFER,i.COLOR_ATTACHMENT0,i.RENDERBUFFER,re.__webglColorRenderbuffer[te]);let xe=n.get(p[te]).__webglTexture;i.framebufferTexture2D(i.DRAW_FRAMEBUFFER,i.COLOR_ATTACHMENT0,i.TEXTURE_2D,xe,0)}i.blitFramebuffer(0,0,R,Q,0,0,R,Q,G,i.NEAREST),A===!0&&(ft.length=0,lt.length=0,ft.push(i.COLOR_ATTACHMENT0+te),x.depthBuffer&&x.resolveDepthBuffer===!1&&(ft.push(ne),lt.push(ne),i.invalidateFramebuffer(i.DRAW_FRAMEBUFFER,lt)),i.invalidateFramebuffer(i.READ_FRAMEBUFFER,ft))}if(t.bindFramebuffer(i.READ_FRAMEBUFFER,null),t.bindFramebuffer(i.DRAW_FRAMEBUFFER,null),Z)for(let te=0;te<p.length;te++){t.bindFramebuffer(i.FRAMEBUFFER,re.__webglMultisampledFramebuffer),i.framebufferRenderbuffer(i.FRAMEBUFFER,i.COLOR_ATTACHMENT0+te,i.RENDERBUFFER,re.__webglColorRenderbuffer[te]);let xe=n.get(p[te]).__webglTexture;t.bindFramebuffer(i.FRAMEBUFFER,re.__webglFramebuffer),i.framebufferTexture2D(i.DRAW_FRAMEBUFFER,i.COLOR_ATTACHMENT0+te,i.TEXTURE_2D,xe,0)}t.bindFramebuffer(i.DRAW_FRAMEBUFFER,re.__webglMultisampledFramebuffer)}else if(x.depthBuffer&&x.resolveDepthBuffer===!1&&A){let p=x.stencilBuffer?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT;i.invalidateFramebuffer(i.DRAW_FRAMEBUFFER,[p])}}}function at(x){return Math.min(s.maxSamples,x.samples)}function At(x){let p=n.get(x);return x.samples>0&&e.has("WEBGL_multisampled_render_to_texture")===!0&&p.__useRenderToTexture!==!1}function D(x){let p=a.render.frame;h.get(x)!==p&&(h.set(x,p),x.update())}function St(x,p){let R=x.colorSpace,Q=x.format,G=x.type;return x.isCompressedTexture===!0||x.isVideoTexture===!0||R!==As&&R!==Dn&&(Oe.getTransfer(R)===Ke?(Q!==sn||G!==Ot)&&Te("WebGLTextures: sRGB encoded textures have to use RGBAFormat and UnsignedByteType."):Be("WebGLTextures: Unsupported texture color space:",R)),p}function Ve(x){return typeof HTMLImageElement<"u"&&x instanceof HTMLImageElement?(c.width=x.naturalWidth||x.width,c.height=x.naturalHeight||x.height):typeof VideoFrame<"u"&&x instanceof VideoFrame?(c.width=x.displayWidth,c.height=x.displayHeight):(c.width=x.width,c.height=x.height),c}this.allocateTextureUnit=W,this.resetTextureUnits=j,this.getTextureUnits=J,this.setTextureUnits=N,this.setTexture2D=K,this.setTexture2DArray=$,this.setTexture3D=oe,this.setTextureCube=le,this.rebindTextures=ze,this.setupRenderTarget=Ne,this.updateRenderTargetMipmap=ct,this.updateMultisampleRenderTarget=wt,this.setupDepthRenderbuffer=De,this.setupFrameBufferTexture=_e,this.useMultisampledRTT=At,this.isReversedDepthBuffer=function(){return t.buffers.depth.getReversed()}}function Em(i,e){function t(n,s=Dn){let r,a=Oe.getTransfer(s);if(n===Ot)return i.UNSIGNED_BYTE;if(n===sa)return i.UNSIGNED_SHORT_4_4_4_4;if(n===ra)return i.UNSIGNED_SHORT_5_5_5_1;if(n===Ko)return i.UNSIGNED_INT_5_9_9_9_REV;if(n===Yo)return i.UNSIGNED_INT_10F_11F_11F_REV;if(n===Vo)return i.BYTE;if(n===Jo)return i.SHORT;if(n===Zi)return i.UNSIGNED_SHORT;if(n===ia)return i.INT;if(n===ln)return i.UNSIGNED_INT;if(n===tn)return i.FLOAT;if(n===nn)return i.HALF_FLOAT;if(n===Xo)return i.ALPHA;if(n===qo)return i.RGB;if(n===sn)return i.RGBA;if(n===mn)return i.DEPTH_COMPONENT;if(n===qn)return i.DEPTH_STENCIL;if(n===aa)return i.RED;if(n===oa)return i.RED_INTEGER;if(n===$n)return i.RG;if(n===Aa)return i.RG_INTEGER;if(n===ca)return i.RGBA_INTEGER;if(n===Fs||n===zs||n===Ns||n===ks)if(a===Ke)if(r=e.get("WEBGL_compressed_texture_s3tc_srgb"),r!==null){if(n===Fs)return r.COMPRESSED_SRGB_S3TC_DXT1_EXT;if(n===zs)return r.COMPRESSED_SRGB_ALPHA_S3TC_DXT1_EXT;if(n===Ns)return r.COMPRESSED_SRGB_ALPHA_S3TC_DXT3_EXT;if(n===ks)return r.COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT}else return null;else if(r=e.get("WEBGL_compressed_texture_s3tc"),r!==null){if(n===Fs)return r.COMPRESSED_RGB_S3TC_DXT1_EXT;if(n===zs)return r.COMPRESSED_RGBA_S3TC_DXT1_EXT;if(n===Ns)return r.COMPRESSED_RGBA_S3TC_DXT3_EXT;if(n===ks)return r.COMPRESSED_RGBA_S3TC_DXT5_EXT}else return null;if(n===la||n===ha||n===ua||n===da)if(r=e.get("WEBGL_compressed_texture_pvrtc"),r!==null){if(n===la)return r.COMPRESSED_RGB_PVRTC_4BPPV1_IMG;if(n===ha)return r.COMPRESSED_RGB_PVRTC_2BPPV1_IMG;if(n===ua)return r.COMPRESSED_RGBA_PVRTC_4BPPV1_IMG;if(n===da)return r.COMPRESSED_RGBA_PVRTC_2BPPV1_IMG}else return null;if(n===fa||n===pa||n===ma||n===ga||n===va||n===Qs||n===Pa)if(r=e.get("WEBGL_compressed_texture_etc"),r!==null){if(n===fa||n===pa)return a===Ke?r.COMPRESSED_SRGB8_ETC2:r.COMPRESSED_RGB8_ETC2;if(n===ma)return a===Ke?r.COMPRESSED_SRGB8_ALPHA8_ETC2_EAC:r.COMPRESSED_RGBA8_ETC2_EAC;if(n===ga)return r.COMPRESSED_R11_EAC;if(n===va)return r.COMPRESSED_SIGNED_R11_EAC;if(n===Qs)return r.COMPRESSED_RG11_EAC;if(n===Pa)return r.COMPRESSED_SIGNED_RG11_EAC}else return null;if(n===wa||n===Ca||n===xa||n===Ma||n===ya||n===ba||n===_a||n===Ta||n===Sa||n===Ea||n===Ba||n===Ia||n===Da||n===La)if(r=e.get("WEBGL_compressed_texture_astc"),r!==null){if(n===wa)return a===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR:r.COMPRESSED_RGBA_ASTC_4x4_KHR;if(n===Ca)return a===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_5x4_KHR:r.COMPRESSED_RGBA_ASTC_5x4_KHR;if(n===xa)return a===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_5x5_KHR:r.COMPRESSED_RGBA_ASTC_5x5_KHR;if(n===Ma)return a===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_6x5_KHR:r.COMPRESSED_RGBA_ASTC_6x5_KHR;if(n===ya)return a===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_6x6_KHR:r.COMPRESSED_RGBA_ASTC_6x6_KHR;if(n===ba)return a===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_8x5_KHR:r.COMPRESSED_RGBA_ASTC_8x5_KHR;if(n===_a)return a===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_8x6_KHR:r.COMPRESSED_RGBA_ASTC_8x6_KHR;if(n===Ta)return a===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_8x8_KHR:r.COMPRESSED_RGBA_ASTC_8x8_KHR;if(n===Sa)return a===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x5_KHR:r.COMPRESSED_RGBA_ASTC_10x5_KHR;if(n===Ea)return a===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x6_KHR:r.COMPRESSED_RGBA_ASTC_10x6_KHR;if(n===Ba)return a===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x8_KHR:r.COMPRESSED_RGBA_ASTC_10x8_KHR;if(n===Ia)return a===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x10_KHR:r.COMPRESSED_RGBA_ASTC_10x10_KHR;if(n===Da)return a===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_12x10_KHR:r.COMPRESSED_RGBA_ASTC_12x10_KHR;if(n===La)return a===Ke?r.COMPRESSED_SRGB8_ALPHA8_ASTC_12x12_KHR:r.COMPRESSED_RGBA_ASTC_12x12_KHR}else return null;if(n===Ra||n===Ua||n===Fa)if(r=e.get("EXT_texture_compression_bptc"),r!==null){if(n===Ra)return a===Ke?r.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT:r.COMPRESSED_RGBA_BPTC_UNORM_EXT;if(n===Ua)return r.COMPRESSED_RGB_BPTC_SIGNED_FLOAT_EXT;if(n===Fa)return r.COMPRESSED_RGB_BPTC_UNSIGNED_FLOAT_EXT}else return null;if(n===za||n===Na||n===Os||n===ka)if(r=e.get("EXT_texture_compression_rgtc"),r!==null){if(n===za)return r.COMPRESSED_RED_RGTC1_EXT;if(n===Na)return r.COMPRESSED_SIGNED_RED_RGTC1_EXT;if(n===Os)return r.COMPRESSED_RED_GREEN_RGTC2_EXT;if(n===ka)return r.COMPRESSED_SIGNED_RED_GREEN_RGTC2_EXT}else return null;return n===ji?i.UNSIGNED_INT_24_8:i[n]!==void 0?i[n]:null}return{convert:t}}var Bm=`
void main() {

	gl_Position = vec4( position, 1.0 );

}`,Im=`
uniform sampler2DArray depthColor;
uniform float depthWidth;
uniform float depthHeight;

void main() {

	vec2 coord = vec2( gl_FragCoord.x / depthWidth, gl_FragCoord.y / depthHeight );

	if ( coord.x >= 1.0 ) {

		gl_FragDepth = texture( depthColor, vec3( coord.x - 1.0, coord.y, 1 ) ).r;

	} else {

		gl_FragDepth = texture( depthColor, vec3( coord.x, coord.y, 0 ) ).r;

	}

}`,MA=class{constructor(){this.texture=null,this.mesh=null,this.depthNear=0,this.depthFar=0}init(e,t){if(this.texture===null){let n=new xs(e.texture);(e.depthNear!==t.depthNear||e.depthFar!==t.depthFar)&&(this.depthNear=e.depthNear,this.depthFar=e.depthFar),this.texture=n}}getMesh(e){if(this.texture!==null&&this.mesh===null){let t=e.cameras[0].viewport,n=new Ct({vertexShader:Bm,fragmentShader:Im,uniforms:{depthColor:{value:this.texture},depthWidth:{value:t.z},depthHeight:{value:t.w}}});this.mesh=new Je(new jn(20,20),n)}return this.mesh}reset(){this.texture=null,this.mesh=null}getDepthTexture(){return this.texture}},yA=class extends gn{constructor(e,t){super();let n=this,s=null,r=1,a=null,o="local-floor",A=1,c=null,h=null,d=null,l=null,f=null,v=null,w=typeof XRWebGLBinding<"u",m=new MA,u={},_=t.getContextAttributes(),T=null,C=null,b=[],M=[],S=new Ge,g=null,y=new _t;y.viewport=new ot;let B=new _t;B.viewport=new ot;let E=[y,B],F=new Xr,j=null,J=null;this.cameraAutoUpdate=!0,this.enabled=!1,this.isPresenting=!1,this.getController=function(Y){let ie=b[Y];return ie===void 0&&(ie=new Hi,b[Y]=ie),ie.getTargetRaySpace()},this.getControllerGrip=function(Y){let ie=b[Y];return ie===void 0&&(ie=new Hi,b[Y]=ie),ie.getGripSpace()},this.getHand=function(Y){let ie=b[Y];return ie===void 0&&(ie=new Hi,b[Y]=ie),ie.getHandSpace()};function N(Y){let ie=M.indexOf(Y.inputSource);if(ie===-1)return;let ee=b[ie];ee!==void 0&&(ee.update(Y.inputSource,Y.frame,c||a),ee.dispatchEvent({type:Y.type,data:Y.inputSource}))}function W(){s.removeEventListener("select",N),s.removeEventListener("selectstart",N),s.removeEventListener("selectend",N),s.removeEventListener("squeeze",N),s.removeEventListener("squeezestart",N),s.removeEventListener("squeezeend",N),s.removeEventListener("end",W),s.removeEventListener("inputsourceschange",H);for(let Y=0;Y<b.length;Y++){let ie=M[Y];ie!==null&&(M[Y]=null,b[Y].disconnect(ie))}j=null,J=null,m.reset();for(let Y in u)delete u[Y];e.setRenderTarget(T),f=null,l=null,d=null,s=null,C=null,Ze.stop(),n.isPresenting=!1,e.setPixelRatio(g),e.setSize(S.width,S.height,!1),n.dispatchEvent({type:"sessionend"})}this.setFramebufferScaleFactor=function(Y){r=Y,n.isPresenting===!0&&Te("WebXRManager: Cannot change framebuffer scale while presenting.")},this.setReferenceSpaceType=function(Y){o=Y,n.isPresenting===!0&&Te("WebXRManager: Cannot change reference space type while presenting.")},this.getReferenceSpace=function(){return c||a},this.setReferenceSpace=function(Y){c=Y},this.getBaseLayer=function(){return l!==null?l:f},this.getBinding=function(){return d===null&&w&&(d=new XRWebGLBinding(s,t)),d},this.getFrame=function(){return v},this.getSession=function(){return s},this.setSession=async function(Y){if(s=Y,s!==null){if(T=e.getRenderTarget(),s.addEventListener("select",N),s.addEventListener("selectstart",N),s.addEventListener("selectend",N),s.addEventListener("squeeze",N),s.addEventListener("squeezestart",N),s.addEventListener("squeezeend",N),s.addEventListener("end",W),s.addEventListener("inputsourceschange",H),_.xrCompatible!==!0&&await t.makeXRCompatible(),g=e.getPixelRatio(),e.getSize(S),w&&"createProjectionLayer"in XRWebGLBinding.prototype){let ee=null,Ee=null,Ie=null;_.depth&&(Ie=_.stencil?t.DEPTH24_STENCIL8:t.DEPTH_COMPONENT24,ee=_.stencil?qn:mn,Ee=_.stencil?ji:ln);let _e={colorFormat:t.RGBA8,depthFormat:Ie,scaleFactor:r};d=this.getBinding(),l=d.createProjectionLayer(_e),s.updateRenderState({layers:[l]}),e.setPixelRatio(1),e.setSize(l.textureWidth,l.textureHeight,!1),C=new Ut(l.textureWidth,l.textureHeight,{format:sn,type:Ot,depthTexture:new In(l.textureWidth,l.textureHeight,Ee,void 0,void 0,void 0,void 0,void 0,void 0,ee),stencilBuffer:_.stencil,colorSpace:e.outputColorSpace,samples:_.antialias?4:0,resolveDepthBuffer:l.ignoreDepthValues===!1,resolveStencilBuffer:l.ignoreDepthValues===!1})}else{let ee={antialias:_.antialias,alpha:!0,depth:_.depth,stencil:_.stencil,framebufferScaleFactor:r};f=new XRWebGLLayer(s,t,ee),s.updateRenderState({baseLayer:f}),e.setPixelRatio(1),e.setSize(f.framebufferWidth,f.framebufferHeight,!1),C=new Ut(f.framebufferWidth,f.framebufferHeight,{format:sn,type:Ot,colorSpace:e.outputColorSpace,stencilBuffer:_.stencil,resolveDepthBuffer:f.ignoreDepthValues===!1,resolveStencilBuffer:f.ignoreDepthValues===!1})}C.isXRRenderTarget=!0,this.setFoveation(A),c=null,a=await s.requestReferenceSpace(o),Ze.setContext(s),Ze.start(),n.isPresenting=!0,n.dispatchEvent({type:"sessionstart"})}},this.getEnvironmentBlendMode=function(){if(s!==null)return s.environmentBlendMode},this.getDepthTexture=function(){return m.getDepthTexture()};function H(Y){for(let ie=0;ie<Y.removed.length;ie++){let ee=Y.removed[ie],Ee=M.indexOf(ee);Ee>=0&&(M[Ee]=null,b[Ee].disconnect(ee))}for(let ie=0;ie<Y.added.length;ie++){let ee=Y.added[ie],Ee=M.indexOf(ee);if(Ee===-1){for(let _e=0;_e<b.length;_e++)if(_e>=M.length){M.push(ee),Ee=_e;break}else if(M[_e]===null){M[_e]=ee,Ee=_e;break}if(Ee===-1)break}let Ie=b[Ee];Ie&&Ie.connect(ee)}}let K=new U,$=new U;function oe(Y,ie,ee){K.setFromMatrixPosition(ie.matrixWorld),$.setFromMatrixPosition(ee.matrixWorld);let Ee=K.distanceTo($),Ie=ie.projectionMatrix.elements,_e=ee.projectionMatrix.elements,rt=Ie[14]/(Ie[10]-1),se=Ie[14]/(Ie[10]+1),De=(Ie[9]+1)/Ie[5],ze=(Ie[9]-1)/Ie[5],Ne=(Ie[8]-1)/Ie[0],ct=(_e[8]+1)/_e[0],ft=rt*Ne,lt=rt*ct,wt=Ee/(-Ne+ct),at=wt*-Ne;if(ie.matrixWorld.decompose(Y.position,Y.quaternion,Y.scale),Y.translateX(at),Y.translateZ(wt),Y.matrixWorld.compose(Y.position,Y.quaternion,Y.scale),Y.matrixWorldInverse.copy(Y.matrixWorld).invert(),Ie[10]===-1)Y.projectionMatrix.copy(ie.projectionMatrix),Y.projectionMatrixInverse.copy(ie.projectionMatrixInverse);else{let At=rt+wt,D=se+wt,St=ft-at,Ve=lt+(Ee-at),x=De*se/D*At,p=ze*se/D*At;Y.projectionMatrix.makePerspective(St,Ve,x,p,At,D),Y.projectionMatrixInverse.copy(Y.projectionMatrix).invert()}}function le(Y,ie){ie===null?Y.matrixWorld.copy(Y.matrix):Y.matrixWorld.multiplyMatrices(ie.matrixWorld,Y.matrix),Y.matrixWorldInverse.copy(Y.matrixWorld).invert()}this.updateCamera=function(Y){if(s===null)return;let ie=Y.near,ee=Y.far;m.texture!==null&&(m.depthNear>0&&(ie=m.depthNear),m.depthFar>0&&(ee=m.depthFar)),F.near=B.near=y.near=ie,F.far=B.far=y.far=ee,(j!==F.near||J!==F.far)&&(s.updateRenderState({depthNear:F.near,depthFar:F.far}),j=F.near,J=F.far),F.layers.mask=Y.layers.mask|6,y.layers.mask=F.layers.mask&-5,B.layers.mask=F.layers.mask&-3;let Ee=Y.parent,Ie=F.cameras;le(F,Ee);for(let _e=0;_e<Ie.length;_e++)le(Ie[_e],Ee);Ie.length===2?oe(F,y,B):F.projectionMatrix.copy(y.projectionMatrix),me(Y,F,Ee)};function me(Y,ie,ee){ee===null?Y.matrix.copy(ie.matrixWorld):(Y.matrix.copy(ee.matrixWorld),Y.matrix.invert(),Y.matrix.multiply(ie.matrixWorld)),Y.matrix.decompose(Y.position,Y.quaternion,Y.scale),Y.updateMatrixWorld(!0),Y.projectionMatrix.copy(ie.projectionMatrix),Y.projectionMatrixInverse.copy(ie.projectionMatrixInverse),Y.isPerspectiveCamera&&(Y.fov=Qi*2*Math.atan(1/Y.projectionMatrix.elements[5]),Y.zoom=1)}this.getCamera=function(){return F},this.getFoveation=function(){if(!(l===null&&f===null))return A},this.setFoveation=function(Y){A=Y,l!==null&&(l.fixedFoveation=Y),f!==null&&f.fixedFoveation!==void 0&&(f.fixedFoveation=Y)},this.hasDepthSensing=function(){return m.texture!==null},this.getDepthSensingMesh=function(){return m.getMesh(F)},this.getCameraTexture=function(Y){return u[Y]};let We=null;function st(Y,ie){if(h=ie.getViewerPose(c||a),v=ie,h!==null){let ee=h.views;f!==null&&(e.setRenderTargetFramebuffer(C,f.framebuffer),e.setRenderTarget(C));let Ee=!1;ee.length!==F.cameras.length&&(F.cameras.length=0,Ee=!0);for(let se=0;se<ee.length;se++){let De=ee[se],ze=null;if(f!==null)ze=f.getViewport(De);else{let ct=d.getViewSubImage(l,De);ze=ct.viewport,se===0&&(e.setRenderTargetTextures(C,ct.colorTexture,ct.depthStencilTexture),e.setRenderTarget(C))}let Ne=E[se];Ne===void 0&&(Ne=new _t,Ne.layers.enable(se),Ne.viewport=new ot,E[se]=Ne),Ne.matrix.fromArray(De.transform.matrix),Ne.matrix.decompose(Ne.position,Ne.quaternion,Ne.scale),Ne.projectionMatrix.fromArray(De.projectionMatrix),Ne.projectionMatrixInverse.copy(Ne.projectionMatrix).invert(),Ne.viewport.set(ze.x,ze.y,ze.width,ze.height),se===0&&(F.matrix.copy(Ne.matrix),F.matrix.decompose(F.position,F.quaternion,F.scale)),Ee===!0&&F.cameras.push(Ne)}let Ie=s.enabledFeatures;if(Ie&&Ie.includes("depth-sensing")&&s.depthUsage=="gpu-optimized"&&w){d=n.getBinding();let se=d.getDepthInformation(ee[0]);se&&se.isValid&&se.texture&&m.init(se,s.renderState)}if(Ie&&Ie.includes("camera-access")&&w){e.state.unbindTexture(),d=n.getBinding();for(let se=0;se<ee.length;se++){let De=ee[se].camera;if(De){let ze=u[De];ze||(ze=new xs,u[De]=ze);let Ne=d.getCameraImage(De);ze.sourceTexture=Ne}}}}for(let ee=0;ee<b.length;ee++){let Ee=M[ee],Ie=b[ee];Ee!==null&&Ie!==void 0&&Ie.update(Ee,ie,c||a)}We&&We(Y,ie),ie.detectedPlanes&&n.dispatchEvent({type:"planesdetected",data:ie}),v=null}let Ze=new Pl;Ze.setAnimationLoop(st),this.setAnimationLoop=function(Y){We=Y},this.dispose=function(){}}},Dm=new nt,bl=new Re;bl.set(-1,0,0,0,1,0,0,0,1);function Lm(i,e){function t(m,u){m.matrixAutoUpdate===!0&&m.updateMatrix(),u.value.copy(m.matrix)}function n(m,u){u.color.getRGB(m.fogColor.value,tA(i)),u.isFog?(m.fogNear.value=u.near,m.fogFar.value=u.far):u.isFogExp2&&(m.fogDensity.value=u.density)}function s(m,u,_,T,C){u.isNodeMaterial?u.uniformsNeedUpdate=!1:u.isMeshBasicMaterial?r(m,u):u.isMeshLambertMaterial?(r(m,u),u.envMap&&(m.envMapIntensity.value=u.envMapIntensity)):u.isMeshToonMaterial?(r(m,u),d(m,u)):u.isMeshPhongMaterial?(r(m,u),h(m,u),u.envMap&&(m.envMapIntensity.value=u.envMapIntensity)):u.isMeshStandardMaterial?(r(m,u),l(m,u),u.isMeshPhysicalMaterial&&f(m,u,C)):u.isMeshMatcapMaterial?(r(m,u),v(m,u)):u.isMeshDepthMaterial?r(m,u):u.isMeshDistanceMaterial?(r(m,u),w(m,u)):u.isMeshNormalMaterial?r(m,u):u.isLineBasicMaterial?(a(m,u),u.isLineDashedMaterial&&o(m,u)):u.isPointsMaterial?A(m,u,_,T):u.isSpriteMaterial?c(m,u):u.isShadowMaterial?(m.color.value.copy(u.color),m.opacity.value=u.opacity):u.isShaderMaterial&&(u.uniformsNeedUpdate=!1)}function r(m,u){m.opacity.value=u.opacity,u.color&&m.diffuse.value.copy(u.color),u.emissive&&m.emissive.value.copy(u.emissive).multiplyScalar(u.emissiveIntensity),u.map&&(m.map.value=u.map,t(u.map,m.mapTransform)),u.alphaMap&&(m.alphaMap.value=u.alphaMap,t(u.alphaMap,m.alphaMapTransform)),u.bumpMap&&(m.bumpMap.value=u.bumpMap,t(u.bumpMap,m.bumpMapTransform),m.bumpScale.value=u.bumpScale,u.side===gt&&(m.bumpScale.value*=-1)),u.normalMap&&(m.normalMap.value=u.normalMap,t(u.normalMap,m.normalMapTransform),m.normalScale.value.copy(u.normalScale),u.side===gt&&m.normalScale.value.negate()),u.displacementMap&&(m.displacementMap.value=u.displacementMap,t(u.displacementMap,m.displacementMapTransform),m.displacementScale.value=u.displacementScale,m.displacementBias.value=u.displacementBias),u.emissiveMap&&(m.emissiveMap.value=u.emissiveMap,t(u.emissiveMap,m.emissiveMapTransform)),u.specularMap&&(m.specularMap.value=u.specularMap,t(u.specularMap,m.specularMapTransform)),u.alphaTest>0&&(m.alphaTest.value=u.alphaTest);let _=e.get(u),T=_.envMap,C=_.envMapRotation;T&&(m.envMap.value=T,m.envMapRotation.value.setFromMatrix4(Dm.makeRotationFromEuler(C)).transpose(),T.isCubeTexture&&T.isRenderTargetTexture===!1&&m.envMapRotation.value.premultiply(bl),m.reflectivity.value=u.reflectivity,m.ior.value=u.ior,m.refractionRatio.value=u.refractionRatio),u.lightMap&&(m.lightMap.value=u.lightMap,m.lightMapIntensity.value=u.lightMapIntensity,t(u.lightMap,m.lightMapTransform)),u.aoMap&&(m.aoMap.value=u.aoMap,m.aoMapIntensity.value=u.aoMapIntensity,t(u.aoMap,m.aoMapTransform))}function a(m,u){m.diffuse.value.copy(u.color),m.opacity.value=u.opacity,u.map&&(m.map.value=u.map,t(u.map,m.mapTransform))}function o(m,u){m.dashSize.value=u.dashSize,m.totalSize.value=u.dashSize+u.gapSize,m.scale.value=u.scale}function A(m,u,_,T){m.diffuse.value.copy(u.color),m.opacity.value=u.opacity,m.size.value=u.size*_,m.scale.value=T*.5,u.map&&(m.map.value=u.map,t(u.map,m.uvTransform)),u.alphaMap&&(m.alphaMap.value=u.alphaMap,t(u.alphaMap,m.alphaMapTransform)),u.alphaTest>0&&(m.alphaTest.value=u.alphaTest)}function c(m,u){m.diffuse.value.copy(u.color),m.opacity.value=u.opacity,m.rotation.value=u.rotation,u.map&&(m.map.value=u.map,t(u.map,m.mapTransform)),u.alphaMap&&(m.alphaMap.value=u.alphaMap,t(u.alphaMap,m.alphaMapTransform)),u.alphaTest>0&&(m.alphaTest.value=u.alphaTest)}function h(m,u){m.specular.value.copy(u.specular),m.shininess.value=Math.max(u.shininess,1e-4)}function d(m,u){u.gradientMap&&(m.gradientMap.value=u.gradientMap)}function l(m,u){m.metalness.value=u.metalness,u.metalnessMap&&(m.metalnessMap.value=u.metalnessMap,t(u.metalnessMap,m.metalnessMapTransform)),m.roughness.value=u.roughness,u.roughnessMap&&(m.roughnessMap.value=u.roughnessMap,t(u.roughnessMap,m.roughnessMapTransform)),u.envMap&&(m.envMapIntensity.value=u.envMapIntensity)}function f(m,u,_){m.ior.value=u.ior,u.sheen>0&&(m.sheenColor.value.copy(u.sheenColor).multiplyScalar(u.sheen),m.sheenRoughness.value=u.sheenRoughness,u.sheenColorMap&&(m.sheenColorMap.value=u.sheenColorMap,t(u.sheenColorMap,m.sheenColorMapTransform)),u.sheenRoughnessMap&&(m.sheenRoughnessMap.value=u.sheenRoughnessMap,t(u.sheenRoughnessMap,m.sheenRoughnessMapTransform))),u.clearcoat>0&&(m.clearcoat.value=u.clearcoat,m.clearcoatRoughness.value=u.clearcoatRoughness,u.clearcoatMap&&(m.clearcoatMap.value=u.clearcoatMap,t(u.clearcoatMap,m.clearcoatMapTransform)),u.clearcoatRoughnessMap&&(m.clearcoatRoughnessMap.value=u.clearcoatRoughnessMap,t(u.clearcoatRoughnessMap,m.clearcoatRoughnessMapTransform)),u.clearcoatNormalMap&&(m.clearcoatNormalMap.value=u.clearcoatNormalMap,t(u.clearcoatNormalMap,m.clearcoatNormalMapTransform),m.clearcoatNormalScale.value.copy(u.clearcoatNormalScale),u.side===gt&&m.clearcoatNormalScale.value.negate())),u.dispersion>0&&(m.dispersion.value=u.dispersion),u.iridescence>0&&(m.iridescence.value=u.iridescence,m.iridescenceIOR.value=u.iridescenceIOR,m.iridescenceThicknessMinimum.value=u.iridescenceThicknessRange[0],m.iridescenceThicknessMaximum.value=u.iridescenceThicknessRange[1],u.iridescenceMap&&(m.iridescenceMap.value=u.iridescenceMap,t(u.iridescenceMap,m.iridescenceMapTransform)),u.iridescenceThicknessMap&&(m.iridescenceThicknessMap.value=u.iridescenceThicknessMap,t(u.iridescenceThicknessMap,m.iridescenceThicknessMapTransform))),u.transmission>0&&(m.transmission.value=u.transmission,m.transmissionSamplerMap.value=_.texture,m.transmissionSamplerSize.value.set(_.width,_.height),u.transmissionMap&&(m.transmissionMap.value=u.transmissionMap,t(u.transmissionMap,m.transmissionMapTransform)),m.thickness.value=u.thickness,u.thicknessMap&&(m.thicknessMap.value=u.thicknessMap,t(u.thicknessMap,m.thicknessMapTransform)),m.attenuationDistance.value=u.attenuationDistance,m.attenuationColor.value.copy(u.attenuationColor)),u.anisotropy>0&&(m.anisotropyVector.value.set(u.anisotropy*Math.cos(u.anisotropyRotation),u.anisotropy*Math.sin(u.anisotropyRotation)),u.anisotropyMap&&(m.anisotropyMap.value=u.anisotropyMap,t(u.anisotropyMap,m.anisotropyMapTransform))),m.specularIntensity.value=u.specularIntensity,m.specularColor.value.copy(u.specularColor),u.specularColorMap&&(m.specularColorMap.value=u.specularColorMap,t(u.specularColorMap,m.specularColorMapTransform)),u.specularIntensityMap&&(m.specularIntensityMap.value=u.specularIntensityMap,t(u.specularIntensityMap,m.specularIntensityMapTransform))}function v(m,u){u.matcap&&(m.matcap.value=u.matcap)}function w(m,u){let _=e.get(u).light;m.referencePosition.value.setFromMatrixPosition(_.matrixWorld),m.nearDistance.value=_.shadow.camera.near,m.farDistance.value=_.shadow.camera.far}return{refreshFogUniforms:n,refreshMaterialUniforms:s}}function Rm(i,e,t,n){let s={},r={},a=[],o=i.getParameter(i.MAX_UNIFORM_BUFFER_BINDINGS);function A(C,b){let M=b.program;n.uniformBlockBinding(C,M)}function c(C,b){let M=s[C.id];M===void 0&&(m(C),M=h(C),s[C.id]=M,C.addEventListener("dispose",_));let S=b.program;n.updateUBOMapping(C,S);let g=e.render.frame;r[C.id]!==g&&(l(C),r[C.id]=g)}function h(C){let b=d();C.__bindingPointIndex=b;let M=i.createBuffer(),S=C.__size,g=C.usage;return i.bindBuffer(i.UNIFORM_BUFFER,M),i.bufferData(i.UNIFORM_BUFFER,S,g),i.bindBuffer(i.UNIFORM_BUFFER,null),i.bindBufferBase(i.UNIFORM_BUFFER,b,M),M}function d(){for(let C=0;C<o;C++)if(a.indexOf(C)===-1)return a.push(C),C;return Be("WebGLRenderer: Maximum number of simultaneously usable uniforms groups reached."),0}function l(C){let b=s[C.id],M=C.uniforms,S=C.__cache;i.bindBuffer(i.UNIFORM_BUFFER,b);for(let g=0,y=M.length;g<y;g++){let B=M[g];if(Array.isArray(B))for(let E=0,F=B.length;E<F;E++)f(B[E],g,E,S);else f(B,g,0,S)}i.bindBuffer(i.UNIFORM_BUFFER,null)}function f(C,b,M,S){if(w(C,b,M,S)===!0){let g=C.__offset,y=C.value;if(Array.isArray(y)){let B=0;for(let E=0;E<y.length;E++){let F=y[E],j=u(F);v(F,C.__data,B),typeof F!="number"&&typeof F!="boolean"&&!F.isMatrix3&&!ArrayBuffer.isView(F)&&(B+=j.storage/Float32Array.BYTES_PER_ELEMENT)}}else v(y,C.__data,0);i.bufferSubData(i.UNIFORM_BUFFER,g,C.__data)}}function v(C,b,M){typeof C=="number"||typeof C=="boolean"?b[0]=C:C.isMatrix3?(b[0]=C.elements[0],b[1]=C.elements[1],b[2]=C.elements[2],b[3]=0,b[4]=C.elements[3],b[5]=C.elements[4],b[6]=C.elements[5],b[7]=0,b[8]=C.elements[6],b[9]=C.elements[7],b[10]=C.elements[8],b[11]=0):ArrayBuffer.isView(C)?b.set(new C.constructor(C.buffer,C.byteOffset,b.length)):C.toArray(b,M)}function w(C,b,M,S){let g=C.value,y=b+"_"+M;if(S[y]===void 0)return typeof g=="number"||typeof g=="boolean"?S[y]=g:ArrayBuffer.isView(g)?S[y]=g.slice():S[y]=g.clone(),!0;{let B=S[y];if(typeof g=="number"||typeof g=="boolean"){if(B!==g)return S[y]=g,!0}else{if(ArrayBuffer.isView(g))return!0;if(B.equals(g)===!1)return B.copy(g),!0}}return!1}function m(C){let b=C.uniforms,M=0,S=16;for(let y=0,B=b.length;y<B;y++){let E=Array.isArray(b[y])?b[y]:[b[y]];for(let F=0,j=E.length;F<j;F++){let J=E[F],N=Array.isArray(J.value)?J.value:[J.value];for(let W=0,H=N.length;W<H;W++){let K=N[W],$=u(K),oe=M%S,le=oe%$.boundary,me=oe+le;M+=le,me!==0&&S-me<$.storage&&(M+=S-me),J.__data=new Float32Array($.storage/Float32Array.BYTES_PER_ELEMENT),J.__offset=M,M+=$.storage}}}let g=M%S;return g>0&&(M+=S-g),C.__size=M,C.__cache={},this}function u(C){let b={boundary:0,storage:0};return typeof C=="number"||typeof C=="boolean"?(b.boundary=4,b.storage=4):C.isVector2?(b.boundary=8,b.storage=8):C.isVector3||C.isColor?(b.boundary=16,b.storage=12):C.isVector4?(b.boundary=16,b.storage=16):C.isMatrix3?(b.boundary=48,b.storage=48):C.isMatrix4?(b.boundary=64,b.storage=64):C.isTexture?Te("WebGLRenderer: Texture samplers can not be part of an uniforms group."):ArrayBuffer.isView(C)?(b.boundary=16,b.storage=C.byteLength):Te("WebGLRenderer: Unsupported uniform value type.",C),b}function _(C){let b=C.target;b.removeEventListener("dispose",_);let M=a.indexOf(b.__bindingPointIndex);a.splice(M,1),i.deleteBuffer(s[b.id]),delete s[b.id],delete r[b.id]}function T(){for(let C in s)i.deleteBuffer(s[C]);a=[],s={},r={}}return{bind:A,update:c,dispose:T}}var Um=new Uint16Array([12469,15057,12620,14925,13266,14620,13807,14376,14323,13990,14545,13625,14713,13328,14840,12882,14931,12528,14996,12233,15039,11829,15066,11525,15080,11295,15085,10976,15082,10705,15073,10495,13880,14564,13898,14542,13977,14430,14158,14124,14393,13732,14556,13410,14702,12996,14814,12596,14891,12291,14937,11834,14957,11489,14958,11194,14943,10803,14921,10506,14893,10278,14858,9960,14484,14039,14487,14025,14499,13941,14524,13740,14574,13468,14654,13106,14743,12678,14818,12344,14867,11893,14889,11509,14893,11180,14881,10751,14852,10428,14812,10128,14765,9754,14712,9466,14764,13480,14764,13475,14766,13440,14766,13347,14769,13070,14786,12713,14816,12387,14844,11957,14860,11549,14868,11215,14855,10751,14825,10403,14782,10044,14729,9651,14666,9352,14599,9029,14967,12835,14966,12831,14963,12804,14954,12723,14936,12564,14917,12347,14900,11958,14886,11569,14878,11247,14859,10765,14828,10401,14784,10011,14727,9600,14660,9289,14586,8893,14508,8533,15111,12234,15110,12234,15104,12216,15092,12156,15067,12010,15028,11776,14981,11500,14942,11205,14902,10752,14861,10393,14812,9991,14752,9570,14682,9252,14603,8808,14519,8445,14431,8145,15209,11449,15208,11451,15202,11451,15190,11438,15163,11384,15117,11274,15055,10979,14994,10648,14932,10343,14871,9936,14803,9532,14729,9218,14645,8742,14556,8381,14461,8020,14365,7603,15273,10603,15272,10607,15267,10619,15256,10631,15231,10614,15182,10535,15118,10389,15042,10167,14963,9787,14883,9447,14800,9115,14710,8665,14615,8318,14514,7911,14411,7507,14279,7198,15314,9675,15313,9683,15309,9712,15298,9759,15277,9797,15229,9773,15166,9668,15084,9487,14995,9274,14898,8910,14800,8539,14697,8234,14590,7790,14479,7409,14367,7067,14178,6621,15337,8619,15337,8631,15333,8677,15325,8769,15305,8871,15264,8940,15202,8909,15119,8775,15022,8565,14916,8328,14804,8009,14688,7614,14569,7287,14448,6888,14321,6483,14088,6171,15350,7402,15350,7419,15347,7480,15340,7613,15322,7804,15287,7973,15229,8057,15148,8012,15046,7846,14933,7611,14810,7357,14682,7069,14552,6656,14421,6316,14251,5948,14007,5528,15356,5942,15356,5977,15353,6119,15348,6294,15332,6551,15302,6824,15249,7044,15171,7122,15070,7050,14949,6861,14818,6611,14679,6349,14538,6067,14398,5651,14189,5311,13935,4958,15359,4123,15359,4153,15356,4296,15353,4646,15338,5160,15311,5508,15263,5829,15188,6042,15088,6094,14966,6001,14826,5796,14678,5543,14527,5287,14377,4985,14133,4586,13869,4257,15360,1563,15360,1642,15358,2076,15354,2636,15341,3350,15317,4019,15273,4429,15203,4732,15105,4911,14981,4932,14836,4818,14679,4621,14517,4386,14359,4156,14083,3795,13808,3437,15360,122,15360,137,15358,285,15355,636,15344,1274,15322,2177,15281,2765,15215,3223,15120,3451,14995,3569,14846,3567,14681,3466,14511,3305,14344,3121,14037,2800,13753,2467,15360,0,15360,1,15359,21,15355,89,15346,253,15325,479,15287,796,15225,1148,15133,1492,15008,1749,14856,1882,14685,1886,14506,1783,14324,1608,13996,1398,13702,1183]),Cn=null;function Fm(){return Cn===null&&(Cn=new vs(Um,16,16,$n,nn),Cn.name="DFG_LUT",Cn.minFilter=dt,Cn.magFilter=dt,Cn.wrapS=jt,Cn.wrapT=jt,Cn.generateMipmaps=!1,Cn.needsUpdate=!0),Cn}var Za=class{constructor(e={}){let{canvas:t=Wc(),context:n=null,depth:s=!0,stencil:r=!1,alpha:a=!1,antialias:o=!1,premultipliedAlpha:A=!0,preserveDrawingBuffer:c=!1,powerPreference:h="default",failIfMajorPerformanceCaveat:d=!1,reversedDepthBuffer:l=!1,outputBufferType:f=Ot}=e;this.isWebGLRenderer=!0;let v;if(n!==null){if(typeof WebGLRenderingContext<"u"&&n instanceof WebGLRenderingContext)throw new Error("THREE.WebGLRenderer: WebGL 1 is not supported since r163.");v=n.getContextAttributes().alpha}else v=a;let w=f,m=new Set([ca,Aa,oa]),u=new Set([Ot,ln,Zi,ji,sa,ra]),_=new Uint32Array(4),T=new Int32Array(4),C=new U,b=null,M=null,S=[],g=[],y=null;this.domElement=t,this.debug={checkShaderErrors:!0,onShaderError:null},this.autoClear=!0,this.autoClearColor=!0,this.autoClearDepth=!0,this.autoClearStencil=!0,this.sortObjects=!0,this.clippingPlanes=[],this.localClippingEnabled=!1,this.toneMapping=Yt,this.toneMappingExposure=1,this.transmissionResolutionScale=1;let B=this,E=!1,F=null,j=null,J=null,N=null;this._outputColorSpace=Dt;let W=0,H=0,K=null,$=-1,oe=null,le=new ot,me=new ot,We=null,st=new Le(0),Ze=0,Y=t.width,ie=t.height,ee=1,Ee=null,Ie=null,_e=new ot(0,0,Y,ie),rt=new ot(0,0,Y,ie),se=!1,De=new Gi,ze=!1,Ne=!1,ct=new nt,ft=new U,lt=new ot,wt={background:null,fog:null,environment:null,overrideMaterial:null,isScene:!0},at=!1;function At(){return K===null?ee:1}let D=n;function St(P,L){return t.getContext(P,L)}try{let P={alpha:!0,depth:s,stencil:r,antialias:o,premultipliedAlpha:A,preserveDrawingBuffer:c,powerPreference:h,failIfMajorPerformanceCaveat:d};if("setAttribute"in t&&t.setAttribute("data-engine",`three.js r${"185"}`),t.addEventListener("webglcontextlost",ht,!1),t.addEventListener("webglcontextrestored",et,!1),t.addEventListener("webglcontextcreationerror",hn,!1),D===null){let L="webgl2";if(D=St(L,P),D===null)throw St(L)?new Error("THREE.WebGLRenderer: Error creating WebGL context with your selected attributes."):new Error("THREE.WebGLRenderer: Error creating WebGL context.")}}catch(P){throw Be("WebGLRenderer: "+P.message),P}let Ve,x,p,R,Q,G,ne,re,Z,V,te,xe,he,Ae,be,Se,Ue,I,ae,X,ce,pe,q;function Ce(){Ve=new Gf(D),Ve.init(),ce=new Em(D,Ve),x=new Uf(D,Ve,e,ce),p=new Tm(D,Ve),x.reversedDepthBuffer&&l&&p.buffers.depth.setReversed(!0),j=D.createFramebuffer(),J=D.createFramebuffer(),N=D.createFramebuffer(),R=new jf(D),Q=new dm,G=new Sm(D,Ve,p,Q,x,ce,R),ne=new Hf(B),re=new Kh(D),pe=new Lf(D,re),Z=new Wf(D,re,R,pe),V=new Jf(D,Z,re,pe,R),I=new Vf(D,x,G),be=new Ff(Q),te=new um(B,ne,Ve,x,pe,be),xe=new Lm(B,Q),he=new pm,Ae=new Cm(Ve),Ue=new Df(B,ne,p,V,v,A),Se=new _m(B,V,x),q=new Rm(D,R,x,p),ae=new Rf(D,Ve,R),X=new Zf(D,Ve,R),R.programs=te.programs,B.capabilities=x,B.extensions=Ve,B.properties=Q,B.renderLists=he,B.shadowMap=Se,B.state=p,B.info=R}Ce(),w!==Ot&&(y=new Yf(w,t.width,t.height,o,s,r));let Pe=new yA(B,D);this.xr=Pe,this.getContext=function(){return D},this.getContextAttributes=function(){return D.getContextAttributes()},this.forceContextLoss=function(){let P=Ve.get("WEBGL_lose_context");P&&P.loseContext()},this.forceContextRestore=function(){let P=Ve.get("WEBGL_lose_context");P&&P.restoreContext()},this.getPixelRatio=function(){return ee},this.setPixelRatio=function(P){P!==void 0&&(ee=P,this.setSize(Y,ie,!1))},this.getSize=function(P){return P.set(Y,ie)},this.setSize=function(P,L,O=!0){if(Pe.isPresenting){Te("WebGLRenderer: Can't change size while VR device is presenting.");return}Y=P,ie=L,t.width=Math.floor(P*ee),t.height=Math.floor(L*ee),O===!0&&(t.style.width=P+"px",t.style.height=L+"px"),y!==null&&y.setSize(t.width,t.height),this.setViewport(0,0,P,L)},this.getDrawingBufferSize=function(P){return P.set(Y*ee,ie*ee).floor()},this.setDrawingBufferSize=function(P,L,O){Y=P,ie=L,ee=O,t.width=Math.floor(P*O),t.height=Math.floor(L*O),this.setViewport(0,0,P,L)},this.setEffects=function(P){if(w===Ot){Be("WebGLRenderer: setEffects() requires outputBufferType set to HalfFloatType or FloatType.");return}if(P){for(let L=0;L<P.length;L++)if(P[L].isOutputPass===!0){Te("WebGLRenderer: OutputPass is not needed in setEffects(). Tone mapping and color space conversion are applied automatically.");break}}y.setEffects(P||[])},this.getCurrentViewport=function(P){return P.copy(le)},this.getViewport=function(P){return P.copy(_e)},this.setViewport=function(P,L,O,z){P.isVector4?_e.set(P.x,P.y,P.z,P.w):_e.set(P,L,O,z),p.viewport(le.copy(_e).multiplyScalar(ee).round())},this.getScissor=function(P){return P.copy(rt)},this.setScissor=function(P,L,O,z){P.isVector4?rt.set(P.x,P.y,P.z,P.w):rt.set(P,L,O,z),p.scissor(me.copy(rt).multiplyScalar(ee).round())},this.getScissorTest=function(){return se},this.setScissorTest=function(P){p.setScissorTest(se=P)},this.setOpaqueSort=function(P){Ee=P},this.setTransparentSort=function(P){Ie=P},this.getClearColor=function(P){return P.copy(Ue.getClearColor())},this.setClearColor=function(){Ue.setClearColor(...arguments)},this.getClearAlpha=function(){return Ue.getClearAlpha()},this.setClearAlpha=function(){Ue.setClearAlpha(...arguments)},this.clear=function(P=!0,L=!0,O=!0){let z=0;if(P){let k=!1;if(K!==null){let fe=K.texture.format;k=m.has(fe)}if(k){let fe=K.texture.type,ve=u.has(fe),de=Ue.getClearColor(),we=Ue.getClearAlpha(),Me=de.r,Fe=de.g,Qe=de.b;ve?(_[0]=Me,_[1]=Fe,_[2]=Qe,_[3]=we,D.clearBufferuiv(D.COLOR,0,_)):(T[0]=Me,T[1]=Fe,T[2]=Qe,T[3]=we,D.clearBufferiv(D.COLOR,0,T))}else z|=D.COLOR_BUFFER_BIT}L&&(z|=D.DEPTH_BUFFER_BIT,this.state.buffers.depth.setMask(!0)),O&&(z|=D.STENCIL_BUFFER_BIT,this.state.buffers.stencil.setMask(4294967295)),z!==0&&D.clear(z)},this.clearColor=function(){this.clear(!0,!1,!1)},this.clearDepth=function(){this.clear(!1,!0,!1)},this.clearStencil=function(){this.clear(!1,!1,!0)},this.setNodesHandler=function(P){P.setRenderer(this),F=P},this.dispose=function(){t.removeEventListener("webglcontextlost",ht,!1),t.removeEventListener("webglcontextrestored",et,!1),t.removeEventListener("webglcontextcreationerror",hn,!1),Ue.dispose(),he.dispose(),Ae.dispose(),Q.dispose(),ne.dispose(),V.dispose(),pe.dispose(),q.dispose(),te.dispose(),Pe.dispose(),Pe.removeEventListener("sessionstart",UA),Pe.removeEventListener("sessionend",FA),si.stop()};function ht(P){P.preventDefault(),hs("WebGLRenderer: Context Lost."),E=!0}function et(){hs("WebGLRenderer: Context Restored."),E=!1;let P=R.autoReset,L=Se.enabled,O=Se.autoUpdate,z=Se.needsUpdate,k=Se.type;Ce(),R.autoReset=P,Se.enabled=L,Se.autoUpdate=O,Se.needsUpdate=z,Se.type=k}function hn(P){Be("WebGLRenderer: A WebGL context could not be created. Reason: ",P.statusMessage)}function un(P){let L=P.target;L.removeEventListener("dispose",un),Ql(L)}function Ql(P){Ol(P),Q.remove(P)}function Ol(P){let L=Q.get(P).programs;L!==void 0&&(L.forEach(function(O){te.releaseProgram(O)}),P.isShaderMaterial&&te.releaseShaderCache(P))}this.renderBufferDirect=function(P,L,O,z,k,fe){L===null&&(L=wt);let ve=k.isMesh&&k.matrixWorld.determinantAffine()<0,de=Wl(P,L,O,z,k);p.setMaterial(z,ve);let we=O.index,Me=1;if(z.wireframe===!0){if(we=Z.getWireframeAttribute(O),we===void 0)return;Me=2}let Fe=O.drawRange,Qe=O.attributes.position,ye=Fe.start*Me,Xe=(Fe.start+Fe.count)*Me;fe!==null&&(ye=Math.max(ye,fe.start*Me),Xe=Math.min(Xe,(fe.start+fe.count)*Me)),we!==null?(ye=Math.max(ye,0),Xe=Math.min(Xe,we.count)):Qe!=null&&(ye=Math.max(ye,0),Xe=Math.min(Xe,Qe.count));let pt=Xe-ye;if(pt<0||pt===1/0)return;pe.setup(k,z,de,O,we);let ut,qe=ae;if(we!==null&&(ut=re.get(we),qe=X,qe.setIndex(ut)),k.isMesh)z.wireframe===!0?(p.setLineWidth(z.wireframeLinewidth*At()),qe.setMode(D.LINES)):qe.setMode(D.TRIANGLES);else if(k.isLine){let Et=z.linewidth;Et===void 0&&(Et=1),p.setLineWidth(Et*At()),k.isLineSegments?qe.setMode(D.LINES):k.isLineLoop?qe.setMode(D.LINE_LOOP):qe.setMode(D.LINE_STRIP)}else k.isPoints?qe.setMode(D.POINTS):k.isSprite&&qe.setMode(D.TRIANGLES);if(k.isBatchedMesh)if(Ve.get("WEBGL_multi_draw"))qe.renderMultiDraw(k._multiDrawStarts,k._multiDrawCounts,k._multiDrawCount);else{let Et=k._multiDrawStarts,ge=k._multiDrawCounts,Gt=k._multiDrawCount,je=we?re.get(we).bytesPerElement:1,Xt=Q.get(z).currentProgram.getUniforms();for(let dn=0;dn<Gt;dn++)Xt.setValue(D,"_gl_DrawID",dn),qe.render(Et[dn]/je,ge[dn])}else if(k.isInstancedMesh)qe.renderInstances(ye,pt,k.count);else if(O.isInstancedBufferGeometry){let Et=O._maxInstanceCount!==void 0?O._maxInstanceCount:1/0,ge=Math.min(O.instanceCount,Et);qe.renderInstances(ye,pt,ge)}else qe.render(ye,pt)};function RA(P,L,O){P.transparent===!0&&P.side===Kt&&P.forceSinglePass===!1?(P.side=gt,P.needsUpdate=!0,Xs(P,L,O),P.side=Qt,P.needsUpdate=!0,Xs(P,L,O),P.side=Kt):Xs(P,L,O)}this.compile=function(P,L,O=null){O===null&&(O=P),M=Ae.get(O),M.init(L),g.push(M),O.traverseVisible(function(k){k.isLight&&k.layers.test(L.layers)&&(M.pushLight(k),k.castShadow&&M.pushShadow(k))}),P!==O&&P.traverseVisible(function(k){k.isLight&&k.layers.test(L.layers)&&(M.pushLight(k),k.castShadow&&M.pushShadow(k))}),M.setupLights();let z=new Set;return P.traverse(function(k){if(!(k.isMesh||k.isPoints||k.isLine||k.isSprite))return;let fe=k.material;if(fe)if(Array.isArray(fe))for(let ve=0;ve<fe.length;ve++){let de=fe[ve];RA(de,O,k),z.add(de)}else RA(fe,O,k),z.add(fe)}),M=g.pop(),z},this.compileAsync=function(P,L,O=null){let z=this.compile(P,L,O);return new Promise(k=>{function fe(){if(z.forEach(function(ve){Q.get(ve).currentProgram.isReady()&&z.delete(ve)}),z.size===0){k(P);return}setTimeout(fe,10)}Ve.get("KHR_parallel_shader_compile")!==null?fe():setTimeout(fe,10)})};let to=null;function Hl(P){to&&to(P)}function UA(){si.stop()}function FA(){si.start()}let si=new Pl;si.setAnimationLoop(Hl),typeof self<"u"&&si.setContext(self),this.setAnimationLoop=function(P){to=P,Pe.setAnimationLoop(P),P===null?si.stop():si.start()},Pe.addEventListener("sessionstart",UA),Pe.addEventListener("sessionend",FA),this.render=function(P,L){if(L!==void 0&&L.isCamera!==!0){Be("WebGLRenderer.render: camera is not an instance of THREE.Camera.");return}if(E===!0)return;F!==null&&F.renderStart(P,L);let O=Pe.enabled===!0&&Pe.isPresenting===!0,z=y!==null&&(K===null||O)&&y.begin(B,K);if(P.matrixWorldAutoUpdate===!0&&P.updateMatrixWorld(),L.parent===null&&L.matrixWorldAutoUpdate===!0&&L.updateMatrixWorld(),Pe.enabled===!0&&Pe.isPresenting===!0&&(y===null||y.isCompositing()===!1)&&(Pe.cameraAutoUpdate===!0&&Pe.updateCamera(L),L=Pe.getCamera()),P.isScene===!0&&P.onBeforeRender(B,P,L,K),M=Ae.get(P,g.length),M.init(L),M.state.textureUnits=G.getTextureUnits(),g.push(M),ct.multiplyMatrices(L.projectionMatrix,L.matrixWorldInverse),De.setFromProjectionMatrix(ct,cn,L.reversedDepth),Ne=this.localClippingEnabled,ze=be.init(this.clippingPlanes,Ne),b=he.get(P,S.length),b.init(),S.push(b),Pe.enabled===!0&&Pe.isPresenting===!0){let ve=B.xr.getDepthSensingMesh();ve!==null&&no(ve,L,-1/0,B.sortObjects)}no(P,L,0,B.sortObjects),b.finish(),B.sortObjects===!0&&b.sort(Ee,Ie,L.reversedDepth),at=Pe.enabled===!1||Pe.isPresenting===!1||Pe.hasDepthSensing()===!1,at&&Ue.addToRenderList(b,P),this.info.render.frame++,this.info.autoReset===!0&&this.info.reset(),ze===!0&&be.beginShadows();let k=M.state.shadowsArray;if(Se.render(k,P,L),ze===!0&&be.endShadows(),(z&&y.hasRenderPass())===!1){let ve=b.opaque,de=b.transmissive;if(M.setupLights(),L.isArrayCamera){let we=L.cameras;if(de.length>0)for(let Me=0,Fe=we.length;Me<Fe;Me++){let Qe=we[Me];NA(ve,de,P,Qe)}at&&Ue.render(P);for(let Me=0,Fe=we.length;Me<Fe;Me++){let Qe=we[Me];zA(b,P,Qe,Qe.viewport)}}else de.length>0&&NA(ve,de,P,L),at&&Ue.render(P),zA(b,P,L)}K!==null&&H===0&&(G.updateMultisampleRenderTarget(K),G.updateRenderTargetMipmap(K)),z&&y.end(B),P.isScene===!0&&P.onAfterRender(B,P,L),pe.resetDefaultState(),$=-1,oe=null,g.pop(),g.length>0?(M=g[g.length-1],G.setTextureUnits(M.state.textureUnits),ze===!0&&be.setGlobalState(B.clippingPlanes,M.state.camera)):M=null,S.pop(),S.length>0?b=S[S.length-1]:b=null,F!==null&&F.renderEnd()};function no(P,L,O,z){if(P.visible===!1)return;if(P.layers.test(L.layers)){if(P.isGroup)O=P.renderOrder;else if(P.isLOD)P.autoUpdate===!0&&P.update(L);else if(P.isLightProbeGrid)M.pushLightProbeGrid(P);else if(P.isLight)M.pushLight(P),P.castShadow&&M.pushShadow(P);else if(P.isSprite){if(!P.frustumCulled||De.intersectsSprite(P)){z&&lt.setFromMatrixPosition(P.matrixWorld).applyMatrix4(ct);let ve=V.update(P),de=P.material;de.visible&&b.push(P,ve,de,O,lt.z,null)}}else if((P.isMesh||P.isLine||P.isPoints)&&(!P.frustumCulled||De.intersectsObject(P))){let ve=V.update(P),de=P.material;if(z&&(P.boundingSphere!==void 0?(P.boundingSphere===null&&P.computeBoundingSphere(),lt.copy(P.boundingSphere.center)):(ve.boundingSphere===null&&ve.computeBoundingSphere(),lt.copy(ve.boundingSphere.center)),lt.applyMatrix4(P.matrixWorld).applyMatrix4(ct)),Array.isArray(de)){let we=ve.groups;for(let Me=0,Fe=we.length;Me<Fe;Me++){let Qe=we[Me],ye=de[Qe.materialIndex];ye&&ye.visible&&b.push(P,ve,ye,O,lt.z,Qe)}}else de.visible&&b.push(P,ve,de,O,lt.z,null)}}let fe=P.children;for(let ve=0,de=fe.length;ve<de;ve++)no(fe[ve],L,O,z)}function zA(P,L,O,z){let{opaque:k,transmissive:fe,transparent:ve}=P;M.setupLightsView(O),ze===!0&&be.setGlobalState(B.clippingPlanes,O),z&&p.viewport(le.copy(z)),k.length>0&&Ys(k,L,O),fe.length>0&&Ys(fe,L,O),ve.length>0&&Ys(ve,L,O),p.buffers.depth.setTest(!0),p.buffers.depth.setMask(!0),p.buffers.color.setMask(!0),p.setPolygonOffset(!1)}function NA(P,L,O,z){if((O.isScene===!0?O.overrideMaterial:null)!==null)return;if(M.state.transmissionRenderTarget[z.id]===void 0){let ye=Ve.has("EXT_color_buffer_half_float")||Ve.has("EXT_color_buffer_float");M.state.transmissionRenderTarget[z.id]=new Ut(1,1,{generateMipmaps:!0,type:ye?nn:Ot,minFilter:Xn,samples:Math.max(4,x.samples),stencilBuffer:r,resolveDepthBuffer:!1,resolveStencilBuffer:!1,colorSpace:Oe.workingColorSpace})}let fe=M.state.transmissionRenderTarget[z.id],ve=z.viewport||le;fe.setSize(ve.z*B.transmissionResolutionScale,ve.w*B.transmissionResolutionScale);let de=B.getRenderTarget(),we=B.getActiveCubeFace(),Me=B.getActiveMipmapLevel();B.setRenderTarget(fe),B.getClearColor(st),Ze=B.getClearAlpha(),Ze<1&&B.setClearColor(16777215,.5),B.clear(),at&&Ue.render(O);let Fe=B.toneMapping;B.toneMapping=Yt;let Qe=z.viewport;if(z.viewport!==void 0&&(z.viewport=void 0),M.setupLightsView(z),ze===!0&&be.setGlobalState(B.clippingPlanes,z),Ys(P,O,z),G.updateMultisampleRenderTarget(fe),G.updateRenderTargetMipmap(fe),Ve.has("WEBGL_multisampled_render_to_texture")===!1){let ye=!1;for(let Xe=0,pt=L.length;Xe<pt;Xe++){let ut=L[Xe],{object:qe,geometry:Et,material:ge,group:Gt}=ut;if(ge.side===Kt&&qe.layers.test(z.layers)){let je=ge.side;ge.side=gt,ge.needsUpdate=!0,kA(qe,O,z,Et,ge,Gt),ge.side=je,ge.needsUpdate=!0,ye=!0}}ye===!0&&(G.updateMultisampleRenderTarget(fe),G.updateRenderTargetMipmap(fe))}B.setRenderTarget(de,we,Me),B.setClearColor(st,Ze),Qe!==void 0&&(z.viewport=Qe),B.toneMapping=Fe}function Ys(P,L,O){let z=L.isScene===!0?L.overrideMaterial:null;for(let k=0,fe=P.length;k<fe;k++){let ve=P[k],{object:de,geometry:we,group:Me}=ve,Fe=ve.material;Fe.allowOverride===!0&&z!==null&&(Fe=z),de.layers.test(O.layers)&&kA(de,L,O,we,Fe,Me)}}function kA(P,L,O,z,k,fe){P.onBeforeRender(B,L,O,z,k,fe),P.modelViewMatrix.multiplyMatrices(O.matrixWorldInverse,P.matrixWorld),P.normalMatrix.getNormalMatrix(P.modelViewMatrix),k.onBeforeRender(B,L,O,z,P,fe),k.transparent===!0&&k.side===Kt&&k.forceSinglePass===!1?(k.side=gt,k.needsUpdate=!0,B.renderBufferDirect(O,L,z,k,P,fe),k.side=Qt,k.needsUpdate=!0,B.renderBufferDirect(O,L,z,k,P,fe),k.side=Kt):B.renderBufferDirect(O,L,z,k,P,fe),P.onAfterRender(B,L,O,z,k,fe)}function Xs(P,L,O){L.isScene!==!0&&(L=wt);let z=Q.get(P),k=M.state.lights,fe=M.state.shadowsArray,ve=k.state.version,de=te.getParameters(P,k.state,fe,L,O,M.state.lightProbeGridArray),we=te.getProgramCacheKey(de),Me=z.programs;z.environment=P.isMeshStandardMaterial||P.isMeshLambertMaterial||P.isMeshPhongMaterial?L.environment:null,z.fog=L.fog;let Fe=P.isMeshStandardMaterial||P.isMeshLambertMaterial&&!P.envMap||P.isMeshPhongMaterial&&!P.envMap;z.envMap=ne.get(P.envMap||z.environment,Fe),z.envMapRotation=z.environment!==null&&P.envMap===null?L.environmentRotation:P.envMapRotation,Me===void 0&&(P.addEventListener("dispose",un),Me=new Map,z.programs=Me);let Qe=Me.get(we);if(Qe!==void 0){if(z.currentProgram===Qe&&z.lightsStateVersion===ve)return OA(P,de),Qe}else de.uniforms=te.getUniforms(P),F!==null&&P.isNodeMaterial&&F.build(P,O,de),P.onBeforeCompile(de,B),Qe=te.acquireProgram(de,we),Me.set(we,Qe),z.uniforms=de.uniforms;let ye=z.uniforms;return(!P.isShaderMaterial&&!P.isRawShaderMaterial||P.clipping===!0)&&(ye.clippingPlanes=be.uniform),OA(P,de),z.needsLights=jl(P),z.lightsStateVersion=ve,z.needsLights&&(ye.ambientLightColor.value=k.state.ambient,ye.lightProbe.value=k.state.probe,ye.directionalLights.value=k.state.directional,ye.directionalLightShadows.value=k.state.directionalShadow,ye.spotLights.value=k.state.spot,ye.spotLightShadows.value=k.state.spotShadow,ye.rectAreaLights.value=k.state.rectArea,ye.ltc_1.value=k.state.rectAreaLTC1,ye.ltc_2.value=k.state.rectAreaLTC2,ye.pointLights.value=k.state.point,ye.pointLightShadows.value=k.state.pointShadow,ye.hemisphereLights.value=k.state.hemi,ye.directionalShadowMatrix.value=k.state.directionalShadowMatrix,ye.spotLightMatrix.value=k.state.spotLightMatrix,ye.spotLightMap.value=k.state.spotLightMap,ye.pointShadowMatrix.value=k.state.pointShadowMatrix),z.lightProbeGrid=M.state.lightProbeGridArray.length>0,z.currentProgram=Qe,z.uniformsList=null,Qe}function QA(P){if(P.uniformsList===null){let L=P.currentProgram.getUniforms();P.uniformsList=Ji.seqWithValue(L.seq,P.uniforms)}return P.uniformsList}function OA(P,L){let O=Q.get(P);O.outputColorSpace=L.outputColorSpace,O.batching=L.batching,O.batchingColor=L.batchingColor,O.instancing=L.instancing,O.instancingColor=L.instancingColor,O.instancingMorph=L.instancingMorph,O.skinning=L.skinning,O.morphTargets=L.morphTargets,O.morphNormals=L.morphNormals,O.morphColors=L.morphColors,O.morphTargetsCount=L.morphTargetsCount,O.numClippingPlanes=L.numClippingPlanes,O.numIntersection=L.numClipIntersection,O.vertexAlphas=L.vertexAlphas,O.vertexTangents=L.vertexTangents,O.toneMapping=L.toneMapping}function Gl(P,L){if(P.length===0)return null;if(P.length===1)return P[0].texture!==null?P[0]:null;C.setFromMatrixPosition(L.matrixWorld);for(let O=0,z=P.length;O<z;O++){let k=P[O];if(k.texture!==null&&k.boundingBox.containsPoint(C))return k}return null}function Wl(P,L,O,z,k){L.isScene!==!0&&(L=wt),G.resetTextureUnits();let fe=L.fog,ve=z.isMeshStandardMaterial||z.isMeshLambertMaterial||z.isMeshPhongMaterial?L.environment:null,de=K===null?B.outputColorSpace:K.isXRRenderTarget===!0?K.texture.colorSpace:Oe.workingColorSpace,we=z.isMeshStandardMaterial||z.isMeshLambertMaterial&&!z.envMap||z.isMeshPhongMaterial&&!z.envMap,Me=ne.get(z.envMap||ve,we),Fe=z.vertexColors===!0&&!!O.attributes.color&&O.attributes.color.itemSize===4,Qe=!!O.attributes.tangent&&(!!z.normalMap||z.anisotropy>0),ye=!!O.morphAttributes.position,Xe=!!O.morphAttributes.normal,pt=!!O.morphAttributes.color,ut=Yt;z.toneMapped&&(K===null||K.isXRRenderTarget===!0)&&(ut=B.toneMapping);let qe=O.morphAttributes.position||O.morphAttributes.normal||O.morphAttributes.color,Et=qe!==void 0?qe.length:0,ge=Q.get(z),Gt=M.state.lights;if(ze===!0&&(Ne===!0||P!==oe)){let tt=P===oe&&z.id===$;be.setState(z,P,tt)}let je=!1;z.version===ge.__version?(ge.needsLights&&ge.lightsStateVersion!==Gt.state.version||ge.outputColorSpace!==de||k.isBatchedMesh&&ge.batching===!1||!k.isBatchedMesh&&ge.batching===!0||k.isBatchedMesh&&ge.batchingColor===!0&&k.colorTexture===null||k.isBatchedMesh&&ge.batchingColor===!1&&k.colorTexture!==null||k.isInstancedMesh&&ge.instancing===!1||!k.isInstancedMesh&&ge.instancing===!0||k.isSkinnedMesh&&ge.skinning===!1||!k.isSkinnedMesh&&ge.skinning===!0||k.isInstancedMesh&&ge.instancingColor===!0&&k.instanceColor===null||k.isInstancedMesh&&ge.instancingColor===!1&&k.instanceColor!==null||k.isInstancedMesh&&ge.instancingMorph===!0&&k.morphTexture===null||k.isInstancedMesh&&ge.instancingMorph===!1&&k.morphTexture!==null||ge.envMap!==Me||z.fog===!0&&ge.fog!==fe||ge.numClippingPlanes!==void 0&&(ge.numClippingPlanes!==be.numPlanes||ge.numIntersection!==be.numIntersection)||ge.vertexAlphas!==Fe||ge.vertexTangents!==Qe||ge.morphTargets!==ye||ge.morphNormals!==Xe||ge.morphColors!==pt||ge.toneMapping!==ut||ge.morphTargetsCount!==Et||!!ge.lightProbeGrid!=M.state.lightProbeGridArray.length>0)&&(je=!0):(je=!0,ge.__version=z.version);let Xt=ge.currentProgram;je===!0&&(Xt=Xs(z,L,k),F&&z.isNodeMaterial&&F.onUpdateProgram(z,Xt,ge));let dn=!1,Rn=!1,xi=!1,$e=Xt.getUniforms(),mt=ge.uniforms;if(p.useProgram(Xt.program)&&(dn=!0,Rn=!0,xi=!0),z.id!==$&&($=z.id,Rn=!0),ge.needsLights){let tt=Gl(M.state.lightProbeGridArray,k);ge.lightProbeGrid!==tt&&(ge.lightProbeGrid=tt,Rn=!0)}if(dn||oe!==P){p.buffers.depth.getReversed()&&P.reversedDepth!==!0&&(P._reversedDepth=!0,P.updateProjectionMatrix()),$e.setValue(D,"projectionMatrix",P.projectionMatrix),$e.setValue(D,"viewMatrix",P.matrixWorldInverse);let Fn=$e.map.cameraPosition;Fn!==void 0&&Fn.setValue(D,ft.setFromMatrixPosition(P.matrixWorld)),x.logarithmicDepthBuffer&&$e.setValue(D,"logDepthBufFC",2/(Math.log(P.far+1)/Math.LN2)),(z.isMeshPhongMaterial||z.isMeshToonMaterial||z.isMeshLambertMaterial||z.isMeshBasicMaterial||z.isMeshStandardMaterial||z.isShaderMaterial)&&$e.setValue(D,"isOrthographic",P.isOrthographicCamera===!0),oe!==P&&(oe=P,Rn=!0,xi=!0)}if(ge.needsLights&&(Gt.state.directionalShadowMap.length>0&&$e.setValue(D,"directionalShadowMap",Gt.state.directionalShadowMap,G),Gt.state.spotShadowMap.length>0&&$e.setValue(D,"spotShadowMap",Gt.state.spotShadowMap,G),Gt.state.pointShadowMap.length>0&&$e.setValue(D,"pointShadowMap",Gt.state.pointShadowMap,G)),k.isSkinnedMesh){$e.setOptional(D,k,"bindMatrix"),$e.setOptional(D,k,"bindMatrixInverse");let tt=k.skeleton;tt&&(tt.boneTexture===null&&tt.computeBoneTexture(),$e.setValue(D,"boneTexture",tt.boneTexture,G))}k.isBatchedMesh&&($e.setOptional(D,k,"batchingTexture"),$e.setValue(D,"batchingTexture",k._matricesTexture,G),$e.setOptional(D,k,"batchingIdTexture"),$e.setValue(D,"batchingIdTexture",k._indirectTexture,G),$e.setOptional(D,k,"batchingColorTexture"),k._colorsTexture!==null&&$e.setValue(D,"batchingColorTexture",k._colorsTexture,G));let Un=O.morphAttributes;if((Un.position!==void 0||Un.normal!==void 0||Un.color!==void 0)&&I.update(k,O,Xt),(Rn||ge.receiveShadow!==k.receiveShadow)&&(ge.receiveShadow=k.receiveShadow,$e.setValue(D,"receiveShadow",k.receiveShadow)),(z.isMeshStandardMaterial||z.isMeshLambertMaterial||z.isMeshPhongMaterial)&&z.envMap===null&&L.environment!==null&&(mt.envMapIntensity.value=L.environmentIntensity),mt.dfgLUT!==void 0&&(mt.dfgLUT.value=Fm()),Rn){if($e.setValue(D,"toneMappingExposure",B.toneMappingExposure),ge.needsLights&&Zl(mt,xi),fe&&z.fog===!0&&xe.refreshFogUniforms(mt,fe),xe.refreshMaterialUniforms(mt,z,ee,ie,M.state.transmissionRenderTarget[P.id]),ge.needsLights&&ge.lightProbeGrid){let tt=ge.lightProbeGrid;mt.probesSH.value=tt.texture,mt.probesMin.value.copy(tt.boundingBox.min),mt.probesMax.value.copy(tt.boundingBox.max),mt.probesResolution.value.copy(tt.resolution)}Ji.upload(D,QA(ge),mt,G)}if(z.isShaderMaterial&&z.uniformsNeedUpdate===!0&&(Ji.upload(D,QA(ge),mt,G),z.uniformsNeedUpdate=!1),z.isSpriteMaterial&&$e.setValue(D,"center",k.center),$e.setValue(D,"modelViewMatrix",k.modelViewMatrix),$e.setValue(D,"normalMatrix",k.normalMatrix),$e.setValue(D,"modelMatrix",k.matrixWorld),z.uniformsGroups!==void 0){let tt=z.uniformsGroups;for(let Fn=0,Mi=tt.length;Fn<Mi;Fn++){let HA=tt[Fn];q.update(HA,Xt),q.bind(HA,Xt)}}return Xt}function Zl(P,L){P.ambientLightColor.needsUpdate=L,P.lightProbe.needsUpdate=L,P.directionalLights.needsUpdate=L,P.directionalLightShadows.needsUpdate=L,P.pointLights.needsUpdate=L,P.pointLightShadows.needsUpdate=L,P.spotLights.needsUpdate=L,P.spotLightShadows.needsUpdate=L,P.rectAreaLights.needsUpdate=L,P.hemisphereLights.needsUpdate=L}function jl(P){return P.isMeshLambertMaterial||P.isMeshToonMaterial||P.isMeshPhongMaterial||P.isMeshStandardMaterial||P.isShadowMaterial||P.isShaderMaterial&&P.lights===!0}this.getActiveCubeFace=function(){return W},this.getActiveMipmapLevel=function(){return H},this.getRenderTarget=function(){return K},this.setRenderTargetTextures=function(P,L,O){let z=Q.get(P);z.__autoAllocateDepthBuffer=P.resolveDepthBuffer===!1,z.__autoAllocateDepthBuffer===!1&&(z.__useRenderToTexture=!1),Q.get(P.texture).__webglTexture=L,Q.get(P.depthTexture).__webglTexture=z.__autoAllocateDepthBuffer?void 0:O,z.__hasExternalTextures=!0},this.setRenderTargetFramebuffer=function(P,L){let O=Q.get(P);O.__webglFramebuffer=L,O.__useDefaultFramebuffer=L===void 0},this.setRenderTarget=function(P,L=0,O=0){K=P,W=L,H=O;let z=null,k=!1,fe=!1;if(P){let de=Q.get(P);if(de.__useDefaultFramebuffer!==void 0){p.bindFramebuffer(D.FRAMEBUFFER,de.__webglFramebuffer),le.copy(P.viewport),me.copy(P.scissor),We=P.scissorTest,p.viewport(le),p.scissor(me),p.setScissorTest(We),$=-1;return}else if(de.__webglFramebuffer===void 0)G.setupRenderTarget(P);else if(de.__hasExternalTextures)G.rebindTextures(P,Q.get(P.texture).__webglTexture,Q.get(P.depthTexture).__webglTexture);else if(P.depthBuffer){let Fe=P.depthTexture;if(de.__boundDepthTexture!==Fe){if(Fe!==null&&Q.has(Fe)&&(P.width!==Fe.image.width||P.height!==Fe.image.height))throw new Error("THREE.WebGLRenderer: Attached DepthTexture is initialized to the incorrect size.");G.setupDepthRenderbuffer(P)}}let we=P.texture;(we.isData3DTexture||we.isDataArrayTexture||we.isCompressedArrayTexture)&&(fe=!0);let Me=Q.get(P).__webglFramebuffer;P.isWebGLCubeRenderTarget?(Array.isArray(Me[L])?z=Me[L][O]:z=Me[L],k=!0):P.samples>0&&G.useMultisampledRTT(P)===!1?z=Q.get(P).__webglMultisampledFramebuffer:Array.isArray(Me)?z=Me[O]:z=Me,le.copy(P.viewport),me.copy(P.scissor),We=P.scissorTest}else le.copy(_e).multiplyScalar(ee).floor(),me.copy(rt).multiplyScalar(ee).floor(),We=se;if(O!==0&&(z=j),p.bindFramebuffer(D.FRAMEBUFFER,z)&&p.drawBuffers(P,z),p.viewport(le),p.scissor(me),p.setScissorTest(We),k){let de=Q.get(P.texture);D.framebufferTexture2D(D.FRAMEBUFFER,D.COLOR_ATTACHMENT0,D.TEXTURE_CUBE_MAP_POSITIVE_X+L,de.__webglTexture,O)}else if(fe){let de=L;for(let we=0;we<P.textures.length;we++){let Me=Q.get(P.textures[we]);D.framebufferTextureLayer(D.FRAMEBUFFER,D.COLOR_ATTACHMENT0+we,Me.__webglTexture,O,de)}}else if(P!==null&&O!==0){let de=Q.get(P.texture);D.framebufferTexture2D(D.FRAMEBUFFER,D.COLOR_ATTACHMENT0,D.TEXTURE_2D,de.__webglTexture,O)}$=-1},this.readRenderTargetPixels=function(P,L,O,z,k,fe,ve,de=0){if(!(P&&P.isWebGLRenderTarget)){Be("WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");return}let we=Q.get(P).__webglFramebuffer;if(P.isWebGLCubeRenderTarget&&ve!==void 0&&(we=we[ve]),we){p.bindFramebuffer(D.FRAMEBUFFER,we);try{let Me=P.textures[de],Fe=Me.format,Qe=Me.type;if(P.textures.length>1&&D.readBuffer(D.COLOR_ATTACHMENT0+de),!x.textureFormatReadable(Fe)){Be("WebGLRenderer.readRenderTargetPixels: renderTarget is not in RGBA or implementation defined format.");return}if(!x.textureTypeReadable(Qe)){Be("WebGLRenderer.readRenderTargetPixels: renderTarget is not in UnsignedByteType or implementation defined type.");return}L>=0&&L<=P.width-z&&O>=0&&O<=P.height-k&&D.readPixels(L,O,z,k,ce.convert(Fe),ce.convert(Qe),fe)}finally{let Me=K!==null?Q.get(K).__webglFramebuffer:null;p.bindFramebuffer(D.FRAMEBUFFER,Me)}}},this.readRenderTargetPixelsAsync=async function(P,L,O,z,k,fe,ve,de=0){if(!(P&&P.isWebGLRenderTarget))throw new Error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");let we=Q.get(P).__webglFramebuffer;if(P.isWebGLCubeRenderTarget&&ve!==void 0&&(we=we[ve]),we)if(L>=0&&L<=P.width-z&&O>=0&&O<=P.height-k){p.bindFramebuffer(D.FRAMEBUFFER,we);let Me=P.textures[de],Fe=Me.format,Qe=Me.type;if(P.textures.length>1&&D.readBuffer(D.COLOR_ATTACHMENT0+de),!x.textureFormatReadable(Fe))throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in RGBA or implementation defined format.");if(!x.textureTypeReadable(Qe))throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in UnsignedByteType or implementation defined type.");let ye=D.createBuffer();D.bindBuffer(D.PIXEL_PACK_BUFFER,ye),D.bufferData(D.PIXEL_PACK_BUFFER,fe.byteLength,D.STREAM_READ),D.readPixels(L,O,z,k,ce.convert(Fe),ce.convert(Qe),0);let Xe=K!==null?Q.get(K).__webglFramebuffer:null;p.bindFramebuffer(D.FRAMEBUFFER,Xe);let pt=D.fenceSync(D.SYNC_GPU_COMMANDS_COMPLETE,0);return D.flush(),await jc(D,pt,4),D.bindBuffer(D.PIXEL_PACK_BUFFER,ye),D.getBufferSubData(D.PIXEL_PACK_BUFFER,0,fe),D.deleteBuffer(ye),D.deleteSync(pt),fe}else throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: requested read bounds are out of range.")},this.copyFramebufferToTexture=function(P,L=null,O=0){let z=Math.pow(2,-O),k=Math.floor(P.image.width*z),fe=Math.floor(P.image.height*z),ve=L!==null?L.x:0,de=L!==null?L.y:0;G.setTexture2D(P,0),D.copyTexSubImage2D(D.TEXTURE_2D,O,0,0,ve,de,k,fe),p.unbindTexture()},this.copyTextureToTexture=function(P,L,O=null,z=null,k=0,fe=0){let ve,de,we,Me,Fe,Qe,ye,Xe,pt,ut=P.isCompressedTexture?P.mipmaps[fe]:P.image;if(O!==null)ve=O.max.x-O.min.x,de=O.max.y-O.min.y,we=O.isBox3?O.max.z-O.min.z:1,Me=O.min.x,Fe=O.min.y,Qe=O.isBox3?O.min.z:0;else{let mt=Math.pow(2,-k);ve=Math.floor(ut.width*mt),de=Math.floor(ut.height*mt),P.isDataArrayTexture?we=ut.depth:P.isData3DTexture?we=Math.floor(ut.depth*mt):we=1,Me=0,Fe=0,Qe=0}z!==null?(ye=z.x,Xe=z.y,pt=z.z):(ye=0,Xe=0,pt=0);let qe=ce.convert(L.format),Et=ce.convert(L.type),ge;L.isData3DTexture?(G.setTexture3D(L,0),ge=D.TEXTURE_3D):L.isDataArrayTexture||L.isCompressedArrayTexture?(G.setTexture2DArray(L,0),ge=D.TEXTURE_2D_ARRAY):(G.setTexture2D(L,0),ge=D.TEXTURE_2D),p.activeTexture(D.TEXTURE0),p.pixelStorei(D.UNPACK_FLIP_Y_WEBGL,L.flipY),p.pixelStorei(D.UNPACK_PREMULTIPLY_ALPHA_WEBGL,L.premultiplyAlpha),p.pixelStorei(D.UNPACK_ALIGNMENT,L.unpackAlignment);let Gt=p.getParameter(D.UNPACK_ROW_LENGTH),je=p.getParameter(D.UNPACK_IMAGE_HEIGHT),Xt=p.getParameter(D.UNPACK_SKIP_PIXELS),dn=p.getParameter(D.UNPACK_SKIP_ROWS),Rn=p.getParameter(D.UNPACK_SKIP_IMAGES);p.pixelStorei(D.UNPACK_ROW_LENGTH,ut.width),p.pixelStorei(D.UNPACK_IMAGE_HEIGHT,ut.height),p.pixelStorei(D.UNPACK_SKIP_PIXELS,Me),p.pixelStorei(D.UNPACK_SKIP_ROWS,Fe),p.pixelStorei(D.UNPACK_SKIP_IMAGES,Qe);let xi=P.isDataArrayTexture||P.isData3DTexture,$e=L.isDataArrayTexture||L.isData3DTexture;if(P.isDepthTexture){let mt=Q.get(P),Un=Q.get(L),tt=Q.get(mt.__renderTarget),Fn=Q.get(Un.__renderTarget);p.bindFramebuffer(D.READ_FRAMEBUFFER,tt.__webglFramebuffer),p.bindFramebuffer(D.DRAW_FRAMEBUFFER,Fn.__webglFramebuffer);for(let Mi=0;Mi<we;Mi++)xi&&(D.framebufferTextureLayer(D.READ_FRAMEBUFFER,D.COLOR_ATTACHMENT0,Q.get(P).__webglTexture,k,Qe+Mi),D.framebufferTextureLayer(D.DRAW_FRAMEBUFFER,D.COLOR_ATTACHMENT0,Q.get(L).__webglTexture,fe,pt+Mi)),D.blitFramebuffer(Me,Fe,ve,de,ye,Xe,ve,de,D.DEPTH_BUFFER_BIT,D.NEAREST);p.bindFramebuffer(D.READ_FRAMEBUFFER,null),p.bindFramebuffer(D.DRAW_FRAMEBUFFER,null)}else if(k!==0||P.isRenderTargetTexture||Q.has(P)){let mt=Q.get(P),Un=Q.get(L);p.bindFramebuffer(D.READ_FRAMEBUFFER,J),p.bindFramebuffer(D.DRAW_FRAMEBUFFER,N);for(let tt=0;tt<we;tt++)xi?D.framebufferTextureLayer(D.READ_FRAMEBUFFER,D.COLOR_ATTACHMENT0,mt.__webglTexture,k,Qe+tt):D.framebufferTexture2D(D.READ_FRAMEBUFFER,D.COLOR_ATTACHMENT0,D.TEXTURE_2D,mt.__webglTexture,k),$e?D.framebufferTextureLayer(D.DRAW_FRAMEBUFFER,D.COLOR_ATTACHMENT0,Un.__webglTexture,fe,pt+tt):D.framebufferTexture2D(D.DRAW_FRAMEBUFFER,D.COLOR_ATTACHMENT0,D.TEXTURE_2D,Un.__webglTexture,fe),k!==0?D.blitFramebuffer(Me,Fe,ve,de,ye,Xe,ve,de,D.COLOR_BUFFER_BIT,D.NEAREST):$e?D.copyTexSubImage3D(ge,fe,ye,Xe,pt+tt,Me,Fe,ve,de):D.copyTexSubImage2D(ge,fe,ye,Xe,Me,Fe,ve,de);p.bindFramebuffer(D.READ_FRAMEBUFFER,null),p.bindFramebuffer(D.DRAW_FRAMEBUFFER,null)}else $e?P.isDataTexture||P.isData3DTexture?D.texSubImage3D(ge,fe,ye,Xe,pt,ve,de,we,qe,Et,ut.data):L.isCompressedArrayTexture?D.compressedTexSubImage3D(ge,fe,ye,Xe,pt,ve,de,we,qe,ut.data):D.texSubImage3D(ge,fe,ye,Xe,pt,ve,de,we,qe,Et,ut):P.isDataTexture?D.texSubImage2D(D.TEXTURE_2D,fe,ye,Xe,ve,de,qe,Et,ut.data):P.isCompressedTexture?D.compressedTexSubImage2D(D.TEXTURE_2D,fe,ye,Xe,ut.width,ut.height,qe,ut.data):D.texSubImage2D(D.TEXTURE_2D,fe,ye,Xe,ve,de,qe,Et,ut);p.pixelStorei(D.UNPACK_ROW_LENGTH,Gt),p.pixelStorei(D.UNPACK_IMAGE_HEIGHT,je),p.pixelStorei(D.UNPACK_SKIP_PIXELS,Xt),p.pixelStorei(D.UNPACK_SKIP_ROWS,dn),p.pixelStorei(D.UNPACK_SKIP_IMAGES,Rn),fe===0&&L.generateMipmaps&&D.generateMipmap(ge),p.unbindTexture()},this.initRenderTarget=function(P){Q.get(P).__webglFramebuffer===void 0&&G.setupRenderTarget(P)},this.initTexture=function(P){P.isCubeTexture?G.setTextureCube(P,0):P.isData3DTexture?G.setTexture3D(P,0):P.isDataArrayTexture||P.isCompressedArrayTexture?G.setTexture2DArray(P,0):G.setTexture2D(P,0),p.unbindTexture()},this.resetState=function(){W=0,H=0,K=null,p.reset(),pe.reset()},typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe",{detail:this}))}get coordinateSystem(){return cn}get outputColorSpace(){return this._outputColorSpace}set outputColorSpace(e){this._outputColorSpace=e;let t=this.getContext();t.drawingBufferColorSpace=Oe._getDrawingBufferColorSpace(e),t.unpackColorSpace=Oe._getUnpackColorSpace()}};var Ja=class extends fi{constructor(){super(),this.name="RoomEnvironment",this.position.y=-3.5;let e=new en;e.deleteAttribute("uv");let t=new mi({side:gt}),n=new mi,s=new Es(16777215,900,28,2);s.position.set(.418,16.199,.3),this.add(s);let r=new Je(e,t);r.position.set(-.757,13.219,.717),r.scale.set(31.713,28.305,28.591),this.add(r);let a=new ws(e,n,6),o=new kt;o.position.set(-10.906,2.009,1.846),o.rotation.set(0,-.195,0),o.scale.set(2.328,7.905,4.651),o.updateMatrix(),a.setMatrixAt(0,o.matrix),o.position.set(-5.607,-.754,-.758),o.rotation.set(0,.994,0),o.scale.set(1.97,1.534,3.955),o.updateMatrix(),a.setMatrixAt(1,o.matrix),o.position.set(6.167,.857,7.803),o.rotation.set(0,.561,0),o.scale.set(3.927,6.285,3.687),o.updateMatrix(),a.setMatrixAt(2,o.matrix),o.position.set(-2.017,.018,6.124),o.rotation.set(0,.333,0),o.scale.set(2.002,4.566,2.064),o.updateMatrix(),a.setMatrixAt(3,o.matrix),o.position.set(2.291,-.756,-2.621),o.rotation.set(0,-.286,0),o.scale.set(1.546,1.552,1.496),o.updateMatrix(),a.setMatrixAt(4,o.matrix),o.position.set(-2.193,-.369,-5.547),o.rotation.set(0,.516,0),o.scale.set(3.875,3.487,2.986),o.updateMatrix(),a.setMatrixAt(5,o.matrix),this.add(a);let A=new Je(e,Xi(50));A.position.set(-16.116,14.37,8.208),A.scale.set(.1,2.428,2.739),this.add(A);let c=new Je(e,Xi(50));c.position.set(-16.109,18.021,-8.207),c.scale.set(.1,2.425,2.751),this.add(c);let h=new Je(e,Xi(17));h.position.set(14.904,12.198,-1.832),h.scale.set(.15,4.265,6.331),this.add(h);let d=new Je(e,Xi(43));d.position.set(-.462,8.89,14.52),d.scale.set(4.38,5.441,.088),this.add(d);let l=new Je(e,Xi(20));l.position.set(3.235,11.486,-12.541),l.scale.set(2.5,2,.1),this.add(l);let f=new Je(e,Xi(100));f.position.set(0,20,0),f.scale.set(1,.1,1),this.add(f)}dispose(){let e=new Set;this.traverse(t=>{t.isMesh&&(e.add(t.geometry),e.add(t.material))});for(let t of e)t.dispose()}};function Xi(i){return new bs({color:0,emissive:16777215,emissiveIntensity:i})}var Ka=class extends ys{constructor(e=6,t=!1){super(),this.uniforms={chromaticAberration:{value:.05},transmission:{value:0},_transmission:{value:1},transmissionMap:{value:null},roughness:{value:0},thickness:{value:0},thicknessMap:{value:null},attenuationDistance:{value:1/0},attenuationColor:{value:new Le("white")},anisotropicBlur:{value:.1},time:{value:0},distortion:{value:0},distortionScale:{value:.5},temporalDistortion:{value:0},buffer:{value:null}},this.onBeforeCompile=n=>{var s;n.uniforms={...n.uniforms,...this.uniforms},((s=this.anisotropy)!==null&&s!==void 0?s:0)>0&&(n.defines.USE_ANISOTROPY=""),t?n.defines.USE_SAMPLER="":n.defines.USE_TRANSMISSION="",n.fragmentShader=`
      uniform float chromaticAberration;         
      uniform float anisotropicBlur;      
      uniform float time;
      uniform float distortion;
      uniform float distortionScale;
      uniform float temporalDistortion;
      uniform sampler2D buffer;

      vec3 random3(vec3 c) {
        float j = 4096.0*sin(dot(c,vec3(17.0, 59.4, 15.0)));
        vec3 r;
        r.z = fract(512.0*j);
        j *= .125;
        r.x = fract(512.0*j);
        j *= .125;
        r.y = fract(512.0*j);
        return r-0.5;
      }

      uint hash( uint x ) {
        x += ( x << 10u );
        x ^= ( x >>  6u );
        x += ( x <<  3u );
        x ^= ( x >> 11u );
        x += ( x << 15u );
        return x;
      }

      // Compound versions of the hashing algorithm I whipped together.
      uint hash( uvec2 v ) { return hash( v.x ^ hash(v.y)                         ); }
      uint hash( uvec3 v ) { return hash( v.x ^ hash(v.y) ^ hash(v.z)             ); }
      uint hash( uvec4 v ) { return hash( v.x ^ hash(v.y) ^ hash(v.z) ^ hash(v.w) ); }

      // Construct a float with half-open range [0:1] using low 23 bits.
      // All zeroes yields 0.0, all ones yields the next smallest representable value below 1.0.
      float floatConstruct( uint m ) {
        const uint ieeeMantissa = 0x007FFFFFu; // binary32 mantissa bitmask
        const uint ieeeOne      = 0x3F800000u; // 1.0 in IEEE binary32
        m &= ieeeMantissa;                     // Keep only mantissa bits (fractional part)
        m |= ieeeOne;                          // Add fractional part to 1.0
        float  f = uintBitsToFloat( m );       // Range [1:2]
        return f - 1.0;                        // Range [0:1]
      }

      // Pseudo-random value in half-open range [0:1].
      float randomBase( float x ) { return floatConstruct(hash(floatBitsToUint(x))); }
      float randomBase( vec2  v ) { return floatConstruct(hash(floatBitsToUint(v))); }
      float randomBase( vec3  v ) { return floatConstruct(hash(floatBitsToUint(v))); }
      float randomBase( vec4  v ) { return floatConstruct(hash(floatBitsToUint(v))); }
      float rand(float seed) {
        float result = randomBase(vec3(gl_FragCoord.xy, seed));
        return result;
      }

      const float F3 =  0.3333333;
      const float G3 =  0.1666667;

      float snoise(vec3 p) {
        vec3 s = floor(p + dot(p, vec3(F3)));
        vec3 x = p - s + dot(s, vec3(G3));
        vec3 e = step(vec3(0.0), x - x.yzx);
        vec3 i1 = e*(1.0 - e.zxy);
        vec3 i2 = 1.0 - e.zxy*(1.0 - e);
        vec3 x1 = x - i1 + G3;
        vec3 x2 = x - i2 + 2.0*G3;
        vec3 x3 = x - 1.0 + 3.0*G3;
        vec4 w, d;
        w.x = dot(x, x);
        w.y = dot(x1, x1);
        w.z = dot(x2, x2);
        w.w = dot(x3, x3);
        w = max(0.6 - w, 0.0);
        d.x = dot(random3(s), x);
        d.y = dot(random3(s + i1), x1);
        d.z = dot(random3(s + i2), x2);
        d.w = dot(random3(s + 1.0), x3);
        w *= w;
        w *= w;
        d *= w;
        return dot(d, vec4(52.0));
      }

      float snoiseFractal(vec3 m) {
        return 0.5333333* snoise(m)
              +0.2666667* snoise(2.0*m)
              +0.1333333* snoise(4.0*m)
              +0.0666667* snoise(8.0*m);
      }
`+n.fragmentShader,n.fragmentShader=n.fragmentShader.replace("#include <transmission_pars_fragment>",`
        #ifdef USE_TRANSMISSION
          // Transmission code is based on glTF-Sampler-Viewer
          // https://github.com/KhronosGroup/glTF-Sample-Viewer
          uniform float _transmission;
          uniform float thickness;
          uniform float attenuationDistance;
          uniform vec3 attenuationColor;
          #ifdef USE_TRANSMISSIONMAP
            uniform sampler2D transmissionMap;
          #endif
          #ifdef USE_THICKNESSMAP
            uniform sampler2D thicknessMap;
          #endif
          uniform vec2 transmissionSamplerSize;
          uniform sampler2D transmissionSamplerMap;
          uniform mat4 modelMatrix;
          uniform mat4 projectionMatrix;
          varying vec3 vWorldPosition;
          vec3 getVolumeTransmissionRay( const in vec3 n, const in vec3 v, const in float thickness, const in float ior, const in vec3 modelScale ) {
            // Direction of refracted light.
            // n is normalized once when the sample normal is built.
            vec3 refractionVector = refract( - v, n, 1.0 / ior );
            // The thickness is specified in local space.
            return normalize( refractionVector ) * thickness * modelScale;
          }
          float applyIorToRoughness( const in float roughness, const in float ior ) {
            // Scale roughness with IOR so that an IOR of 1.0 results in no microfacet refraction and
            // an IOR of 1.5 results in the default amount of microfacet refraction.
            return roughness * clamp( ior * 2.0 - 2.0, 0.0, 1.0 );
          }
          vec4 getTransmissionSample( const in vec2 fragCoord, const in float roughness, const in float ior ) {
            float framebufferLod = log2( transmissionSamplerSize.x ) * applyIorToRoughness( roughness, ior );            
            #ifdef USE_SAMPLER
              #ifdef texture2DLodEXT
                return texture2DLodEXT(transmissionSamplerMap, fragCoord.xy, framebufferLod);
              #else
                return texture2D(transmissionSamplerMap, fragCoord.xy, framebufferLod);
              #endif
            #else
              return texture2D(buffer, fragCoord.xy);
            #endif
          }
          vec4 getIBLVolumeRefraction( const in vec3 n, const in vec3 v, const in float roughness, const in vec3 diffuseColor,
            const in vec3 position, const in vec3 modelScale, const in vec3 attenuationCoefficient, const in vec3 F,
            const in mat4 viewMatrix, const in mat4 projMatrix, const in float ior, const in float thickness,
            const in float attenuationDistance ) {
            vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, ior, modelScale );
            vec3 refractedRayExit = position + transmissionRay;
            // Project refracted vector on the framebuffer, while mapping to normalized device coordinates.
            vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
            vec2 refractionCoords = ndcPos.xy / ndcPos.w;
            refractionCoords += 1.0;
            refractionCoords /= 2.0;
            // Sample framebuffer to get pixel the refracted ray hits.
            vec4 transmittedLight = getTransmissionSample( refractionCoords, roughness, ior );
            vec3 attenuatedColor = transmittedLight.rgb;
            if ( !isinf( attenuationDistance ) ) {
              // Apply Beer's law.
              attenuatedColor *= exp( - attenuationCoefficient * length( transmissionRay ) );
            }
            return vec4( ( 1.0 - F ) * attenuatedColor * diffuseColor, transmittedLight.a );
          }
        #endif
`),n.fragmentShader=n.fragmentShader.replace("#include <transmission_fragment>",`  
        // Improve the refraction to use the world pos
        material.transmission = _transmission;
        material.transmissionAlpha = 1.0;
        material.thickness = thickness;
        material.attenuationDistance = attenuationDistance;
        material.attenuationColor = attenuationColor;
        #ifdef USE_TRANSMISSIONMAP
          material.transmission *= texture2D( transmissionMap, vUv ).r;
        #endif
        #ifdef USE_THICKNESSMAP
          material.thickness *= texture2D( thicknessMap, vUv ).g;
        #endif
        
        if (material.transmission != 0.0) {
          vec3 pos = vWorldPosition;
          float runningSeed = 0.0;
          vec3 v = normalize( cameraPosition - pos );
          vec3 n = inverseTransformDirection( normal, viewMatrix );
          vec3 transmission = vec3(0.0);
          float randomCoords = rand(runningSeed++);
          float thickness_smear = thickness * max(pow(roughnessFactor, 0.33), anisotropicBlur);
          vec3 distortionNormal = vec3(0.0);
          vec3 temporalOffset = vec3(time, -time, -time) * temporalDistortion;

          vec3 modelScale = vec3(
            length( vec3( modelMatrix[ 0 ].xyz ) ),
            length( vec3( modelMatrix[ 1 ].xyz ) ),
            length( vec3( modelMatrix[ 2 ].xyz ) )
          );

          // Beer's-law coefficient
          vec3 attenuationCoefficient = vec3(0.0);
          if ( !isinf( material.attenuationDistance ) ) {
            attenuationCoefficient = -log( material.attenuationColor ) / material.attenuationDistance;
          }

          if (distortion > 0.0) {
            distortionNormal = distortion * vec3(snoiseFractal(vec3((pos * distortionScale + temporalOffset))), snoiseFractal(vec3(pos.zxy * distortionScale - temporalOffset)), snoiseFractal(vec3(pos.yxz * distortionScale + temporalOffset)));
          }
          for (float i = 0.0; i < ${e}.0; i ++) {
            vec3 sampleNorm;
            if (roughnessFactor > 0.0) {
              sampleNorm = normalize(n + roughnessFactor * roughnessFactor * 2.0 * normalize(vec3(rand(runningSeed++) - 0.5, rand(runningSeed++) - 0.5, rand(runningSeed++) - 0.5)) * pow(rand(runningSeed++), 0.33) + distortionNormal);
            } else {
              // Smooth surfaces skip four hashes, a pow, and a normalization per sample
              sampleNorm = normalize(n + distortionNormal);
            }
            float sampleProgress = (i + randomCoords) / float(${e});
            float sampleThickness = material.thickness + thickness_smear * sampleProgress;
            // Fresnel is identical for RGB; only the refracted IOR changes.
            vec3 F = EnvironmentBRDF( sampleNorm, v, material.specularColor, material.specularF90, material.roughness );
            if (chromaticAberration == 0.0) {
              // With one IOR, a single framebuffer sample supplies all RGB channels
              transmission += getIBLVolumeRefraction(
                sampleNorm, v, material.roughness, material.diffuseColor, pos, modelScale, attenuationCoefficient, F,
                viewMatrix, projectionMatrix, material.ior, sampleThickness, material.attenuationDistance
              ).rgb;
            } else {
              float aberration = chromaticAberration * sampleProgress;
              transmission.r += getIBLVolumeRefraction(
                sampleNorm, v, material.roughness, material.diffuseColor, pos, modelScale, attenuationCoefficient, F,
                viewMatrix, projectionMatrix, material.ior, sampleThickness, material.attenuationDistance
              ).r;
              transmission.g += getIBLVolumeRefraction(
                sampleNorm, v, material.roughness, material.diffuseColor, pos, modelScale, attenuationCoefficient, F,
                viewMatrix, projectionMatrix, material.ior * (1.0 + aberration), sampleThickness, material.attenuationDistance
              ).g;
              transmission.b += getIBLVolumeRefraction(
                sampleNorm, v, material.roughness, material.diffuseColor, pos, modelScale, attenuationCoefficient, F,
                viewMatrix, projectionMatrix, material.ior * (1.0 + 2.0 * aberration), sampleThickness, material.attenuationDistance
              ).b;
            }
          }
          transmission /= ${e}.0;
          totalDiffuse = mix( totalDiffuse, transmission, material.transmission );
        }
`)},Object.keys(this.uniforms).forEach(n=>Object.defineProperty(this,n,{get:()=>this.uniforms[n].value,set:s=>this.uniforms[n].value=s}))}};var _l=`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`,Tl=`
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uRadius;
  varying vec2 vUv;

  float roundedBoxSDF(vec2 p, vec2 b, float r) {
    vec2 d = abs(p) - b + r;
    return length(max(d, 0.0)) - r;
  }

  void main() {
    vec2 p = vUv - 0.5;
    float d = roundedBoxSDF(p, vec2(0.5), uRadius);
    if (d > 0.0) discard;

    vec4 texColor = texture2D(uMap, vUv);
    gl_FragColor = vec4(texColor.rgb, texColor.a * uOpacity);
  }
`,Sl=`
  varying vec3 vLocalPos;
  varying vec3 vLocalNormal;
  void main() {
    vLocalPos = position;
    vLocalNormal = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`,El=`
  uniform sampler2D uMap;
  uniform sampler2D uMapNext;
  uniform float uMix;
  uniform float uOpacity;
  uniform vec3 uBoxSize;
  varying vec3 vLocalPos;
  varying vec3 vLocalNormal;

  vec3 blurSample(sampler2D tex, vec2 uv, float radius) {
    vec3 col = vec3(0.0);
    float total = 0.0;
    for (float x = -1.0; x <= 1.0; x += 1.0) {
      for (float y = -1.0; y <= 1.0; y += 1.0) {
        float w = 1.0 - 0.3 * (abs(x) + abs(y));
        col += texture2D(tex, uv + vec2(x, y) * radius).rgb * w;
        total += w;
      }
    }
    return col / total;
  }

  void main() {
    vec3 blend = abs(vLocalNormal);
    blend = pow(blend, vec3(2.0));
    blend /= (blend.x + blend.y + blend.z);

    vec2 uvXY = vLocalPos.xy / (uBoxSize.xy * 0.86) + 0.5;
    vec2 uvXZ = vLocalPos.xz / (uBoxSize.xz * 0.86) + 0.5;
    vec2 uvYZ = vLocalPos.yz / (uBoxSize.yz * 0.86) + 0.5;

    float blurRadius = 0.7;
    vec3 colA_XY = blurSample(uMap, uvXY, blurRadius);
    vec3 colA_XZ = blurSample(uMap, uvXZ, blurRadius);
    vec3 colA_YZ = blurSample(uMap, uvYZ, blurRadius);
    vec3 colorA = colA_XY * blend.z + colA_XZ * blend.y + colA_YZ * blend.x;

    vec3 colB_XY = blurSample(uMapNext, uvXY, blurRadius);
    vec3 colB_XZ = blurSample(uMapNext, uvXZ, blurRadius);
    vec3 colB_YZ = blurSample(uMapNext, uvYZ, blurRadius);
    vec3 colorB = colB_XY * blend.z + colB_XZ * blend.y + colB_YZ * blend.x;

    vec3 color = mix(colorA, colorB, uMix);
    float lum = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(vec3(lum), color, 1.35);

    gl_FragColor = vec4(color, uOpacity);
  }
`,Bl=`
  varying vec3 vWorldPos;
  void main() {
    vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`,Il=`
  uniform sampler2D uTexture;
  uniform sampler2D uTexture2;
  uniform float uMix;
  uniform float uOpacity;
  uniform vec3 uBoundsMin;
  uniform vec3 uBoundsSize;
  varying vec3 vWorldPos;

  void main() {
    vec2 uv = (vWorldPos.xy - uBoundsMin.xy) / uBoundsSize.xy;
    vec4 texA = texture2D(uTexture, uv);
    vec4 texB = texture2D(uTexture2, uv);
    vec4 color = mix(texA, texB, uMix);
    gl_FragColor = vec4(color.rgb, color.a * uOpacity);
  }
`;var wi=6,ti=4.2,Ya=3.5,_A=.9,TA=3,Vs=.15,zm=.073,qi=7.8,Ci=4.5,Ll=1.5,vt={breathingAmplitude:.4,breathingSpeed:.3,gentleDriftAmplitude:.7,gentleDriftSpeed:1,imageCycleDuration:10,innerCubeRotationSpeed:.6,uvDriftSpeed:1},Nm=new U,Xa=new U,qa=new U,km=new $t;function Js(i,e){return e<=0?0:(i%e+e)%e}function Ln(i,e){return i[Js(e,i.length)]}function Dl(i){return i*i*(3-2*i)}function SA(i,e){let t=Js(i,e);return{currentIndex:t,fadeProgress:0,isFading:!1,lastCycleTime:0,nextCycleVariance:(Math.random()-.5)*10,nextIndex:Js(t+1,e),transitionEndTime:0}}function Qm(i,e){i.isFading||(i.nextIndex=Js(i.currentIndex+1,e),i.fadeProgress=0,i.isFading=!0)}function EA({cycle:i,delta:e,fadeDuration:t,textureCount:n,time:s,totalDuration:r=t}){if(n<=0)return;let a=s-i.transitionEndTime<2,o=vt.imageCycleDuration+i.nextCycleVariance;!a&&!i.isFading&&s-i.lastCycleTime>o&&(i.lastCycleTime=s,i.nextCycleVariance=(Math.random()-.5)*10,Qm(i,n)),i.isFading&&(i.fadeProgress+=e/r,i.fadeProgress>=1&&(i.fadeProgress=0,i.isFading=!1,i.currentIndex=i.nextIndex,i.nextIndex=Js(i.currentIndex+1,n)))}function BA(i){i.traverse(e=>{e.geometry?.dispose(),(Array.isArray(e.material)?e.material:e.material?[e.material]:[]).forEach(n=>n.dispose())})}function Om(i,e){let t=new Lt;t.renderOrder=-1e3;let n=SA(e,i.length),s=Ln(i,e),r=new Je(new en(ti*1.56,ti*1.56,Ya*2.6),new Ct({depthTest:!1,fragmentShader:El,side:gt,transparent:!0,uniforms:{uBoxSize:{value:new U(ti*1.56/2,ti*1.56/2,Ya*1.3)},uMap:{value:s},uMapNext:{value:s},uMix:{value:0},uOpacity:{value:1}},vertexShader:Sl}));t.add(r);let a=d=>new Ct({depthTest:!1,fragmentShader:Tl,side:Kt,transparent:!0,uniforms:{uMap:{value:s},uOpacity:{value:d},uRadius:{value:zm}},vertexShader:_l}),o=[],A=[],c=Ya/2;for(let d=0;d<wi;d+=1){let l=new Lt;l.position.set(0,0,-c+Ya/(wi-1)*d);let f=new Je(new jn(ti,ti),a(_A)),v=new Je(new jn(ti,ti),a(0));v.position.set(0,0,.001),l.add(f,v),t.add(l),o.push(f),A.push(v)}let h=0;return{object:t,update({time:d,delta:l,camera:f}){EA({cycle:n,delta:l,fadeDuration:TA,textureCount:i.length,time:d,totalDuration:TA+Vs*(wi-1)*TA});let v=Ln(i,n.currentIndex),w=Ln(i,n.nextIndex);for(let g=0;g<wi;g+=1){let y=g*Vs,B=n.isFading?Math.min(1,Math.max(0,(n.fadeProgress-y)/(1-Vs*(wi-1)))):0,E=Dl(B);o[g].material.uniforms.uMap.value=v,A[g].material.uniforms.uMap.value=w,o[g].material.uniforms.uOpacity.value=_A*(1-E),A[g].material.uniforms.uOpacity.value=_A*E}let m=(wi-1)/2*Vs,u=n.isFading?Math.min(1,Math.max(0,(n.fadeProgress-m)/(1-Vs*(wi-1)))):0;r.material.uniforms.uMap.value=v,r.material.uniforms.uMapNext.value=w,r.material.uniforms.uMix.value=Dl(u);let _=t.getWorldPosition(Nm);Xa.copy(f.position).sub(_).normalize(),qa.set(0,0,1).applyQuaternion(t.getWorldQuaternion(km));let T=Math.abs(Xa.dot(qa)),C=.75,b=.35,M=0;if(T<C){let g=1-T/C,y=Math.sign(Xa.x*qa.z-Xa.z*qa.x)||1;M=g*g*b*y}h+=(M-h)*.05,t.rotation.y=h,t.position.x=Math.sin(d*.08*vt.gentleDriftSpeed)*.15*vt.gentleDriftAmplitude,t.position.y=Math.cos(d*.06*vt.gentleDriftSpeed)*.1*vt.gentleDriftAmplitude;let S=Math.sin(d*1.8*vt.breathingSpeed)*.6+Math.sin(d*1.14*vt.breathingSpeed)*.4;t.scale.setScalar(1-.075*vt.breathingAmplitude+.075*vt.breathingAmplitude*S)},dispose:()=>BA(t)}}function Hm(i,e){let t=new Lt;t.renderOrder=-1e3;let n=SA(e,i.length),s=new Ct({depthTest:!1,fragmentShader:Il,side:Kt,transparent:!0,uniforms:{uBoundsMin:{value:new U(-Ci,-Ci,-Ci)},uBoundsSize:{value:new U(Ci*2,Ci*2,Ci*2)},uMix:{value:0},uOpacity:{value:.9},uTexture:{value:null},uTexture2:{value:null}},vertexShader:Bl});return t.add(new Je(new Ms(Ci,64,64),s)),{object:t,update({time:r,delta:a}){EA({cycle:n,delta:a,fadeDuration:Ll,textureCount:i.length,time:r}),s.uniforms.uTexture.value=Ln(i,n.currentIndex),s.uniforms.uTexture2.value=Ln(i,n.nextIndex),s.uniforms.uMix.value=n.isFading?n.fadeProgress:0;let o=Math.sin(r*1.2*vt.breathingSpeed)*.6+Math.sin(r*.8*vt.breathingSpeed)*.4;t.scale.setScalar(1-.05*vt.breathingAmplitude+.05*vt.breathingAmplitude*o)},dispose:()=>BA(t)}}function Gm(i,e,t){let n=new Lt;n.renderOrder=-1e3;let s=new Lt;n.add(s);let r=SA(e,i.length),a=[{sx:.02,sy:.01},{sx:-.02,sy:.015},{sx:.01,sy:.02},{sx:-.01,sy:-.02},{sx:.015,sy:-.01},{sx:-.015,sy:.01}],o=(l,f)=>Array.from({length:6},()=>new pi({depthTest:!1,map:l,opacity:f,side:Qt,transparent:!0})),A=o(Ln(i,e),.9),c=o(Ln(i,e+1),0);s.add(new Je(new en(qi,qi,qi),A)),s.add(new Je(new en(qi,qi,qi),c));let h=new Set,d=(l,f,v,w)=>{let m=f;t!=="cubeStatic"?l.map!==f&&(l.map=f,l.needsUpdate=!0):(h.has(l.map)||(l.map=f.clone(),l.map.userData.sourceTextureUuid=f.uuid,h.add(l.map),l.needsUpdate=!0),m=l.map,m.userData.sourceTextureUuid!==f.uuid&&(m.image=f.image,m.colorSpace=f.colorSpace,m.needsUpdate=!0,m.userData.sourceTextureUuid=f.uuid),m.wrapS=di,m.wrapT=di,m.offset.x=a[v].sx*w*vt.uvDriftSpeed,m.offset.y=a[v].sy*w*vt.uvDriftSpeed)};return{object:n,update({time:l,delta:f}){EA({cycle:r,delta:f,fadeDuration:Ll,textureCount:i.length,time:l});let v=Ln(i,r.currentIndex),w=Ln(i,r.nextIndex),m=r.isFading?r.fadeProgress:0;A.forEach((_,T)=>{d(_,v,T,l),_.opacity=.9*(1-m)}),c.forEach((_,T)=>{d(_,w,T,l),_.opacity=.9*m}),t==="cube"&&(s.rotation.x+=.001*vt.innerCubeRotationSpeed,s.rotation.y+=.002*vt.innerCubeRotationSpeed);let u=Math.sin(l*1*vt.breathingSpeed)*.6+Math.sin(l*.7*vt.breathingSpeed)*.4;n.scale.setScalar(1-.07*vt.breathingAmplitude+.07*vt.breathingAmplitude*u)},dispose(){h.forEach(l=>l.dispose()),BA(n)}}}function Rl(i,e,t){return i==="planes"?Om(e,t):i==="sphere"?Hm(e,t):Gm(e,t,i==="cubeStatic"?"cubeStatic":"cube")}var $a={buffer:"CwsWCwEKAQoVCwAKAAoUC/8J/wkTC/4J/gkSC/0J/QkRC/wJ/AkQC/sJ+wkPC/oJ+gkOC/kJ+QkNCwoLCQsLC/gJ+AkBCvcJ9wkACvYJ9gn/CfUJ9Qn+CfQJ9An9CfMJ8wn8CfIJ8gn7CfEJ8Qn6CfAJ8An5CQgLBwsJC+8J7wn4Ce4J7gn3Ce0J7Qn2CewJ7An1CesJ6wn0CeoJ6gnzCekJ6QnyCegJ6AnxCecJ5wnwCQYLBQsHC+YJ5gnvCeUJ5QnuCeQJ5AntCeMJ4wnsCeIJ4gnrCeEJ4QnqCeAJ4AnpCd8J3wnoCd4J3gnnCQQLAwsFC90J3QnmCdwJ3AnlCdsJ2wnkCdoJ2gnjCdkJ2QniCdgJ2AnhCdcJ1wngCdYJ1gnfCdUJ1QneCQILAQsDC9QJ1AndCdMJ0wncCdIJ0gnbCdEJ0QnaCdAJ0AnZCc8JzwnYCc4JzgnXCc0JzQnWCcwJzAnVCQAL/woBC8sJywnUCcoJygnTCckJyQnSCcgJyAnRCccJxwnQCcYJxgnPCcUJxQnOCcQJxAnNCcMJwwnMCf4K/Qr/CsIJwgnLCcEJwQnKCcAJwAnJCb8JvwnICb4JvgnHCb0JvQnGCbwJvAnFCbsJuwnECboJugnDCfwK+wr9CrkJuQnCCbgJuAnBCbcJtwnACbYJtgm/CbUJtQm+CbQJtAm9CbMJswm8CbIJsgm7CbEJsQm6CfEKeQr7CvoK+gq5CfkK+Qq4CfgK+Aq3CfcK9wq2CfYK9gq1CfUK9Qq0CfQK9AqzCfMK8wqyCfIK8gqxCfAK7grvCrAJ7QruCq8J7ArtCq4J6wrsCq0J6grrCqwJ6QrqCqsJ6ArpCqoJ5wroCqkJ5grnCqgJGwvmCuUKsAnkCqcJrwmwCaYJrgmvCaUJrQmuCaQJrAmtCaMJqwmsCaIJqgmrCaEJqQmqCaAJqAmpCZ8J5QqoCeMKpwniCp4JpgmnCZ0JpQmmCZwJpAmlCZsJowmkCZoJogmjCZkJoQmiCZgJoAmhCZcJnwmgCZYJ4wqfCeEKngngCpUJnQmeCZQJnAmdCZMJmwmcCZIJmgmbCZEJmQmaCZAJmAmZCY8JlwmYCY4JlgmXCY0J4QqWCd8KlQneCowJlAmVCYsJkwmUCYoJkgmTCYkJkQmSCYgJkAmRCYcJjwmQCYYJjgmPCYUJjQmOCYQJ3wqNCd0KjAncCoMJiwmMCYIJigmLCYEJiQmKCYAJiAmJCX8JhwmICX4JhgmHCX0JhQmGCXwJhAmFCXsJ3QqECdsKgwnaCnoJggmDCXkJgQmCCXgJgAmBCXcJfwmACXYJfgl/CXUJfQl+CXQJfAl9CXMJewl8CXIJ2wp7CdkKegnYCnEJeQl6CXAJeAl5CW8Jdwl4CW4Jdgl3CW0JdQl2CWwJdAl1CWsJcwl0CWoJcglzCWkJ2QpyCdcKcQnWCmgJcAlxCWcJbwlwCWYJbglvCWUJbQluCWQJbAltCWMJawlsCWIJaglrCWEJaQlqCWAJ1wppCdUKaAnUCtMKZwloCdIKZglnCdEKZQlmCdAKZAllCc8KYwlkCc4KYgljCc0KYQliCcwKYAlhCcsK1QpgCcoKxwrICucIxgrHCpcIxQrGCkcIxArFCvcHwwrECqcHwgrDClcHwQrCCgcHwArBCrcGvwrACmcGvgq/ChcGvQq+CscFvAq9CncFuwq8CicFugq7CtcEuQq6CocEuAq5CjcEtwq4CucDtgq3CpcDtQq2CkcDtAq1CvcCswq0CqcCsgqzClcCsQqyCgcCsAqxCrcBrwqwCmcBrgqvChcBrQquCscArAqtCncA5wg3CeYIlwjnCJYIRwiXCEYI9wdHCPYHpwf3B6YHVwenB1YHBwdXBwYHtwYHB7YGZwa3BmYGFwZnBhYGxwUXBsYFdwXHBXYFJwV3BSYF1wQnBdYEhwTXBIYENwSHBDYE5wM3BOYDlwPnA5YDRwOXA0YD9wJHA/YCpwL3AqYCVwKnAlYCBwJXAgYCtwEHArYBZwG3AWYBFwFnARYBxwAXAcYAdwDHAHYA5gg2CeUIlgjmCJUIRgiWCEUI9gdGCPUHpgf2B6UHVgemB1UHBgdWBwUHtgYGB7UGZga2BmUGFgZmBhUGxgUWBsUFdgXGBXUFJgV2BSUF1gQmBdUEhgTWBIUENgSGBDUE5gM2BOUDlgPmA5UDRgOWA0UD9gJGA/UCpgL2AqUCVgKmAlUCBgJWAgUCtgEGArUBZgG2AWUBFgFmARUBxgAWAcUAdgDGAHUA5Qg1CeQIlQjlCJQIRQiVCEQI9QdFCPQHpQf1B6QHVQelB1QHBQdVBwQHtQYFB7QGZQa1BmQGFQZlBhQGxQUVBsQFdQXFBXQFJQV1BSQF1QQlBdQEhQTVBIQENQSFBDQE5QM1BOQDlQPlA5QDRQOVA0QD9QJFA/QCpQL1AqQCVQKlAlQCBQJVAgQCtQEFArQBZQG1AWQBFQFlARQBxQAVAcQAdQDFAHQA5Ag0CeMIlAjkCJMIRAiUCEMI9AdECPMHpAf0B6MHVAekB1MHBAdUBwMHtAYEB7MGZAa0BmMGFAZkBhMGxAUUBsMFdAXEBXMFJAV0BSMF1AQkBdMEhATUBIMENASEBDME5AM0BOMDlAPkA5MDRAOUA0MD9AJEA/MCpAL0AqMCVAKkAlMCBAJUAgMCtAEEArMBZAG0AWMBFAFkARMBxAAUAcMAdADEAHMA4wgzCeIIkwjjCJIIQwiTCEII8wdDCPIHowfzB6IHUwejB1IHAwdTBwIHswYDB7IGYwazBmIGEwZjBhIGwwUTBsIFcwXDBXIFIwVzBSIF0wQjBdIEgwTTBIIEMwSDBDIE4wMzBOIDkwPjA5IDQwOTA0ID8wJDA/ICowLzAqICUwKjAlICAwJTAgICswEDArIBYwGzAWIBEwFjARIBwwATAcIAcwDDAHIA4ggyCeEIkgjiCJEIQgiSCEEI8gdCCPEHogfyB6EHUgeiB1EHAgdSBwEHsgYCB7EGYgayBmEGEgZiBhEGwgUSBsEFcgXCBXEFIgVyBSEF0gQiBdEEggTSBIEEMgSCBDEE4gMyBOEDkgPiA5EDQgOSA0ED8gJCA/ECogLyAqECUgKiAlECAgJSAgECsgECArEBYgGyAWEBEgFiAREBwgASAcEAcgDCAHEA4QgxCeAIkQjhCJAIQQiRCEAI8QdBCPAHoQfxB6AHUQehB1AHAQdRBwAHsQYBB7AGYQaxBmAGEQZhBhAGwQURBsAFcQXBBXAFIQVxBSAF0QQhBdAEgQTRBIAEMQSBBDAE4QMxBOADkQPhA5ADQQORA0AD8QJBA/ACoQLxAqACUQKhAlACAQJRAgACsQEBArABYQGxAWABEQFhARABwQARAcAAcQDBAHAA4AgwCd8IkAjgCI8IQAiQCD8I8AdACO8HoAfwB58HUAegB08HAAdQB/8GsAYAB68GYAawBl8GEAZgBg8GwAUQBr8FcAXABW8FIAVwBR8F0AQgBc8EgATQBH8EMASABC8E4AMwBN8DkAPgA48DQAOQAz8D8AJAA+8CoALwAp8CUAKgAk8CAAJQAv8BsAEAAq8BYAGwAV8BEAFgAQ8BwAAQAb8AcADAAG8A3wgvCd4IjwjfCI4IPwiPCD4I7wc/CO4HnwfvB54HTwefB04H/wZPB/4Grwb/Bq4GXwavBl4GDwZfBg4GvwUPBr4FbwW/BW4FHwVvBR4FzwQfBc4EfwTPBH4ELwR/BC4E3wMvBN4DjwPfA44DPwOPAz4D7wI/A+4CnwLvAp4CTwKfAk4C/wFPAv4BrwH/Aa4BXwGvAV4BDwFfAQ4BvwAPAb4AbwC/AG4ALgmYCi0J3gguCd0IjgjeCI0IPgiOCD0I7gc+CO0HngfuB50HTgeeB00H/gZOB/0Grgb+Bq0GXgauBl0GDgZeBg0GvgUOBr0FbgW+BW0FHgVuBR0FzgQeBc0EfgTOBH0ELgR+BC0E3gMuBN0DjgPeA40DPgOOAz0D7gI+A+0CngLuAp0CTgKeAk0C/gFOAv0BrgH+Aa0BXgGuAV0BDgFeAQ0BvgAOAb0AbgC+AG0AGgtuACcALQlfCSwJ3QgtCdwIjQjdCIwIPQiNCDwI7Qc9COwHnQftB5wHTQedB0wH/QZNB/wGrQb9BqwGXQatBlwGDQZdBgwGvQUNBrwFbQW9BWwFHQVtBRwFzQQdBcwEfQTNBHwELQR9BCwE3QMtBNwDjQPdA4wDPQONAzwD7QI9A+wCnQLtApwCTQKdAkwC/QFNAvwBrQH9AawBXQGtAVwBDQFdAQwBvQANAbwAbQC9AGwAJwBtACYALAleCSsJ3AgsCdsIjAjcCIsIPAiMCDsI7Ac8COsHnAfsB5sHTAecB0sH/AZMB/sGrAb8BqsGXAasBlsGDAZcBgsGvAUMBrsFbAW8BWsFHAVsBRsFzAQcBcsEfATMBHsELAR8BCsE3AMsBNsDjAPcA4sDPAOMAzsD7AI8A+sCnALsApsCTAKcAksC/AFMAvsBrAH8AasBXAGsAVsBDAFcAQsBvAAMAbsAbAC8AGsAJgBsACUAKwldCSoJ2wgrCdoIiwjbCIoIOwiLCDoI6wc7COoHmwfrB5oHSwebB0oH+wZLB/oGqwb7BqoGWwarBloGCwZbBgoGuwULBroFawW7BWoFGwVrBRoFywQbBcoEewTLBHoEKwR7BCoE2wMrBNoDiwPbA4oDOwOLAzoD6wI7A+oCmwLrApoCSwKbAkoC+wFLAvoBqwH7AaoBWwGrAVoBCwFbAQoBuwALAboAawC7AGoAJQBrACQAKglcCSkJ2ggqCdkIigjaCIkIOgiKCDkI6gc6COkHmgfqB5kHSgeaB0kH+gZKB/kGqgb6BqkGWgaqBlkGCgZaBgkGugUKBrkFagW6BWkFGgVqBRkFygQaBckEegTKBHkEKgR6BCkE2gMqBNkDigPaA4kDOgOKAzkD6gI6A+kCmgLqApkCSgKaAkkC+gFKAvkBqgH6AakBWgGqAVkBCgFaAQkBugAKAbkAagC6AGkAJABqACMAKQlbCSgJ2QgpCdgIiQjZCIgIOQiJCDgI6Qc5COgHmQfpB5gHSQeZB0gH+QZJB/gGqQb5BqgGWQapBlgGCQZZBggGuQUJBrgFaQW5BWgFGQVpBRgFyQQZBcgEeQTJBHgEKQR5BCgE2QMpBNgDiQPZA4gDOQOJAzgD6QI5A+gCmQLpApgCSQKZAkgC+QFJAvgBqQH5AagBWQGpAVgBCQFZAQgBuQAJAbgAaQC5AGgAIwBpACIAKAlaCScJ2AgoCdcIiAjYCIcIOAiICDcI6Ac4COcHmAfoB5cHSAeYB0cH+AZIB/cGqAb4BqcGWAaoBlcGCAZYBgcGuAUIBrcFaAW4BWcFGAVoBRcFyAQYBccEeATIBHcEKAR4BCcE2AMoBNcDiAPYA4cDOAOIAzcD6AI4A+cCmALoApcCSAKYAkcC+AFIAvcBqAH4AacBWAGoAVcBCAFYAQcBuAAIAbcAaAC4AGcAIgBoACEAJwlZCSYJ1wgnCdYIhwjXCIYINwiHCDYI5wc3COYHlwfnB5YHRweXB0YH9wZHB/YGpwb3BqYGVwanBlYGBwZXBgYGtwUHBrYFZwW3BWYFFwVnBRYFxwQXBcYEdwTHBHYEJwR3BCYE1wMnBNYDhwPXA4YDNwOHAzYD5wI3A+YClwLnApYCRwKXAkYC9wFHAvYBpwH3AaYBVwGnAVYBBwFXAQYBtwAHAbYAZwC3AGYAIQBnACAAJglYCSUJ1ggmCdUIhgjWCIUINgiGCDUI5gc2COUHlgfmB5UHRgeWB0UH9gZGB/UGpgb2BqUGVgamBlUGBgZWBgUGtgUGBrUFZgW2BWUFFgVmBRUFxgQWBcUEdgTGBHUEJgR2BCUE1gMmBNUDhgPWA4UDNgOGAzUD5gI2A+UClgLmApUCRgKWAkUC9gFGAvUBpgH2AaUBVgGmAVUBBgFWAQUBtgAGAbUAZgC2AGUAIABmAB8AJQlXCZYK1QglCZUKhQjVCJQKNQiFCJMK5Qc1CJIKlQflB5EKRQeVB5AK9QZFB48KpQb1Bo4KVQalBo0KBQZVBowKtQUFBosKZQW1BYoKFQVlBYkKxQQVBYgKdQTFBIcKJQR1BIYK1QMlBIUKhQPVA4QKNQOFA4MK5QI1A4IKlQLlAoEKRQKVAoAK9QFFAn8KpQH1AX4KVQGlAX0KBQFVAXwKtQAFAXsKZQC1AHoKHwBlAHkK1AgkCdMIhAjUCIMINAiECDMI5Ac0COMHlAfkB5MHRAeUB0MH9AZEB/MGpAb0BqMGVAakBlMGBAZUBgMGtAUEBrMFZAW0BWMFFAVkBRMFxAQUBcMEdATEBHMEJAR0BCME1AMkBNMDhAPUA4MDNAOEAzMD5AI0A+MClALkApMCRAKUAkMC9AFEAvMBpAH0AaMBVAGkAVMBBAFUAQMBtAAEAbMAZAC0AGMA0wgjCdIIgwjTCIIIMwiDCDII4wczCOIHkwfjB5IHQweTB0IH8wZDB/IGowbzBqIGUwajBlIGAwZTBgIGswUDBrIFYwWzBWIFEwVjBRIFwwQTBcIEcwTDBHIEIwRzBCIE0wMjBNIDgwPTA4IDMwODAzID4wIzA+ICkwLjApICQwKTAkIC8wFDAvIBowHzAaIBUwGjAVIBAwFTAQIBswADAbIAYwCzAGIA0ggiCdEIggjSCIEIMgiCCDEI4gcyCOEHkgfiB5EHQgeSB0EH8gZCB/EGogbyBqEGUgaiBlEGAgZSBgEGsgUCBrEFYgWyBWEFEgViBREFwgQSBcEEcgTCBHEEIgRyBCEE0gMiBNEDggPSA4EDMgOCAzED4gIyA+ECkgLiApECQgKSAkEC8gFCAvEBogHyAaEBUgGiAVEBAgFSAQEBsgACAbEAYgCyAGEA0QghCdAIgQjRCIAIMQiBCDAI4QcxCOAHkQfhB5AHQQeRB0AH8QZBB/AGoQbxBqAGUQahBlAGAQZRBgAGsQUBBrAFYQWxBWAFEQVhBRAFwQQRBcAEcQTBBHAEIQRxBCAE0QMhBNADgQPRA4ADMQOBAzAD4QIxA+ACkQLhApACQQKRAkAC8QFBAvABoQHxAaABUQGhAVABAQFRAQABsQABAbAAYQCxAGAA0AggCc8IgAjQCH8IMAiACC8I4AcwCN8HkAfgB48HQAeQBz8H8AZAB+8GoAbwBp8GUAagBk8GAAZQBv8FsAUABq8FYAWwBV8FEAVgBQ8FwAQQBb8EcATABG8EIARwBB8E0AMgBM8DgAPQA38DMAOAAy8D4AIwA98CkALgAo8CQAKQAj8C8AFAAu8BoAHwAZ8BUAGgAU8BAAFQAf8AsAAAAa8AYACwAF8AzwgfCc4IfwjPCH4ILwh/CC4I3wcvCN4HjwffB44HPwePBz4H7wY/B+4GnwbvBp4GTwafBk4G/wVPBv4FrwX/Ba4FXwWvBV4FDwVfBQ4FvwQPBb4EbwS/BG4EHwRvBB4EzwMfBM4DfwPPA34DLwN/Ay4D3wIvA94CjwLfAo4CPwKPAj4C7wE/Au4BnwHvAZ4BTwGfAU4B/wBPAf4ArwD/AK4AXwCvAF4AzggeCc0IfgjOCH0ILgh+CC0I3gcuCN0HjgfeB40HPgeOBz0H7gY+B+0GngbuBp0GTgaeBk0G/gVOBv0FrgX+Ba0FXgWuBV0FDgVeBQ0FvgQOBb0EbgS+BG0EHgRuBB0EzgMeBM0DfgPOA30DLgN+Ay0D3gIuA90CjgLeAo0CPgKOAj0C7gE+Au0BngHuAZ0BTgGeAU0B/gBOAf0ArgD+AK0AXgCuAF0AzQgdCcwIfQjNCHwILQh9CCwI3QctCNwHjQfdB4wHPQeNBzwH7QY9B+wGnQbtBpwGTQadBkwG/QVNBvwFrQX9BawFXQWtBVwFDQVdBQwFvQQNBbwEbQS9BGwEHQRtBBwEzQMdBMwDfQPNA3wDLQN9AywD3QItA9wCjQLdAowCPQKNAjwC7QE9AuwBnQHtAZwBTQGdAUwB/QBNAfwArQD9AKwAXQCtAFwAzAgcCcsIfAjMCHsILAh8CCsI3AcsCNsHjAfcB4sHPAeMBzsH7AY8B+sGnAbsBpsGTAacBksG/AVMBvsFrAX8BasFXAWsBVsFDAVcBQsFvAQMBbsEbAS8BGsEHARsBBsEzAMcBMsDfAPMA3sDLAN8AysD3AIsA9sCjALcAosCPAKMAjsC7AE8AusBnAHsAZsBTAGcAUsB/ABMAfsArAD8AKsAXACsAFsAywgbCcoIewjLCHoIKwh7CCoI2wcrCNoHiwfbB4oHOweLBzoH6wY7B+oGmwbrBpoGSwabBkoG+wVLBvoFqwX7BaoFWwWrBVoFCwVbBQoFuwQLBboEawS7BGoEGwRrBBoEywMbBMoDewPLA3oDKwN7AyoD2wIrA9oCiwLbAooCOwKLAjoC6wE7AuoBmwHrAZoBSwGbAUoB+wBLAfoAqwD7AKoAWwCrAFoAGglWCRkJyggaCckIegjKCHkIKgh6CCkI2gcqCNkHigfaB4kHOgeKBzkH6gY6B+kGmgbqBpkGSgaaBkkG+gVKBvkFqgX6BakFWgWqBVkFCgVaBQkFugQKBbkEagS6BGkEGgRqBBkEygMaBMkDegPKA3kDKgN6AykD2gIqA9kCigLaAokCOgKKAjkC6gE6AukBmgHqAZkBSgGaAUkB+gBKAfkAqgD6AKkAWgCqAFkAGQtaAB0AGQlVCRgJyQgZCcgIeQjJCHgIKQh5CCgI2QcpCNgHiQfZB4gHOQeJBzgH6QY5B+gGmQbpBpgGSQaZBkgG+QVJBvgFqQX5BagFWQWpBVgFCQVZBQgFuQQJBbgEaQS5BGgEGQRpBBgEyQMZBMgDeQPJA3gDKQN5AygD2QIpA9gCiQLZAogCOQKJAjgC6QE5AugBmQHpAZgBSQGZAUgB+QBJAfgAqQD5AKgAWQCpAFgAHQBZABwAGAlUCRcJyAgYCccIeAjICHcIKAh4CCcI2AcoCNcHiAfYB4cHOAeIBzcH6AY4B+cGmAboBpcGSAaYBkcG+AVIBvcFqAX4BacFWAWoBVcFCAVYBQcFuAQIBbcEaAS4BGcEGARoBBcEyAMYBMcDeAPIA3cDKAN4AycD2AIoA9cCiALYAocCOAKIAjcC6AE4AucBmAHoAZcBSAGYAUcB+ABIAfcAqAD4AKcAWACoAFcAHABYABsAFwlTCRYJxwgXCcYIdwjHCHYIJwh3CCYI1wcnCNYHhwfXB4YHNweHBzYH5wY3B+YGlwbnBpYGRwaXBkYG9wVHBvYFpwX3BaYFVwWnBVYFBwVXBQYFtwQHBbYEZwS3BGYEFwRnBBYExwMXBMYDdwPHA3YDJwN3AyYD1wInA9YChwLXAoYCNwKHAjYC5wE3AuYBlwHnAZYBRwGXAUYB9wBHAfYApwD3AKYAVwCnAFYAGwBXABoAFglSCRUJxggWCcUIdgjGCHUIJgh2CCUI1gcmCNUHhgfWB4UHNgeGBzUH5gY2B+UGlgbmBpUGRgaWBkUG9gVGBvUFpgX2BaUFVgWmBVUFBgVWBQUFtgQGBbUEZgS2BGUEFgRmBBUExgMWBMUDdgPGA3UDJgN2AyUD1gImA9UChgLWAoUCNgKGAjUC5gE2AuUBlgHmAZUBRgGWAUUB9gBGAfUApgD2AKUAVgCmAFUAGgBWABkAFQlRCRQJxQgVCcQIdQjFCHQIJQh1CCQI1QclCNQHhQfVB4QHNQeFBzQH5QY1B+QGlQblBpQGRQaVBkQG9QVFBvQFpQX1BaQFVQWlBVQFBQVVBQQFtQQFBbQEZQS1BGQEFQRlBBQExQMVBMQDdQPFA3QDJQN1AyQD1QIlA9QChQLVAoQCNQKFAjQC5QE1AuQBlQHlAZQBRQGVAUQB9QBFAfQApQD1AKQAVQClAFQAGQBVABgAFAlQCRMJxAgUCcMIdAjECHMIJAh0CCMI1AckCNMHhAfUB4MHNAeEBzMH5AY0B+MGlAbkBpMGRAaUBkMG9AVEBvMFpAX0BaMFVAWkBVMFBAVUBQMFtAQEBbMEZAS0BGMEFARkBBMExAMUBMMDdAPEA3MDJAN0AyMD1AIkA9MChALUAoMCNAKEAjMC5AE0AuMBlAHkAZMBRAGUAUMB9ABEAfMApAD0AKMAVACkAFMAGABUABcAEwlPCRIJwwgTCcIIcwjDCHIIIwhzCCII0wcjCNIHgwfTB4IHMweDBzIH4wYzB+IGkwbjBpIGQwaTBkIG8wVDBvIFowXzBaIFUwWjBVIFAwVTBQIFswQDBbIEYwSzBGIEEwRjBBIEwwMTBMIDcwPDA3IDIwNzAyID0wIjA9ICgwLTAoICMwKDAjIC4wEzAuIBkwHjAZIBQwGTAUIB8wBDAfIAowDzAKIAUwCjAFIAFwBTABYAEglOCREJwggSCcEIcgjCCHEIIghyCCEI0gciCNEHggfSB4EHMgeCBzEH4gYyB+EGkgbiBpEGQgaSBkEG8gVCBvEFogXyBaEFUgWiBVEFAgVSBQEFsgQCBbEEYgSyBGEEEgRiBBEEwgMSBMEDcgPCA3EDIgNyAyED0gIiA9ECggLSAoECMgKCAjEC4gEyAuEBkgHiAZEBQgGSAUEB8gBCAfEAogDyAKEAUgCiAFEAFgBSABUAEQlNCWQKwQgRCWMKcQjBCGIKIQhxCGEK0QchCGAKgQfRB18KMQeBB14K4QYxB10KkQbhBlwKQQaRBlsK8QVBBloKoQXxBVkKUQWhBVgKAQVRBVcKsQQBBVYKYQSxBFUKEQRhBFQKwQMRBFMKcQPBA1IKIQNxA1EK0QIhA1AKgQLRAk8KMQKBAk4K4QExAk0KkQHhAUwKQQGRAUsK8QBBAUoKoQDxAEkKUQChAEgKFQBRAEcKwAgQCb8IcAjACG8IIAhwCB8I0AcgCM8HgAfQB38HMAeABy8H4AYwB98GkAbgBo8GQAaQBj8G8AVABu8FoAXwBZ8FUAWgBU8FAAVQBf8EsAQABa8EYASwBF8EEARgBA8EwAMQBL8DcAPAA28DIANwAx8D0AIgA88CgALQAn8CMAKAAi8C4AEwAt8BkAHgAY8BQAGQAT8B8ABAAe8AoADwAJ8AUACgAE8AvwgPCb4Ibwi/CG4IHwhvCB4IzwcfCM4HfwfPB34HLwd/By4H3wYvB94GjwbfBo4GPwaPBj4G7wU/Bu4FnwXvBZ4FTwWfBU4F/wRPBf4ErwT/BK4EXwSvBF4EDwRfBA4EvwMPBL4DbwO/A24DHwNvAx4DzwIfA84CfwLPAn4CLwJ/Ai4C3wEvAt4BjwHfAY4BPwGPAT4B7wA/Ae4AnwDvAJ4ATwCfAE4AvggOCb0Ibgi+CG0IHghuCB0IzgceCM0HfgfOB30HLgd+By0H3gYuB90GjgbeBo0GPgaOBj0G7gU+Bu0FngXuBZ0FTgWeBU0F/gROBf0ErgT+BK0EXgSuBF0EDgReBA0EvgMOBL0DbgO+A20DHgNuAx0DzgIeA80CfgLOAn0CLgJ+Ai0C3gEuAt0BjgHeAY0BPgGOAT0B7gA+Ae0AngDuAJ0ATgCeAE0AvQgNCbwIbQi9CGwIHQhtCBwIzQcdCMwHfQfNB3wHLQd9BywH3QYtB9wGjQbdBowGPQaNBjwG7QU9BuwFnQXtBZwFTQWdBUwF/QRNBfwErQT9BKwEXQStBFwEDQRdBAwEvQMNBLwDbQO9A2wDHQNtAxwDzQIdA8wCfQLNAnwCLQJ9AiwC3QEtAtwBjQHdAYwBPQGNATwB7QA9AewAnQDtAJwATQCdAEwAvAgMCbsIbAi8CGsIHAhsCBsIzAccCMsHfAfMB3sHLAd8BysH3AYsB9sGjAbcBosGPAaMBjsG7AU8BusFnAXsBZsFTAWcBUsF/ARMBfsErAT8BKsEXASsBFsEDARcBAsEvAMMBLsDbAO8A2sDHANsAxsDzAIcA8sCfALMAnsCLAJ8AisC3AEsAtsBjAHcAYsBPAGMATsB7AA8AesAnADsAJsATACcAEsAuwgLCboIawi7CGoIGwhrCBoIywcbCMoHewfLB3oHKwd7ByoH2wYrB9oGiwbbBooGOwaLBjoG6wU7BuoFmwXrBZoFSwWbBUoF+wRLBfoEqwT7BKoEWwSrBFoECwRbBAoEuwMLBLoDawO7A2oDGwNrAxoDywIbA8oCewLLAnoCKwJ7AioC2wErAtoBiwHbAYoBOwGLAToB6wA7AeoAmwDrAJoASwCbAEoAuggKCbkIagi6CGkIGghqCBkIygcaCMkHegfKB3kHKgd6BykH2gYqB9kGigbaBokGOgaKBjkG6gU6BukFmgXqBZkFSgWaBUkF+gRKBfkEqgT6BKkEWgSqBFkECgRaBAkEugMKBLkDagO6A2kDGgNqAxkDygIaA8kCegLKAnkCKgJ6AikC2gEqAtkBigHaAYkBOgGKATkB6gA6AekAmgDqAJkASgCaAEkAuQgJCbgIaQi5CGgIGQhpCBgIyQcZCMgHeQfJB3gHKQd5BygH2QYpB9gGiQbZBogGOQaJBjgG6QU5BugFmQXpBZgFSQWZBUgF+QRJBfgEqQT5BKgEWQSpBFgECQRZBAgEuQMJBLgDaQO5A2gDGQNpAxgDyQIZA8gCeQLJAngCKQJ5AigC2QEpAtgBiQHZAYgBOQGJATgB6QA5AegAmQDpAJgASQCZAEgAuAgICbcIaAi4CGcIGAhoCBcIyAcYCMcHeAfIB3cHKAd4BycH2AYoB9cGiAbYBocGOAaIBjcG6AU4BucFmAXoBZcFSAWYBUcF+ARIBfcEqAT4BKcEWASoBFcECARYBAcEuAMIBLcDaAO4A2cDGANoAxcDyAIYA8cCeALIAncCKAJ4AicC2AEoAtcBiAHYAYcBOAGIATcB6AA4AecAmADoAJcASACYAEcAtwgHCbYIZwi3CGYIFwhnCBYIxwcXCMYHdwfHB3YHJwd3ByYH1wYnB9YGhwbXBoYGNwaHBjYG5wU3BuYFlwXnBZYFRwWXBUYF9wRHBfYEpwT3BKYEVwSnBFYEBwRXBAYEtwMHBLYDZwO3A2YDFwNnAxYDxwIXA8YCdwLHAnYCJwJ3AiYC1wEnAtYBhwHXAYYBNwGHATYB5wA3AeYAlwDnAJYARwCXAEYABglMCQUJtggGCbUIZgi2CGUIFghmCBUIxgcWCMUHdgfGB3UHJgd2ByUH1gYmB9UGhgbWBoUGNgaGBjUG5gU2BuUFlgXmBZUFRgWWBUUF9gRGBfUEpgT2BKUEVgSmBFUEBgRWBAUEtgMGBLUDZgO2A2UDFgNmAxUDxgIWA8UCdgLGAnUCJgJ2AiUC1gEmAtUBhgHWAYUBNgGGATUB5gA2AeUAlgDmAJUARgCWAEUAGAtGABMABQlLCQQJtQgFCbQIZQi1CGQIFQhlCBQIxQcVCMQHdQfFB3QHJQd1ByQH1QYlB9QGhQbVBoQGNQaFBjQG5QU1BuQFlQXlBZQFRQWVBUQF9QRFBfQEpQT1BKQEVQSlBFQEBQRVBAQEtQMFBLQDZQO1A2QDFQNlAxQDxQIVA8QCdQLFAnQCJQJ1AiQC1QElAtQBhQHVAYQBNQGFATQB5QA1AeQAlQDlAJQARQCVAEQAEwBFABIABAlKCQMJtAgECbMIZAi0CGMIFAhkCBMIxAcUCMMHdAfEB3MHJAd0ByMH1AYkB9MGhAbUBoMGNAaEBjMG5AU0BuMFlAXkBZMFRAWUBUMF9AREBfMEpAT0BKMEVASkBFMEBARUBAMEtAMEBLMDZAO0A2MDFANkAxMDxAIUA8MCdALEAnMCJAJ0AiMC1AEkAtMBhAHUAYMBNAGEATMB5AA0AeMAlADkAJMARACUAEMAEgBEABEAAwlJCQIJswgDCbIIYwizCGIIEwhjCBIIwwcTCMIHcwfDB3IHIwdzByIH0wYjB9IGgwbTBoIGMwaDBjIG4wUzBuIFkwXjBZIFQwWTBUIF8wRDBfIEowTzBKIEUwSjBFIEAwRTBAIEswMDBLIDYwOzA2IDEwNjAxIDwwITA8ICcwLDAnICIwJzAiIC0wEjAtIBgwHTAYIBMwGDATIB4wAzAeIAkwDjAJIAQwCTAEIAEQBDABAAAglICQEJsggCCbEIYgiyCGEIEghiCBEIwgcSCMEHcgfCB3EHIgdyByEH0gYiB9EGggbSBoEGMgaCBjEG4gUyBuEFkgXiBZEFQgWSBUEF8gRCBfEEogTyBKEEUgSiBFEEAgRSBAEEsgMCBLEDYgOyA2EDEgNiAxEDwgISA8ECcgLCAnECIgJyAiEC0gEiAtEBggHSAYEBMgGCATEB4gAyAeEAkgDiAJEAQgCSAEEAEABCAA8AAQlHCQAJsQgBCbAIYQixCGAIEQhhCBAIwQcRCMAHcQfBB3AHIQdxByAH0QYhB9AGgQbRBoAGMQaBBjAG4QUxBuAFkQXhBZAFQQWRBUAF8QRBBfAEoQTxBKAEUQShBFAEAQRRBAAEsQMBBLADYQOxA2ADEQNhAxADwQIRA8ACcQLBAnACIQJxAiAC0QEhAtABgQHRAYABMQGBATAB4QAxAeAAkQDhAJAAQQCRAEAADwBBAA4AAAlGCf8IsAgACa8IYAiwCF8IEAhgCA8IwAcQCL8HcAfAB28HIAdwBx8H0AYgB88GgAbQBn8GMAaABi8G4AUwBt8FkAXgBY8FQAWQBT8F8ARABe8EoATwBJ8EUASgBE8EAARQBP8DsAMABK8DYAOwA18DEANgAw8DwAIQA78CcALAAm8CIAJwAh8C0AEgAs8BgAHQAX8BMAGAAS8B4AAwAd8AkADgAI8AQACQAD8ADgBAAA0A/whFCf4Irwj/CK4IXwivCF4IDwhfCA4IvwcPCL4Hbwe/B24HHwdvBx4HzwYfB84GfwbPBn4GLwZ/Bi4G3wUvBt4FjwXfBY4FPwWPBT4F7wQ/Be4EnwTvBJ4ETwSfBE4E/wNPBP4DrwP/A64DXwOvA14DDwNfAw4DvwIPA74CbwK/Am4CHwJvAh4CzwEfAs4BfwHPAX4BLwF/AS4B3wAvAd4AjwDfAI4APwCPAD4ADQA/AAwA/ghECf0Irgj+CK0IXgiuCF0IDgheCA0IvgcOCL0Hbge+B20HHgduBx0HzgYeB80GfgbOBn0GLgZ+Bi0G3gUuBt0FjgXeBY0FPgWOBT0F7gQ+Be0EngTuBJ0ETgSeBE0E/gNOBP0DrgP+A60DXgOuA10DDgNeAw0DvgIOA70CbgK+Am0CHgJuAh0CzgEeAs0BfgHOAX0BLgF+AS0B3gAuAd0AjgDeAI0APgCOAD0ADAA+AAsA/QhDCTIKrQj9CDEKXQitCDAKDQhdCC8KvQcNCC4KbQe9By0KHQdtBywKzQYdBysKfQbNBioKLQZ9BikK3QUtBigKjQXdBScKPQWNBSYK7QQ9BSUKnQTtBCQKTQSdBCMK/QNNBCIKrQP9AyEKXQOtAyAKDQNdAx8KvQINAx4KbQK9Ah0KHQJtAhwKzQEdAhsKfQHNARoKLQF9ARkK3QAtARgKjQDdABcKPQCNABYKCwA9ABUKrAj8CKsIXAisCFsIDAhcCAsIvAcMCLsHbAe8B2sHHAdsBxsHzAYcB8sGfAbMBnsGLAZ8BisG3AUsBtsFjAXcBYsFPAWMBTsF7AQ8BesEnATsBJsETAScBEsE/ANMBPsDrAP8A6sDXAOsA1sDDANcAwsDvAIMA7sCbAK8AmsCHAJsAhsCzAEcAssBfAHMAXsBLAF8ASsB3AAsAdsAjADcAIsAPACMADsAqwj7CKoIWwirCFoICwhbCAoIuwcLCLoHawe7B2oHGwdrBxoHywYbB8oGewbLBnoGKwZ7BioG2wUrBtoFiwXbBYoFOwWLBToF6wQ7BeoEmwTrBJoESwSbBEoE+wNLBPoDqwP7A6oDWwOrA1oDCwNbAwoDuwILA7oCawK7AmoCGwJrAhoCywEbAsoBewHLAXoBKwF7ASoB2wArAdoAiwDbAIoAOwCLADoAqgj6CKkIWgiqCFkICghaCAkIugcKCLkHage6B2kHGgdqBxkHygYaB8kGegbKBnkGKgZ6BikG2gUqBtkFigXaBYkFOgWKBTkF6gQ6BekEmgTqBJkESgSaBEkE+gNKBPkDqgP6A6kDWgOqA1kDCgNaAwkDugIKA7kCagK6AmkCGgJqAhkCygEaAskBegHKAXkBKgF6ASkB2gAqAdkAigDaAIkAOgCKADkAqQj5CKgIWQipCFgICQhZCAgIuQcJCLgHaQe5B2gHGQdpBxgHyQYZB8gGeQbJBngGKQZ5BigG2QUpBtgFiQXZBYgFOQWJBTgF6QQ5BegEmQTpBJgESQSZBEgE+QNJBPgDqQP5A6gDWQOpA1gDCQNZAwgDuQIJA7gCaQK5AmgCGQJpAhgCyQEZAsgBeQHJAXgBKQF5ASgB2QApAdgAiQDZAIgAOQCJADgAqAj4CKcIWAioCFcICAhYCAcIuAcICLcHaAe4B2cHGAdoBxcHyAYYB8cGeAbIBncGKAZ4BicG2AUoBtcFiAXYBYcFOAWIBTcF6AQ4BecEmAToBJcESASYBEcE+ANIBPcDqAP4A6cDWAOoA1cDCANYAwcDuAIIA7cCaAK4AmcCGAJoAhcCyAEYAscBeAHIAXcBKAF4AScB2AAoAdcAiADYAIcAOACIADcApwj3CKYIVwinCFYIBwhXCAYItwcHCLYHZwe3B2YHFwdnBxYHxwYXB8YGdwbHBnYGJwZ3BiYG1wUnBtYFhwXXBYYFNwWHBTYF5wQ3BeYElwTnBJYERwSXBEYE9wNHBPYDpwP3A6YDVwOnA1YDBwNXAwYDtwIHA7YCZwK3AmYCFwJnAhYCxwEXAsYBdwHHAXYBJwF3ASYB1wAnAdYAhwDXAIYANwCHADYApgj2CKUIVgimCFUIBghWCAUItgcGCLUHZge2B2UHFgdmBxUHxgYWB8UGdgbGBnUGJgZ2BiUG1gUmBtUFhgXWBYUFNgWGBTUF5gQ2BeUElgTmBJUERgSWBEUE9gNGBPUDpgP2A6UDVgOmA1UDBgNWAwUDtgIGA7UCZgK2AmUCFgJmAhUCxgEWAsUBdgHGAXUBJgF2ASUB1gAmAdUAhgDWAIUANgCGADUApQj1CKQIVQilCFQIBQhVCAQItQcFCLQHZQe1B2QHFQdlBxQHxQYVB8QGdQbFBnQGJQZ1BiQG1QUlBtQFhQXVBYQFNQWFBTQF5QQ1BeQElQTlBJQERQSVBEQE9QNFBPQDpQP1A6QDVQOlA1QDBQNVAwQDtQIFA7QCZQK1AmQCFQJlAhQCxQEVAsQBdQHFAXQBJQF1ASQB1QAlAdQAhQDVAIQANQCFADQApAj0CKMIVAikCFMIBAhUCAMItAcECLMHZAe0B2MHFAdkBxMHxAYUB8MGdAbEBnMGJAZ0BiMG1AUkBtMFhAXUBYMFNAWEBTMF5AQ0BeMElATkBJMERASUBEME9ANEBPMDpAP0A6MDVAOkA1MDBANUAwMDtAIEA7MCZAK0AmMCFAJkAhMCxAEUAsMBdAHEAXMBJAF0ASMB1AAkAdMAhADUAIMANACEADMAowjzCKIIUwijCFIIAwhTCAIIswcDCLIHYwezB2IHEwdjBxIHwwYTB8IGcwbDBnIGIwZzBiIG0wUjBtIFgwXTBYIFMwWDBTIF4wQzBeIEkwTjBJIEQwSTBEIE8wNDBPIDowPzA6IDUwOjA1IDAwNTAwIDswIDA7ICYwKzAmICEwJjAhICwwETAsIBcwHDAXIBIwFzASIB0wAjAdIAgwDTAIIAMwCDADIA8ghCCfEIogjyCKEIUgiiCFEIAghSCAEIsgcCCLEHYgeyB2EHEgdiBxEHwgYSB8EGcgbCBnEGIgZyBiEG0gUiBtEFggXSBYEFMgWCBTEF4gQyBeEEkgTiBJEEQgSSBEEE8gNCBPEDogPyA6EDUgOiA1EDAgNSAwEDsgICA7ECYgKyAmECEgJiAhECwgESAsEBcgHCAXEBIgFyASEB0gAiAdEAggDSAIEAMgCCADEAFwsyAAkA8QhBCfAIoQjxCKAIUQihCFAIAQhRCAAIsQcBCLAHYQexB2AHEQdhBxAHwQYRB8AGcQbBBnAGIQZxBiAG0QUhBtAFgQXRBYAFMQWBBTAF4QQxBeAEkQThBJAEQQSRBEAE8QNBBPADoQPxA6ADUQOhA1ADAQNRAwADsQIBA7ACYQKxAmACEQJhAhACwQERAsABcQHBAXABIQFxASAB0QAhAdAAgQDRAIAAMQCBADAACQAxAAgA8AhACe8IoAjwCJ8IUAigCE8IAAhQCP8HsAcACK8HYAewB18HEAdgBw8HwAYQB78GcAbABm8GIAZwBh8G0AUgBs8FgAXQBX8FMAWABS8F4AQwBd8EkATgBI8EQASQBD8E8ANABO8DoAPwA58DUAOgA08DAANQA/8CsAIAA68CYAKwAl8CEAJgAg8CwAEQAr8BcAHAAW8BIAFwAR8B0AAgAc8AgADQAH8AMACAAC8ACAAwAAcA7wg/Ce4InwjvCJ4ITwifCE4I/wdPCP4Hrwf/B64HXwevB14HDwdfBw4HvwYPB74Gbwa/Bm4GHwZvBh4GzwUfBs4FfwXPBX4FLwV/BS4F3wQvBd4EjwTfBI4EPwSPBD4E7wM/BO4DnwPvA54DTwOfA04D/wJPA/4CrwL/Aq4CXwKvAl4CDwJfAg4CvwEPAr4BbwG/AW4BHwFvAR4BzwAfAc4AfwDPAH4ALwB/AC4ABwAvAAYA7gg+Ce0IngjuCJ0ITgieCE0I/gdOCP0Hrgf+B60HXgeuB10HDgdeBw0HvgYOB70Gbga+Bm0GHgZuBh0GzgUeBs0FfgXOBX0FLgV+BS0F3gQuBd0EjgTeBI0EPgSOBD0E7gM+BO0DngPuA50DTgOeA00D/gJOA/0CrgL+Aq0CXgKuAl0CDgJeAg0CvgEOAr0BbgG+AW0BHgFuAR0BzgAeAc0AfgDOAH0ALgB+AC0ABgAuAAUA7Qg9CewInQjtCJwITQidCEwI/QdNCPwHrQf9B6wHXQetB1wHDQddBwwHvQYNB7wGbQa9BmwGHQZtBhwGzQUdBswFfQXNBXwFLQV9BSwF3QQtBdwEjQTdBIwEPQSNBDwE7QM9BOwDnQPtA5wDTQOdA0wD/QJNA/wCrQL9AqwCXQKtAlwCDQJdAgwCvQENArwBbQG9AWwBHQFtARwBzQAdAcwAfQDNAHwALQB9ACwABQAtAAQA7Ag8CesInAjsCJsITAicCEsI/AdMCPsHrAf8B6sHXAesB1sHDAdcBwsHvAYMB7sGbAa8BmsGHAZsBhsGzAUcBssFfAXMBXsFLAV8BSsF3AQsBdsEjATcBIsEPASMBDsE7AM8BOsDnAPsA5sDTAOcA0sD/AJMA/sCrAL8AqsCXAKsAlsCDAJcAgsCvAEMArsBbAG8AWsBHAFsARsBzAAcAcsAfADMAHsALAB8ACsABAAsAAMA6wg7CeoImwjrCJoISwibCEoI+wdLCPoHqwf7B6oHWwerB1oHCwdbBwoHuwYLB7oGawa7BmoGGwZrBhoGywUbBsoFewXLBXoFKwV7BSoF2wQrBdoEiwTbBIoEOwSLBDoE6wM7BOoDmwPrA5oDSwObA0oD+wJLA/oCqwL7AqoCWwKrAloCCwJbAgoCuwELAroBawG7AWoBGwFrARoBywAbAcoAewDLAHoAKwB7ACoAAwArAAIA6gg6CekImgjqCJkISgiaCEkI+gdKCPkHqgf6B6kHWgeqB1kHCgdaBwkHugYKB7kGaga6BmkGGgZqBhkGygUaBskFegXKBXkFKgV6BSkF2gQqBdkEigTaBIkEOgSKBDkE6gM6BOkDmgPqA5kDSgOaA0kD+gJKA/kCqgL6AqkCWgKqAlkCCgJaAgkCugEKArkBagG6AWkBGgFqARkBygAaAckAegDKAHkAKgB6ACkAAgAqAAEA6Qg5CegImQjpCJgISQiZCEgI+QdJCPgHqQf5B6gHWQepB1gHCQdZBwgHuQYJB7gGaQa5BmgGGQZpBhgGyQUZBsgFeQXJBXgFKQV5BSgF2QQpBdgEiQTZBIgEOQSJBDgE6QM5BOgDmQPpA5gDSQOZA0gD+QJJA/gCqQL5AqgCWQKpAlgCCQJZAggCuQEJArgBaQG5AWgBGQFpARgByQAZAcgAeQDJAHgAKQB5ACgAAQApAAAAFgsVCwEKFQsUCwAKFAsTC/8JEwsSC/4JEgsRC/0JEQsQC/wJEAsPC/sJDwsOC/oJDgsNC/kJDQsMCwoLCwsBCvgJAQoACvcJAAr/CfYJ/wn+CfUJ/gn9CfQJ/Qn8CfMJ/An7CfIJ+wn6CfEJ+gn5CfAJ+QkKCwgLCQv4Ce8J+An3Ce4J9wn2Ce0J9gn1CewJ9Qn0CesJ9AnzCeoJ8wnyCekJ8gnxCegJ8QnwCecJ8AkICwYLBwvvCeYJ7wnuCeUJ7gntCeQJ7QnsCeMJ7AnrCeIJ6wnqCeEJ6gnpCeAJ6QnoCd8J6AnnCd4J5wkGCwQLBQvmCd0J5gnlCdwJ5QnkCdsJ5AnjCdoJ4wniCdkJ4gnhCdgJ4QngCdcJ4AnfCdYJ3wneCdUJ3gkECwILAwvdCdQJ3QncCdMJ3AnbCdIJ2wnaCdEJ2gnZCdAJ2QnYCc8J2AnXCc4J1wnWCc0J1gnVCcwJ1QkCCwALAQvUCcsJ1AnTCcoJ0wnSCckJ0gnRCcgJ0QnQCccJ0AnPCcYJzwnOCcUJzgnNCcQJzQnMCcMJzAkAC/4K/wrLCcIJywnKCcEJygnJCcAJyQnICb8JyAnHCb4JxwnGCb0JxgnFCbwJxQnECbsJxAnDCboJwwn+CvwK/QrCCbkJwgnBCbgJwQnACbcJwAm/CbYJvwm+CbUJvgm9CbQJvQm8CbMJvAm7CbIJuwm6CbEJugn8CvEK+wq5CfoKuQm4CfkKuAm3CfgKtwm2CfcKtgm1CfYKtQm0CfUKtAmzCfQKswmyCfMKsgmxCfIKsQnxCvAK7wrkCrAJ7gqwCa8J7QqvCa4J7AquCa0J6wqtCawJ6gqsCasJ6QqrCaoJ6AqqCakJ5wqpCagJ5gqoCeUK5AriCqcJsAmnCaYJrwmmCaUJrgmlCaQJrQmkCaMJrAmjCaIJqwmiCaEJqgmhCaAJqQmgCZ8JqAmfCeMK4grgCp4JpwmeCZ0JpgmdCZwJpQmcCZsJpAmbCZoJowmaCZkJogmZCZgJoQmYCZcJoAmXCZYJnwmWCeEK4AreCpUJngmVCZQJnQmUCZMJnAmTCZIJmwmSCZEJmgmRCZAJmQmQCY8JmAmPCY4JlwmOCY0JlgmNCd8K3grcCowJlQmMCYsJlAmLCYoJkwmKCYkJkgmJCYgJkQmICYcJkAmHCYYJjwmGCYUJjgmFCYQJjQmECd0K3AraCoMJjAmDCYIJiwmCCYEJigmBCYAJiQmACX8JiAl/CX4Jhwl+CX0Jhgl9CXwJhQl8CXsJhAl7CdsK2grYCnoJgwl6CXkJggl5CXgJgQl4CXcJgAl3CXYJfwl2CXUJfgl1CXQJfQl0CXMJfAlzCXIJewlyCdkK2ArWCnEJeglxCXAJeQlwCW8JeAlvCW4JdwluCW0JdgltCWwJdQlsCWsJdAlrCWoJcwlqCWkJcglpCdcK1grUCmgJcQloCWcJcAlnCWYJbwlmCWUJbgllCWQJbQlkCWMJbAljCWIJawliCWEJaglhCWAJaQlgCdUK1AqXCtMKaAnTCtIKZwnSCtEKZgnRCtAKZQnQCs8KZAnPCs4KYwnOCs0KYgnNCswKYQnMCssKYAnLCsoKyArJCjcJyAo3CecIxwrnCJcIxgqXCEcIxQpHCPcHxAr3B6cHwwqnB1cHwgpXBwcHwQoHB7cGwAq3BmcGvwpnBhcGvgoXBscFvQrHBXcFvAp3BScFuwonBdcEugrXBIcEuQqHBDcEuAo3BOcDtwrnA5cDtgqXA0cDtQpHA/cCtAr3AqcCswqnAlcCsgpXAgcCsQoHArcBsAq3AWcBrwpnARcBrgoXAccArQrHAHcArAp3AKsKNwmqCjYJNwk2CeYI5wjmCJYIlwiWCEYIRwhGCPYH9wf2B6YHpwemB1YHVwdWBwYHBwcGB7YGtwa2BmYGZwZmBhYGFwYWBsYFxwXGBXYFdwV2BSYFJwUmBdYE1wTWBIYEhwSGBDYENwQ2BOYD5wPmA5YDlwOWA0YDRwNGA/YC9wL2AqYCpwKmAlYCVwJWAgYCBwIGArYBtwG2AWYBZwFmARYBFwEWAcYAxwDGAHYAdwB2AKkKNgmoCjUJNgk1CeUI5gjlCJUIlgiVCEUIRghFCPUH9gf1B6UHpgelB1UHVgdVBwUHBgcFB7UGtga1BmUGZgZlBhUGFgYVBsUFxgXFBXUFdgV1BSUFJgUlBdUE1gTVBIUEhgSFBDUENgQ1BOUD5gPlA5UDlgOVA0UDRgNFA/UC9gL1AqUCpgKlAlUCVgJVAgUCBgIFArUBtgG1AWUBZgFlARUBFgEVAcUAxgDFAHUAdgB1AKcKNQmmCjQJNQk0CeQI5QjkCJQIlQiUCEQIRQhECPQH9Qf0B6QHpQekB1QHVQdUBwQHBQcEB7QGtQa0BmQGZQZkBhQGFQYUBsQFxQXEBXQFdQV0BSQFJQUkBdQE1QTUBIQEhQSEBDQENQQ0BOQD5QPkA5QDlQOUA0QDRQNEA/QC9QL0AqQCpQKkAlQCVQJUAgQCBQIEArQBtQG0AWQBZQFkARQBFQEUAcQAxQDEAHQAdQB0AKUKNAmkCjMJNAkzCeMI5AjjCJMIlAiTCEMIRAhDCPMH9AfzB6MHpAejB1MHVAdTBwMHBAcDB7MGtAazBmMGZAZjBhMGFAYTBsMFxAXDBXMFdAVzBSMFJAUjBdME1ATTBIMEhASDBDMENAQzBOMD5APjA5MDlAOTA0MDRANDA/MC9ALzAqMCpAKjAlMCVAJTAgMCBAIDArMBtAGzAWMBZAFjARMBFAETAcMAxADDAHMAdABzAKMKMwmiCjIJMwkyCeII4wjiCJIIkwiSCEIIQwhCCPIH8wfyB6IHoweiB1IHUwdSBwIHAwcCB7IGswayBmIGYwZiBhIGEwYSBsIFwwXCBXIFcwVyBSIFIwUiBdIE0wTSBIIEgwSCBDIEMwQyBOID4wPiA5IDkwOSA0IDQwNCA/IC8wLyAqICowKiAlICUwJSAgICAwICArIBswGyAWIBYwFiARIBEwESAcIAwwDCAHIAcwByAKEKMgmgCjEJMgkxCeEI4gjhCJEIkgiRCEEIQghBCPEH8gfxB6EHogehB1EHUgdRBwEHAgcBB7EGsgaxBmEGYgZhBhEGEgYRBsEFwgXBBXEFcgVxBSEFIgUhBdEE0gTRBIEEggSBBDEEMgQxBOED4gPhA5EDkgORA0EDQgNBA/EC8gLxAqECogKhAlECUgJRAgECAgIBArEBsgGxAWEBYgFhAREBEgERAcEAwgDBAHEAcgBxAJ8KMQmeCjAJMQkwCeAI4QjgCJAIkQiQCEAIQQhACPAH8QfwB6AHoQegB1AHUQdQBwAHAQcAB7AGsQawBmAGYQZgBhAGEQYQBsAFwQXABXAFcQVwBSAFIQUgBdAE0QTQBIAEgQSABDAEMQQwBOAD4QPgA5ADkQOQA0ADQQNAA/AC8QLwAqACoQKgAlACUQJQAgACAQIAArABsQGwAWABYQFgARABEQEQAcAAwQDAAHAAcQBwAJ0KMAmcCi8JMAkvCd8I4AjfCI8IkAiPCD8IQAg/CO8H8AfvB58HoAefB08HUAdPB/8GAAf/Bq8GsAavBl8GYAZfBg8GEAYPBr8FwAW/BW8FcAVvBR8FIAUfBc8E0ATPBH8EgAR/BC8EMAQvBN8D4APfA48DkAOPAz8DQAM/A+8C8ALvAp8CoAKfAk8CUAJPAv8BAAL/Aa8BsAGvAV8BYAFfAQ8BEAEPAb8AwAC/AG8AcABvAJsKLwmaCi4JLwkuCd4I3wjeCI4IjwiOCD4IPwg+CO4H7wfuB54HnweeB04HTwdOB/4G/wb+Bq4GrwauBl4GXwZeBg4GDwYOBr4FvwW+BW4FbwVuBR4FHwUeBc4EzwTOBH4EfwR+BC4ELwQuBN4D3wPeA44DjwOOAz4DPwM+A+4C7wLuAp4CnwKeAk4CTwJOAv4B/wH+Aa4BrwGuAV4BXwFeAQ4BDwEOAb4AvwC+AG4AbwBuAJkKmApfCS0JLgktCd0I3gjdCI0IjgiNCD0IPgg9CO0H7gftB50HngedB00HTgdNB/0G/gb9Bq0GrgatBl0GXgZdBg0GDgYNBr0FvgW9BW0FbgVtBR0FHgUdBc0EzgTNBH0EfgR9BC0ELgQtBN0D3gPdA40DjgONAz0DPgM9A+0C7gLtAp0CngKdAk0CTgJNAv0B/gH9Aa0BrgGtAV0BXgFdAQ0BDgENAb0AvgC9AG0AbgBtACcAXwleCSwJLQksCdwI3QjcCIwIjQiMCDwIPQg8COwH7QfsB5wHnQecB0wHTQdMB/wG/Qb8BqwGrQasBlwGXQZcBgwGDQYMBrwFvQW8BWwFbQVsBRwFHQUcBcwEzQTMBHwEfQR8BCwELQQsBNwD3QPcA4wDjQOMAzwDPQM8A+wC7QLsApwCnQKcAkwCTQJMAvwB/QH8AawBrQGsAVwBXQFcAQwBDQEMAbwAvQC8AGwAbQBsACYAXgldCSsJLAkrCdsI3AjbCIsIjAiLCDsIPAg7COsH7AfrB5sHnAebB0sHTAdLB/sG/Ab7BqsGrAarBlsGXAZbBgsGDAYLBrsFvAW7BWsFbAVrBRsFHAUbBcsEzATLBHsEfAR7BCsELAQrBNsD3APbA4sDjAOLAzsDPAM7A+sC7ALrApsCnAKbAksCTAJLAvsB/AH7AasBrAGrAVsBXAFbAQsBDAELAbsAvAC7AGsAbABrACUAXQlcCSoJKwkqCdoI2wjaCIoIiwiKCDoIOwg6COoH6wfqB5oHmweaB0oHSwdKB/oG+wb6BqoGqwaqBloGWwZaBgoGCwYKBroFuwW6BWoFawVqBRoFGwUaBcoEywTKBHoEewR6BCoEKwQqBNoD2wPaA4oDiwOKAzoDOwM6A+oC6wLqApoCmwKaAkoCSwJKAvoB+wH6AaoBqwGqAVoBWwFaAQoBCwEKAboAuwC6AGoAawBqACQAXAlbCSkJKgkpCdkI2gjZCIkIigiJCDkIOgg5COkH6gfpB5kHmgeZB0kHSgdJB/kG+gb5BqkGqgapBlkGWgZZBgkGCgYJBrkFugW5BWkFagVpBRkFGgUZBckEygTJBHkEegR5BCkEKgQpBNkD2gPZA4kDigOJAzkDOgM5A+kC6gLpApkCmgKZAkkCSgJJAvkB+gH5AakBqgGpAVkBWgFZAQkBCgEJAbkAugC5AGkAagBpACMAWwlaCSgJKQkoCdgI2QjYCIgIiQiICDgIOQg4COgH6QfoB5gHmQeYB0gHSQdIB/gG+Qb4BqgGqQaoBlgGWQZYBggGCQYIBrgFuQW4BWgFaQVoBRgFGQUYBcgEyQTIBHgEeQR4BCgEKQQoBNgD2QPYA4gDiQOIAzgDOQM4A+gC6QLoApgCmQKYAkgCSQJIAvgB+QH4AagBqQGoAVgBWQFYAQgBCQEIAbgAuQC4AGgAaQBoACIAWglZCScJKAknCdcI2AjXCIcIiAiHCDcIOAg3COcH6AfnB5cHmAeXB0cHSAdHB/cG+Ab3BqcGqAanBlcGWAZXBgcGCAYHBrcFuAW3BWcFaAVnBRcFGAUXBccEyATHBHcEeAR3BCcEKAQnBNcD2APXA4cDiAOHAzcDOAM3A+cC6ALnApcCmAKXAkcCSAJHAvcB+AH3AacBqAGnAVcBWAFXAQcBCAEHAbcAuAC3AGcAaABnACEAWQlYCSYJJwkmCdYI1wjWCIYIhwiGCDYINwg2COYH5wfmB5YHlweWB0YHRwdGB/YG9wb2BqYGpwamBlYGVwZWBgYGBwYGBrYFtwW2BWYFZwVmBRYFFwUWBcYExwTGBHYEdwR2BCYEJwQmBNYD1wPWA4YDhwOGAzYDNwM2A+YC5wLmApYClwKWAkYCRwJGAvYB9wH2AaYBpwGmAVYBVwFWAQYBBwEGAbYAtwC2AGYAZwBmACAAWAlXCSUJJgklCdUI1gjVCIUIhgiFCDUINgg1COUH5gflB5UHlgeVB0UHRgdFB/UG9gb1BqUGpgalBlUGVgZVBgUGBgYFBrUFtgW1BWUFZgVlBRUFFgUVBcUExgTFBHUEdgR1BCUEJgQlBNUD1gPVA4UDhgOFAzUDNgM1A+UC5gLlApUClgKVAkUCRgJFAvUB9gH1AaUBpgGlAVUBVgFVAQUBBgEFAbUAtgC1AGUAZgBlAB8AVwmXCpYKJQmWCpUK1QiVCpQKhQiUCpMKNQiTCpIK5QeSCpEKlQeRCpAKRQeQCo8K9QaPCo4KpQaOCo0KVQaNCowKBQaMCosKtQWLCooKZQWKCokKFQWJCogKxQSICocKdQSHCoYKJQSGCoUK1QOFCoQKhQOECoMKNQODCoIK5QKCCoEKlQKBCoAKRQKACn8K9QF/Cn4KpQF+Cn0KVQF9CnwKBQF8CnsKtQB7CnoKZQB6CnkKJAl4CiMJJAkjCdMI1AjTCIMIhAiDCDMINAgzCOMH5AfjB5MHlAeTB0MHRAdDB/MG9AbzBqMGpAajBlMGVAZTBgMGBAYDBrMFtAWzBWMFZAVjBRMFFAUTBcMExATDBHMEdARzBCMEJAQjBNMD1APTA4MDhAODAzMDNAMzA+MC5ALjApMClAKTAkMCRAJDAvMB9AHzAaMBpAGjAVMBVAFTAQMBBAEDAbMAtACzAGMAZABjAHcKIwl2CiIJIwkiCdII0wjSCIIIgwiCCDIIMwgyCOIH4wfiB5IHkweSB0IHQwdCB/IG8wbyBqIGowaiBlIGUwZSBgIGAwYCBrIFswWyBWIFYwViBRIFEwUSBcIEwwTCBHIEcwRyBCIEIwQiBNID0wPSA4IDgwOCAzIDMwMyA+IC4wLiApICkwKSAkICQwJCAvIB8wHyAaIBowGiAVIBUwFSAQIBAwECAbIAswCyAGIAYwBiAHUKIgl0CiEJIgkhCdEI0gjRCIEIggiBCDEIMggxCOEH4gfhB5EHkgeRB0EHQgdBB/EG8gbxBqEGogahBlEGUgZRBgEGAgYBBrEFsgWxBWEFYgVhBREFEgURBcEEwgTBBHEEcgRxBCEEIgQhBNED0gPRA4EDggOBAzEDMgMxA+EC4gLhApECkgKRAkECQgJBAvEB8gHxAaEBogGhAVEBUgFRAQEBAgEBAbEAsgCxAGEAYgBhAHMKIQlyCiAJIQkgCdAI0QjQCIAIgQiACDAIMQgwCOAH4QfgB5AHkQeQB0AHQQdAB/AG8QbwBqAGoQagBlAGUQZQBgAGAQYABrAFsQWwBWAFYQVgBRAFEQUQBcAEwQTABHAEcQRwBCAEIQQgBNAD0QPQA4ADgQOAAzADMQMwA+AC4QLgApACkQKQAkACQQJAAvAB8QHwAaABoQGgAVABUQFQAQABAQEAAbAAsQCwAGAAYQBgAHEKIAlwCh8JIAkfCc8I0AjPCH8IgAh/CC8IMAgvCN8H4AffB48HkAePBz8HQAc/B+8G8AbvBp8GoAafBk8GUAZPBv8FAAb/Ba8FsAWvBV8FYAVfBQ8FEAUPBb8EwAS/BG8EcARvBB8EIAQfBM8D0APPA38DgAN/Ay8DMAMvA98C4ALfAo8CkAKPAj8CQAI/Au8B8AHvAZ8BoAGfAU8BUAFPAf8AAAH/AK8AsACvAF8AYABfAG8KHwluCh4JHwkeCc4IzwjOCH4Ifwh+CC4ILwguCN4H3wfeB44HjweOBz4HPwc+B+4G7wbuBp4GnwaeBk4GTwZOBv4F/wX+Ba4FrwWuBV4FXwVeBQ4FDwUOBb4EvwS+BG4EbwRuBB4EHwQeBM4DzwPOA34DfwN+Ay4DLwMuA94C3wLeAo4CjwKOAj4CPwI+Au4B7wHuAZ4BnwGeAU4BTwFOAf4A/wD+AK4ArwCuAF4AXwBeAG0KHglsCh0JHgkdCc0IzgjNCH0Ifgh9CC0ILggtCN0H3gfdB40HjgeNBz0HPgc9B+0G7gbtBp0GngadBk0GTgZNBv0F/gX9Ba0FrgWtBV0FXgVdBQ0FDgUNBb0EvgS9BG0EbgRtBB0EHgQdBM0DzgPNA30DfgN9Ay0DLgMtA90C3gLdAo0CjgKNAj0CPgI9Au0B7gHtAZ0BngGdAU0BTgFNAf0A/gD9AK0ArgCtAF0AXgBdAGsKHQlqChwJHQkcCcwIzQjMCHwIfQh8CCwILQgsCNwH3QfcB4wHjQeMBzwHPQc8B+wG7QbsBpwGnQacBkwGTQZMBvwF/QX8BawFrQWsBVwFXQVcBQwFDQUMBbwEvQS8BGwEbQRsBBwEHQQcBMwDzQPMA3wDfQN8AywDLQMsA9wC3QLcAowCjQKMAjwCPQI8AuwB7QHsAZwBnQGcAUwBTQFMAfwA/QD8AKwArQCsAFwAXQBcAGkKHAloChsJHAkbCcsIzAjLCHsIfAh7CCsILAgrCNsH3AfbB4sHjAeLBzsHPAc7B+sG7AbrBpsGnAabBksGTAZLBvsF/AX7BasFrAWrBVsFXAVbBQsFDAULBbsEvAS7BGsEbARrBBsEHAQbBMsDzAPLA3sDfAN7AysDLAMrA9sC3ALbAosCjAKLAjsCPAI7AusB7AHrAZsBnAGbAUsBTAFLAfsA/AD7AKsArACrAFsAXABbAGcKGwlmChoJGwkaCcoIywjKCHoIewh6CCoIKwgqCNoH2wfaB4oHiweKBzoHOwc6B+oG6wbqBpoGmwaaBkoGSwZKBvoF+wX6BaoFqwWqBVoFWwVaBQoFCwUKBboEuwS6BGoEawRqBBoEGwQaBMoDywPKA3oDewN6AyoDKwMqA9oC2wLaAooCiwKKAjoCOwI6AuoB6wHqAZoBmwGaAUoBSwFKAfoA+wD6AKoAqwCqAFoAWwBaAB4AVglVCRkJGgkZCckIygjJCHkIegh5CCkIKggpCNkH2gfZB4kHigeJBzkHOgc5B+kG6gbpBpkGmgaZBkkGSgZJBvkF+gX5BakFqgWpBVkFWgVZBQkFCgUJBbkEugS5BGkEagRpBBkEGgQZBMkDygPJA3kDegN5AykDKgMpA9kC2gLZAokCigKJAjkCOgI5AukB6gHpAZkBmgGZAUkBSgFJAfkA+gD5AKkAqgCpAFkAWgBZAB0AVQlUCRgJGQkYCcgIyQjICHgIeQh4CCgIKQgoCNgH2QfYB4gHiQeIBzgHOQc4B+gG6QboBpgGmQaYBkgGSQZIBvgF+QX4BagFqQWoBVgFWQVYBQgFCQUIBbgEuQS4BGgEaQRoBBgEGQQYBMgDyQPIA3gDeQN4AygDKQMoA9gC2QLYAogCiQKIAjgCOQI4AugB6QHoAZgBmQGYAUgBSQFIAfgA+QD4AKgAqQCoAFgAWQBYABwAVAlTCRcJGAkXCccIyAjHCHcIeAh3CCcIKAgnCNcH2AfXB4cHiAeHBzcHOAc3B+cG6AbnBpcGmAaXBkcGSAZHBvcF+AX3BacFqAWnBVcFWAVXBQcFCAUHBbcEuAS3BGcEaARnBBcEGAQXBMcDyAPHA3cDeAN3AycDKAMnA9cC2ALXAocCiAKHAjcCOAI3AucB6AHnAZcBmAGXAUcBSAFHAfcA+AD3AKcAqACnAFcAWABXABsAUwlSCRYJFwkWCcYIxwjGCHYIdwh2CCYIJwgmCNYH1wfWB4YHhweGBzYHNwc2B+YG5wbmBpYGlwaWBkYGRwZGBvYF9wX2BaYFpwWmBVYFVwVWBQYFBwUGBbYEtwS2BGYEZwRmBBYEFwQWBMYDxwPGA3YDdwN2AyYDJwMmA9YC1wLWAoYChwKGAjYCNwI2AuYB5wHmAZYBlwGWAUYBRwFGAfYA9wD2AKYApwCmAFYAVwBWABoAUglRCRUJFgkVCcUIxgjFCHUIdgh1CCUIJgglCNUH1gfVB4UHhgeFBzUHNgc1B+UG5gblBpUGlgaVBkUGRgZFBvUF9gX1BaUFpgWlBVUFVgVVBQUFBgUFBbUEtgS1BGUEZgRlBBUEFgQVBMUDxgPFA3UDdgN1AyUDJgMlA9UC1gLVAoUChgKFAjUCNgI1AuUB5gHlAZUBlgGVAUUBRgFFAfUA9gD1AKUApgClAFUAVgBVABkAUQlQCRQJFQkUCcQIxQjECHQIdQh0CCQIJQgkCNQH1QfUB4QHhQeEBzQHNQc0B+QG5QbkBpQGlQaUBkQGRQZEBvQF9QX0BaQFpQWkBVQFVQVUBQQFBQUEBbQEtQS0BGQEZQRkBBQEFQQUBMQDxQPEA3QDdQN0AyQDJQMkA9QC1QLUAoQChQKEAjQCNQI0AuQB5QHkAZQBlQGUAUQBRQFEAfQA9QD0AKQApQCkAFQAVQBUABgAUAlPCRMJFAkTCcMIxAjDCHMIdAhzCCMIJAgjCNMH1AfTB4MHhAeDBzMHNAczB+MG5AbjBpMGlAaTBkMGRAZDBvMF9AXzBaMFpAWjBVMFVAVTBQMFBAUDBbMEtASzBGMEZARjBBMEFAQTBMMDxAPDA3MDdANzAyMDJAMjA9MC1ALTAoMChAKDAjMCNAIzAuMB5AHjAZMBlAGTAUMBRAFDAfMA9ADzAKMApACjAFMAVABTABcATwlOCRIJEwkSCcIIwwjCCHIIcwhyCCIIIwgiCNIH0wfSB4IHgweCBzIHMwcyB+IG4wbiBpIGkwaSBkIGQwZCBvIF8wXyBaIFowWiBVIFUwVSBQIFAwUCBbIEswSyBGIEYwRiBBIEEwQSBMIDwwPCA3IDcwNyAyIDIwMiA9IC0wLSAoICgwKCAjICMwIyAuIB4wHiAZIBkwGSAUIBQwFCAfIA8wDyAKIAowCiAFIAUwBSABYATglNCREJEgkRCcEIwgjBCHEIcghxCCEIIgghCNEH0gfRB4EHggeBBzEHMgcxB+EG4gbhBpEGkgaRBkEGQgZBBvEF8gXxBaEFogWhBVEFUgVRBQEFAgUBBbEEsgSxBGEEYgRhBBEEEgQRBMEDwgPBA3EDcgNxAyEDIgMhA9EC0gLRAoECggKBAjECMgIxAuEB4gHhAZEBkgGRAUEBQgFBAfEA8gDxAKEAogChAFEAUgBRABUATQllCmQKEQlkCmMKwQhjCmIKcQhiCmEKIQhhCmAK0QdgCl8KgQdfCl4KMQdeCl0K4QZdClwKkQZcClsKQQZbCloK8QVaClkKoQVZClgKUQVYClcKAQVXClYKsQRWClUKYQRVClQKEQRUClMKwQNTClIKcQNSClEKIQNRClAK0QJQCk8KgQJPCk4KMQJOCk0K4QFNCkwKkQFMCksKQQFLCkoK8QBKCkkKoQBJCkgKUQBICkcKEAlGCg8JEAkPCb8IwAi/CG8IcAhvCB8IIAgfCM8H0AfPB38HgAd/By8HMAcvB98G4AbfBo8GkAaPBj8GQAY/Bu8F8AXvBZ8FoAWfBU8FUAVPBf8EAAX/BK8EsASvBF8EYARfBA8EEAQPBL8DwAO/A28DcANvAx8DIAMfA88C0ALPAn8CgAJ/Ai8CMAIvAt8B4AHfAY8BkAGPAT8BQAE/Ae8A8ADvAJ8AoACfAE8AUABPAEUKDwlECg4JDwkOCb4Ivwi+CG4IbwhuCB4IHwgeCM4HzwfOB34Hfwd+By4HLwcuB94G3wbeBo4GjwaOBj4GPwY+Bu4F7wXuBZ4FnwWeBU4FTwVOBf4E/wT+BK4ErwSuBF4EXwReBA4EDwQOBL4DvwO+A24DbwNuAx4DHwMeA84CzwLOAn4CfwJ+Ai4CLwIuAt4B3wHeAY4BjwGOAT4BPwE+Ae4A7wDuAJ4AnwCeAE4ATwBOAEMKDglCCg0JDgkNCb0Ivgi9CG0IbghtCB0IHggdCM0HzgfNB30Hfgd9By0HLgctB90G3gbdBo0GjgaNBj0GPgY9Bu0F7gXtBZ0FngWdBU0FTgVNBf0E/gT9BK0ErgStBF0EXgRdBA0EDgQNBL0DvgO9A20DbgNtAx0DHgMdA80CzgLNAn0CfgJ9Ai0CLgItAt0B3gHdAY0BjgGNAT0BPgE9Ae0A7gDtAJ0AngCdAE0ATgBNAEEKDQlACgwJDQkMCbwIvQi8CGwIbQhsCBwIHQgcCMwHzQfMB3wHfQd8BywHLQcsB9wG3QbcBowGjQaMBjwGPQY8BuwF7QXsBZwFnQWcBUwFTQVMBfwE/QT8BKwErQSsBFwEXQRcBAwEDQQMBLwDvQO8A2wDbQNsAxwDHQMcA8wCzQLMAnwCfQJ8AiwCLQIsAtwB3QHcAYwBjQGMATwBPQE8AewA7QDsAJwAnQCcAEwATQBMAD8KDAk+CgsJDAkLCbsIvAi7CGsIbAhrCBsIHAgbCMsHzAfLB3sHfAd7BysHLAcrB9sG3AbbBosGjAaLBjsGPAY7BusF7AXrBZsFnAWbBUsFTAVLBfsE/AT7BKsErASrBFsEXARbBAsEDAQLBLsDvAO7A2sDbANrAxsDHAMbA8sCzALLAnsCfAJ7AisCLAIrAtsB3AHbAYsBjAGLATsBPAE7AesA7ADrAJsAnACbAEsATABLAD0KCwk8CgoJCwkKCboIuwi6CGoIawhqCBoIGwgaCMoHywfKB3oHewd6ByoHKwcqB9oG2wbaBooGiwaKBjoGOwY6BuoF6wXqBZoFmwWaBUoFSwVKBfoE+wT6BKoEqwSqBFoEWwRaBAoECwQKBLoDuwO6A2oDawNqAxoDGwMaA8oCywLKAnoCewJ6AioCKwIqAtoB2wHaAYoBiwGKAToBOwE6AeoA6wDqAJoAmwCaAEoASwBKADsKCgk6CgkJCgkJCbkIugi5CGkIaghpCBkIGggZCMkHygfJB3kHegd5BykHKgcpB9kG2gbZBokGigaJBjkGOgY5BukF6gXpBZkFmgWZBUkFSgVJBfkE+gT5BKkEqgSpBFkEWgRZBAkECgQJBLkDugO5A2kDagNpAxkDGgMZA8kCygLJAnkCegJ5AikCKgIpAtkB2gHZAYkBigGJATkBOgE5AekA6gDpAJkAmgCZAEkASgBJADkKCQk4CggJCQkICbgIuQi4CGgIaQhoCBgIGQgYCMgHyQfIB3gHeQd4BygHKQcoB9gG2QbYBogGiQaIBjgGOQY4BugF6QXoBZgFmQWYBUgFSQVIBfgE+QT4BKgEqQSoBFgEWQRYBAgECQQIBLgDuQO4A2gDaQNoAxgDGQMYA8gCyQLIAngCeQJ4AigCKQIoAtgB2QHYAYgBiQGIATgBOQE4AegA6QDoAJgAmQCYAEgASQBIADcKCAk2CgcJCAkHCbcIuAi3CGcIaAhnCBcIGAgXCMcHyAfHB3cHeAd3BycHKAcnB9cG2AbXBocGiAaHBjcGOAY3BucF6AXnBZcFmAWXBUcFSAVHBfcE+AT3BKcEqASnBFcEWARXBAcECAQHBLcDuAO3A2cDaANnAxcDGAMXA8cCyALHAncCeAJ3AicCKAInAtcB2AHXAYcBiAGHATcBOAE3AecA6ADnAJcAmACXAEcASABHADUKBwk0CgYJBwkGCbYItwi2CGYIZwhmCBYIFwgWCMYHxwfGB3YHdwd2ByYHJwcmB9YG1wbWBoYGhwaGBjYGNwY2BuYF5wXmBZYFlwWWBUYFRwVGBfYE9wT2BKYEpwSmBFYEVwRWBAYEBwQGBLYDtwO2A2YDZwNmAxYDFwMWA8YCxwLGAnYCdwJ2AiYCJwImAtYB1wHWAYYBhwGGATYBNwE2AeYA5wDmAJYAlwCWAEYARwBGABQATAlLCQUJBgkFCbUItgi1CGUIZghlCBUIFggVCMUHxgfFB3UHdgd1ByUHJgclB9UG1gbVBoUGhgaFBjUGNgY1BuUF5gXlBZUFlgWVBUUFRgVFBfUE9gT1BKUEpgSlBFUEVgRVBAUEBgQFBLUDtgO1A2UDZgNlAxUDFgMVA8UCxgLFAnUCdgJ1AiUCJgIlAtUB1gHVAYUBhgGFATUBNgE1AeUA5gDlAJUAlgCVAEUARgBFABMASwlKCQQJBQkECbQItQi0CGQIZQhkCBQIFQgUCMQHxQfEB3QHdQd0ByQHJQckB9QG1QbUBoQGhQaEBjQGNQY0BuQF5QXkBZQFlQWUBUQFRQVEBfQE9QT0BKQEpQSkBFQEVQRUBAQEBQQEBLQDtQO0A2QDZQNkAxQDFQMUA8QCxQLEAnQCdQJ0AiQCJQIkAtQB1QHUAYQBhQGEATQBNQE0AeQA5QDkAJQAlQCUAEQARQBEABIASglJCQMJBAkDCbMItAizCGMIZAhjCBMIFAgTCMMHxAfDB3MHdAdzByMHJAcjB9MG1AbTBoMGhAaDBjMGNAYzBuMF5AXjBZMFlAWTBUMFRAVDBfME9ATzBKMEpASjBFMEVARTBAMEBAQDBLMDtAOzA2MDZANjAxMDFAMTA8MCxALDAnMCdAJzAiMCJAIjAtMB1AHTAYMBhAGDATMBNAEzAeMA5ADjAJMAlACTAEMARABDABEASQlICQIJAwkCCbIIswiyCGIIYwhiCBIIEwgSCMIHwwfCB3IHcwdyByIHIwciB9IG0wbSBoIGgwaCBjIGMwYyBuIF4wXiBZIFkwWSBUIFQwVCBfIE8wTyBKIEowSiBFIEUwRSBAIEAwQCBLIDswOyA2IDYwNiAxIDEwMSA8ICwwLCAnICcwJyAiICIwIiAtIB0wHSAYIBgwGCATIBMwEyAeIA4wDiAJIAkwCSAEIAQwBCABAASAlHCQEJAgkBCbEIsgixCGEIYghhCBEIEggRCMEHwgfBB3EHcgdxByEHIgchB9EG0gbRBoEGggaBBjEGMgYxBuEF4gXhBZEFkgWRBUEFQgVBBfEE8gTxBKEEogShBFEEUgRRBAEEAgQBBLEDsgOxA2EDYgNhAxEDEgMRA8ECwgLBAnECcgJxAiECIgIhAtEB0gHRAYEBggGBATEBMgExAeEA4gDhAJEAkgCRAEEAQgBBAA8ARwlGCQAJAQkACbAIsQiwCGAIYQhgCBAIEQgQCMAHwQfAB3AHcQdwByAHIQcgB9AG0QbQBoAGgQaABjAGMQYwBuAF4QXgBZAFkQWQBUAFQQVABfAE8QTwBKAEoQSgBFAEUQRQBAAEAQQABLADsQOwA2ADYQNgAxADEQMQA8ACwQLAAnACcQJwAiACIQIgAtAB0QHQAYABgQGAATABMQEwAeAA4QDgAJAAkQCQAEAAQQBAAA4ARglFCf8IAAn/CK8IsAivCF8IYAhfCA8IEAgPCL8HwAe/B28HcAdvBx8HIAcfB88G0AbPBn8GgAZ/Bi8GMAYvBt8F4AXfBY8FkAWPBT8FQAU/Be8E8ATvBJ8EoASfBE8EUARPBP8DAAT/A68DsAOvA18DYANfAw8DEAMPA78CwAK/Am8CcAJvAh8CIAIfAs8B0AHPAX8BgAF/AS8BMAEvAd8A4ADfAI8AkACPAD8AQAA/AA0ARQlECf4I/wj+CK4IrwiuCF4IXwheCA4IDwgOCL4Hvwe+B24HbwduBx4HHwceB84GzwbOBn4GfwZ+Bi4GLwYuBt4F3wXeBY4FjwWOBT4FPwU+Be4E7wTuBJ4EnwSeBE4ETwROBP4D/wP+A64DrwOuA14DXwNeAw4DDwMOA74CvwK+Am4CbwJuAh4CHwIeAs4BzwHOAX4BfwF+AS4BLwEuAd4A3wDeAI4AjwCOAD4APwA+AAwARAlDCf0I/gj9CK0IrgitCF0IXghdCA0IDggNCL0Hvge9B20HbgdtBx0HHgcdB80GzgbNBn0GfgZ9Bi0GLgYtBt0F3gXdBY0FjgWNBT0FPgU9Be0E7gTtBJ0EngSdBE0ETgRNBP0D/gP9A60DrgOtA10DXgNdAw0DDgMNA70CvgK9Am0CbgJtAh0CHgIdAs0BzgHNAX0BfgF9AS0BLgEtAd0A3gDdAI0AjgCNAD0APgA9AAsAQwkzCjIK/QgyCjEKrQgxCjAKXQgwCi8KDQgvCi4KvQcuCi0KbQctCiwKHQcsCisKzQYrCioKfQYqCikKLQYpCigK3QUoCicKjQUnCiYKPQUmCiUK7QQlCiQKnQQkCiMKTQQjCiIK/QMiCiEKrQMhCiAKXQMgCh8KDQMfCh4KvQIeCh0KbQIdChwKHQIcChsKzQEbChoKfQEaChkKLQEZChgK3QAYChcKjQAXChYKPQAWChUK/AgUCvsI/Aj7CKsIrAirCFsIXAhbCAsIDAgLCLsHvAe7B2sHbAdrBxsHHAcbB8sGzAbLBnsGfAZ7BisGLAYrBtsF3AXbBYsFjAWLBTsFPAU7BesE7ATrBJsEnASbBEsETARLBPsD/AP7A6sDrAOrA1sDXANbAwsDDAMLA7sCvAK7AmsCbAJrAhsCHAIbAssBzAHLAXsBfAF7ASsBLAErAdsA3ADbAIsAjACLADsAPAA7ABMK+wgSCvoI+wj6CKoIqwiqCFoIWwhaCAoICwgKCLoHuwe6B2oHawdqBxoHGwcaB8oGywbKBnoGewZ6BioGKwYqBtoF2wXaBYoFiwWKBToFOwU6BeoE6wTqBJoEmwSaBEoESwRKBPoD+wP6A6oDqwOqA1oDWwNaAwoDCwMKA7oCuwK6AmoCawJqAhoCGwIaAsoBywHKAXoBewF6ASoBKwEqAdoA2wDaAIoAiwCKADoAOwA6ABEK+ggQCvkI+gj5CKkIqgipCFkIWghZCAkICggJCLkHuge5B2kHagdpBxkHGgcZB8kGygbJBnkGegZ5BikGKgYpBtkF2gXZBYkFigWJBTkFOgU5BekE6gTpBJkEmgSZBEkESgRJBPkD+gP5A6kDqgOpA1kDWgNZAwkDCgMJA7kCugK5AmkCagJpAhkCGgIZAskBygHJAXkBegF5ASkBKgEpAdkA2gDZAIkAigCJADkAOgA5AA8K+QgOCvgI+Qj4CKgIqQioCFgIWQhYCAgICQgICLgHuQe4B2gHaQdoBxgHGQcYB8gGyQbIBngGeQZ4BigGKQYoBtgF2QXYBYgFiQWIBTgFOQU4BegE6QToBJgEmQSYBEgESQRIBPgD+QP4A6gDqQOoA1gDWQNYAwgDCQMIA7gCuQK4AmgCaQJoAhgCGQIYAsgByQHIAXgBeQF4ASgBKQEoAdgA2QDYAIgAiQCIADgAOQA4AA0K+AgMCvcI+Aj3CKcIqAinCFcIWAhXCAcICAgHCLcHuAe3B2cHaAdnBxcHGAcXB8cGyAbHBncGeAZ3BicGKAYnBtcF2AXXBYcFiAWHBTcFOAU3BecE6ATnBJcEmASXBEcESARHBPcD+AP3A6cDqAOnA1cDWANXAwcDCAMHA7cCuAK3AmcCaAJnAhcCGAIXAscByAHHAXcBeAF3AScBKAEnAdcA2ADXAIcAiACHADcAOAA3AAsK9wgKCvYI9wj2CKYIpwimCFYIVwhWCAYIBwgGCLYHtwe2B2YHZwdmBxYHFwcWB8YGxwbGBnYGdwZ2BiYGJwYmBtYF1wXWBYYFhwWGBTYFNwU2BeYE5wTmBJYElwSWBEYERwRGBPYD9wP2A6YDpwOmA1YDVwNWAwYDBwMGA7YCtwK2AmYCZwJmAhYCFwIWAsYBxwHGAXYBdwF2ASYBJwEmAdYA1wDWAIYAhwCGADYANwA2AAkK9ggICvUI9gj1CKUIpgilCFUIVghVCAUIBggFCLUHtge1B2UHZgdlBxUHFgcVB8UGxgbFBnUGdgZ1BiUGJgYlBtUF1gXVBYUFhgWFBTUFNgU1BeUE5gTlBJUElgSVBEUERgRFBPUD9gP1A6UDpgOlA1UDVgNVAwUDBgMFA7UCtgK1AmUCZgJlAhUCFgIVAsUBxgHFAXUBdgF1ASUBJgElAdUA1gDVAIUAhgCFADUANgA1AAcK9QgGCvQI9Qj0CKQIpQikCFQIVQhUCAQIBQgECLQHtQe0B2QHZQdkBxQHFQcUB8QGxQbEBnQGdQZ0BiQGJQYkBtQF1QXUBYQFhQWEBTQFNQU0BeQE5QTkBJQElQSUBEQERQREBPQD9QP0A6QDpQOkA1QDVQNUAwQDBQMEA7QCtQK0AmQCZQJkAhQCFQIUAsQBxQHEAXQBdQF0ASQBJQEkAdQA1QDUAIQAhQCEADQANQA0AAUK9AgECvMI9AjzCKMIpAijCFMIVAhTCAMIBAgDCLMHtAezB2MHZAdjBxMHFAcTB8MGxAbDBnMGdAZzBiMGJAYjBtMF1AXTBYMFhAWDBTMFNAUzBeME5ATjBJMElASTBEMERARDBPMD9APzA6MDpAOjA1MDVANTAwMDBAMDA7MCtAKzAmMCZAJjAhMCFAITAsMBxAHDAXMBdAFzASMBJAEjAdMA1ADTAIMAhACDADMANAAzAAMK8wgCCvII8wjyCKIIowiiCFIIUwhSCAIIAwgCCLIHsweyB2IHYwdiBxIHEwcSB8IGwwbCBnIGcwZyBiIGIwYiBtIF0wXSBYIFgwWCBTIFMwUyBeIE4wTiBJIEkwSSBEIEQwRCBPID8wPyA6IDowOiA1IDUwNSAwIDAwMCA7ICswKyAmICYwJiAhICEwISAsIBwwHCAXIBcwFyASIBIwEiAdIA0wDSAIIAgwCCADIAMwAyAAoAQglBCfEI8gjxCKEIogihCFEIUghRCAEIAggBCLEHsgexB2EHYgdhBxEHEgcRB8EGwgbBBnEGcgZxBiEGIgYhBtEF0gXRBYEFggWBBTEFMgUxBeEE4gThBJEEkgSRBEEEQgRBBPED8gPxA6EDogOhA1EDUgNRAwEDAgMBA7ECsgKxAmECYgJhAhECEgIRAsEBwgHBAXEBcgFxASEBIgEhAdEA0gDRAIEAggCBADEAMgAxAAkAQQlACfAI8QjwCKAIoQigCFAIUQhQCAAIAQgACLAHsQewB2AHYQdgBxAHEQcQB8AGwQbABnAGcQZwBiAGIQYgBtAF0QXQBYAFgQWABTAFMQUwBeAE4QTgBJAEkQSQBEAEQQRABPAD8QPwA6ADoQOgA1ADUQNQAwADAQMAA7ACsQKwAmACYQJgAhACEQIQAsABwQHAAXABcQFwASABIQEgAdAA0QDQAIAAgQCAADAAMQAwAAgAQAk/Ce8I8AjvCJ8IoAifCE8IUAhPCP8HAAj/B68HsAevB18HYAdfBw8HEAcPB78GwAa/Bm8GcAZvBh8GIAYfBs8F0AXPBX8FgAV/BS8FMAUvBd8E4ATfBI8EkASPBD8EQAQ/BO8D8APvA58DoAOfA08DUANPA/8CAAP/Aq8CsAKvAl8CYAJfAg8CEAIPAr8BwAG/AW8BcAFvAR8BIAEfAc8A0ADPAH8AgAB/AC8AMAAvAAcAPwk+Ce4I7wjuCJ4InwieCE4ITwhOCP4H/wf+B64HrweuB14HXwdeBw4HDwcOB74Gvwa+Bm4GbwZuBh4GHwYeBs4FzwXOBX4FfwV+BS4FLwUuBd4E3wTeBI4EjwSOBD4EPwQ+BO4D7wPuA54DnwOeA04DTwNOA/4C/wL+Aq4CrwKuAl4CXwJeAg4CDwIOAr4BvwG+AW4BbwFuAR4BHwEeAc4AzwDOAH4AfwB+AC4ALwAuAAYAPgk9Ce0I7gjtCJ0IngidCE0ITghNCP0H/gf9B60HrgetB10HXgddBw0HDgcNB70Gvga9Bm0GbgZtBh0GHgYdBs0FzgXNBX0FfgV9BS0FLgUtBd0E3gTdBI0EjgSNBD0EPgQ9BO0D7gPtA50DngOdA00DTgNNA/0C/gL9Aq0CrgKtAl0CXgJdAg0CDgINAr0BvgG9AW0BbgFtAR0BHgEdAc0AzgDNAH0AfgB9AC0ALgAtAAUAPQk8CewI7QjsCJwInQicCEwITQhMCPwH/Qf8B6wHrQesB1wHXQdcBwwHDQcMB7wGvQa8BmwGbQZsBhwGHQYcBswFzQXMBXwFfQV8BSwFLQUsBdwE3QTcBIwEjQSMBDwEPQQ8BOwD7QPsA5wDnQOcA0wDTQNMA/wC/QL8AqwCrQKsAlwCXQJcAgwCDQIMArwBvQG8AWwBbQFsARwBHQEcAcwAzQDMAHwAfQB8ACwALQAsAAQAPAk7CesI7AjrCJsInAibCEsITAhLCPsH/Af7B6sHrAerB1sHXAdbBwsHDAcLB7sGvAa7BmsGbAZrBhsGHAYbBssFzAXLBXsFfAV7BSsFLAUrBdsE3ATbBIsEjASLBDsEPAQ7BOsD7APrA5sDnAObA0sDTANLA/sC/AL7AqsCrAKrAlsCXAJbAgsCDAILArsBvAG7AWsBbAFrARsBHAEbAcsAzADLAHsAfAB7ACsALAArAAMAOwk6CeoI6wjqCJoImwiaCEoISwhKCPoH+wf6B6oHqweqB1oHWwdaBwoHCwcKB7oGuwa6BmoGawZqBhoGGwYaBsoFywXKBXoFewV6BSoFKwUqBdoE2wTaBIoEiwSKBDoEOwQ6BOoD6wPqA5oDmwOaA0oDSwNKA/oC+wL6AqoCqwKqAloCWwJaAgoCCwIKAroBuwG6AWoBawFqARoBGwEaAcoAywDKAHoAewB6ACoAKwAqAAIAOgk5CekI6gjpCJkImgiZCEkISghJCPkH+gf5B6kHqgepB1kHWgdZBwkHCgcJB7kGuga5BmkGagZpBhkGGgYZBskFygXJBXkFegV5BSkFKgUpBdkE2gTZBIkEigSJBDkEOgQ5BOkD6gPpA5kDmgOZA0kDSgNJA/kC+gL5AqkCqgKpAlkCWgJZAgkCCgIJArkBugG5AWkBagFpARkBGgEZAckAygDJAHkAegB5ACkAKgApAAEAOQk4CegI6QjoCJgImQiYCEgISQhICPgH+Qf4B6gHqQeoB1gHWQdYBwgHCQcIB7gGuQa4BmgGaQZoBhgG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",index:{byteOffset:0,count:15360},vertices:{byteOffset:30720,byteLength:91008,byteStride:32,attributes:[{name:"position",itemSize:3,byteOffset:0},{name:"normal",itemSize:3,byteOffset:12},{name:"uv",itemSize:2,byteOffset:24}]}};var Wm="https://dwwgwmfqqjotj.cloudfront.net/artifacts/20260925T154625166Z/assets/project-images/",IA=37,Zm=i=>`${Wm}memory-${String(i+1).padStart(2,"0")}.webp`,Ul=5,jm=3e4,Vm=3e5,Jm=3,ni={roughness:{min:.02,max:.075,speed:2.2},thickness:{min:.3,max:.6,speed:.4},chromaticAberration:{min:0,max:.03,speed:1},distortion:{min:0,max:0,speed:1},distortionScale:{min:.05,max:.4,speed:1},anisotropy:{min:0,max:.3,speed:1},iridescence:{min:0,max:0,speed:1},iridescenceIOR:{min:1,max:1,speed:1}},Ht={baseTiltAmplitude:1,baseTiltSpeed:1,floatingBobAmplitude:1,floatingBobSpeed:1,idleFrostAmount:1,contentMicroDriftSpeed:3,contentMicroDriftX:2.05,contentMicroDriftY:5,contentMicroDriftZ:3},Fl=["planes","sphere","cube","cubeStatic"],Km=3;function Ym(i){let e=2166136261;for(let t=0;t<i.length;t+=1)e^=i.charCodeAt(t),e=Math.imul(e,16777619);return e>>>0}function Nl(i,e){let t=Ym([i,e.trim()||"Untitled project"].join("::")),n=Math.abs(t)%IA,s=[];for(let r=0;r<Math.min(Km,IA);r+=1)s.push((n+r)%IA);return{seed:t,contentMode:Fl[t%Fl.length],images:s}}function Xm(i){return new Promise((e,t)=>{let n=new Image;n.crossOrigin="anonymous",n.onload=()=>{let s=new Rt(n);s.colorSpace=Dt,s.magFilter=dt,s.minFilter=dt,s.wrapS=jt,s.wrapT=jt,s.needsUpdate=!0,e(s)},n.onerror=()=>t(new Error(`cube image ${i+1} failed to load`)),n.src=Zm(i)})}var Ks={envIntensity:.5,envMapIntensity:1,iridescenceBoost:.1,roughnessBoost:-.05},eo={position:[7.1,8.25,7.1],fov:36,near:1,far:100},zl=[1,1.25],DA=!1;function qm(i,e,t,n=0){return(Math.sin(i*e+n)*.6+Math.sin(i*t+n*1.3)*.4)*.5+.5}function ii(i,e,t,n,s=0){if(i.speed===0)return i.min;let r=qm(e,t*i.speed,n*i.speed,s);return i.min+(i.max-i.min)*r}function $m(i){let e=atob(i),t=new Uint8Array(e.length);for(let n=0;n<e.length;n+=1)t[n]=e.charCodeAt(n);return t.buffer}var LA=null;function eg(){if(LA)return LA;let i=$m($a.buffer),e=new Vt,t=$a.index;e.setIndex(new Tt(new Uint16Array(i,t.byteOffset,t.count),1));let n=$a.vertices,s=new ms(new Float32Array(i,n.byteOffset,n.byteLength/4|0),n.byteStride/4);for(let r of n.attributes)e.setAttribute(r.name,new gs(s,r.itemSize,r.byteOffset/4,!1));return LA=e,e}function kl(){return typeof window<"u"&&typeof window.WebGL2RenderingContext<"u"}function tg(i,{accentColor:e,projectId:t="",name:n="",onReady:s,onLost:r}={}){if(!kl())return null;let a;try{a=new Za({alpha:!0,antialias:!0,premultipliedAlpha:!0,preserveDrawingBuffer:!0,powerPreference:"high-performance",stencil:!1})}catch{return null}Oe.enabled=!0,a.outputColorSpace=Dt,a.toneMapping=Ls,a.shadowMap.enabled=!1,a.setClearColor("#000000",0),a.setClearAlpha(0);let o=a.domElement;o.setAttribute("aria-hidden","true"),o.style.display="block",o.style.width="100%",o.style.height="100%",o.style.background="transparent",o.style.transform="translateZ(0)",o.style.opacity="0",o.style.transition=DA?"":"opacity 200ms",i.appendChild(o);let A=new fi;A.background=null,A.environmentIntensity=Ks.envIntensity;let c=new Ki(a),h=new Ja,d=c.fromScene(h,.04).texture;h.dispose(),A.environment=d;let l=new _t(eo.fov,1,eo.near,eo.far);l.position.set(...eo.position),l.lookAt(0,0,0);let f=new Is("#f5f0eb",.4);A.add(f);let v=new Le("#ffffff").lerp(new Le(e??"#d9ddb0"),.5),w=new Ka(4,!1);Object.assign(w,{anisotropy:0,attenuationDistance:4.8,chromaticAberration:.01,distortion:0,distortionScale:0,iridescence:0,iridescenceIOR:1,iridescenceThicknessRange:[0,400],thickness:.5,side:Qt,anisotropicBlur:0,transmission:0,_transmission:1}),w.attenuationColor.copy(v),w.color.copy(v);let m=!0,u=.5,_=1,T=.5,C=new Ct({vertexShader:"void main() { }",fragmentShader:"void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0); discard;  }"}),b={minFilter:dt,magFilter:dt,type:nn},M=new Ut(1,1,b),S=new Ut(1,1,b);w.buffer=S.texture;let g=new Lt,y=new Je(eg(),w);y.name="CubeShell",y.scale.setScalar(Ul),g.add(y);let B=new Lt;g.add(B),A.add(g);let E=Nl(t,n),F=null,j=[],J=Date.now(),N=0,W=0,H={x:0,y:0},K={x:0,y:0},$={x:0,y:0},oe=0,le=0;function me(){let se=i.offsetWidth,De=i.offsetHeight;if(se<=0||De<=0||se===oe&&De===le)return;oe=se,le=De;let ze=typeof window.devicePixelRatio=="number"?window.devicePixelRatio:2,Ne=Math.min(Math.max(zl[0],ze),zl[1]);a.setPixelRatio(Ne),a.setSize(se,De,!1),l.aspect=se/De,l.updateProjectionMatrix(),M.setSize(se*Ne,De*Ne),S.setSize(se*Ne,De*Ne)}let We=typeof ResizeObserver=="function"?new ResizeObserver(me):null;We?.observe(i),me();function st(){if(!w.visible||w._transmission===0)return;let se=a.toneMapping,De=A.background,ze=w.envMapIntensity;a.toneMapping=Yt,y.material=C,m&&(a.setRenderTarget(M),a.render(A,l),y.material=w,w.buffer=M.texture,w.thickness=u,w.side=gt,w.needsUpdate=!0,w.envMapIntensity=_),a.setRenderTarget(S),a.render(A,l),y.material=w,w.thickness=T,w.side=Qt,m&&(w.needsUpdate=!0),w.buffer=S.texture,w.envMapIntensity=ze,A.background=De,a.setRenderTarget(null),a.toneMapping=se}function Ze(se,De){let ze=Date.now(),Ne=ze-J>jm,ct=ze-J>Vm;N+=(1-N)*.02;let ft=Ne||ct?.8*Ht.idleFrostAmount:0;W+=(ft-W)*.005;let lt=Math.min(De,1/30),wt=8.2,at=.965**(lt*60);for(let te of["x","y"])K[te]+=-H[te]*wt*lt,K[te]*=at,H[te]=Gs.clamp(H[te]+K[te]*lt,-.72,.72),Math.abs(H[te])<1e-4&&(H[te]=0),Math.abs(K[te])<1e-4&&(K[te]=0);let At=.55,D=(Math.sin(se*.6*Ht.floatingBobSpeed)*.08+Math.sin(se*.23*Ht.floatingBobSpeed)*.04)*Ht.floatingBobAmplitude*At,St=Math.sin(se*.4*Ht.floatingBobSpeed+1)*.03*Ht.floatingBobAmplitude*At;y.scale.setScalar(Ul);let Ve=1+N*.5;w.roughness=Math.max(0,ii(ni.roughness,se,.16,.1)+W*.15+Ks.roughnessBoost),w.thickness=ii(ni.thickness,se,.44,.28,2),w.chromaticAberration=ii(ni.chromaticAberration,se,.6,.38,3)*Ve,w.distortion=ii(ni.distortion,se,.2,.13,4)*Ve,w.distortionScale=ii(ni.distortionScale,se,.09,.055,5),w.anisotropy=ii(ni.anisotropy,se,.07,.045,7),w.iridescence=ii(ni.iridescence,se,.065,.04,8)+Ks.iridescenceBoost,w.iridescenceIOR=ii(ni.iridescenceIOR,se,.04,.025,9),w.envMapIntensity=Ks.envMapIntensity,w.attenuationColor.copy(v),w.color.copy(v);let x=Math.sin(se*.15*Ht.baseTiltSpeed)*.015*Ht.baseTiltAmplitude,p=Math.cos(se*.12*Ht.baseTiltSpeed)*.01*Ht.baseTiltAmplitude;g.rotation.z+=(p-g.rotation.z)*.03;let Q=(g.rotation.y%(Math.PI/2)+Math.PI/2)%(Math.PI/2)-Math.PI/4,G=-Math.sin(2*Q),ne=.006,re=H.x-$.x,Z=H.y-$.y;$.x=H.x,$.y=H.y,g.rotation.y+=G*ne+Z,g.rotation.x+=re,g.rotation.x+=(x-g.rotation.x)*.045,g.position.x+=(St-g.position.x)*.06,g.position.y+=(.25+D-g.position.y)*.06,g.position.z+=(0-g.position.z)*.06;let V=Ht.contentMicroDriftSpeed;B.rotation.x=(Math.sin(se*.17*V+1.3)*.04+Math.sin(se*.31*V)*.02)*Ht.contentMicroDriftX,B.rotation.y=(Math.sin(se*.13*V+2.7)*.03+Math.cos(se*.23*V)*.02)*Ht.contentMicroDriftY,B.rotation.z=(Math.sin(se*.11*V+4.1)*.04+Math.cos(se*.19*V)*.02)*Ht.contentMicroDriftZ,B.position.z=0}let Y=performance.now(),ie=Y,ee=0,Ee=0,Ie=!1;function _e(){if(ee=requestAnimationFrame(_e),me(),!F||oe<=0||le<=0)return;let se=performance.now(),De=(se-ie)/1e3;ie=se;let ze=(se-Y)/1e3;A.environmentIntensity=Ks.envIntensity,st(),Ze(ze,De),F.update({time:ze,delta:De,camera:l}),B.visible=!1,a.render(A,l),B.visible=!0,Ee+=1,Ee===Jm&&(DA||(DA=!0),o.style.opacity="1",s?.())}Promise.all(E.images.map(Xm)).then(se=>{if(Ie){se.forEach(De=>De.dispose());return}j=se,F=Rl(E.contentMode,j,0),B.add(F.object)},se=>{Ie||(console.warn("[buzz-home] cube images failed to load",se),r?.())});let rt=se=>{se.preventDefault(),r?.()};return o.addEventListener("webglcontextlost",rt),ee=requestAnimationFrame(_e),{canvas:o,impulse(se,De){K.x=Gs.clamp(K.x+De*11.5,-5,5),K.y=Gs.clamp(K.y+se*11.5,-5,5)},dispose(){Ie||(Ie=!0,cancelAnimationFrame(ee),We?.disconnect(),F?.dispose(),j.forEach(se=>se.dispose()),o.removeEventListener("webglcontextlost",rt),w.dispose(),C.dispose(),M.dispose(),S.dispose(),d.dispose(),c.dispose(),a.dispose(),a.forceContextLoss(),o.remove())}}}return ql(ng);})();
/*! @react-three/drei 10.7.8 (MeshTransmissionMaterialImpl)
MIT License

Copyright (c) 2020 react-spring

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
/*! Ported from Berd (https://github.com/block/berd), Copyright 2026 Block, Inc.,
 * Apache-2.0: see LICENSES/Apache-2.0-berd.txt. Changed: ported from React to plain three.js. */
/*! Bundled license information:

three/build/three.core.js:
three/build/three.module.js:
  (**
   * @license
   * Copyright 2010-2026 Three.js Authors
   * SPDX-License-Identifier: MIT
   *)
*/
return cube;
}
// ---- END GENERATED: cube bundle ----
