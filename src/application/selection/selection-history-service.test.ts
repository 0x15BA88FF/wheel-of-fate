import "fake-indexeddb/auto"

import { afterEach, describe, expect, it } from "vitest"
import { EntryService } from "@/application/collection/entry-service"
import { SelectionHistoryService } from "@/application/selection/selection-history-service"
import { SelectionService } from "@/application/selection/selection-service"
import { CURRENT_COLLECTION_VERSION } from "@/domain/collection/constants"
import type { Collection, Entry } from "@/domain/collection/types"
import type { SelectionResult } from "@/domain/selection/types"
import {
  createSequentialRandomSource,
  createTestIdGenerator,
  deleteTestDatabases,
  testRepository,
  testSelectionHistoryRepository,
} from "@/testing/collection-testing"

afterEach(deleteTestDatabases)

function fixture(): Collection {
  return {
    version: CURRENT_COLLECTION_VERSION,
    id: "root",
    name: "Root",
    entries: [
      { id: "alpha", name: "Alpha" },
      { id: "beta", name: "Beta", enabled: false },
      { id: "gamma", name: "Gamma", weight: 9 },
    ],
  }
}

function selectionResult(
  id: string,
  collectionId: string,
  entry: Entry,
  timestamp: number
): SelectionResult {
  return {
    id,
    collectionId,
    entryId: entry.id,
    entry,
    timestamp,
  }
}

describe("SelectionHistoryService", () => {
  it("records selections and retrieves them newest first", async () => {
    const history = new SelectionHistoryService(
      testSelectionHistoryRepository()
    )

    await history.record(
      selectionResult("s-1", "root", { id: "alpha", name: "Alpha" }, 100)
    )
    await history.record(
      selectionResult("s-2", "root", { id: "gamma", name: "Gamma" }, 200)
    )

    const all = await history.getHistory()
    expect(all.map((record) => record.id)).toEqual(["s-2", "s-1"])
    expect(all[0]).toEqual({
      id: "s-2",
      collectionId: "root",
      collectionName: "",
      entryId: "gamma",
      entry: { id: "gamma", name: "Gamma" },
      timestamp: 200,
    })
  })

  it("snapshots the collection name without throwing for unknown collections", async () => {
    const name = `wheel-test-${crypto.randomUUID()}`
    const repository = testRepository(name)
    await repository.create(fixture())
    const history = new SelectionHistoryService(
      testSelectionHistoryRepository(name),
      { collections: repository }
    )

    await history.record(
      selectionResult("s-1", "ghost", { id: "x", name: "X" }, 1)
    )
    await history.record(
      selectionResult("s-2", "root", { id: "alpha", name: "Alpha" }, 2)
    )

    const all = await history.getHistory()
    expect(all[0]?.collectionName).toBe("Root")
    expect(all[1]?.collectionName).toBe("")
  })

  it("filters history per collection and returns the most recent selections", async () => {
    const history = new SelectionHistoryService(
      testSelectionHistoryRepository()
    )

    await history.record(
      selectionResult("s-1", "root", { id: "a", name: "A" }, 100)
    )
    await history.record(
      selectionResult("s-2", "other", { id: "b", name: "B" }, 200)
    )
    await history.record(
      selectionResult("s-3", "root", { id: "c", name: "C" }, 300)
    )
    await history.record(
      selectionResult("s-4", "root", { id: "d", name: "D" }, 400)
    )

    const forRoot = await history.getHistoryForCollection("root")
    expect(forRoot.map((record) => record.id)).toEqual(["s-4", "s-3", "s-1"])

    const recent = await history.getRecent(2)
    expect(recent.map((record) => record.id)).toEqual(["s-4", "s-3"])

    const oversized = await history.getRecent(99)
    expect(oversized).toHaveLength(4)

    expect(await history.getRecent(0)).toHaveLength(4)
  })

  it("clears the history", async () => {
    const history = new SelectionHistoryService(
      testSelectionHistoryRepository()
    )
    await history.record(
      selectionResult("s-1", "root", { id: "alpha", name: "Alpha" }, 1)
    )

    await history.clearHistory()

    expect(await history.getHistory()).toEqual([])
  })

  it("preserves records after the selected entry is deleted", async () => {
    const name = `wheel-test-${crypto.randomUUID()}`
    const repository = testRepository(name)
    await repository.create(fixture())
    const historyRepo = testSelectionHistoryRepository(name)
    const history = new SelectionHistoryService(historyRepo, {
      collections: repository,
    })
    await history.record(
      selectionResult("s-1", "root", { id: "alpha", name: "Alpha" }, 1)
    )

    // Delete the selected entry through the normal editing pipeline.
    const entries = new EntryService(repository, {
      generateId: createTestIdGenerator("entry"),
    })
    await entries.deleteEntry({
      collectionId: "root",
      entryPath: [],
      entryId: "alpha",
    })
    expect((await repository.get("root"))?.entries.map((e) => e.id)).toEqual([
      "beta",
      "gamma",
    ])

    const all = await new SelectionHistoryService(historyRepo, {
      collections: repository,
    }).getHistory()
    expect(all).toEqual([
      {
        id: "s-1",
        collectionId: "root",
        collectionName: "Root",
        entryId: "alpha",
        entry: { id: "alpha", name: "Alpha" },
        timestamp: 1,
      },
    ])
  })

  it("persists across repository instances on the same database", async () => {
    const name = `wheel-test-${crypto.randomUUID()}`
    const first = testSelectionHistoryRepository(name)
    const history = new SelectionHistoryService(first)
    await history.record(
      selectionResult("s-1", "root", { id: "alpha", name: "Alpha" }, 1)
    )
    first.close()

    const reloaded = await new SelectionHistoryService(
      testSelectionHistoryRepository(name)
    ).getHistory()
    expect(reloaded.map((record) => record.id)).toEqual(["s-1"])
  })

  it("wires the engine and history end to end", async () => {
    const name = `wheel-test-${crypto.randomUUID()}`
    const repository = testRepository(name)
    await repository.create(fixture())
    const history = new SelectionHistoryService(
      testSelectionHistoryRepository(name),
      { collections: repository }
    )
    const selection = new SelectionService({
      // Eligible weights: alpha 1, gamma 9 → below 0.1 picks alpha.
      random: createSequentialRandomSource([0.05, 0.95]),
      generateId: createTestIdGenerator("sel"),
      now: () => 42,
      history,
    })

    const stored = await repository.get("root")
    if (stored === undefined) {
      throw new Error("Expected the fixture collection to be stored.")
    }
    const first = await selection.select(stored)
    const second = await selection.select(stored)

    expect(first.kind).toBe("selected")
    expect(first.kind === "selected" && first.result.entryId).toBe("alpha")
    expect(second.kind).toBe("selected")
    expect(second.kind === "selected" && second.result.entryId).toBe("gamma")

    const records = await history.getHistory()
    expect(
      records.map((record) => [
        record.id,
        record.entryId,
        record.collectionName,
      ])
    ).toEqual([
      ["sel-2", "gamma", "Root"],
      ["sel-1", "alpha", "Root"],
    ])
    const firstRecord = records[0]
    expect(firstRecord).not.toHaveProperty("collection")
    expect(Object.keys(firstRecord?.entry ?? {})).toEqual([
      "id",
      "name",
      "weight",
    ])
    // Beta (disabled) must never appear.
    expect(records.map((record) => record.entryId)).not.toContain("beta")
  })
})
