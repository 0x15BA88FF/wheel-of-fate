# Wheel of Fate

A decision wheel that runs entirely in your browser. Build a wheel, spin it,
and let it choose. Collections can nest, so a wheel can contain wheels.

No backend, no accounts, no network calls except the ones you ask for.
Everything lives in IndexedDB on your own machine.

## What it does

- **Build wheels** — add, rename, re-weight, reorder, duplicate and delete
  entries. Weight is a multiplier, and the segments are sized to match, so
  the wheel tells the truth about the odds.
- **Wheels inside wheels** — turn any entry into a wheel of its own, to any
  depth. A spin that lands on one offers to descend rather than deciding
  for you.
- **Spin** — the whole wheel is the control. Segments are identified by
  colour, with the entries list as the legend, so nothing is crammed into
  an arc.
- **Skip past winners** — optionally hold back entries that already won, so
  a wheel works through its options instead of repeating them. Nothing is
  written to the collection; clearing history starts the cycle over.
- **Import and export** — collections are plain JSON. Import from a file or
  a URL; a URL is remembered as a source you can refresh on demand.
- **History** — every spin is recorded, filterable and clearable.
- Light and dark themes, a mute toggle, and full keyboard operation.

## Running it

The package manager is **Bun**. A Nix flake provides it, or install Bun
yourself.

```sh
direnv allow        # or: nix develop
bun install
bun run dev
```

Then open the printed URL. To try it with real data, import
`public/demo/dinner-roulette.json` — either pick the file from disk, or
paste `http://localhost:5173/demo/dinner-roulette.json` into the URL field,
which exercises the fetch path too.

```sh
bun run build       # typecheck, then produce dist/
bun run preview     # serve the production build
bun run test        # vitest
bun run check       # biome: format, lint, import order
bun run typecheck   # tsc over every project
```

## Deploying

The build is a static bundle in `dist/`, so any static host will serve it.
`vercel.json` configures Vercel: Bun for install, a cache policy that treats
hashed assets as immutable, and an SPA fallback that leaves `demo/` and
`assets/` alone.

## How it is put together

React 19, Vite, Tailwind v4, Dexie over IndexedDB, Zod for document
validation, and shadcn/ui on Base UI primitives.

The code is layered, and the layering is the point:

```
src/domain/          the model, validation, repository contracts — knows
                     nothing about storage or React
src/application/     services built only on those contracts
src/infrastructure/  the only code that touches IndexedDB or the network
src/components/      React, which talks to services and nothing else
```

Every mutation is load → clone → change → validate the whole document →
one transactional write, and reads hand out detached copies, so a rejected
change cannot leave anything half-written.

`docs/` carries one document per area, each explaining the decisions and the
things that went wrong — start with `docs/ui-shell.md`. `AGENTS.md` is the
contributor guide: toolchain quirks, product invariants, and the traps worth
knowing before touching the code.
