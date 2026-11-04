import "fake-indexeddb/auto"

import { afterEach, describe, expect, it, vi } from "vitest"
import { CollectionService } from "@/application/collection/collection-service"
import { EntryService } from "@/application/collection/entry-service"
import { NestedCollectionService } from "@/application/collection/nested-collection-service"
import { CURRENT_COLLECTION_VERSION } from "@/domain/collection/constants"
import {
  CollectionNotFoundError,
  EntryNotFoundError,
  TerminalEntryError,
} from "@/domain/collection/errors"
import type { Collection } from "@/domain/collection/types"
import {
  deleteTestDatabases,
  testRepository,
} from "@/testing/collection-testing"
import { NavigationError, NavigationNotOpenError } from "./navigation-errors"
import { NavigationService } from "./navigation-service"

afterEach(deleteTestDatabases)

interface Harness {
  repository: ReturnType<typeof testRepository>
  collections: CollectionService
  entries: EntryService
  nested: NestedCollectionService
  navigation: NavigationService
}

/*
 * Two branches:
 * - beta > b-one > deep (deep is terminal)
 * - dup > dup > leaf, reusing the entry ID "dup" in two different collections
 */
function fixture(): Collection {
  return {
    version: CURRENT_COLLECTION_VERSION,
    id: "root",
    name: "Root",
    entries: [
      {
        id: "dup",
        name: "Dup",
        collection: {
          version: CURRENT_COLLECTION_VERSION,
          id: "dup-inner",
          name: "Dup Inner",
          entries: [
            {
              id: "dup",
              name: "Dup Again",
              collection: {
                version: CURRENT_COLLECTION_VERSION,
                id: "dup-deep",
                name: "Dup Deep",
                entries: [{ id: "leaf", name: "Leaf" }],
              },
            },
          ],
        },
      },
      { id: "alpha", name: "Alpha" },
      {
        id: "beta",
        name: "Beta",
        collection: {
          version: CURRENT_COLLECTION_VERSION,
          id: "beta-inner",
          name: "Beta Inner",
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

async function harness(): Promise<Harness> {
  const repository = testRepository()
  await repository.create(fixture())
  return {
    repository,
    collections: new CollectionService(repository),
    entries: new EntryService(repository),
    nested: new NestedCollectionService(repository),
    navigation: new NavigationService(repository),
  }
}

function currentCollection(navigation: NavigationService): Collection {
  return navigation.getState()?.currentCollection as Collection
}

function stateOf(navigation: NavigationService) {
  return navigation.getState() as NonNullable<
    ReturnType<NavigationService["getState"]>
  >
}

describe("NavigationService", () => {
  it("requires a collection to be open before navigating", async () => {
    const { navigation } = await harness()

    expect(() => navigation.getState()).not.toThrow()
    await expect(navigation.enter("beta")).rejects.toThrowError(
      NavigationNotOpenError
    )
    await expect(navigation.goBack()).rejects.toThrowError(
      NavigationNotOpenError
    )
    await expect(navigation.goToRoot()).rejects.toThrowError(
      NavigationNotOpenError
    )
    await expect(navigation.goToDepth(0)).rejects.toThrowError(
      NavigationNotOpenError
    )
  })

  it("opens a root collection", async () => {
    const { navigation } = await harness()

    await navigation.openRoot("root")

    const state = stateOf(navigation)
    expect(state.rootCollectionId).toBe("root")
    expect(state.rootCollection.id).toBe("root")
    expect(state.currentCollection.id).toBe("root")
    expect(state.currentCollection.name).toBe("Root")
    expect(state.depth).toBe(0)
    expect(state.path).toEqual([])
    expect(state.parentEntry).toBeUndefined()
    expect(state.canGoBack).toBe(false)
  })

  it("rejects opening an unknown collection", async () => {
    const { navigation } = await harness()

    await expect(navigation.openRoot("missing")).rejects.toThrowError(
      CollectionNotFoundError
    )
    expect(navigation.getState()).toBeUndefined()
  })

  it("replaces an open collection when asked to open another root", async () => {
    const { repository, navigation } = await harness()
    await repository.create({
      version: CURRENT_COLLECTION_VERSION,
      id: "other",
      name: "Other",
      entries: [{ id: "o-one", name: "O One" }],
    })
    await navigation.openRoot("root")
    await navigation.enter("beta")

    await navigation.openRoot("other")

    const state = stateOf(navigation)
    expect(state.rootCollectionId).toBe("other")
    expect(state.depth).toBe(0)
    expect(state.currentCollection.name).toBe("Other")
  })

  it("enters a nested collection", async () => {
    const { navigation } = await harness()
    await navigation.openRoot("root")

    await navigation.enter("beta")

    const state = stateOf(navigation)
    expect(state.depth).toBe(1)
    expect(state.currentCollection.id).toBe("beta-inner")
    expect(state.parentEntry?.id).toBe("beta")
    expect(state.parentEntry?.name).toBe("Beta")
    expect(state.canGoBack).toBe(true)
    expect(state.path).toHaveLength(1)
    const step = state.path[0]
    expect(step?.entry.id).toBe("beta")
    expect(step?.entry.name).toBe("Beta")
    expect(step?.collection.id).toBe("beta-inner")
    expect(step?.collection.name).toBe("Beta Inner")
  })

  it("enters collections several levels deep with correct depth tracking", async () => {
    const { navigation } = await harness()
    await navigation.openRoot("root")

    await navigation.enter("dup")
    expect(stateOf(navigation).depth).toBe(1)

    const state = stateOf(navigation)
    expect(state.currentCollection.id).toBe("dup-inner")
    await navigation.enter("dup")
    expect(stateOf(navigation).depth).toBe(2)
    expect(currentCollection(navigation).id).toBe("dup-deep")
  })

  it("tracks the breadcrumb path across levels", async () => {
    const { navigation } = await harness()
    await navigation.openRoot("root")

    await navigation.enter("beta")
    await navigation.enter("b-one")

    const state = stateOf(navigation)
    expect(state.depth).toBe(2)
    expect(state.path.map((step) => step.entry.id)).toEqual(["beta", "b-one"])
    expect(state.path.map((step) => step.collection.id)).toEqual([
      "beta-inner",
      "b-one-inner",
    ])
    expect(state.parentEntry?.id).toBe("b-one")
    expect(state.canGoBack).toBe(true)
  })

  it("rejects entering terminal entries, leaving navigation unchanged", async () => {
    const { navigation } = await harness()
    await navigation.openRoot("root")
    const before = navigation.getState()

    await expect(navigation.enter("alpha")).rejects.toThrowError(
      TerminalEntryError
    )

    expect(navigation.getState()).toBe(before)
  })

  it("rejects entering deep terminal entries and unknown entries", async () => {
    const { navigation } = await harness()
    await navigation.openRoot("root")
    await navigation.enter("beta")
    await navigation.enter("b-one")

    await expect(navigation.enter("deep")).rejects.toThrowError(
      TerminalEntryError
    )
    await expect(navigation.enter("nope")).rejects.toThrowError(
      EntryNotFoundError
    )
    expect(currentCollection(navigation).id).toBe("b-one-inner")
  })

  it("navigates backward one level at a time", async () => {
    const { navigation } = await harness()
    await navigation.openRoot("root")
    await navigation.enter("beta")
    await navigation.enter("b-one")

    await navigation.goBack()

    let state = stateOf(navigation)
    expect(state.depth).toBe(1)
    expect(state.currentCollection.id).toBe("beta-inner")
    expect(state.parentEntry?.id).toBe("beta")

    await navigation.goBack()

    state = stateOf(navigation)
    expect(state.depth).toBe(0)
    expect(state.currentCollection.id).toBe("root")
    expect(state.parentEntry).toBeUndefined()
    expect(state.canGoBack).toBe(false)
  })

  it("does nothing when navigating backward at the root", async () => {
    const { navigation } = await harness()
    await navigation.openRoot("root")

    await navigation.goBack()
    await navigation.goBack()

    const state = stateOf(navigation)
    expect(state.depth).toBe(0)
    expect(state.currentCollection.id).toBe("root")
  })

  it("navigates directly to the root", async () => {
    const { navigation } = await harness()
    await navigation.openRoot("root")
    await navigation.enter("beta")
    await navigation.enter("b-one")

    await navigation.goToRoot()

    const state = stateOf(navigation)
    expect(state.depth).toBe(0)
    expect(state.currentCollection.id).toBe("root")
    expect(state.path).toEqual([])
    expect(state.parentEntry).toBeUndefined()
  })

  it("navigates to an intermediate ancestor", async () => {
    const { navigation } = await harness()
    await navigation.openRoot("root")
    await navigation.enter("beta")
    await navigation.enter("b-one")

    await navigation.goToDepth(1)

    const state = stateOf(navigation)
    expect(state.depth).toBe(1)
    expect(state.currentCollection.id).toBe("beta-inner")
    expect(state.parentEntry?.id).toBe("beta")

    await navigation.goToDepth(0)
    expect(currentCollection(navigation).id).toBe("root")
  })

  it("rejects navigating to a depth without an ancestor", async () => {
    const { navigation } = await harness()
    await navigation.openRoot("root")
    await navigation.enter("beta")

    await expect(navigation.goToDepth(2)).rejects.toThrowError(NavigationError)
    await expect(navigation.goToDepth(-1)).rejects.toThrowError(NavigationError)
    expect(currentCollection(navigation).id).toBe("beta-inner")
  })

  it("handles entry IDs repeated in different parent collections", async () => {
    const { navigation } = await harness()
    await navigation.openRoot("root")

    await navigation.enter("dup")
    expect(stateOf(navigation).path.map((step) => step.entry.id)).toEqual([
      "dup",
    ])

    await navigation.enter("dup")
    const state = stateOf(navigation)
    expect(state.depth).toBe(2)
    expect(state.path.map((step) => step.entry.id)).toEqual(["dup", "dup"])
    expect(state.currentCollection.id).toBe("dup-deep")
  })

  it("freezes the published state", async () => {
    const { navigation } = await harness()
    await navigation.openRoot("root")
    await navigation.enter("beta")

    const state = stateOf(navigation)
    expect(Object.isFrozen(state)).toBe(true)
    expect(Object.isFrozen(state.path)).toBe(true)
  })

  it("reflects collection edits after revalidate", async () => {
    const { navigation, nested, entries } = await harness()
    await navigation.openRoot("root")
    await navigation.enter("beta")

    await entries.editEntry(
      { collectionId: "root", entryPath: [], entryId: "beta" },
      { name: "Beta Renamed" }
    )
    await nested.editNestedCollection(
      { collectionId: "root", entryPath: [], entryId: "beta" },
      { name: "Beta Inner Renamed" }
    )
    await navigation.revalidate()

    const state = stateOf(navigation)
    expect(state.depth).toBe(1)
    expect(state.currentCollection.name).toBe("Beta Inner Renamed")
    expect(state.path[0]?.entry.name).toBe("Beta Renamed")
    expect(state.path[0]?.collection.name).toBe("Beta Inner Renamed")
  })

  it("returns to the nearest valid ancestor when the parent entry is deleted", async () => {
    const { navigation, entries } = await harness()
    await navigation.openRoot("root")
    await navigation.enter("beta")
    await navigation.enter("b-one")

    await entries.deleteEntry({
      collectionId: "root",
      entryPath: ["beta"],
      entryId: "b-one",
    })
    await navigation.revalidate()

    const state = stateOf(navigation)
    expect(state.depth).toBe(1)
    expect(state.currentCollection.id).toBe("beta-inner")
    expect(state.path).toHaveLength(1)
    expect(state.parentEntry?.id).toBe("beta")
  })

  it("returns to the nearest valid ancestor when intermediate navigation is broken", async () => {
    const { navigation, entries } = await harness()
    await navigation.openRoot("root")
    await navigation.enter("beta")
    await navigation.enter("b-one")

    await entries.deleteEntry({
      collectionId: "root",
      entryPath: [],
      entryId: "beta",
    })
    await navigation.revalidate()

    const state = stateOf(navigation)
    expect(state.depth).toBe(0)
    expect(state.currentCollection.id).toBe("root")
    expect(state.path).toEqual([])
  })

  it("returns to the nearest valid ancestor when a nested collection is removed", async () => {
    const { navigation, nested } = await harness()
    await navigation.openRoot("root")
    await navigation.enter("beta")
    await navigation.enter("b-one")

    await nested.removeNestedCollection({
      collectionId: "root",
      entryPath: ["beta"],
      entryId: "b-one",
    })
    await navigation.revalidate()

    const state = stateOf(navigation)
    expect(state.depth).toBe(1)
    expect(state.currentCollection.id).toBe("beta-inner")
  })

  it("clears navigation when the root collection is deleted", async () => {
    const { navigation, collections } = await harness()
    await navigation.openRoot("root")
    await navigation.enter("beta")

    await collections.deleteCollection("root")
    await navigation.revalidate()

    expect(navigation.getState()).toBeUndefined()
  })

  it("clears navigation when the root collection disappears without revalidate", async () => {
    const { navigation, collections } = await harness()
    await navigation.openRoot("root")
    await navigation.enter("beta")

    await collections.deleteCollection("root")
    await expect(navigation.enter("dup")).rejects.toThrowError(
      CollectionNotFoundError
    )
    expect(navigation.getState()).toBeUndefined()
  })

  it("does not mutate collection documents", async () => {
    const { repository, navigation } = await harness()
    await navigation.openRoot("root")
    await navigation.enter("dup")
    await navigation.enter("dup")
    await navigation.goBack()
    await navigation.goToRoot()

    // Snapshots handed out are detached clones; mangling them must not
    // corrupt the stored document or the navigation state.
    currentCollection(navigation).entries.push({ id: "injected", name: "X" })
    expect(await repository.get("root")).toEqual(fixture())
  })

  it("notifies subscribers on every commit and stops after unsubscribe", async () => {
    const { navigation, collections } = await harness()
    const listener = vi.fn()
    const unsubscribe = navigation.subscribe(listener)

    await navigation.openRoot("root")
    await navigation.enter("beta")
    expect(listener).toHaveBeenCalledTimes(2)
    expect(listener.mock.lastCall?.[0]?.depth).toBe(1)

    unsubscribe()
    await collections.deleteCollection("root")
    await navigation.revalidate()
    expect(listener).toHaveBeenCalledTimes(2)

    expect(navigation.getState()).toBeUndefined()
  })
})
