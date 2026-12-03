# Responsive UI Shell

How the interface is laid out and how the UI talks to the application
services (Phase 1). The wheel editor, nested-collection management, sources
and history are out of scope here.

## Files

```
src/components/app-shell.tsx             the frame: top bar, working area, library
src/components/responsive-panel.tsx      one panel, two containers (drawer / sheet)
src/components/library-panel.tsx         collections, sources and appearance
src/components/collection-breadcrumb.tsx navigation chrome for the open collection
src/hooks/use-action.ts                  the mutation seam (errors -> toast)
src/hooks/use-media-query.ts             breakpoint matching
src/lib/revision.ts                      the shared "data changed" signal
src/lib/error-message.ts                 domain error -> user-facing message
```

## Layout

There is **no persistent sidebar at any width**. The working area holds only
the wheel and its editor; everything else lives behind one button.

| Region       | Mobile (< 64rem)                 | Desktop (>= 64rem)         |
| ------------ | -------------------------------- | -------------------------- |
| Top bar      | breadcrumb + Library icon button | the same                   |
| Wheel        | full width, fills the viewport   | left column, `1fr`         |
| Entry editor | drawer, opened from one button   | fixed `20rem` right column |
| Library      | bottom drawer, swipe to dismiss  | right-hand sheet           |

`ResponsivePanel` is the single component behind the last two rows: it picks
a `Drawer` or a `Sheet` from `useIsDesktop()` and renders the same children
into either. Both primitives come from `@base-ui/react`, which already backs
every `ui/*` component here, so the responsive behaviour added no dependency.

The previous layout — a 50px icon rail plus a pointer-drag resizable panel
with a 300px minimum and no breakpoints — left roughly 75px for the wheel on
a 375px viewport. `app-sidebar.tsx` and `use-sidebar-resize.ts` are deleted;
the drag-to-resize interaction is gone rather than ported, because the drawer
gives touch users a gesture that does not fight the browser's own.

## The mutation seam

Every UI call into an application service goes through `useAction`:

```ts
const { run, pending } = useAction()

const result = await run(() => navigation.openRoot(id), { readOnly: true })
if (result.ok) {
  // ...
}
```

`run` never rejects. On failure it shows a toast built by `errorMessage` and
returns `{ ok: false }`; on success it returns `{ ok: true, value }` and bumps
the shared revision. The result is tagged rather than `T | undefined` because
most services return `void`, where `undefined` could not distinguish success
from failure.

Before this existed, every call site was a bare `void promise`: a
`StorageError` became an unhandled rejection and a dead-looking click.

`errorMessage` deliberately does not forward domain error messages verbatim —
those are written for developers, quoting raw IDs and naming API calls.
Unrecognized errors collapse to a generic message instead of leaking
internals.

## The shared revision

`createRevision()` is a monotonic counter with `bump` / `subscribe` /
`getVersion`. It carries no data, only "something changed", so it cannot
drift from the repository the way a cached copy could.

`useAction` bumps it after every successful mutation, and `useCollections`
reloads from it via `useSyncExternalStore`. This replaced a manual
`refresh()` that callers had to remember: entry edits made from the
collection view never called it, so the entry counts in the library went
stale.

Navigation keeps its own `subscribe`/`getState` contract — it already
published immutable snapshots on every commit — so there are now two
subscriptions but only one place that signals a change.

## Fixed in this phase

- **Entry toggles no longer reset the wheel.** `navigation.revalidate()`
  publishes a fresh state object on every commit, and the wheel's reset
  effect keyed on `[collection]` object identity, so every toggle snapped
  rotation to 0 and erased the announced winner. It now keys on a geometry
  signature (collection ID plus the ordered entry IDs), which changes when
  segments actually change and not when a flag flips.
- **Reduced motion aims the pointer.** The `prefers-reduced-motion` path set
  the outcome and returned without touching `rotation`, so the text named one
  entry while the pointer sat over another. It now jumps straight to the
  winning angle via `restingRotation`.
- **Failures are visible**, per the seam above.
- **Collection entry counts stay current**, per the revision above.

## Toolchain fixes

Both pre-existing, found while verifying this phase:

- `bun run typecheck` ran `tsc --noEmit` against `tsconfig.json`, which has
  `"files": []` and only project references — so it typechecked **nothing**.
  It is now `tsc -b --force`.
- Consequently `bun run build` had never passed. Five genuine strict-mode
  errors were fixed: `document-version.ts` relied on module-level narrowing
  of a `const` being carried into function bodies (now a `requireVersion`
  helper returning a non-optional type), and three test sites walked
  `Entry.collection` chains without accounting for the property being
  optional (now the `nestedCollection` test helper).

## Overlay layering

Dialogs opened from the library (create, import, rename, delete) are React
descendants of the library sheet, and both sat on `z-50`. The sheet
therefore covered the dialog's backdrop, which swallowed outside clicks and
left the dialog looking like it had no scrim at all. Dialogs now sit on
`z-[60]` with a `bg-black/50` scrim, above the sheet and drawer, so
click-outside dismissal and input blocking work as intended.

## Panel sizing

The desktop sheet sizes to the viewport. The mobile drawer takes a
**constant `68svh`** rather than its content's height, via
`--drawer-content-height`, so short and long panels open to the same place
and the overflow scrolls inside. The remaining space above it is backdrop:
tap it, or drag the handle down, to dismiss.

## Visual style

The style is the shadcn preset `buFywKm`: `base-lyra`, neutral, Inter.

It is **square throughout** — `base-lyra`'s own components use
`rounded-none`, and `--radius` is pinned to `0rem` so every
`rounded-sm`..`rounded-4xl` collapses to a square corner. There are no
`rounded-*` classes in app code at all, only in `src/components/ui/`.

This replaced an inconsistent state: `--radius` was already `0rem` under the
previous `base-luma` style, whose components all ask for generous radii, so
every `rounded-*` silently resolved to square while the handful of
`rounded-full` elements stayed round. Switching the preset made the
components and the intent agree rather than fighting.

Panel chrome follows `base-lyra`'s own spacing, with local overrides only
where the drawer needs them — its swipe handle already supplies ~12px above
the header, so the drawer header adds no top padding of its own.

## Not done yet

- The wheel still draws equal-sized segments; proportional geometry is
  Phase 2 (decision 4 in `AGENTS.md`).
- The "Sources" tab is a placeholder; registered sources and manual refresh
  are Phase 4.
- The production bundle is ~740 kB (234 kB gzipped) in one chunk. Code
  splitting is a Phase 5 concern.
- No component tests. The shell and editor get them in Phase 5; the 177
  existing tests cover the layers below.
