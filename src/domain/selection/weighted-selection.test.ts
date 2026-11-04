import { describe, expect, it } from "vitest"
import { CURRENT_COLLECTION_VERSION } from "@/domain/collection/constants"
import type { Collection } from "@/domain/collection/types"
import { createSequentialRandomSource } from "@/testing/collection-testing"
import { selectEligibleEntry } from "./weighted-selection"

function collection(entries: Collection["entries"]): Collection {
  return {
    version: CURRENT_COLLECTION_VERSION,
    id: "root",
    name: "Root",
    entries,
  }
}

/**
 * Deterministic uniform-ish pseudo-random source (mulberry32), fixed seed,
 * used only for statistical distribution assertions.
 */
function createSeededRandomSource(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

describe("selectEligibleEntry", () => {
  it("selects the only entry of a single-entry collection", () => {
    const collectionInput = collection([{ id: "only", name: "Only" }])

    const picked = selectEligibleEntry(
      collectionInput,
      createSequentialRandomSource([0])
    )

    expect(picked.entry?.id).toBe("only")
    expect(picked.weight).toBe(1)
    expect(picked.reason).toBeUndefined()
  })

  it("selects from a collection with multiple entries", () => {
    const collectionInput = collection([
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
    ])

    const picked = selectEligibleEntry(
      collectionInput,
      createSequentialRandomSource([0.5])
    )

    expect(collectionInput.entries.map((entry) => entry.id)).toContain(
      picked.entry?.id
    )
  })

  it("never selects an entry whose enabled state is explicitly false", () => {
    const collectionInput = collection([
      { id: "a", name: "A", enabled: false },
      { id: "b", name: "B" },
    ])

    // r = 0 would pick the first eligible entry; "a" must already be gone.
    for (const random of [0, 0.25, 0.5, 0.75, 0.999]) {
      const picked = selectEligibleEntry(
        collectionInput,
        createSequentialRandomSource([random])
      )
      expect(picked.entry?.id).toBe("b")
    }
  })

  it("treats a missing enabled flag as eligible", () => {
    const collectionInput = collection([{ id: "a", name: "A" }])

    const picked = selectEligibleEntry(
      collectionInput,
      createSequentialRandomSource([0])
    )

    expect(picked.entry?.id).toBe("a")
  })

  it("reports an empty selection for an empty collection", () => {
    const picked = selectEligibleEntry(
      collection([]),
      createSequentialRandomSource([0])
    )

    expect(picked.entry).toBeUndefined()
    expect(picked.reason).toBe("no-entries")
  })

  it("reports an empty selection when every entry is disabled", () => {
    const picked = selectEligibleEntry(
      collection([
        { id: "a", name: "A", enabled: false },
        { id: "b", name: "B", enabled: false },
      ]),
      createSequentialRandomSource([0])
    )

    expect(picked.entry).toBeUndefined()
    expect(picked.reason).toBe("no-enabled-entries")
  })

  it("defaults missing weights to 1 and gives them fourth-quarter odds", () => {
    const collectionInput = collection([
      { id: "heavy", name: "Heavy", weight: 3 },
      { id: "light", name: "Light" },
    ])

    // Pointer < 0.75 picks "heavy", ≥ 0.75 picks the default-weight entry.
    expect(
      selectEligibleEntry(collectionInput, createSequentialRandomSource([0.74]))
        .entry?.id
    ).toBe("heavy")
    expect(
      selectEligibleEntry(collectionInput, createSequentialRandomSource([0.75]))
        .entry?.id
    ).toBe("light")
  })

  it("supports fractional weights with exact boundaries", () => {
    const collectionInput = collection([
      { id: "a", name: "A", weight: 0.5 },
      { id: "b", name: "B", weight: 1.5 },
      { id: "c", name: "C" },
    ])

    // Total 3 → boundaries at 0.5/3 and 2/3 of the uniform range.
    expect(
      selectEligibleEntry(collectionInput, createSequentialRandomSource([0]))
        .entry?.id
    ).toBe("a")
    expect(
      selectEligibleEntry(
        collectionInput,
        createSequentialRandomSource([0.5 / 3])
      ).entry?.id
    ).toBe("b")
    expect(
      selectEligibleEntry(
        collectionInput,
        createSequentialRandomSource([2 / 3])
      ).entry?.id
    ).toBe("c")
  })

  it("maps uniform values onto weights exactly (deterministic draws)", () => {
    const collectionInput = collection([
      { id: "rare", name: "Rare", weight: 1 },
      { id: "common", name: "Common", weight: 3 },
    ])

    // Total 4: below 0.25 → rare, at 0.25 or above → common.
    expect(
      selectEligibleEntry(
        collectionInput,
        createSequentialRandomSource([0.2499])
      ).entry?.id
    ).toBe("rare")
    expect(
      selectEligibleEntry(collectionInput, createSequentialRandomSource([0.25]))
        .entry?.id
    ).toBe("common")
    expect(
      selectEligibleEntry(
        collectionInput,
        createSequentialRandomSource([0.999999])
      ).entry?.id
    ).toBe("common")
  })

  it("matches the P(E_i) = w_i / Σ w_j probabilities over many draws", () => {
    const collectionInput = collection([
      { id: "a", name: "A", weight: 0.2 },
      { id: "b", name: "B", weight: 1 },
      { id: "c", name: "C", weight: 4.8 },
    ])
    const random = createSeededRandomSource(0xc0ffee)
    const total = 60000
    const counts: Record<string, number> = { a: 0, b: 0, c: 0 }

    for (let index = 0; index < total; index += 1) {
      const picked = selectEligibleEntry(collectionInput, random)
      const pickedId = picked.entry?.id
      if (pickedId !== undefined) {
        counts[pickedId] = (counts[pickedId] ?? 0) + 1
      }
    }

    // Σ = 6 → expected shares: a 3.33%, b 16.67%, c 80%.
    const expectedShares: Record<string, number> = {
      a: 0.2 / 6,
      b: 1 / 6,
      c: 4.8 / 6,
    }
    for (const [id, share] of Object.entries(expectedShares)) {
      const observed = (counts[id] ?? 0) / total
      expect(
        Math.abs(observed - share),
        `entry ${id}: observed ${observed}, expected ${share}`
      ).toBeLessThanOrEqual(0.01)
    }
  })

  it("stays numerically stable for extreme weights", () => {
    const overflow = collection([
      { id: "big", name: "Big", weight: 1e308 },
      { id: "big2", name: "Big 2", weight: 1e308 },
      { id: "small", name: "Small", weight: 1e-300 },
    ])

    // Raw Σ would overflow to Infinity; exact normalization by the max
    // weight keeps the pointer finite and the draw well-defined.
    expect(
      selectEligibleEntry(overflow, createSequentialRandomSource([0])).entry?.id
    ).toBe("big")
    expect(
      selectEligibleEntry(overflow, createSequentialRandomSource([0.5])).entry
        ?.id
    ).toBe("big2")

    const underflow = collection([{ id: "tiny", name: "Tiny", weight: 5e-324 }])
    expect(
      selectEligibleEntry(underflow, createSequentialRandomSource([0.999]))
        .entry?.id
    ).toBe("tiny")
  })

  it("uses the injected random source and rejects NaN output", () => {
    const collectionInput = collection([{ id: "a", name: "A" }])
    const consumed: number[] = []
    const picked = selectEligibleEntry(collectionInput, () => {
      consumed.push(0.25)
      return 0.25
    })
    expect(picked.entry?.id).toBe("a")
    expect(consumed).toEqual([0.25])

    expect(() =>
      selectEligibleEntry(collectionInput, () => Number.NaN)
    ).toThrowError(/random source returned NaN/i)
  })

  it("does not modify the original collection", () => {
    const collectionInput = collection([
      { id: "a", name: "A", weight: 2, description: "first" },
      {
        id: "b",
        name: "B",
        enabled: false,
        collection: {
          version: CURRENT_COLLECTION_VERSION,
          id: "inner",
          name: "Inner",
          entries: [{ id: "deep", name: "Deep" }],
        },
      },
    ])
    const snapshot = structuredClone(collectionInput)
    Object.freeze(collectionInput)
    Object.freeze(collectionInput.entries)
    for (const entry of collectionInput.entries) {
      Object.freeze(entry)
    }

    selectEligibleEntry(collectionInput, createSequentialRandomSource([0]))

    expect(collectionInput).toEqual(snapshot)
  })
})
