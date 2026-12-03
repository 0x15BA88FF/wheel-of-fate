# Wheel Creation and Editing

How wheels are built and edited in the UI, and how the wheel's geometry is
derived (Phase 2). Nested collections, sources, export and history are out
of scope here.

## Files

```
src/lib/wheel-geometry.ts            proportional segment layout (pure)
src/lib/wheel-geometry.test.ts       21 unit tests for it
src/components/wheel-view.tsx        the SVG wheel and the spin
src/components/entries-panel.tsx     the entry editor
src/components/entry-dialog.tsx      name / description / weight
src/components/collection-dialog.tsx create or rename a collection
src/application/editor-flow.test.ts  the editor's sequence, through real services
```

## What became possible

Before this phase the only way to get a collection was importing JSON, and
the only edit was toggling an entry on or off. Now:

| Operation                      | Where                              |
| ------------------------------ | ---------------------------------- |
| Create an empty collection     | Library -> `+`                     |
| Rename / describe a collection | Library row menu, or the pencil    |
| Add an entry                   | Input at the foot of the editor    |
| Rename / describe an entry     | Click the row, or row menu -> Edit |
| Set an entry's weight          | Same dialog                        |
| Enable / disable an entry      | Row switch                         |
| Duplicate an entry             | Row menu                           |
| Reorder entries                | Row menu -> Move up / Move down    |
| Delete an entry                | Row menu                           |

Every one of these goes through `useAction`, so it reports failures and
bumps the shared revision; each then calls `navigation.revalidate()` so the
wheel and the list re-render from one republished snapshot.

Reordering uses Move up / Move down rather than drag-and-drop: it needs no
dependency, works identically with a keyboard and on touch, and
`reorderEntries` already takes a full permutation.

## Proportional segments

`layoutWheel(entries)` is the single source of geometry, used by the wheel
_and_ by the percentages in the editor — so the picture and the numbers
cannot disagree.

- **Arc size is each entry's share of total weight.** A weight-3 entry
  beside a weight-1 one occupies 270 degrees to the other's 90. Equal
  segments for unequal weights misrepresented the odds (decision 4).
- **Disabled entries are omitted entirely.** Their probability is zero, so
  giving them an arc would be a lie. They are reported as `disabledCount`
  and surfaced as "N disabled entries are not on the wheel", and the editor
  still lists them marked "off the wheel".
- **A minimum arc of 7 degrees** keeps a tiny share visible, with the
  deficit taken proportionally from the segments that have room. The floor
  is itself capped at an equal share, so 100 entries fall back to equal
  slices instead of demanding 700 degrees.
- Because of that floor the geometry is _approximate_ at extreme spreads,
  which is why `WheelSegment.share` carries the exact probability
  untouched and `minimumApplied` flags when any widening happened.

### Colour, not labels

**The wheel carries no text at all.** Each segment is identified by colour,
and the entries list is the legend: every row shows its segment's colour
swatch beside the entry name and the chance of landing on it. This replaced
labels drawn inside the arcs, which forced a clamp to 8-10 characters and
pushed labels for narrow slices outside the rim, where they stuck out and
constrained the drawing's geometry.

The palette is eight hues in `src/index.css` as `--wheel-1..8`, with a
separate set of steps for the dark surface rather than an automatic flip.
It was validated with the data-viz validator against this app's real
surfaces (`#ffffff` and `#0a0a0a`) and passes every check in both modes:
lightness band, chroma floor, CVD separation (worst adjacent ΔE 9.1 light /
8.4 dark against a ≥8 target) and normal-vision separation (worst adjacent
ΔE 19.6 / 19.3 against a ≥15 floor).

Three light-mode hues fall below 3:1 contrast on white, which obliges
"relief" — the entries list supplies it by naming every segment in text
beside its swatch, so identity is never colour alone.

Two wheel-specific details the generic chart case does not cover:

- **A wheel is a ring**, so the last segment touches the first. That pair is
  outside the usual adjacent pairlist, so it was validated separately;
  every candidate wrap pair clears the floors (worst: violet against blue
  at CVD ΔE 13.0, normal-vision 16.3).
- **A wheel cannot fold its surplus into "Other"** the way a chart series
  set can — every segment has to stay identifiable. Past eight entries the
  slots therefore repeat, with `assignColorIndex` nudging the one case
  where the ring would put the same slot on both sides of the seam.

A 2px gap in the surface colour separates adjacent fills, which is what
lets neighbouring hues read apart.

### Spin targeting

The wheel now rotates to a segment's `midDeg` taken from the layout, rather
than computing an angle from an entry's index on the assumption that every
segment is the same size. That assumption would have been wrong the moment
weights differed.

`transform-box` is `view-box`, not `fill-box`: `fill-box` derives the
rotation centre from the rotating group's bounding box, which is not
reliably the middle of the wheel.

**The wheel itself is the spin control** — there is no Spin button, and the
whole circle is one button, which also lets the wheel fill the working area.
The result is not printed under the wheel either: the winner appears in a
callout that animates in over the wheel (`.wheel-pop` in `index.css`,
skipped under `prefers-reduced-motion`) carrying the winning colour and
name, and is dismissed by clicking it or by spinning again. A screen-reader
`aria-live` region announces the same result.

After each spin the accumulated full turns are collapsed back into a single
revolution, so the transform value cannot grow without bound over a long
session. The transition class is gone in the same render, so that
normalisation does not animate.

## Weights in the UI

Weight lives in the entry dialog, validated there rather than relying on
`InvalidEntryWeightError` — the user gets the explanation beside the field
instead of a toast. The dialog states plainly that weight is a multiplier,
not a percentage, because that is the most likely misreading.

Each row shows only the resulting chance as a percentage — the raw weight is
not surfaced in the list, since the percentage is the thing a user actually
wants to know. `formatShare` reports a non-zero sliver as `<1%` rather than
rounding it away to `0%`.

An entry that holds a nested collection opens it when clicked, and its row
reads "N inside"; a plain entry opens its editor instead. Editing a nested
entry is still available from its row menu.

## Testing

- `wheel-geometry.test.ts` — 21 tests: proportionality, fractional weights,
  default weights, disabled omission, the minimum-sweep redistribution, the
  equal-slice fallback, extreme spreads (1e9 against 1e-9), exact circle
  closure, no gaps between arcs, label fitting, and non-mutation.
- `editor-flow.test.ts` — 4 tests driving the editor's exact sequence
  through the real services: build a wheel from nothing then spin it 40
  times confirming a disabled entry is never drawn, the move-up/move-down
  index arithmetic, clearing a description via the dialog's empty string,
  and duplicate/delete independence.

There are still no component tests; the shell and editor get them in
Phase 5.

## Not done yet

- Nested collections cannot be created or removed in the UI, and only the
  top-level collection can be renamed. That is Phase 3, along with what a
  spin landing on a sub-wheel should do (decision 2).
- Export, registered sources with manual refresh, and selection history are
  Phase 4.
- No undo. Deleting an entry is immediate and only confirmed for whole
  collections.
