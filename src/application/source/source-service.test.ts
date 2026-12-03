// Must be evaluated before anything that pulls in Dexie: Dexie snapshots
// globalThis.indexedDB when its module is first evaluated, so installing the
// fake afterwards leaves it holding undefined.
import "fake-indexeddb/auto"

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CollectionImportService } from "@/application/collection/collection-import-service"
import { CollectionService } from "@/application/collection/collection-service"
import { EntryService } from "@/application/collection/entry-service"
import type { Collection } from "@/domain/collection/types"
import { SourceFetchError, SourceNotFoundError } from "@/domain/source/errors"
import { DexieCollectionSourceRepository } from "@/infrastructure/db/dexie-collection-source-repository"
import { InvalidJsonError } from "@/infrastructure/files/json-document"
import {
  deleteTestDatabases,
  testRepository,
} from "@/testing/collection-testing"
import { SourceService } from "./source-service"

afterEach(deleteTestDatabases)

function remoteDocument(overrides: Partial<Collection> = {}): Collection {
  return {
    version: "1.0",
    id: "remote-id",
    name: "Remote",
    entries: [
      { id: "a", name: "Alpha" },
      { id: "b", name: "Beta", weight: 2 },
    ],
    ...overrides,
  }
}

describe("SourceService", () => {
  let collectionRepository: ReturnType<typeof testRepository>
  let sourceRepository: DexieCollectionSourceRepository
  let collections: CollectionService
  let imports: CollectionImportService
  let clock: number

  beforeEach(() => {
    collectionRepository = testRepository()
    sourceRepository = new DexieCollectionSourceRepository(
      collectionRepository.databaseName
    )
    collections = new CollectionService(collectionRepository)
    imports = new CollectionImportService(collectionRepository)
    clock = 1_000
  })

  const build = (fetchJson: (url: string) => Promise<unknown>) =>
    new SourceService(sourceRepository, imports, {
      fetchJson,
      now: () => clock,
    })

  const registered = async (fetchJson: (url: string) => Promise<unknown>) => {
    const created = await collections.createCollection({ name: "Tracked" })
    const service = build(fetchJson)
    await service.register(created.id, "https://example.com/wheel.json")
    return { service, collectionId: created.id }
  }

  it("registers a source and lists it", async () => {
    const { service, collectionId } = await registered(async () =>
      remoteDocument()
    )

    const listed = await service.list()
    expect(listed).toHaveLength(1)
    expect(listed[0]).toMatchObject({
      collectionId,
      url: "https://example.com/wheel.json",
      lastFetchedAt: 1_000,
    })
    expect(listed[0].lastError).toBeUndefined()
  })

  it("forgets a source without deleting the collection", async () => {
    const { service, collectionId } = await registered(async () =>
      remoteDocument()
    )

    await service.forget(collectionId)

    expect(await service.get(collectionId)).toBeUndefined()
    expect(await collections.getCollection(collectionId)).toBeDefined()
  })

  it("rejects refreshing something that is not registered", async () => {
    const service = build(async () => remoteDocument())

    await expect(service.refresh("nope")).rejects.toThrow(SourceNotFoundError)
  })

  it("replaces the collection with the fetched document", async () => {
    const { service, collectionId } = await registered(async () =>
      remoteDocument({ name: "Renamed upstream" })
    )
    clock = 2_000

    const result = await service.refresh(collectionId)

    expect(result.status).toBe("refreshed")
    const stored = await collections.getCollection(collectionId)
    expect(stored?.name).toBe("Renamed upstream")
    expect(stored?.entries.map((e) => e.name)).toEqual(["Alpha", "Beta"])
    expect(stored?.entries[1].weight).toBe(2)
  })

  it("keeps the registered id even when the remote document changes its own", async () => {
    const { service, collectionId } = await registered(async () =>
      remoteDocument({ id: "upstream-renamed-itself" })
    )

    const result = await service.refresh(collectionId)

    expect(result.status).toBe("refreshed")
    // The source record, navigation and history all hang off this id.
    expect(await collections.getCollection(collectionId)).toBeDefined()
    expect(
      await collections.getCollection("upstream-renamed-itself")
    ).toBeUndefined()
    expect((await collections.listCollections()).map((c) => c.id)).toEqual([
      collectionId,
    ])
  })

  it("advances the timestamp and clears a previous error on success", async () => {
    let fail = true
    const { service, collectionId } = await registered(async () => {
      if (fail) {
        throw new SourceFetchError("https://example.com/wheel.json", "boom")
      }
      return remoteDocument()
    })

    await service.refresh(collectionId)
    expect((await service.get(collectionId))?.lastError).toBe("boom")

    fail = false
    clock = 5_000
    await service.refresh(collectionId)

    const source = await service.get(collectionId)
    expect(source?.lastError).toBeUndefined()
    expect(source?.lastFetchedAt).toBe(5_000)
  })

  describe("a failed refresh never replaces the cached document", () => {
    /**
     * The invariant this service exists to protect: whatever goes wrong,
     * the last document that validated stays exactly as it was.
     */
    const cases: Array<{
      name: string
      fetchJson: () => Promise<unknown>
      code: string
    }> = [
      {
        name: "the host is unreachable or blocks CORS",
        fetchJson: async () => {
          throw new SourceFetchError("https://example.com/wheel.json", "CORS")
        },
        code: "FETCH_FAILED",
      },
      {
        name: "the body is not JSON",
        fetchJson: async () => {
          throw new InvalidJsonError("Unexpected token <")
        },
        code: "INVALID_DOCUMENT",
      },
      {
        name: "the document is structurally invalid",
        fetchJson: async () => ({ version: "1.0", id: "x", entries: [] }),
        code: "INVALID_DOCUMENT",
      },
      {
        name: "entry ids are not unique",
        fetchJson: async () =>
          remoteDocument({
            entries: [
              { id: "dup", name: "One" },
              { id: "dup", name: "Two" },
            ],
          }),
        code: "INVALID_DOCUMENT",
      },
      {
        name: "the version is from the future",
        fetchJson: async () => remoteDocument({ version: "9.9" }),
        code: "UNSUPPORTED_VERSION",
      },
      {
        name: "the response is not an object at all",
        fetchJson: async () => ["not", "a", "document"],
        code: "INVALID_DOCUMENT",
      },
    ]

    for (const testCase of cases) {
      it(`survives: ${testCase.name}`, async () => {
        const created = await collections.createCollection({
          name: "Cached",
          entries: [{ id: "keep", name: "Keep me" }],
        })
        const before = await collections.getCollection(created.id)
        const service = build(testCase.fetchJson)
        await service.register(created.id, "https://example.com/wheel.json")
        clock = 9_999

        const result = await service.refresh(created.id)

        expect(result.status).toBe("failed")
        if (result.status === "failed") {
          expect(result.issues[0].code).toBe(testCase.code)
          expect(result.issues[0].message).toBeTruthy()
        }
        // Untouched, byte for byte.
        expect(await collections.getCollection(created.id)).toEqual(before)
        // And the successful-fetch timestamp did not move.
        const source = await service.get(created.id)
        expect(source?.lastFetchedAt).toBe(1_000)
        expect(source?.lastError).toBeTruthy()
      })
    }
  })

  it("overwrites local edits, which is why callers must warn first", async () => {
    const entries = new EntryService(collectionRepository)
    const { service, collectionId } = await registered(async () =>
      remoteDocument()
    )
    await service.refresh(collectionId)

    // A local edit to a tracked collection.
    await entries.setEntryEnabled(
      { collectionId, entryPath: [], entryId: "a" },
      false
    )
    expect(
      (await collections.getCollection(collectionId))?.entries[0].enabled
    ).toBe(false)

    await service.refresh(collectionId)

    // Decision 3: no override store, so the edit is gone.
    expect(
      (await collections.getCollection(collectionId))?.entries[0].enabled
    ).toBeUndefined()
  })

  it("only fetches when asked", async () => {
    const fetchJson = vi.fn(async () => remoteDocument())
    const created = await collections.createCollection({ name: "Quiet" })
    const service = build(fetchJson)

    await service.register(created.id, "https://example.com/wheel.json")
    await service.list()
    await service.get(created.id)

    expect(fetchJson).not.toHaveBeenCalled()

    await service.refresh(created.id)
    expect(fetchJson).toHaveBeenCalledTimes(1)
  })

  it("keeps sources for different collections independent", async () => {
    const one = await collections.createCollection({ name: "One" })
    const two = await collections.createCollection({ name: "Two" })
    const service = build(async () => remoteDocument())

    await service.register(one.id, "https://example.com/one.json")
    clock = 3_000
    await service.register(two.id, "https://example.com/two.json")

    const listed = await service.list()
    // Newest fetch first.
    expect(listed.map((s) => s.collectionId)).toEqual([two.id, one.id])

    await service.forget(one.id)
    expect((await service.list()).map((s) => s.collectionId)).toEqual([two.id])
  })
})
