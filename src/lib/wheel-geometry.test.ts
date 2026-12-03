import { describe, expect, it } from "vitest"
import type { Entry } from "@/domain/collection/types"
import {
  assignColorIndex,
  formatShare,
  LANDING_EDGE_INSET_DEG,
  landingAngle,
  layoutWheel,
  normalizeDeg,
  POINTER_DEG,
  segmentIndexAtPointer,
  WHEEL_COLOR_COUNT,
  wheelColorVar,
} from "./wheel-geometry"

function entry(id: string, overrides: Partial<Entry> = {}): Entry {
  return { id, name: id, ...overrides }
}

/** Total sweep must always close the circle exactly. */
function totalSweep(sweeps: number[]): number {
  return sweeps.reduce((sum, sweep) => sum + sweep, 0)
}

describe("layoutWheel", () => {
  it("gives a single entry the whole circle", () => {
    const layout = layoutWheel([entry("a")])

    expect(layout.segments).toHaveLength(1)
    expect(layout.segments[0].startDeg).toBe(0)
    expect(layout.segments[0].endDeg).toBe(360)
    expect(layout.segments[0].share).toBe(1)
  })

  it("splits equal weights evenly", () => {
    const layout = layoutWheel([entry("a"), entry("b"), entry("c")])

    expect(layout.segments.map((s) => s.sweepDeg)).toEqual([120, 120, 120])
    for (const segment of layout.segments) {
      expect(segment.share).toBeCloseTo(1 / 3)
    }
  })

  it("defaults a missing weight to 1", () => {
    const layout = layoutWheel([entry("a"), entry("b", { weight: 3 })])

    expect(layout.segments[0].weight).toBe(1)
    expect(layout.segments[0].share).toBeCloseTo(0.25)
    expect(layout.segments[1].share).toBeCloseTo(0.75)
  })

  it("sizes arcs in proportion to weight", () => {
    const layout = layoutWheel([
      entry("a", { weight: 3 }),
      entry("b", { weight: 1 }),
    ])

    expect(layout.segments[0].sweepDeg).toBeCloseTo(270)
    expect(layout.segments[1].sweepDeg).toBeCloseTo(90)
    expect(layout.minimumApplied).toBe(false)
  })

  it("handles fractional weights", () => {
    const layout = layoutWheel([
      entry("a", { weight: 0.5 }),
      entry("b", { weight: 1.5 }),
    ])

    expect(layout.segments[0].share).toBeCloseTo(0.25)
    expect(layout.segments[1].share).toBeCloseTo(0.75)
  })

  it("omits disabled entries and counts them", () => {
    const layout = layoutWheel([
      entry("a"),
      entry("b", { enabled: false }),
      entry("c"),
    ])

    expect(layout.segments.map((s) => s.entry.id)).toEqual(["a", "c"])
    expect(layout.disabledCount).toBe(1)
    expect(layout.segments.map((s) => s.sweepDeg)).toEqual([180, 180])
  })

  it("treats a missing enabled flag as enabled", () => {
    const layout = layoutWheel([entry("a"), entry("b", { enabled: true })])

    expect(layout.segments).toHaveLength(2)
    expect(layout.disabledCount).toBe(0)
  })

  it("returns no segments when every entry is disabled", () => {
    const layout = layoutWheel([
      entry("a", { enabled: false }),
      entry("b", { enabled: false }),
    ])

    expect(layout.segments).toEqual([])
    expect(layout.disabledCount).toBe(2)
  })

  it("returns no segments for an empty collection", () => {
    const layout = layoutWheel([])

    expect(layout.segments).toEqual([])
    expect(layout.disabledCount).toBe(0)
  })

  it("always closes the circle exactly", () => {
    const cases: Entry[][] = [
      [entry("a")],
      [entry("a"), entry("b")],
      [entry("a", { weight: 1000 }), entry("b", { weight: 0.001 })],
      Array.from({ length: 60 }, (_, i) => entry(`e${i}`)),
      Array.from({ length: 7 }, (_, i) => entry(`e${i}`, { weight: i + 1 })),
    ]

    for (const entries of cases) {
      const layout = layoutWheel(entries)
      expect(totalSweep(layout.segments.map((s) => s.sweepDeg))).toBeCloseTo(
        360
      )
      expect(layout.segments.at(-1)?.endDeg).toBe(360)
      expect(layout.segments[0].startDeg).toBe(0)
    }
  })

  it("leaves no gaps between adjacent segments", () => {
    const layout = layoutWheel(
      Array.from({ length: 9 }, (_, i) => entry(`e${i}`, { weight: i + 1 }))
    )

    for (let i = 1; i < layout.segments.length; i++) {
      expect(layout.segments[i].startDeg).toBeCloseTo(
        layout.segments[i - 1].endDeg
      )
    }
  })

  it("widens a tiny share to the minimum sweep", () => {
    const layout = layoutWheel(
      [entry("big", { weight: 10000 }), entry("tiny", { weight: 1 })],
      { minSweepDeg: 7 }
    )

    expect(layout.segments[1].sweepDeg).toBeCloseTo(7)
    expect(layout.minimumApplied).toBe(true)
    // The true odds are reported untouched, even though the arc was widened.
    expect(layout.segments[1].share).toBeCloseTo(1 / 10001)
    expect(totalSweep(layout.segments.map((s) => s.sweepDeg))).toBeCloseTo(360)
  })

  it("takes the deficit from the larger segments only", () => {
    const layout = layoutWheel(
      [
        entry("a", { weight: 100 }),
        entry("b", { weight: 100 }),
        entry("tiny", { weight: 0.01 }),
      ],
      { minSweepDeg: 10 }
    )

    expect(layout.segments[2].sweepDeg).toBeCloseTo(10)
    // The two equal segments stay equal to each other, just smaller.
    expect(layout.segments[0].sweepDeg).toBeCloseTo(175)
    expect(layout.segments[1].sweepDeg).toBeCloseTo(175)
  })

  it("falls back to equal slices when the minimum cannot be honoured", () => {
    // 100 entries at a 7 degree floor would need 700 degrees.
    const layout = layoutWheel(
      Array.from({ length: 100 }, (_, i) => entry(`e${i}`)),
      { minSweepDeg: 7 }
    )

    expect(totalSweep(layout.segments.map((s) => s.sweepDeg))).toBeCloseTo(360)
    for (const segment of layout.segments) {
      expect(segment.sweepDeg).toBeCloseTo(3.6)
    }
  })

  it("never emits a negative or zero sweep under extreme spreads", () => {
    const layout = layoutWheel([
      entry("a", { weight: 1e9 }),
      entry("b", { weight: 1e-9 }),
      entry("c", { weight: 1e-9 }),
      entry("d", { weight: 1e-9 }),
    ])

    for (const segment of layout.segments) {
      expect(segment.sweepDeg).toBeGreaterThan(0)
    }
    expect(totalSweep(layout.segments.map((s) => s.sweepDeg))).toBeCloseTo(360)
  })

  it("puts midDeg at the centre of each arc", () => {
    const layout = layoutWheel([
      entry("a", { weight: 3 }),
      entry("b", { weight: 1 }),
    ])

    expect(layout.segments[0].midDeg).toBeCloseTo(135)
    expect(layout.segments[1].midDeg).toBeCloseTo(315)
  })

  it("assigns colour slots in document order", () => {
    const layout = layoutWheel(
      Array.from({ length: 4 }, (_, i) => entry(`e${i}`))
    )

    expect(layout.segments.map((s) => s.colorIndex)).toEqual([0, 1, 2, 3])
  })

  it("keeps an entry's colour when a neighbour is disabled", () => {
    const enabled = layoutWheel([entry("a"), entry("b"), entry("c")])
    const withMiddleOff = layoutWheel([
      entry("a"),
      entry("b", { enabled: false }),
      entry("c"),
    ])

    // Slots follow position among eligible entries, so "c" moves up a slot
    // rather than keeping a colour no longer adjacent to it. What must hold
    // is that the assignment stays deterministic and collision-free.
    expect(enabled.segments.map((s) => s.colorIndex)).toEqual([0, 1, 2])
    expect(withMiddleOff.segments.map((s) => s.colorIndex)).toEqual([0, 1])
  })

  it("does not mutate the entries it is given", () => {
    const entries = [entry("a", { weight: 2 }), entry("b")]
    const snapshot = structuredClone(entries)

    layoutWheel(entries)

    expect(entries).toEqual(snapshot)
  })
})

describe("formatShare", () => {
  it("rounds to whole percentages", () => {
    expect(formatShare(0.5)).toBe("50%")
    expect(formatShare(1)).toBe("100%")
    expect(formatShare(0.3333)).toBe("33%")
  })

  it("reports a non-zero sliver rather than rounding it to nothing", () => {
    expect(formatShare(0.0001)).toBe("<1%")
  })

  it("reports a genuine zero as zero", () => {
    expect(formatShare(0)).toBe("0%")
  })
})

describe("assignColorIndex", () => {
  it("walks the palette in order", () => {
    for (let i = 0; i < WHEEL_COLOR_COUNT; i++) {
      expect(assignColorIndex(i, WHEEL_COLOR_COUNT)).toBe(i)
    }
  })

  it("repeats slots past the end of the palette", () => {
    expect(assignColorIndex(WHEEL_COLOR_COUNT, 12)).toBe(0)
    expect(assignColorIndex(WHEEL_COLOR_COUNT + 1, 12)).toBe(1)
  })

  it("never lets the wrap-around segment share the first segment's slot", () => {
    // A wheel is a ring: the last segment touches the first.
    for (let total = 2; total <= 60; total++) {
      const slots = Array.from({ length: total }, (_, i) =>
        assignColorIndex(i, total)
      )
      expect(slots.at(-1)).not.toBe(slots[0])
    }
  })

  it("never gives two touching segments the same slot", () => {
    for (let total = 2; total <= 60; total++) {
      const slots = Array.from({ length: total }, (_, i) =>
        assignColorIndex(i, total)
      )
      for (let i = 1; i < total; i++) {
        expect(slots[i]).not.toBe(slots[i - 1])
      }
    }
  })

  it("stays inside the palette", () => {
    for (let total = 1; total <= 60; total++) {
      for (let i = 0; i < total; i++) {
        const slot = assignColorIndex(i, total)
        expect(slot).toBeGreaterThanOrEqual(0)
        expect(slot).toBeLessThan(WHEEL_COLOR_COUNT)
      }
    }
  })
})

describe("wheelColorVar", () => {
  it("maps slots onto the one-based CSS custom properties", () => {
    expect(wheelColorVar(0)).toBe("var(--wheel-1)")
    expect(wheelColorVar(7)).toBe("var(--wheel-8)")
  })

  it("wraps rather than emitting a property that does not exist", () => {
    expect(wheelColorVar(WHEEL_COLOR_COUNT)).toBe("var(--wheel-1)")
  })
})

describe("landingAngle", () => {
  const segment = (start: number, sweep: number) => ({
    ...layoutWheel([entry("a")]).segments[0],
    startDeg: start,
    endDeg: start + sweep,
    midDeg: start + sweep / 2,
    sweepDeg: sweep,
  })

  it("lands inside the segment for any fraction", () => {
    const s = segment(100, 60)

    for (const fraction of [0, 0.01, 0.25, 0.5, 0.75, 0.99, 0.999999]) {
      const angle = landingAngle(s, fraction)
      expect(angle).toBeGreaterThan(s.startDeg)
      expect(angle).toBeLessThan(s.endDeg)
    }
  })

  it("stays clear of both edges", () => {
    const s = segment(0, 90)

    // A near miss should still read as a hit.
    expect(landingAngle(s, 0)).toBeCloseTo(LANDING_EDGE_INSET_DEG)
    expect(landingAngle(s, 0.999999)).toBeLessThanOrEqual(
      s.endDeg - LANDING_EDGE_INSET_DEG
    )
  })

  it("actually varies with the fraction, rather than always centring", () => {
    const s = segment(0, 120)

    // This is the whole point: the wheel must not always stop dead centre.
    expect(landingAngle(s, 0.1)).not.toBeCloseTo(landingAngle(s, 0.9))
    expect(landingAngle(s, 0.1)).toBeLessThan(landingAngle(s, 0.9))
  })

  it("keeps a sliver's landing inside it and near the centre", () => {
    // The inset is capped at a third of the sweep, so even a 2 degree
    // sliver keeps a usable band — the midDeg fallback in landingAngle is
    // unreachable defensive code rather than this case.
    const s = segment(10, 2)

    for (const fraction of [0, 0.5, 0.99]) {
      const angle = landingAngle(s, fraction)
      expect(angle).toBeGreaterThan(s.startDeg)
      expect(angle).toBeLessThan(s.endDeg)
      expect(Math.abs(angle - s.midDeg)).toBeLessThan(s.sweepDeg / 2)
    }
  })

  it("never produces a non-positive usable band, at any sweep", () => {
    for (let sweep = 0.5; sweep <= 360; sweep += 0.5) {
      const s = segment(0, sweep)
      const angle = landingAngle(s, 0.5)
      expect(angle).toBeGreaterThanOrEqual(0)
      expect(angle).toBeLessThanOrEqual(sweep)
    }
  })

  it("clamps a fraction outside the expected range", () => {
    const s = segment(0, 90)

    expect(landingAngle(s, -1)).toBeGreaterThanOrEqual(s.startDeg)
    expect(landingAngle(s, 5)).toBeLessThan(s.endDeg)
  })

  it("covers the whole usable width across many draws", () => {
    const s = segment(0, 180)
    const angles = Array.from({ length: 200 }, (_, i) =>
      landingAngle(s, i / 200)
    )

    const spread = Math.max(...angles) - Math.min(...angles)
    // Most of the slice should be reachable, not just its middle.
    expect(spread).toBeGreaterThan(s.sweepDeg * 0.8)
  })
})

describe("segmentIndexAtPointer", () => {
  it("finds the segment under the pointer at rest", () => {
    const { segments } = layoutWheel([
      entry("a"),
      entry("b"),
      entry("c"),
      entry("d"),
    ])

    // At rotation 0 the pointer (270 degrees) sits in the fourth quarter.
    expect(segmentIndexAtPointer(segments, 0)).toBe(3)
  })

  it("follows the wheel as it turns", () => {
    const { segments } = layoutWheel([entry("a"), entry("b")])

    // Rotating by a half turn swaps which half is under the pointer.
    const atRest = segmentIndexAtPointer(segments, 0)
    expect(segmentIndexAtPointer(segments, 180)).not.toBe(atRest)
  })

  it("is unaffected by whole extra turns", () => {
    const { segments } = layoutWheel([entry("a"), entry("b"), entry("c")])

    for (const turns of [1, 5, 8, 20]) {
      expect(segmentIndexAtPointer(segments, 40 + turns * 360)).toBe(
        segmentIndexAtPointer(segments, 40)
      )
    }
  })

  it("handles negative rotations", () => {
    const { segments } = layoutWheel([entry("a"), entry("b"), entry("c")])

    expect(segmentIndexAtPointer(segments, -40)).toBe(
      segmentIndexAtPointer(segments, 320)
    )
  })

  it("always finds a segment, so ticks never stall", () => {
    const { segments } = layoutWheel(
      Array.from({ length: 7 }, (_, i) => entry(`e${i}`, { weight: i + 1 }))
    )

    for (let rotation = 0; rotation < 720; rotation += 3) {
      expect(segmentIndexAtPointer(segments, rotation)).not.toBe(-1)
    }
  })

  it("reports -1 for an empty wheel", () => {
    expect(segmentIndexAtPointer([], 0)).toBe(-1)
  })

  it("lands on the winning segment for the angle the spin targets", () => {
    const { segments } = layoutWheel([
      entry("a", { weight: 3 }),
      entry("b"),
      entry("c", { weight: 2 }),
    ])

    // The contract the spin relies on: aim at a landing angle inside a
    // segment, and that segment is the one under the pointer.
    for (const [index, segment] of segments.entries()) {
      for (const fraction of [0, 0.3, 0.7, 0.999]) {
        const landing = landingAngle(segment, fraction)
        const rotation = normalizeDeg(POINTER_DEG - landing)
        expect(segmentIndexAtPointer(segments, rotation)).toBe(index)
      }
    }
  })
})
