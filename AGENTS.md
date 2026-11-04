# AGENTS.md

## Project

"wheel-of-fate" — a client-only spinning-wheel decision app for navigating
hierarchical collections (see `SPEC.md` for the full product/implementation
spec; it is the authoritative source for domain rules). No backend, no router,
no tests yet. Current code is a UI skeleton (resizable sidebar, theme toggle).

## Commands

Package manager is **Bun** (Node is not guaranteed to work; the Nix dev shell
provides Bun — run `direnv allow` or `nix develop` to enter it).

```sh
bun install        # deps (bun.lock)
bun run dev        # Vite dev server
bun run build      # tsc -b && vite build  (build also typechecks)
bun run typecheck  # tsc --noEmit
bun run check      # biome check .
bun run check:fix  # biome check --write .  (format + lint + organize imports)
```

There is no test runner configured yet. The SPEC plans Vitest/Playwright, but
don't assume they exist until added.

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
  props (see `button.tsx`, `app-sidebar.tsx`) instead of Radix-style
  `asChild`. When adding components, use the shadcn CLI (`components.json`
  style is `base-luma`) or mimic the existing Base UI wrappers; do not copy
  Radix examples from the web.
- Icons: lucide-react. Class merging via `cn` (tailwind-merge +
  clsx), `cva` for variants. `tw-animate-css` for animations.
- Dark mode is a `dark` class variant (`@custom-variant dark`), toggled by
  `ThemeProvider`.

## Product-spec invariants (easy to violate)

These come from `SPEC.md`; violating them is the most likely failure mode:

- **Entry identity is `id` (per collection), never the name.** IDs must be
  unique within their immediate collection; use compound
  (collectionId, entryId) identity for local overrides.
- Imported/remote collections are **structurally read-only**. Local
  customizations (enabled/weight) live in a separate override store and are
  never written into source documents; effective values are computed at
  read time and never persisted.
- Remote sources are refreshed **only manually**; a failed refresh must
  never replace the last valid cached document (commit atomically after
  fetch + validate + reconcile).
- Override reconciliation matches on entry ID: preserve overrides for
  surviving IDs, drop overrides for removed/changed IDs, never infer that a
  renamed-ID entry is the "same" entry.
- Selection (weighted, respects enabled, applied to _effective_ values) must
  be decided **before/independent of** wheel animation.
- Don't add a `metadata` field to the collection schema or a backend/CRUD
  proxy to bypass CORS.
