import { afterEach, describe, expect, it } from "vitest"
import { CURRENT_COLLECTION_VERSION } from "@/domain/collection/constants"
import {
  CollectionNotFoundError,
  EntryNotFoundError,
  EntryOrderMismatchError,
  TerminalEntryError,
  ValidationError,
} from "@/domain/collection/errors"
import type { Collection, Entry } from "@/domain/collection/types"
import {
  deleteTestDatabases,
  testRepository,
} from "@/testing/collection-testing"
import { EntryService } from "./entry-service"

afterEach(deleteTestDatabases)

interface Sample {
  repository: ReturnType<typeof testRepository>
  service: EntryService
}

function deepSample(): Collection {
  return {
    version: CURRENT_COLLECTION_VERSION,
    id: "root",
    name: "Root",
    entries: [
      {
        id: "alpha",
        name: "Alpha",
        description: "first",
        ...({ tags: ["x", "y"] } as Partial<Record<string, unknown>>),
      },
      { id: "beta", name: "Beta", weight: 2 },
      {
        id: "gamma",
        name: "Gamma",
        collection: {
          version: CURRENT_COLLECTION_VERSION,
          id: "gamma-inner",
          name: "Gamma Inner",
          entries: [
            { id: "g-one", name: "G One" },
            {
              id: "g-two",
              name: "G Two",
              collection: {
                version: CURRENT_COLLECTION_VERSION,
                id: "g-two-inner",
                name: "G Two Inner",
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
  await repository.create(deepSample())
  return { repository, service: new EntryService(repository) }
}

const ROOT = { collectionId: "root", entryPath: [] }

function entryIds(entries: readonly Entry[]): string[] {
  return entries.map((entry) => entry.id)
}

describe("EntryService", () => {
  it("adds an entry to the top-level collection", async () => {
    const { repository, service } = await seed()

    const entryId = await service.addEntry(ROOT, {
      name: "Delta",
      description: "Newest",
      enabled: false,
      weight: 0.5,
    })
    const plainId = await service.addEntry(ROOT, { name: "Epsilon" })

    const stored = (await repository.get("root")) as Collection
    const added = stored.entries.find((item) => item.id === entryId) as Entry
    const plain = stored.entries.find((item) => item.id === plainId) as Entry

    expect(entryIds(stored.entries)).toEqual([
      "alpha",
      "beta",
      "gamma",
      entryId,
      plainId,
    ])
    expect(added).toEqual({
      id: entryId,
      name: "Delta",
      description: "Newest",
      enabled: false,
      weight: 0.5,
    })
    expect(plain).toEqual({ id: plainId, name: "Epsilon" })
    expect(plain.enabled).toBeUndefined()
    expect(plain.weight).toBeUndefined()
  })

  it("adds entries to nested and deeply nested collections", async () => {
    const { repository, service } = await seed()

    const nestedId = await service.addEntry(
      { collectionId: "root", entryPath: ["gamma"] },
      { name: "G Three" }
    )
    const deepId = await service.addEntry(
      { collectionId: "root", entryPath: ["gamma", "g-two"] },
      { name: "Deeper" }
    )

    const stored = (await repository.get("root")) as Collection
    const gammaInner = (stored.entries[2] as Entry).collection as NonNullable<
      Entry["collection"]
    >
    const gTwo = gammaInner.entries[1] as Entry

    expect(entryIds(gammaInner.entries)).toEqual(["g-one", "g-two", nestedId])
    expect(entryIds(gTwo.collection?.entries ?? [])).toEqual(["deep", deepId])
  })

  it("rejects adding entries with invalid data and stays unchanged", async () => {
    const { repository, service } = await seed()

    await expect(
      service.addEntry(ROOT, { name: "", weight: 0 })
    ).rejects.toThrowError(ValidationError)
    await expect(
      service.addEntry(ROOT, {
        name: "Infinite",
        weight: Number.POSITIVE_INFINITY,
      })
    ).rejects.toThrowError(ValidationError)

    const stored = (await repository.get("root")) as Collection
    expect(entryIds(stored.entries)).toEqual(["alpha", "beta", "gamma"])
  })

  it("rejects unknown collections and invalid paths", async () => {
    const { service } = await seed()

    await expect(
      service.addEntry({ collectionId: "ghost", entryPath: [] }, { name: "X" })
    ).rejects.toThrowError(CollectionNotFoundError)
    await expect(
      service.addEntry(
        { collectionId: "root", entryPath: ["missing"] },
        { name: "X" }
      )
    ).rejects.toThrowError(EntryNotFoundError)
    await expect(
      service.addEntry(
        { collectionId: "root", entryPath: ["alpha"] },
        { name: "X" }
      )
    ).rejects.toThrowError(TerminalEntryError)
  })

  it("edits entries at any depth without changing their ID", async () => {
    const { repository, service } = await seed()

    await service.editEntry(
      { collectionId: "root", entryPath: [], entryId: "beta" },
      { name: "Beta Renamed", description: "now described" }
    )
    await service.editEntry(
      {
        collectionId: "root",
        entryPath: ["gamma", "g-two"],
        entryId: "deep",
      },
      { name: "Deep Renamed" }
    )

    const stored = (await repository.get("root")) as Collection
    const beta = stored.entries[1] as Entry
    expect(beta.id).toBe("beta")
    expect(beta.name).toBe("Beta Renamed")
    expect(beta.description).toBe("now described")
    expect(beta.weight).toBe(2)

    const gTwo = (stored.entries[2] as Entry).collection?.entries[1] as Entry
    const deep = gTwo.collection?.entries[0] as Entry
    expect(gTwo.id).toBe("g-two")
    expect(deep.id).toBe("deep")
    expect(deep.name).toBe("Deep Renamed")
  })

  it("preserves optional and unknown properties across edits", async () => {
    const { repository, service } = await seed()

    await service.editEntry(
      { collectionId: "root", entryPath: [], entryId: "alpha" },
      { name: "Alpha Renamed" }
    )

    const stored = (await repository.get("root")) as Collection
    const alpha = stored.entries[0] as Entry
    expect(alpha.id).toBe("alpha")
    expect(alpha.name).toBe("Alpha Renamed")
    expect(alpha.weight).toBeUndefined()
    expect((alpha as unknown as Record<string, unknown>).tags).toEqual([
      "x",
      "y",
    ])
  })

  it("clears a description with null after storing an empty one", async () => {
    const { repository, service } = await seed()
    const alpha = { collectionId: "root", entryPath: [], entryId: "alpha" }

    await service.editEntry(alpha, { description: "" })

    const described = (await repository.get("root")) as Collection
    expect((described.entries[0] as Entry).description).toBe("")

    await service.editEntry(alpha, { description: null })

    const cleared = (await repository.get("root")) as Collection
    expect((cleared.entries[0] as Entry).description).toBeUndefined()
    expect((cleared.entries[0] as Entry).name).toBe("Alpha")
  })

  it("changes the enabled state and stores it explicitly", async () => {
    const { repository, service } = await seed()
    const alpha = { collectionId: "root", entryPath: [], entryId: "alpha" }

    await service.setEntryEnabled(alpha, false)

    let stored = (await repository.get("root")) as Collection
    expect((stored.entries[0] as Entry).enabled).toBe(false)

    await service.setEntryEnabled(alpha, true)

    stored = (await repository.get("root")) as Collection
    expect((stored.entries[0] as Entry).enabled).toBe(true)
  })

  it("changes weights and rejects invalid ones", async () => {
    const { repository, service } = await seed()
    const beta = { collectionId: "root", entryPath: [], entryId: "beta" }

    await service.setEntryWeight(beta, 5)

    let stored = (await repository.get("root")) as Collection
    expect((stored.entries[1] as Entry).weight).toBe(5)

    for (const invalid of [0, -1, Number.NaN]) {
      await expect(service.setEntryWeight(beta, invalid)).rejects.toThrowError(
        ValidationError
      )
    }

    stored = (await repository.get("root")) as Collection
    expect((stored.entries[1] as Entry).weight).toBe(5)
  })

  it("deletes an entry together with its embedded collection", async () => {
    const { repository, service } = await seed()

    await service.deleteEntry({
      collectionId: "root",
      entryPath: [],
      entryId: "gamma",
    })

    const stored = (await repository.get("root")) as Collection
    expect(entryIds(stored.entries)).toEqual(["alpha", "beta"])
    expect((stored.entries[1] as Entry).weight).toBe(2)

    await expect(
      service.deleteEntry({
        collectionId: "root",
        entryPath: [],
        entryId: "gamma",
      })
    ).rejects.toThrowError(EntryNotFoundError)
  })

  it("duplicates an entry with fresh IDs at every level", async () => {
    const { repository, service } = await seed()

    const copyId = await service.duplicateEntry({
      collectionId: "root",
      entryPath: [],
      entryId: "gamma",
    })

    const stored = (await repository.get("root")) as Collection
    expect(entryIds(stored.entries)).toEqual(["alpha", "beta", "gamma", copyId])

    const compareEntries = (
      left: Entry | undefined,
      right: Entry | undefined
    ): void => {
      if (left === undefined || right === undefined) {
        throw new Error("unexpected shape")
      }
      expect(right.id).not.toBe(left.id)
      expect(right.name).toBe(left.name)
      expect(right.enabled).toBe(left.enabled)
      expect(right.weight).toBe(left.weight)
      expect(right.description).toBe(left.description)
      const leftNested = left.collection
      const rightNested = right.collection
      if (leftNested === undefined) {
        expect(rightNested).toBeUndefined()
        return
      }
      expect(rightNested?.name).toBe(leftNested.name)
      expect(rightNested?.id).not.toBe(leftNested.id)
      expect(rightNested?.entries).toHaveLength(leftNested.entries.length)
      for (const [index, leftChild] of leftNested.entries.entries()) {
        compareEntries(leftChild, rightNested?.entries[index])
      }
    }

    const original = stored.entries[2] as Entry
    const copy = stored.entries[3] as Entry
    compareEntries(original, copy)
  })

  it("duplicates an entry inside a nested collection", async () => {
    const { repository, service } = await seed()

    const copyId = await service.duplicateEntry({
      collectionId: "root",
      entryPath: ["gamma"],
      entryId: "g-one",
    })

    const stored = (await repository.get("root")) as Collection
    const gammaInner = (stored.entries[2] as Entry).collection as NonNullable<
      Entry["collection"]
    >
    expect(entryIds(gammaInner.entries)).toEqual(["g-one", copyId, "g-two"])
  })

  it("reorders entries in a collection at any depth", async () => {
    const { repository, service } = await seed()

    await service.reorderEntries(ROOT, ["gamma", "beta", "alpha"])
    await service.reorderEntries(
      { collectionId: "root", entryPath: ["gamma"] },
      ["g-two", "g-one"]
    )

    const stored = (await repository.get("root")) as Collection
    expect(entryIds(stored.entries)).toEqual(["gamma", "beta", "alpha"])
    const gammaInner = (stored.entries[0] as Entry).collection as NonNullable<
      Entry["collection"]
    >
    expect(entryIds(gammaInner.entries)).toEqual(["g-two", "g-one"])
  })

  it("rejects invalid reorder requests and keeps entries unchanged", async () => {
    const { repository, service } = await seed()

    async function expectOrderError(
      ordered: string[]
    ): Promise<EntryOrderMismatchError> {
      try {
        await service.reorderEntries(ROOT, ordered)
      } catch (error) {
        if (error instanceof EntryOrderMismatchError) {
          return error
        }
        throw error
      }
      throw new Error("expected reorderEntries to reject")
    }

    const short = await expectOrderError(["beta", "gamma"])
    expect(short.missingEntryIds).toEqual(["alpha"])
    expect(short.unknownEntryIds).toEqual([])
    expect(short.duplicateEntryIds).toEqual([])

    const duplicated = await expectOrderError(["alpha", "beta", "beta"])
    expect(duplicated.duplicateEntryIds).toEqual(["beta"])
    expect(duplicated.missingEntryIds).toEqual(["gamma"])

    const unknown = await expectOrderError(["alpha", "ghost", "beta", "gamma"])
    expect(unknown.unknownEntryIds).toEqual(["ghost"])
    expect(unknown.missingEntryIds).toEqual([])
    expect(unknown.duplicateEntryIds).toEqual([])

    const stored = (await repository.get("root")) as Collection
    expect(entryIds(stored.entries)).toEqual(["alpha", "beta", "gamma"])
  })
})
