import { beforeEach, describe, expect, it } from "vitest"
import { CollectionService } from "@/application/collection/collection-service"
import { EntryService } from "@/application/collection/entry-service"
import { NavigationService } from "@/application/navigation/navigation-service"
import { SelectionService } from "@/application/selection/selection-service"
import { layoutWheel } from "@/lib/wheel-geometry"
import { testRepository } from "@/testing/collection-testing"

/**
 * Drives the exact sequence the Phase 2 editor performs, through the real
 * services, to confirm the UI's assumptions hold.
 */
describe("editor flow", () => {
  let repository: ReturnType<typeof testRepository>
  let collections: CollectionService
  let entries: EntryService
  let navigation: NavigationService

  beforeEach(() => {
    repository = testRepository()
    collections = new CollectionService(repository)
    entries = new EntryService(repository)
    navigation = new NavigationService(repository)
  })

  it("builds a wheel from nothing and spins it", async () => {
    const created = await collections.createCollection({ name: "Dinner" })
    await navigation.openRoot(created.id)
    const parent = { collectionId: created.id, entryPath: [] }

    const pizza = await entries.addEntry(parent, { name: "Pizza" })
    await entries.addEntry(parent, { name: "Ramen" })
    const salad = await entries.addEntry(parent, { name: "Salad" })
    await navigation.revalidate()

    let state = navigation.getState()
    expect(state?.currentCollection.entries.map((e) => e.name)).toEqual([
      "Pizza",
      "Ramen",
      "Salad",
    ])

    // Weight, as the entry dialog sets it.
    await entries.setEntryWeight({ ...parent, entryId: pizza }, 3)
    // Disable, as the row switch does.
    await entries.setEntryEnabled({ ...parent, entryId: salad }, false)
    await navigation.revalidate()
    state = navigation.getState()

    const layout = layoutWheel(state?.currentCollection.entries ?? [])
    expect(layout.disabledCount).toBe(1)
    expect(layout.segments.map((s) => s.entry.name)).toEqual(["Pizza", "Ramen"])
    expect(layout.segments[0].share).toBeCloseTo(0.75)
    expect(layout.segments[0].sweepDeg).toBeCloseTo(270)

    // The disabled entry can never be drawn.
    const selection = new SelectionService()
    for (let i = 0; i < 40; i++) {
      const outcome = await selection.select(
        state?.currentCollection ?? created
      )
      expect(outcome.kind).toBe("selected")
      if (outcome.kind === "selected") {
        expect(outcome.result.entry.name).not.toBe("Salad")
      }
    }
  })

  it("reorders via the index arithmetic the move action uses", async () => {
    const created = await collections.createCollection({ name: "Order" })
    const parent = { collectionId: created.id, entryPath: [] }
    for (const name of ["a", "b", "c"]) {
      await entries.addEntry(parent, { name })
    }
    await navigation.openRoot(created.id)

    const move = async (entryId: string, direction: -1 | 1) => {
      const current = navigation.getState()?.currentCollection.entries ?? []
      const order = current.map((e) => e.id)
      const from = order.indexOf(entryId)
      const to = from + direction
      const reordered = [...order]
      const [moved] = reordered.splice(from, 1)
      reordered.splice(to, 0, moved)
      await entries.reorderEntries(parent, reordered)
      await navigation.revalidate()
    }

    const ids = (navigation.getState()?.currentCollection.entries ?? []).map(
      (e) => e.id
    )
    await move(ids[2], -1)
    expect(
      navigation.getState()?.currentCollection.entries.map((e) => e.name)
    ).toEqual(["a", "c", "b"])

    await move(ids[2], -1)
    expect(
      navigation.getState()?.currentCollection.entries.map((e) => e.name)
    ).toEqual(["c", "a", "b"])

    await move(ids[2], 1)
    expect(
      navigation.getState()?.currentCollection.entries.map((e) => e.name)
    ).toEqual(["a", "c", "b"])
  })

  it("clears a description when the dialog submits an empty string", async () => {
    const created = await collections.createCollection({
      name: "Desc",
      description: "original",
    })
    const parent = { collectionId: created.id, entryPath: [] }
    const id = await entries.addEntry(parent, {
      name: "e",
      description: "original",
    })

    await entries.editEntry(
      { ...parent, entryId: id },
      {
        name: "renamed",
        description: null,
      }
    )
    await collections.editCollectionDescription(created.id, null)

    const stored = await collections.getCollection(created.id)
    expect(stored?.description).toBeUndefined()
    expect(stored?.entries[0].name).toBe("renamed")
    expect(stored?.entries[0].description).toBeUndefined()
  })

  it("keeps duplicate and delete independent of each other", async () => {
    const created = await collections.createCollection({ name: "Dup" })
    const parent = { collectionId: created.id, entryPath: [] }
    const a = await entries.addEntry(parent, { name: "a", weight: 2 })
    await entries.addEntry(parent, { name: "b" })

    const copyId = await entries.duplicateEntry({ ...parent, entryId: a })
    let stored = await collections.getCollection(created.id)
    // The copy is inserted directly after the original and keeps its weight.
    expect(stored?.entries.map((e) => e.name)).toEqual(["a", "a", "b"])
    expect(stored?.entries[1].id).toBe(copyId)
    expect(stored?.entries[1].weight).toBe(2)

    await entries.deleteEntry({ ...parent, entryId: a })
    stored = await collections.getCollection(created.id)
    expect(stored?.entries.map((e) => e.id)).toEqual([
      copyId,
      stored?.entries[1].id,
    ])
  })
})
