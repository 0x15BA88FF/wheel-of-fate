import { afterEach, describe, expect, it } from "vitest"
import { CURRENT_COLLECTION_VERSION } from "@/domain/collection/constants"
import { StorageError } from "@/domain/collection/errors"
import type { CollectionRepository } from "@/domain/collection/repository"
import type { Collection, Entry } from "@/domain/collection/types"
import { parseJsonDocument } from "@/infrastructure/files/json-document"
import {
  createTestIdGenerator,
  deleteTestDatabases,
  nestedCollection,
  testRepository,
} from "@/testing/collection-testing"
import { CollectionExportService } from "./collection-export-service"
import { CollectionImportService } from "./collection-import-service"

afterEach(deleteTestDatabases)

function deepSample(): Collection {
  return {
    version: CURRENT_COLLECTION_VERSION,
    id: "root",
    name: "Research",
    description: "Topics I want to investigate.",
    entries: [
      {
        id: "philosophy",
        name: "Philosophy",
        enabled: false,
        collection: {
          version: CURRENT_COLLECTION_VERSION,
          id: "philosophy-inner",
          name: "Philosophy",
          entries: [
            {
              id: "epistemology",
              name: "Epistemology",
              weight: 3,
              collection: {
                version: CURRENT_COLLECTION_VERSION,
                id: "epistemology-inner",
                name: "Epistemology",
                entries: [{ id: "knowledge", name: "What is knowledge?" }],
              },
            },
          ],
        },
      },
      { id: "mathematics", name: "Mathematics", weight: 2 },
    ],
  }
}

/** A repository whose create/update always fails (for persistence tests). */
function failingRepository(): CollectionRepository {
  return {
    create: async () => {
      throw new StorageError("Disk full.")
    },
    get: async () => undefined,
    getAll: async () => [],
    update: async () => {
      throw new StorageError("Disk full.")
    },
    delete: async () => undefined,
    exists: async () => false,
  }
}

function collectIds(collection: Collection): {
  collectionIds: string[]
  entryIds: string[]
} {
  const collectionIds: string[] = [collection.id]
  const entryIds: string[] = []
  const walkEntry = (entry: Entry): void => {
    entryIds.push(entry.id)
    if (entry.collection !== undefined) {
      collectionIds.push(entry.collection.id)
      entry.collection.entries.forEach(walkEntry)
    }
  }
  collection.entries.forEach(walkEntry)
  return { collectionIds, entryIds }
}

describe("CollectionImportService", () => {
  it("imports a valid document and registers it", async () => {
    const repository = testRepository()
    const service = new CollectionImportService(repository)

    const result = await service.importCollection(deepSample())

    expect(result.status).toBe("imported")
    if (result.status !== "imported") return
    expect(result.replacedExisting).toBe(false)
    expect(result.generatedNewIds).toBe(false)
    expect(result.warnings).toEqual([])
    expect(await repository.get("root")).toEqual(deepSample())
    expect(await repository.getAll()).toHaveLength(1)
  })

  it("imports deeply nested collections intact", async () => {
    const repository = testRepository()
    const service = new CollectionImportService(repository)

    const result = await service.importCollection(deepSample())

    const stored = await repository.get("root")
    expect(result.status).toBe("imported")
    expect(stored?.entries[0]?.collection?.id).toBe("philosophy-inner")
    expect(stored?.entries[0]?.collection?.entries[0]?.collection?.id).toBe(
      "epistemology-inner"
    )
    expect(
      stored?.entries[0]?.collection?.entries[0]?.collection?.entries[0]?.name
    ).toBe("What is knowledge?")
  })

  it("round-trips an exported document through import", async () => {
    const source = testRepository()
    await source.create(deepSample())
    const exportService = new CollectionExportService(source)
    const target = testRepository()
    const targetImport = new CollectionImportService(target)

    const exported = await exportService.exportCollection("root")
    const result = await targetImport.importCollection(
      parseJsonDocument(exported.json)
    )
    const after = await target.get("root")

    expect(result.status).toBe("imported")
    expect(after).toEqual(deepSample())
    expect(after).toEqual(await source.get("root"))
  })

  it("rejects content that is not even a document", async () => {
    const repository = testRepository()
    const service = new CollectionImportService(repository)

    for (const content of [42, null, [], "text", {}, { entries: [] }]) {
      const result = await service.importCollection(content)
      expect(result.status).toBe("failed")
      if (result.status === "failed") {
        expect(result.issues.length).toBeGreaterThan(0)
        expect(result.issues[0]?.code).toBe("INVALID_DOCUMENT")
      }
    }
    expect(await repository.getAll()).toHaveLength(0)
  })

  it("reports structurally invalid documents with property paths", async () => {
    const service = new CollectionImportService(testRepository())

    const missingName = await service.importCollection({
      version: "1.0",
      id: "root",
      entries: [],
    })
    expect(missingName.status).toBe("failed")
    if (missingName.status === "failed") {
      expect(missingName.issues[0]?.path).toContain("name")
    }

    const badWeight = await service.importCollection({
      version: "1.0",
      id: "root",
      name: "Root",
      entries: [{ id: "a", name: "A", weight: 0 }],
    })
    expect(badWeight.status).toBe("failed")
    if (badWeight.status === "failed") {
      expect(badWeight.issues[0]?.code).toBe("INVALID_DOCUMENT")
      expect(badWeight.issues[0]?.path).toContain("entries[0].weight")
    }

    const badEnabled = await service.importCollection({
      version: "1.0",
      id: "root",
      name: "Root",
      entries: [{ id: "a", name: "A", enabled: "yes" }],
    })
    expect(badEnabled.status).toBe("failed")

    const duplicateIds = await service.importCollection({
      version: "1.0",
      id: "root",
      name: "Root",
      entries: [
        { id: "a", name: "A" },
        { id: "a", name: "A twin" },
      ],
    })
    expect(duplicateIds.status).toBe("failed")
    if (duplicateIds.status === "failed") {
      expect(duplicateIds.issues[0]?.code).toBe("INVALID_DOCUMENT")
      expect(duplicateIds.issues[0]?.message).toContain("Duplicate entry ID")
    }
  })

  it("rejects an invalid nested collection", async () => {
    const service = new CollectionImportService(testRepository())

    const result = await service.importCollection({
      version: "1.0",
      id: "root",
      name: "Root",
      entries: [
        {
          id: "a",
          name: "A",
          collection: {
            version: "1.0",
            id: "inner",
            name: "",
            entries: [],
          },
        },
      ],
    })

    expect(result.status).toBe("failed")
    if (result.status === "failed") {
      expect(result.issues[0]?.path).toContain("entries[0].collection.name")
    }
  })

  it("rejects unsupported future versions with a clear error", async () => {
    const repository = testRepository()
    const service = new CollectionImportService(repository)

    const invalidFormat = await service.importCollection({
      ...deepSample(),
      version: "unknown",
    })
    expect(invalidFormat.status).toBe("failed")
    if (invalidFormat.status === "failed") {
      expect(invalidFormat.issues[0]?.code).toBe("UNSUPPORTED_VERSION")
      expect(invalidFormat.issues[0]?.path).toBe("version")
    }

    const futureVersion = await service.importCollection({
      ...deepSample(),
      version: "2.0",
    })
    expect(futureVersion.status).toBe("failed")
    if (futureVersion.status === "failed") {
      expect(futureVersion.issues[0]?.code).toBe("UNSUPPORTED_VERSION")
      expect(futureVersion.issues[0]?.message).toContain('"2.0"')
    }

    await expect(
      service.importCollection({
        version: "1.1",
        id: "minor",
        name: "Minor",
        entries: [],
      })
    ).resolves.toHaveProperty("status", "failed")
    expect(await repository.getAll()).toHaveLength(0)
  })

  it("rejects future versions in nested collections with their path", async () => {
    const repository = testRepository()
    const service = new CollectionImportService(repository)
    const document = deepSample()
    nestedCollection(document.entries[0]).version = "9.9"

    const result = await service.importCollection(document)

    expect(result.status).toBe("failed")
    if (result.status === "failed") {
      expect(result.issues[0]?.code).toBe("UNSUPPORTED_VERSION")
      expect(result.issues[0]?.path).toBe("entries[0].collection.version")
    }
    expect(await repository.getAll()).toHaveLength(0)
  })

  it("importing with an existing ID leaves the stored collection unchanged", async () => {
    const repository = testRepository()
    await repository.create(deepSample())
    const storedBefore = await repository.get("root")
    const service = new CollectionImportService(repository)

    const renamed = deepSample()
    renamed.name = "Renamed"
    const result = await service.importCollection(renamed)

    expect(result.status).toBe("conflict")
    if (result.status === "conflict") {
      expect(result.collectionId).toBe("root")
      expect(result.message).toContain('"root"')
      expect(result.issues[0]?.code).toBe("ID_CONFLICT")
    }
    expect(await repository.get("root")).toEqual(storedBefore)
    expect(await repository.getAll()).toHaveLength(1)
  })

  it("imports as a copy with regenerated IDs and preserved contents", async () => {
    const repository = testRepository()
    await repository.create(deepSample())
    const storedBefore = await repository.get("root")
    const service = new CollectionImportService(repository, {
      generateId: createTestIdGenerator("fresh"),
    })

    const document = deepSample()
    nestedCollection(
      nestedCollection(document.entries[0]).entries[0]
    ).entries[0].description = "Preserved override"
    const result = await service.importCollection(document, {
      conflictPolicy: "copy",
    })

    expect(result.status).toBe("imported")
    if (result.status !== "imported") return
    expect(result.generatedNewIds).toBe(true)
    expect(result.collection.id).toBe("fresh-1")

    // Original untouched; both collections registered.
    expect(await repository.get("root")).toEqual(storedBefore)
    expect(await repository.getAll()).toHaveLength(2)

    // Every collection and entry ID regenerated.
    const sourceIds = collectIds(deepSample())
    const copyIds = collectIds(result.collection)
    expect(copyIds.collectionIds.every((id) => id.startsWith("fresh-"))).toBe(
      true
    )
    expect(copyIds.entryIds.every((id) => id.startsWith("fresh-"))).toBe(true)
    for (const id of [...sourceIds.collectionIds, ...sourceIds.entryIds]) {
      expect(copyIds.collectionIds).not.toContain(id)
      expect(copyIds.entryIds).not.toContain(id)
    }

    // Names, descriptions, enabled states and weights preserved.
    expect(result.collection.name).toBe("Research")
    expect(result.collection.entries[0]?.name).toBe("Philosophy")
    expect(
      result.collection.entries[0]?.collection?.entries[0]?.collection
        ?.entries[0]?.description
    ).toBe("Preserved override")
    expect(result.collection.entries[0]?.enabled).toBe(false)
    expect(result.collection.entries[1]?.weight).toBe(2)
  })

  it("replaces an existing collection under its preserved ID", async () => {
    const repository = testRepository()
    await repository.create(deepSample())
    const service = new CollectionImportService(repository)

    const replacement = deepSample()
    replacement.name = "Replacement"
    replacement.entries = [
      { id: "solo", name: "Solo", enabled: true, weight: 5 },
    ]
    const result = await service.importCollection(replacement, {
      conflictPolicy: "replace",
    })

    expect(result.status).toBe("imported")
    if (result.status !== "imported") return
    expect(result.replacedExisting).toBe(true)
    expect(result.collection.id).toBe("root")

    const stored = await repository.get("root")
    expect(stored?.name).toBe("Replacement")
    expect(stored?.entries).toEqual([
      { id: "solo", name: "Solo", enabled: true, weight: 5 },
    ])
    expect(await repository.getAll()).toHaveLength(1)
  })

  it("preserves optional properties and entry settings on import", async () => {
    const repository = testRepository()
    const service = new CollectionImportService(repository)

    const document: Collection = {
      version: "1.0",
      id: "opts",
      name: "Options",
      entries: [
        { id: "plain", name: "Plain" },
        {
          id: "full",
          name: "Full",
          description: "Set",
          enabled: false,
          weight: 0.5,
        },
      ],
    }
    const result = await service.importCollection(document)

    expect(result.status).toBe("imported")
    const stored = await repository.get("opts")
    expect(stored?.entries[0]?.description).toBeUndefined()
    expect(stored?.entries[0]?.enabled).toBeUndefined()
    expect(stored?.entries[0]?.weight).toBeUndefined()
    expect(stored?.entries[1]?.description).toBe("Set")
    expect(stored?.entries[1]?.enabled).toBe(false)
    expect(stored?.entries[1]?.weight).toBe(0.5)
  })

  it("never modifies existing data when a structural check fails late", async () => {
    const repository = testRepository()
    await repository.create(deepSample())
    const storedBefore = await repository.get("root")
    const service = new CollectionImportService(repository)

    const badDocument = {
      version: "2.0",
      id: "root",
      name: "Root",
      entries: [{ id: "", name: "Broken" }],
    }
    const result = await service.importCollection(badDocument)

    expect(result.status).toBe("failed")
    expect(await repository.get("root")).toEqual(storedBefore)
    expect(await repository.getAll()).toHaveLength(1)
  })

  it("maps persistence failures into structured issues", async () => {
    const service = new CollectionImportService(failingRepository())

    for (const options of [
      {},
      { conflictPolicy: "copy" as const },
      { conflictPolicy: "replace" as const },
    ]) {
      const result = await service.importCollection(deepSample(), options)
      expect(result.status).toBe("failed")
      if (result.status === "failed") {
        expect(result.issues[0]?.code).toBe("PERSISTENCE_FAILURE")
        expect(result.issues[0]?.message).toContain("Disk full")
      }
    }
  })

  it("deepSample uses the current document version", () => {
    expect(deepSample().version).toBe(CURRENT_COLLECTION_VERSION)
  })
})
