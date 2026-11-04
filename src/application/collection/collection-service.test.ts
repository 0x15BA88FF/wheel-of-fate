import { afterEach, describe, expect, it } from "vitest"
import { CURRENT_COLLECTION_VERSION } from "@/domain/collection/constants"
import { ValidationError } from "@/domain/collection/errors"
import type { Collection } from "@/domain/collection/types"
import {
  deleteTestDatabases,
  testRepository,
} from "@/testing/collection-testing"
import { CollectionService } from "./collection-service"

afterEach(deleteTestDatabases)

function deepSample(): Collection {
  return {
    version: CURRENT_COLLECTION_VERSION,
    id: "root",
    name: "Research",
    description: "Topics I want to investigate.",
    entries: [
      { id: "alpha", name: "Alpha", description: "First" },
      {
        id: "beta",
        name: "Beta",
        collection: {
          version: CURRENT_COLLECTION_VERSION,
          id: "beta-inner",
          name: "Beta Inner",
          entries: [
            { id: "b-one", name: "B One" },
            {
              id: "b-two",
              name: "B Two",
              collection: {
                version: CURRENT_COLLECTION_VERSION,
                id: "b-two-inner",
                name: "B Two Inner",
                entries: [{ id: "leaf", name: "Leaf" }],
              },
            },
          ],
        },
      },
    ],
  }
}

describe("CollectionService", () => {
  it("creates collections and registers them", async () => {
    const repository = testRepository()
    const service = new CollectionService(repository)

    const created = await service.createCollection({
      name: "Research",
      description: "Topics.",
    })

    expect(created.version).toBe(CURRENT_COLLECTION_VERSION)
    expect(created.id).not.toBe("")
    expect(created.entries).toEqual([])
    expect((await repository.get(created.id))?.name).toBe("Research")
  })

  it("omits the description when none is given", async () => {
    const service = new CollectionService(testRepository())

    const created = await service.createCollection({ name: "Research" })

    expect(created.description).toBeUndefined()
    expect(
      (await service.getCollection(created.id))?.description
    ).toBeUndefined()
  })

  it("rejects invalid collection data before storing it", async () => {
    const repository = testRepository()
    const service = new CollectionService(repository)

    await expect(
      service.createCollection({ name: "", entries: [{ id: "", name: "x" }] })
    ).rejects.toThrowError(ValidationError)
    expect(await service.listCollections()).toHaveLength(0)
  })

  it("lists every registered collection", async () => {
    const service = new CollectionService(testRepository())
    const ids = [
      await service.createCollection({ name: "One" }),
      await service.createCollection({ name: "Two" }),
      await service.createCollection({ name: "Three" }),
    ].map((collection) => collection.id)

    const listed = await service.listCollections()

    expect(listed.map((collection) => collection.id).sort()).toEqual(
      [...ids].sort()
    )
  })

  it("returns undefined when retrieving an unknown collection", async () => {
    const service = new CollectionService(testRepository())

    expect(await service.getCollection("missing")).toBeUndefined()
    expect(await service.getCollectionWithDefaults("missing")).toBeUndefined()
  })

  it("renames a collection without changing its ID", async () => {
    const service = new CollectionService(testRepository())
    const created = await service.createCollection({ name: "Research" })

    await service.renameCollection(created.id, "Study")

    const stored = await service.getCollection(created.id)
    expect(stored?.id).toBe(created.id)
    expect(stored?.name).toBe("Study")
  })

  it("edits and clears the description", async () => {
    const service = new CollectionService(testRepository())
    const created = await service.createCollection({ name: "Research" })

    await service.editCollectionDescription(created.id, "New purpose.")
    expect((await service.getCollection(created.id))?.description).toBe(
      "New purpose."
    )

    await service.editCollectionDescription(created.id, null)
    expect(
      (await service.getCollection(created.id))?.description
    ).toBeUndefined()
  })

  it("deletes exactly the targeted collection", async () => {
    const service = new CollectionService(testRepository())
    const first = await service.createCollection({ name: "First" })
    const second = await service.createCollection({ name: "Second" })

    await service.deleteCollection(first.id)

    expect(await service.getCollection(first.id)).toBeUndefined()
    expect(await service.getCollection(second.id)).toBeDefined()
  })

  it("applies entry defaults at the application level only", async () => {
    const service = new CollectionService(testRepository())
    const created = await service.createCollection({
      name: "Research",
      entries: [{ id: "a", name: "A" }],
    })

    const defaulted = await service.getCollectionWithDefaults(created.id)
    const stored = await service.getCollection(created.id)
    const storedEntry = stored?.entries[0]

    expect(defaulted?.entries[0]?.enabled).toBe(true)
    expect(defaulted?.entries[0]?.weight).toBe(1)
    expect(storedEntry?.enabled).toBeUndefined()
    expect(storedEntry?.weight).toBeUndefined()
  })

  it("duplicates a collection with fresh IDs at every level", async () => {
    const repository = testRepository()
    await repository.create(deepSample())
    const service = new CollectionService(repository)

    const copy = await service.duplicateCollection("root")
    const original = await service.getCollection("root")

    expect(copy.id).not.toBe("root")
    expect(await service.listCollections()).toHaveLength(2)

    const originalEntries = original?.entries ?? []
    const copyEntries = copy.entries
    expect(copyEntries).toHaveLength(originalEntries.length)

    const compare = (
      left: Collection | undefined,
      right: Collection | undefined,
      rootLevel: boolean
    ): void => {
      if (left === undefined || right === undefined) {
        throw new Error("unexpected shape")
      }
      if (!rootLevel) {
        expect(right.id).not.toBe(left.id)
      }
      expect(right.name).toBe(left.name)
      expect(right.entries).toHaveLength(left.entries.length)
      for (const [index, leftEntry] of left.entries.entries()) {
        const rightEntry = right.entries[index]
        expect(rightEntry?.id).not.toBe(leftEntry?.id)
        expect(rightEntry?.name).toBe(leftEntry?.name)
        if (leftEntry?.collection === undefined) {
          expect(rightEntry?.collection).toBeUndefined()
        } else {
          compare(leftEntry.collection, rightEntry?.collection, false)
        }
      }
    }
    compare(original, copy, true)
  })

  it("never mutates documents previously returned by the service", async () => {
    const repository = testRepository()
    const service = new CollectionService(repository)
    const created = await service.createCollection({
      name: "Research",
      entries: [
        {
          id: "alpha",
          name: "Alpha",
          collection: {
            version: CURRENT_COLLECTION_VERSION,
            id: "alpha-inner",
            name: "Alpha Inner",
            entries: [{ id: "a-one", name: "A One" }],
          },
        },
      ],
    })

    const fetched = await service.getCollection(created.id)
    if (fetched !== undefined) {
      const inner = fetched.entries[0]?.collection
      if (inner !== undefined) {
        inner.entries[0].name = "Sabotage"
      }
    }
    const defaulted = await service.getCollectionWithDefaults(created.id)

    expect(defaulted?.entries[0]?.collection?.entries[0]?.name).toBe("A One")
  })
})
