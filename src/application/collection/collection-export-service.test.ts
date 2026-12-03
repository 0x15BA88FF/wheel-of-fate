import { afterEach, describe, expect, it } from "vitest"
import { CollectionNotFoundError } from "@/domain/collection/errors"
import type { Collection } from "@/domain/collection/types"
import { parseJsonDocument } from "@/infrastructure/files/json-document"
import {
  deleteTestDatabases,
  nestedCollection,
  testRepository,
} from "@/testing/collection-testing"
import {
  CollectionExportService,
  collectionExportFilename,
} from "./collection-export-service"

afterEach(deleteTestDatabases)

function nestedSample(): Collection {
  return {
    version: "1.0",
    id: "root",
    name: "Research",
    description: "Topics I want to investigate.",
    entries: [
      {
        id: "philosophy",
        name: "Philosophy",
        enabled: false,
        collection: {
          version: "1.0",
          id: "philosophy-inner",
          name: "Philosophy",
          entries: [
            {
              id: "epistemology",
              name: "Epistemology",
              weight: 3,
              collection: {
                version: "1.0",
                id: "epistemology-inner",
                name: "Epistemology",
                entries: [{ id: "knowledge", name: "What is knowledge?" }],
              },
            },
            { id: "metaphysics", name: "Metaphysics" },
          ],
        },
      },
      { id: "mathematics", name: "Mathematics", weight: 2, enabled: true },
    ],
  }
}

describe("CollectionExportService", () => {
  it("exports the complete collection as valid, readable JSON", async () => {
    const repository = testRepository()
    await repository.create(nestedSample())
    const service = new CollectionExportService(repository)

    const exported = await service.exportCollection("root")
    const parsed = parseJsonDocument(exported.json)

    expect(parsed).toEqual(nestedSample())
    expect(exported.json.startsWith('{\n  "version":')).toBe(true)
    expect(exported.json.endsWith("}\n")).toBe(true)
    expect(exported.filename).toBe("research.json")
  })

  it("exports the complete hierarchy, IDs, settings and version", async () => {
    const repository = testRepository()
    await repository.create(nestedSample())
    const service = new CollectionExportService(repository)

    const exported = await service.exportCollection("root")

    expect(exported.collection.version).toBe("1.0")
    const philosophy = exported.collection.entries[0]
    expect(philosophy?.id).toBe("philosophy")
    expect(philosophy?.enabled).toBe(false)
    expect(philosophy?.collection?.id).toBe("philosophy-inner")
    const epistemology = philosophy?.collection?.entries[0]
    expect(epistemology?.weight).toBe(3)
    expect(epistemology?.collection?.entries[0]?.name).toBe(
      "What is knowledge?"
    )
    expect(exported.collection.entries[1]?.weight).toBe(2)
  })

  it("exports deeply nested collections without losing depth", async () => {
    let current: Collection = {
      version: "1.0",
      id: "level-4",
      name: "Level 4",
      entries: [{ id: "leaf", name: "Leaf" }],
    }
    for (const level of [3, 2, 1]) {
      current = {
        version: "1.0",
        id: `level-${level}`,
        name: `Level ${level}`,
        entries: [
          { id: `mid-${level}`, name: `Mid ${level}`, collection: current },
        ],
      }
    }
    const repository = testRepository()
    await repository.create(current)
    const service = new CollectionExportService(repository)

    const exported = await service.exportCollection("level-1")
    // Follow the embedded chain four levels down.
    let node: Collection = exported.collection
    for (const level of [1, 2, 3, 4]) {
      expect(node.id).toBe(`level-${level}`)
      if (level < 4) {
        node = nestedCollection(node.entries[0])
      }
    }
    expect(node.entries[0].id).toBe("leaf")
    expect(parseJsonDocument(exported.json)).toEqual(current)
  })

  it("contains no persistence artifacts and can omit unknown internals", async () => {
    const repository = testRepository()
    await repository.create(nestedSample())
    const service = new CollectionExportService(repository)

    const exported = await service.exportCollection("root")
    const document = parseJsonDocument(exported.json) as Record<string, unknown>

    expect(Object.keys(document).sort()).toEqual([
      "description",
      "entries",
      "id",
      "name",
      "version",
    ]) // the document is exactly the collection schema content
  })

  it("does not modify the original collection during export", async () => {
    const repository = testRepository()
    await repository.create(nestedSample())
    const storedBefore = await repository.get("root")
    const service = new CollectionExportService(repository)

    const exported = await service.exportCollection("root")
    exported.collection.entries[0].name = "Sabotage"
    exported.collection.entries[0].collection?.entries.splice(0, 1)

    expect(await repository.get("root")).toEqual(storedBefore)
    const reexported = await service.exportCollection("root")
    expect(reexported.collection.entries[0].name).toBe("Philosophy")
  })

  it("rejects exporting an unknown collection", async () => {
    const service = new CollectionExportService(testRepository())

    await expect(service.exportCollection("missing")).rejects.toThrowError(
      CollectionNotFoundError
    )
  })
})

describe("collectionExportFilename", () => {
  it("derives a slug from the collection name", () => {
    expect(
      collectionExportFilename({
        version: "1.0",
        id: "x",
        name: "My Trip: Summer 2026!",
        entries: [],
      })
    ).toBe("my-trip-summer-2026.json")
  })

  it("falls back to a generic name", () => {
    expect(
      collectionExportFilename({
        version: "1.0",
        id: "x",
        name: "...",
        entries: [],
      })
    ).toBe("collection.json")
  })
})
