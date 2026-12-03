# AGENTS.md

## Project

"wheel-of-fate" — a client-only spinning-wheel decision app for navigating
hierarchical collections. No backend, no router; suitable for static hosting.

The domain and application layers are complete and tested. The UI is being
built out in phases (see "Roadmap" below).

### Where the spec lives

There is **no `SPEC.md`**. Earlier notes and the files in `docs/` refer to one
as "the authoritative source for domain rules", but it has never existed in
this repository — it is absent from the working tree and from every commit.
Do not cite it as authority.

The sources of record are:

- `docs/*.md` — one document per completed task, describing the architecture
  and guarantees of the layer it covers. These are accurate.
- `src/domain/collection/collection.schema.json` — the document format.
- The "Product invariants" and "Decisions" sections below.

## Commands

Package manager is **Bun** (Node is not guaranteed to work; the Nix dev shell
provides Bun — run `direnv allow` or `nix develop` to enter it).

```sh
bun install        # deps (bun.lock)
bun run dev        # Vite dev server
bun run build      # tsc -b && vite build  (build also typechecks)
bun run typecheck  # tsc --noEmit
bun run test       # vitest run
bun run test:watch # vitest
bun run check      # biome check .
bun run check:fix  # biome check --write .  (format + lint + organize imports)
```

Tests are Vitest. Service and repository suites run in the default node
environment over `fake-indexeddb`; component suites opt into a DOM with a
`// @vitest-environment jsdom` pragma at the top of the file and use
`@testing-library/react`. `bun run check`, `bun run typecheck`,
`bun run test` and `bun run build` should all be clean before finishing
work. There is no browser/E2E runner.

## Toolchain quirks

- **Formatting/lint is Biome, not Prettier/ESLint** (`biome.json`). 2-space
  indent, 80-char line width, double quotes, semicolons "asNeeded"
  (no semicolons), trailing commas es5. Imports are auto-organized by
  `biome check --write`. Run `bun run check` before finishing work.
- **TypeScript is very strict** (`tsconfig.app.json`): `strict`,
  `noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax` (use
  `import type` for type-only imports), `erasableSyntaxOnly` (no enums,
  no namespaces, no parameter properties — use union types / plain objects).
- Path alias `@/*` → `src/*` (configured in both tsconfigs and Vite).
- Note: existing code imports `cn` from the bare package `"cn"`, not `@/lib/utils`.

## Stack notes

- React 19 + Vite 8 + Tailwind CSS v4 (CSS-first config in `src/index.css`,
  no `tailwind.config.js`).
- **The shadcn setup is the Base UI variant, not Radix**: components in
  `src/components/ui/*` wrap `@base-ui/react` primitives and use `render={}`
  props (see `button.tsx`) instead of Radix-style `asChild`. When adding
  components, use the shadcn CLI (`components.json` style is `base-lyra`) or
  mimic the existing Base UI wrappers; do not copy Radix examples from the web.
- The style comes from the preset `buFywKm` — `base-lyra`, neutral, Inter.
  Re-apply with `bunx shadcn apply --preset buFywKm`, and inspect any preset
  with `bunx shadcn preset decode <code>` before applying it.
- **`base-lyra` is square by design.** Its own components all use
  `rounded-none`, and `--radius` is pinned to `0rem` so the whole
  `--radius-*` scale collapses to square. Do not add `rounded-*` classes in
  app code; there are currently none outside `src/components/ui/`.
- `@base-ui/react` ships a full `Drawer` (with `swipeDirection`, `snapPoints`,
  a drag `handle` and a `swipe-area`) alongside `Dialog`. Reach for these
  before adding any sheet/drawer dependency — none is needed.
- Icons: lucide-react. Class merging via `cn` (tailwind-merge +
  clsx), `cva` for variants. `tw-animate-css` for animations.
- Dark mode is a `dark` class variant (`@custom-variant dark`), toggled by
  `ThemeProvider`. An inline script in `index.html` applies the stored
  theme before the first paint to avoid a flash; it duplicates the
  provider's storage key (`"theme"`) and class names, so **change the two
  together**.

## UI conventions

The owner enforces these by hand, so write them this way first time:

- **No ellipsis characters.** "Rename", not "Rename…"; "Loading", not
  "Loading…"; plain placeholders.
- **No icons inside `DropdownMenuItem`s.** Text only.
- **Terse labels** ("Add inner", not "Turn into a wheel").
- Destructive actions use `variant="destructive"`.
- **No `rounded-*` classes in app code** — the style is square
  (decision 5).

## Base UI traps

- **A nested dialog gets no backdrop unless you ask for one.**
  `Dialog.Backdrop` is `enabled: forceRender || !nested`, and every dialog
  in this app opens from inside the library sheet — itself a dialog. Without
  `forceRender` they render with no scrim, nothing blocking the sheet
  behind, and no backdrop for an outside click to land on. Both
  `ui/dialog.tsx` and `ui/sheet.tsx` pass it; `ui/dialog.test.tsx` locks
  it down.
- Base UI's `onCheckedChange` passes `(checked, eventDetails)`. Wrap it
  rather than forwarding a handler straight through, or the second argument
  leaks into your own component's API.
- Base UI renders `Switch` as a `<span role="switch">`, so it carries
  `aria-disabled`/`aria-checked` rather than the HTML attributes, and a
  `<label>` cannot be bound to it — use `aria-labelledby`.

## Product invariants (easy to violate)

- **Entry identity is `id` (per collection), never the name.** IDs must be
  unique within their immediate collection.
- Entry IDs are unique only _within their immediate parent_, so entries at
  depth are addressed by a container chain (`CollectionRef` / `EntryRef`),
  never by ID alone.
- Every mutation runs load → `structuredClone` → mutate → validate whole
  draft → one transactional write. Reads hand out detached clones.
- `enabled` / `weight` defaults (`true` / `1`) are applied **at read time**;
  stored documents only carry these keys when explicitly set.
- Remote sources are refreshed **only manually**; a failed refresh must
  never replace the last valid cached document. `SourceService.refresh`
  upholds this by delegating to `CollectionImportService` with the
  `replace` policy rather than writing documents itself.
- Selection (weighted, respects enabled) must be decided **before and
  independent of** wheel animation.
- Don't add a `metadata` field to the collection schema, or a backend/CRUD
  proxy to bypass CORS.

### Retired invariant

An earlier version of this file required that imported collections be
structurally read-only, with local `enabled`/`weight` customizations held in a
**separate override store** and never written into source documents. **That
requirement is withdrawn** (see Decision 3). `EntryService.setEntryEnabled` and
`setEntryWeight` writing directly into the stored document is now correct and
intended. The "source-defined" wording on `enabled`/`weight` in
`collection.schema.json` is a leftover from that design.

## Decisions

Settled with the project owner on 2026-12-03:

1. **Navigation** — a sheet/drawer on _all_ viewport sizes, one component tree:
   a bottom drawer with snap points on mobile, a right-hand sheet on desktop.
   There is no persistent desktop sidebar; `use-sidebar-resize` is removed.
   The working area holds only the wheel and its editor.
2. **Sub-wheels** — a spin landing on an entry that holds a nested collection
   announces the winner and _offers_ to descend. It never auto-descends and
   never auto-re-spins.
3. **Overrides** — no override store. An import is a local copy the user edits
   freely. Refreshing a collection from a URL must warn that local edits will
   be discarded.
4. **Segments** — wheel arc size is proportional to each entry's share of total
   weight, so the wheel tells the truth about the odds. Needs a minimum
   readable arc, with labels moved outside the arc when they cannot fit.
5. **Square, not rounded** — no rounded corners anywhere. Adopted by switching
   from `base-luma` to the `base-lyra` preset rather than by overriding a
   rounded style, so the components and the app agree instead of fighting.

## Demo fixture

`public/demo/dinner-roulette.json` is a valid collection document for manual
testing. It deliberately covers weights (0.2 up to 3), a disabled entry, three
nested sub-wheels, and a share small enough to trigger the wheel's
minimum-arc floor and an outside label.

Being under `public/` it is served in dev and copied into `dist`, so it can
be loaded either by picking the file from disk or by pasting
`http://localhost:5173/demo/dinner-roulette.json` into the URL field — which
exercises the fetch path too. Delete the folder to stop shipping it.

## After `shadcn apply` or `shadcn add`

Applying a preset overwrites every file in `src/components/ui/`. Two local
patches have to be re-applied afterwards, and `bun run check` catches both:

- `ui/sonner.tsx` ships reading the theme from `next-themes`. This app has
  its own `ThemeProvider`, so point it back at `@/components/theme-provider`
  and `bun remove next-themes`.
- `ui/label.tsx` needs its `biome-ignore lint/a11y/noLabelWithoutControl`
  comment back.

The registry also ships an unused `import * as React` in some files, which
trips `noUnusedImports`; `bun run check:fix` removes it.

## Test gotchas

### testing-library cleanup

Vitest is not configured with `globals`, so `@testing-library/react` does
**not** register its own cleanup. A component test file needs an explicit
`afterEach(cleanup)`, or renders accumulate and every query fails with
"found multiple elements".

Two more, both already commented where they bite: `userEvent`'s internal
delays deadlock against `vi.useFakeTimers()` (use `fireEvent` inside
`act` instead), and jsdom has no `matchMedia`, which the wheel reads for
reduced motion — stub it.

### Dexie and fake-indexeddb

Dexie snapshots `globalThis.indexedDB` when its module is first evaluated,
so `fake-indexeddb` has to be installed **before any import path reaches
Dexie**. Importing `@/testing/collection-testing` installs it, but module
evaluation follows import order — if a test file's imports reach Dexie by
some other path first, every case fails with `MissingAPIError: IndexedDB
API missing`. The fix is a leading bare `import "fake-indexeddb/auto"`.

## Roadmap

Work proceeds one phase at a time, and **stops for the owner's review at every
phase boundary**. Do not chain phases.

- **0** Reconcile docs, baseline commit. _(done)_
- **1** Responsive shell: sheet/drawer layout, toast layer, a mutation seam so
  service failures become visible. _(done — `docs/ui-shell.md`)_
- **2** Create and edit wheels — the visual editor. _(done —
  `docs/wheel-editor.md`)_
- **3** Nested collections — surface `NestedCollectionService` in the UI.
  _(done — `docs/nested-collections.md`)_
- **4** Sources, export and selection history. _(done —
  `docs/sources-export-history.md`)_
- **5** Polish and ship. _(done — `docs/polish-and-ship.md`)_

All five phases are complete. Further work is new scope, not a continuation.

Since then, by request: a square restyle (decision 5), colour-coded
segments, and the reward loop plus "skip past winners" in
`docs/wheel-feel.md`.

### Built but not yet surfaced in the UI

Fully implemented and tested, with no controls anywhere — wire these up rather
Only `CollectionService.getCollectionWithDefaults` is still unused — it is
redundant with `layoutWheel`, which applies the same read-time defaults.
`EntryService` and the rest of `CollectionService` were wired in Phase 2,
`NestedCollectionService` in Phase 3, and `CollectionExportService` plus
`SelectionHistoryService` in Phase 4.
