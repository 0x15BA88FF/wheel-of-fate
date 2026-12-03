import { describe, expect, it } from "vitest"
import type { Entry } from "@/domain/collection/types"
import { formatShare, layoutWheel } from "./wheel-geometry"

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

  it("marks narrow arcs as unable to hold a label inside", () => {
    const layout = layoutWheel(
      [entry("big", { weight: 50 }), entry("tiny", { weight: 1 })],
      { labelInsideMinDeg: 16 }
    )

    expect(layout.segments[0].labelFitsInside).toBe(true)
    expect(layout.segments[1].labelFitsInside).toBe(false)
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
