import { describe, expect, it, vi } from "vitest"
import { SelectionService } from "@/application/selection/selection-service"
import { CURRENT_COLLECTION_VERSION } from "@/domain/collection/constants"
import type { Collection } from "@/domain/collection/types"
import { InvalidEntryWeightError } from "@/domain/selection/errors"
import type { SelectionHistoryRecorder } from "@/domain/selection/repository"
import type { SelectionResult } from "@/domain/selection/types"
import {
  createSequentialRandomSource,
  createTestIdGenerator,
  testRepository,
} from "@/testing/collection-testing"

function collection(entries: Collection["entries"]): Collection {
  return {
    version: CURRENT_COLLECTION_VERSION,
    id: "root",
    name: "Root",
    entries,
  }
}

function scriptedService(values: number[], history?: SelectionHistoryRecorder) {
  return new SelectionService({
    random: createSequentialRandomSource(values),
    generateId: createTestIdGenerator("sel"),
    now: () => 1_700_000_000_000,
    ...(history === undefined ? {} : { history }),
  })
}

describe("SelectionService", () => {
  it("selects one entry and returns the structured result", async () => {
    const service = scriptedService([0])

    const outcome = await service.select(
      collection([{ id: "only", name: "Only" }])
    )

    if (outcome.kind !== "selected") {
      expect.unreachable(`expected a selection, got ${outcome.kind}`)
    }
    const result = outcome.result
    expect(result.id).toBe("sel-1")
    expect(result.collectionId).toBe("root")
    expect(result.entryId).toBe("only")
    expect(result.entry).toEqual({ id: "only", name: "Only" })
    expect(result.timestamp).toBe(1_700_000_000_000)
  })

  it("selects only within enabled entries of a multi-entry collection", async () => {
    const service = scriptedService([0.99])

    const outcome = await service.select(
      collection([
        { id: "first", name: "First", enabled: false },
        { id: "second", name: "Second" },
      ])
    )

    expect(outcome.kind).toBe("selected")
    if (outcome.kind === "selected") {
      expect(outcome.result.entryId).toBe("second")
    }
  })

  it("reuses the injected id generator and clock across selections", async () => {
    const service = scriptedService([0, 0])

    const first = await service.select(
      collection([
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ])
    )
    const second = await service.select(
      collection([
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ])
    )

    expect(first.kind === "selected" && first.result.id).toBe("sel-1")
    expect(second.kind === "selected" && second.result.id).toBe("sel-2")
  })

  it("returns an empty outcome instead of throwing when nothing is eligible", async () => {
    const service = scriptedService([0])

    const empty = await service.select(collection([]))
    const allDisabled = await service.select(
      collection([
        { id: "a", name: "A", enabled: false },
        { id: "b", name: "B", enabled: false },
      ])
    )

    expect(empty).toEqual({
      kind: "empty",
      collectionId: "root",
      reason: "no-entries",
    })
    expect(allDisabled).toEqual({
      kind: "empty",
      collectionId: "root",
      reason: "no-enabled-entries",
    })
  })

  it("rejects invalid weights before drawing and records nothing", async () => {
    const record = vi.fn(async () => {})
    const service = scriptedService([0], { record })

    for (const weight of [0, -1, Number.POSITIVE_INFINITY, Number.NaN]) {
      await expect(
        service.select(collection([{ id: "bad", name: "Bad", weight }]))
      ).rejects.toThrowError(InvalidEntryWeightError)
    }
    expect(record).not.toHaveBeenCalled()
  })

  it("does not reject disabled entries with invalid weights", async () => {
    const service = scriptedService([0])

    const outcome = await service.select(
      collection([
        { id: "broken", name: "Broken", enabled: false, weight: -5 },
        { id: "good", name: "Good" },
      ])
    )

    expect(outcome.kind).toBe("selected")
    if (outcome.kind === "selected") {
      expect(outcome.result.entryId).toBe("good")
    }
  })

  it("records successful selections in the injected history recorder", async () => {
    const recorded: SelectionResult[] = []
    const service = scriptedService([0], {
      record: async (result) => {
        recorded.push(result)
      },
    })

    await service.select(collection([{ id: "a", name: "A" }]))
    await service.select(collection([]))

    expect(recorded).toHaveLength(1)
    expect(recorded[0]?.entryId).toBe("a")
  })

  it("does not modify the original collection document", async () => {
    const repository = testRepository()
    const collectionDoc: Collection = {
      version: CURRENT_COLLECTION_VERSION,
      id: "root",
      name: "Root",
      entries: [
        {
          id: "a",
          name: "A",
          weight: 2,
          collection: {
            version: CURRENT_COLLECTION_VERSION,
            id: "inner",
            name: "Inner",
            entries: [{ id: "deep", name: "Deep" }],
          },
        },
        { id: "b", name: "B", enabled: false },
      ],
    }
    await repository.create(collectionDoc)
    const service = scriptedService([0])

    const outcome = await service.select(collectionDoc)

    if (outcome.kind === "selected") {
      // Mangling the returned snapshot must not corrupt the stored document.
      outcome.result.entry.name = "MUTATED"
      outcome.result.entry.collection?.entries.push({
        id: "injected",
        name: "X",
      })
    }
    expect(await repository.get("root")).toEqual(collectionDoc)
  })

  it("treats selection of an entry with a nested collection as terminal", async () => {
    const service = scriptedService([0])

    const outcome = await service.select(
      collection([
        {
          id: "parent",
          name: "Parent",
          collection: {
            version: CURRENT_COLLECTION_VERSION,
            id: "inner",
            name: "Inner",
            entries: [{ id: "child", name: "Child" }],
          },
        },
      ])
    )

    expect(outcome).toEqual({
      kind: "selected",
      result: expect.objectContaining({
        collectionId: "root",
        entryId: "parent",
        entry: expect.objectContaining({ id: "parent", name: "Parent" }),
      }),
    })
  })

  it("works with the default crypto random source", async () => {
    const service = new SelectionService()

    const outcome = await service.select(
      collection([
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ])
    )

    expect(outcome.kind).toBe("selected")
    if (outcome.kind === "selected") {
      expect(["a", "b"]).toContain(outcome.result.entryId)
      expect(outcome.result.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
      )
      expect(outcome.result.timestamp).toBeLessThanOrEqual(Date.now())
    }
  })
})
