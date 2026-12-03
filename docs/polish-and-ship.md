# Polish and Ship

The final pass (Phase 5): accessibility, static-hosting details, bundle
splitting, and the project's first component tests.

## Files

```
index.html                              pre-paint theme, meta, favicon link
public/favicon.svg                      the wheel mark
vite.config.ts                          vendor chunk splitting
src/index.css                           the reduced-motion policy
src/components/wheel-view.test.tsx      12 component tests
src/components/entries-panel.test.tsx   11 component tests
```

## Two real bugs found while auditing

**The wheel could be left permanently disabled.** A spin settled only on
`transitionend`. That event is not guaranteed to arrive — a backgrounded tab
or an interrupted transition can swallow it — and when it did not, `spinning`
stayed `true` and the wheel stopped responding for the rest of the session.
There is now one idempotent `settle()` reached by either the transition
event or a fallback timer, and a test that drives the timer path explicitly.

**The primary control had no visible focus.** The wheel button carried
`outline-none` with nothing replacing it, so a keyboard user could not see
where they were. It now has a focus-visible ring.

## Accessibility

- One reduced-motion policy in `index.css` covers the sheet, drawer, dialog
  and toast animations, which do not honour the preference on their own.
  `!important` is load-bearing: it has to beat Tailwind's duration
  utilities and the inline transition duration the wheel sets.
  It is safe for the wheel because the spin branches on the same preference
  in JS and never starts a CSS transition in that mode, so the rule cannot
  strand it waiting for an event that will never fire.
- The wheel announces its result through an `aria-live="polite"` region, so
  the outcome does not depend on seeing the callout.
- The history filter is a `div` with `aria-labelledby`, not a `<label>`:
  Base UI renders its switch as a `<span role="switch">`, which a label
  cannot be bound to.
- Every control is a real button, so the keyboard path needs nothing
  special; the skip link jumps past the top bar to the working area.

## Empty and error states

A storage failure used to render as "no sources yet" / "no spins yet" —
telling the user the opposite of what happened. Both panels now separate
"empty" from "failed to load" and say that collections are unaffected.

## Static hosting

- **No theme flash.** `ThemeProvider` only applies the theme once React has
  mounted, so dark-mode users saw a white flash on every load. An inline
  script in `index.html` now applies it before the first paint. It
  deliberately duplicates the provider's storage key and class names —
  **keep the two in step.**
- `theme-color` for both schemes, `color-scheme`, and a description.
- The favicon was still Vite's default logo; it is now a wheel drawn from
  the first four palette slots.

## Bundle

One ~760 kB chunk became five, split by how often each changes:

| Chunk | Size   | Gzipped |
| ----- | ------ | ------- |
| ui    | 226 kB | 76 kB   |
| react | 213 kB | 68 kB   |
| app   | 124 kB | 39 kB   |
| dexie | 95 kB  | 31 kB   |
| zod   | 83 kB  | 24 kB   |

The total is unchanged — the point is caching: a deploy now invalidates only
the ~39 kB app chunk instead of the whole bundle. Zod stays eagerly loaded
because document validation sits on the path of every repository read and
write, so there is nothing to defer.

## Component tests

The first DOM-level tests, via `jsdom` and `@testing-library/react`, enabled
per file with a `// @vitest-environment jsdom` pragma so the existing
node-environment suites are untouched.

`ServicesProvider` gained an optional `services` prop so a component can be
rendered without opening a real IndexedDB database. It is the only
production change made for testability.

Covered:

- **the wheel** — segment count, that it carries no text, that it cannot
  spin with nothing eligible, click-to-spin, the weighted draw, that a
  disabled entry is never picked, the "Spin inside" offer appearing only for
  a nesting winner and never firing on its own, dismissal, the live-region
  announcement, and the settle-fallback regression above
- **the entries panel** — the chance shown and the weight not shown, that a
  plain entry opens its editor while a nesting entry descends, the "N
  inside" count, adding an entry, keeping the typed name when adding fails,
  refusing whitespace-only names, and everything disabling mid-mutation

Two gotchas worth knowing, both now commented in the tests:

- Vitest is not configured with `globals`, so testing-library does not
  register its own cleanup. Without an explicit `afterEach(cleanup)`,
  renders accumulate and every query finds duplicates.
- `userEvent`'s internal delays deadlock against fake timers, so the
  fallback-timer test uses `fireEvent` inside `act`.

Stubbing `matchMedia` to report reduced motion also keeps the suite fast:
jsdom never runs a CSS transition, so the animated path would otherwise
wait out the real fallback timer on every spin — 23 seconds across the file,
against 206 ms now.

## Still open

- `CollectionService.getCollectionWithDefaults` remains unused. It is
  redundant with `layoutWheel`, which applies the same read-time defaults,
  but it is tested and harmless so it was left in place rather than removed.
- No service worker, so "works offline" is true only for an already-loaded
  tab, not a cold start.
- No end-to-end tests; the component tests stop at the DOM.
- Export is per collection, history has no retention limit, and a source
  cannot be re-pointed without being forgotten first.
