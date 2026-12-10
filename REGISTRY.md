# Buzz Home widget registry (version 1)

Other plugins can add widget kinds to Buzz Home. Their kinds appear in Pin → Widgets and move, resize, remove and save like Home's own.

This is not a Buzz API. Buzz 1.0.14 has no plugin-to-plugin API, but all plugins in a window share one JS runtime (see `src/plugins/modules.ts` in the Buzz app), so the registry is an object on `globalThis`.

## Get the registry

Copy this into your plugin unchanged. It returns the registry, or creates it if your plugin loads before Home, so load order doesn't matter. It returns `null` when a different registry version is loaded.

```js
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
```

## Register a kind

Register inside `ctx.effect` so the kind goes away when your plugin is disabled or reloaded:

```js
export const inject = ["react"];

export function apply(ctx) {
  const React = ctx.react;
  const registry = homeWidgetRegistry();
  if (!registry) return;
  ctx.effect(() =>
    registry.register({
      type: "example.plugin:hello",
      title: "Hello",
      defaultSize: { w: 10, h: 5 },
      minSize: { w: 6, h: 3 },
      Component: ({ instance, onUpdateState, navigation }) => React.createElement("p", null, "Hello"),
    }),
  );
}
```

`register(kind)` returns `unregister()`. If two registrations share a type, the last one wins, and each `unregister` removes only its own.

## Kind fields

Same shape as Home's own kinds (`createKinds` in `plugin.js`), limited to these fields:

| Field | Required | Meaning |
|---|---|---|
| `type` | yes | `"<your plugin id>:<name>"`, e.g. `example.plugin:hello`. Saved with each widget, so keep it stable. |
| `title` | yes | Row label in Pin → Widgets and the frame's accessible name. |
| `defaultSize` | yes | `{ w, h }` in 24px grid cells, both whole numbers above 0. |
| `minSize` | no | `{ w, h }` in cells. The default is 4×4. |
| `single` | no | `true` allows one on Home at a time. |
| `Component` | yes | Renders the widget's content inside Home's frame. It gets `{ instance, onUpdateState, navigation }`. |

- `instance` is `{ id, type, x, y, w, h, state }`. `state` is your widget's own JSON-safe object, `{}` at first.
- `onUpdateState(state)` replaces `state` and returns `false` when storage refused the save.
- `navigation` is the Home page's visit.
- Render with `ctx.react`, Buzz's React.
- Home ignores other fields, including `pin`, `frameless` and `menu`. Registered kinds appear only under Widgets.

## What Home does when things go wrong

- **No plugin registers:** Home works as before.
- **A kind with a bad shape:** it's skipped with a console warning.
- **A `Component` throws:** only that widget shows "This widget stopped working." It can still be moved and removed. A new `Component` (your plugin reloaded) gets a fresh try.
- **Your plugin is disabled, missing or not loaded yet:** its saved widgets show "This widget is unavailable" in the same spot and size. Their layout and state are kept, and they come back when the kind is registered again.
- **Another registry version is on `globalThis`:** Home warns and shows no registered widgets. Saved ones show unavailable.
