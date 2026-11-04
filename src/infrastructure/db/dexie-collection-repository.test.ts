import "fake-indexeddb/auto"

import { afterEach, describe, expect, it } from "vitest"
import {
  CollectionNotFoundError,
  DuplicateCollectionIdError,
  StorageError,
  ValidationError,
} from "@/domain/collection/errors"
import type { Collection } from "@/domain/collection/types"
import { generateUuid } from "@/lib/id"
import {
  deleteTestDatabases,
  testDatabaseName,
  testRepository,
} from "@/testing/collection-testing"
import { WheelDatabase } from "./database"
import { DexieCollectionRepository } from "./dexie-collection-repository"

afterEach(deleteTestDatabases)

const VERSION = "1.0"

function sampleCollection(id: string): Collection {
  return {
    version: VERSION,
    id,
    name: `Collection ${id}`,
    entries: [{ id: "a", name: "A" }],
  }
}

describe("DexieCollectionRepository", () => {
  it("stores and retrieves a collection document intact", async () => {
    const repository = testRepository()
    const collection = sampleCollection("root")

    await repository.create(collection)
    const stored = await repository.get("root")

    expect(stored).toEqual(collection)
    expect(stored).not.toBe(collection)
  })

  it("returns undefined for an unknown collection ID", async () => {
    const repository = testRepository()

    expect(await repository.get("missing")).toBeUndefined()
  })

  it("checks whether a collection exists", async () => {
    const repository = testRepository()

    expect(await repository.exists("root")).toBe(false)
    await repository.create(sampleCollection("root"))
    expect(await repository.exists("root")).toBe(true)
  })

  it("lists all registered top-level collections", async () => {
    const repository = testRepository()
    await repository.create(sampleCollection("first"))
    await repository.create(sampleCollection("second"))

    const all = await repository.getAll()

    expect(all.map((collection) => collection.id)).toEqual(["first", "second"])
  })

  it("applies updates without duplicating records", async () => {
    const repository = testRepository()
    await repository.create(sampleCollection("root"))

    const updated = await repository.get("root")
    expect(updated?.name).toBe("Collection root")
    if (updated) {
      updated.name = "Renamed"
      await repository.update(updated)
    }

    expect(await repository.getAll()).toHaveLength(1)
    expect((await repository.get("root"))?.name).toBe("Renamed")
  })

  it("deletes exactly one collection and leaves others untouched", async () => {
    const repository = testRepository()
    await repository.create(sampleCollection("first"))
    await repository.create(sampleCollection("second"))

    await repository.delete("first")

    expect(await repository.exists("first")).toBe(false)
    expect((await repository.get("second"))?.id).toBe("second")
  })

  it("rejects creating a collection with an already registered ID", async () => {
    const repository = testRepository()
    const collection = sampleCollection("root")
    await repository.create(collection)

    await expect(
      repository.create({ ...collection, name: "Second" })
    ).rejects.toThrowError(DuplicateCollectionIdError)
    expect(await repository.getAll()).toHaveLength(1)
  })

  it("rejects invalid documents before persisting them", async () => {
    const repository = testRepository()

    await expect(
      repository.create({
        ...sampleCollection("root"),
        entries: [{ id: "bad", name: "Bad", weight: -1 }],
      })
    ).rejects.toThrowError(ValidationError)
    expect(await repository.getAll()).toHaveLength(0)
  })

  it("rejects updates for collections that do not exist", async () => {
    const repository = testRepository()

    await expect(
      repository.update(sampleCollection("ghost"))
    ).rejects.toThrowError(CollectionNotFoundError)
  })

  it("rejects deleting collections that do not exist", async () => {
    const repository = testRepository()

    await expect(repository.delete("ghost")).rejects.toThrowError(
      CollectionNotFoundError
    )
  })

  it("persists data across repository instances", async () => {
    const name = testDatabaseName()
    const first = new DexieCollectionRepository(name)
    await first.create(sampleCollection("root"))

    const second = new DexieCollectionRepository(name)

    expect(await second.exists("root")).toBe(true)
    expect(await second.get("root")).toEqual(sampleCollection("root"))

    await second.delete("root")

    expect(await first.exists("root")).toBe(false)
  })

  it("keeps records of differently named databases separate", async () => {
    const first = testRepository(testDatabaseName())
    const second = testRepository(testDatabaseName())
    await first.create(sampleCollection("root"))

    expect(await second.get("root")).toBeUndefined()
    expect(await second.getAll()).toHaveLength(0)
  })

  it("wraps unexpected storage failures in StorageError", async () => {
    const database = new WheelDatabase(testDatabaseName())
    const repository = new DexieCollectionRepository(database)

    database.collections.get = () => {
      throw new Error("storage unavailable")
    }

    let failure: unknown
    try {
      await repository.get("root")
    } catch (error) {
      failure = error
    }
    expect(failure).toBeInstanceOf(StorageError)
    if (failure instanceof StorageError) {
      expect((failure.cause as Error)?.message).toBe("storage unavailable")
    }
  })

  it("generates unique identifiers via generateUuid", () => {
    const seen = new Set(Array.from({ length: 200 }, () => generateUuid()))
    expect(seen.size).toBe(200)
  })
})
