import "fake-indexeddb/auto"

import { afterEach, describe, expect, it } from "vitest"
import { CURRENT_COLLECTION_VERSION } from "@/domain/collection/constants"
import {
  NestedCollectionAlreadyExistsError,
  NestedCollectionNotFoundError,
  ValidationError,
} from "@/domain/collection/errors"
import type { Collection, Entry } from "@/domain/collection/types"
import {
  deleteTestDatabases,
  testRepository,
} from "@/testing/collection-testing"
import { NestedCollectionService } from "./nested-collection-service"

afterEach(deleteTestDatabases)

interface Sample {
  repository: ReturnType<typeof testRepository>
  service: NestedCollectionService
}

function fixture(): Collection {
  return {
    version: CURRENT_COLLECTION_VERSION,
    id: "root",
    name: "Root",
    description: "Top level",
    entries: [
      { id: "alpha", name: "Alpha", description: "Kept" },
      {
        id: "beta",
        name: "Beta",
        collection: {
          version: CURRENT_COLLECTION_VERSION,
          id: "beta-inner",
          name: "Beta Inner",
          description: "Inner",
          entries: [
            {
              id: "b-one",
              name: "B One",
              collection: {
                version: CURRENT_COLLECTION_VERSION,
                id: "b-one-inner",
                name: "B One Inner",
                entries: [{ id: "deep", name: "Deep" }],
              },
            },
          ],
        },
      },
    ],
  }
}

async function seed(): Promise<Sample> {
  const repository = testRepository()
  await repository.create(fixture())
  return { repository, service: new NestedCollectionService(repository) }
}

const ALPHA = {
  collectionId: "root",
  entryPath: [],
  entryId: "alpha",
}

const BETA = {
  collectionId: "root",
  entryPath: [],
  entryId: "beta",
}

const DEEP = {
  collectionId: "root",
  entryPath: ["beta", "b-one"],
  entryId: "deep",
}

function entryIds(entries: readonly Entry[]): string[] {
  return entries.map((entry) => entry.id)
}

describe("NestedCollectionService", () => {
  it("creates a nested collection inside a terminal entry", async () => {
    const { repository, service } = await seed()

    const nestedId = await service.createNestedCollection(ALPHA, {
      name: "Alpha Inner",
      description: "New child",
    })

    const stored = (await repository.get("root")) as Collection
    const alpha = stored.entries[0] as Entry
    expect(alpha.id).toBe("alpha")
    expect(alpha.name).toBe("Alpha")
    expect(alpha.description).toBe("Kept")

    const alphaInner = alpha.collection as NonNullable<Entry["collection"]>
    expect(alphaInner.id).toBe(nestedId)
    expect(alphaInner.version).toBe(CURRENT_COLLECTION_VERSION)
    expect(alphaInner.name).toBe("Alpha Inner")
    expect(alphaInner.description).toBe("New child")
    expect(alphaInner.entries).toEqual([])
  })

  it("rejects creating a nested collection where one already exists", async () => {
    const { repository, service } = await seed()

    await expect(
      service.createNestedCollection(BETA, { name: "Another" })
    ).rejects.toThrowError(NestedCollectionAlreadyExistsError)

    const stored = (await repository.get("root")) as Collection
    expect((stored.entries[1] as Entry).collection?.id).toBe("beta-inner")
  })

  it("rejects invalid nested collection data", async () => {
    const { repository, service } = await seed()

    await expect(
      service.createNestedCollection(ALPHA, {
        name: "Alpha Inner",
        entries: [
          { id: "dup", name: "One" },
          { id: "dup", name: "Two" },
        ],
      })
    ).rejects.toThrowError(ValidationError)
    await expect(
      service.createNestedCollection(ALPHA, { name: "" })
    ).rejects.toThrowError(ValidationError)

    const stored = (await repository.get("root")) as Collection
    expect((stored.entries[0] as Entry).collection).toBeUndefined()
  })

  it("edits a nested collection without touching the holding entry", async () => {
    const { repository, service } = await seed()

    await service.editNestedCollection(BETA, {
      name: "Beta Inner Renamed",
      description: "Rewritten",
    })

    const stored = (await repository.get("root")) as Collection
    const beta = stored.entries[1] as Entry
    expect(beta.name).toBe("Beta")

    const betaInner = beta.collection as NonNullable<Entry["collection"]>
    expect(betaInner.name).toBe("Beta Inner Renamed")
    expect(betaInner.description).toBe("Rewritten")
    expect(betaInner.id).toBe("beta-inner")
    expect(betaInner.entries).toHaveLength(1)
  })

  it("clears the description of a nested collection with null", async () => {
    const { repository, service } = await seed()

    await service.editNestedCollection(BETA, { description: null })

    const stored = (await repository.get("root")) as Collection
    const betaInner = (stored.entries[1] as Entry).collection as NonNullable<
      Entry["collection"]
    >
    expect(betaInner.description).toBeUndefined()
    expect(betaInner.name).toBe("Beta Inner")
  })

  it("rejects editing or removing a missing nested collection", async () => {
    const { service } = await seed()

    await expect(
      service.editNestedCollection(ALPHA, { name: "Nope" })
    ).rejects.toThrowError(NestedCollectionNotFoundError)
    await expect(service.removeNestedCollection(ALPHA)).rejects.toThrowError(
      NestedCollectionNotFoundError
    )
  })

  it("removes a nested collection and converts the entry to terminal", async () => {
    const { repository, service } = await seed()

    await service.removeNestedCollection(BETA)

    const stored = (await repository.get("root")) as Collection
    const beta = stored.entries[1] as Entry
    expect(beta.collection).toBeUndefined()
    expect(beta.id).toBe("beta")
    expect(beta.name).toBe("Beta")
    expect(entryIds(stored.entries)).toEqual(["alpha", "beta"])

    await expect(service.convertEntryToTerminal(BETA)).rejects.toThrowError(
      NestedCollectionNotFoundError
    )
  })

  it("converts a terminal entry into an entry with a nested collection", async () => {
    const { repository, service } = await seed()

    const nestedId = await service.convertEntryToNested(ALPHA, {
      name: "Alpha Inner",
    })

    const stored = (await repository.get("root")) as Collection
    expect((stored.entries[0] as Entry).collection?.id).toBe(nestedId)
  })

  it("modifies deeply nested collections at any depth", async () => {
    const { repository, service } = await seed()

    const addedId = await service.createNestedCollection(DEEP, {
      name: "Deep Inner",
    })

    let stored = (await repository.get("root")) as Collection
    let deepHolding = nestedAt(stored, 1).collection?.entries[0] as Entry
    let deepNested = deepHolding.collection as NonNullable<Entry["collection"]>
    expect(deepNested.id).toBe(addedId)
    expect(deepNested.name).toBe("Deep Inner")

    await service.editNestedCollection(DEEP, { name: "Deep Renamed" })

    stored = (await repository.get("root")) as Collection
    deepHolding = nestedAt(stored, 1).collection?.entries[0] as Entry
    deepNested = deepHolding.collection as NonNullable<Entry["collection"]>
    expect(deepNested.name).toBe("Deep Renamed")

    await service.removeNestedCollection(DEEP)

    stored = (await repository.get("root")) as Collection
    deepHolding = nestedAt(stored, 1).collection?.entries[0] as Entry
    expect(deepHolding.collection).toBeUndefined()
  })

  function nestedAt(stored: Collection, index: number): Entry {
    return (stored.entries[index] as Entry).collection?.entries[0] as Entry
  }

  it("keeps nested collections embedded in the top-level document", async () => {
    const repository = testRepository()
    const service = new NestedCollectionService(repository)
    await repository.create(fixture())

    await service.createNestedCollection(ALPHA, { name: "Alpha Inner" })

    const all = await repository.getAll()
    expect(all).toHaveLength(1)
  })
})
