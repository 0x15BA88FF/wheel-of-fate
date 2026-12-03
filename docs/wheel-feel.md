# Wheel Feel, Sound and Skip Past Winners

The reward loop around a spin, and the option to stop entries repeating.

## Files

```
src/lib/wheel-sound.ts        synthesised tick and fanfare
src/components/confetti.tsx   hand-drawn canvas burst
src/lib/preferences.ts        per-browser settings (localStorage)
src/hooks/use-preferences.ts  subscription to them
src/lib/wheel-geometry.ts     landingAngle, segmentIndexAtPointer
```

## The spin

- **Longer**: 5.6s over 8 turns, against 3.2s over 5.
- **It no longer always stops dead centre.** `landingAngle` picks a point
  anywhere inside the winning segment, inset 4 degrees from each edge, so a
  spin can creep past a boundary and settle as a near miss. The inset is
  capped at a third of the sweep so even a sliver keeps a usable band.
  This is **cosmetic only**: the winner is decided by `SelectionService`
  before any angle is computed, so the jitter comes from `Math.random` and
  can never touch the odds. A test asserts that aiming at any landing angle
  inside a segment leaves exactly that segment under the pointer.
- **Detent ticks** fire as the pointer crosses into each new segment, like a
  real wheel. They are driven from the wheel's _live_ on-screen angle — read
  back from the computed transform each frame — rather than a schedule
  computed up front, so they stay in step with the easing curve however the
  browser actually runs it. Ticks are rate-limited to 28ms so the fast early
  turns cannot smear into a buzz.
- **A fanfare and confetti** land with the winner.

## Sound

Synthesised with Web Audio: a tick and a four-note rising triad do not
justify binary assets or a dependency, and generated tones stay crisp at any
volume. The `AudioContext` is created lazily on first use, because browsers
refuse to start audio before a user gesture — and the first sound always
follows a click on the wheel.

There is a mute toggle beside the theme control, persisted. An environment
without `AudioContext` degrades to a silent player rather than failing.

## Confetti

A canvas burst drawn by hand — a hundred rectangles under gravity and drag
— rather than a dependency. It reads the wheel palette off the document so
it matches the active theme, and is skipped entirely under
`prefers-reduced-motion`. Environments without canvas (jsdom, some privacy
modes) throw rather than return null from `getContext`, so that call is
wrapped.

## Skip past winners

A per-collection option: entries that have already won are held back, so a
wheel works through its entries instead of repeating them.

**It never touches the collection document.** The held-back set is derived
from selection history at read time and applied to a throwaway copy of the
collection. Turning the option off restores everything instantly, and a
refresh from a remote source is unaffected. The entries panel distinguishes
"already won" from "off the wheel" precisely because the first is derived
and the second is the user's own switch — and a held-back entry's switch
stays on.

Clearing history therefore also resets the cycle, which is the natural way
to start again.

### The bug this exposed

The wheel used to reset whenever its entry set changed, which was the fix
for an earlier bug where `revalidate()` wiped the announced winner. But
skipping removes the winner from the wheel _the moment it wins_, so that
same reset erased the callout instantly — the feature fought the fix.

The wheel now resets only when it is a **different collection**. The
rotation needs no reset either, because `targetRotation` works from whatever
angle the wheel currently sits at. Entry edits leave the result standing,
which is what both the earlier fix and this feature actually wanted.

## Testing

- `preferences.test.ts` — 9 tests: defaults, per-collection scoping,
  persistence across reloads, subscriber notification and unsubscribe, fresh
  snapshots for `useSyncExternalStore`, corrupt and wrong-shaped stored
  values, and a `localStorage` that refuses to write.
- `wheel-geometry.test.ts` — 14 more tests covering `landingAngle` (inside
  the segment for any fraction, clear of both edges, genuinely varying,
  clamping out-of-range input, covering most of the slice across many
  draws) and `segmentIndexAtPointer` (at rest, while turning, unaffected by
  whole extra turns, negative rotations, never stalling, and the
  landing-to-pointer round trip).
- `entries-panel.test.tsx` — 5 more tests for the skip UI.

## Not done yet

- The held-back set is read from history on every change rather than
  cached; fine at these sizes, but it is a read per win.
- There is no "everything has been won" celebration, and no automatic reset
  when a wheel is exhausted — the wheel simply has nothing eligible, and
  clearing history starts it over.
- Confetti bursts from a fixed point near the wheel's centre rather than
  from the winning segment.
