import { beforeEach, describe, expect, it } from "vitest"
import { CollectionService } from "@/application/collection/collection-service"
import { EntryService } from "@/application/collection/entry-service"
import { NestedCollectionService } from "@/application/collection/nested-collection-service"
import { NavigationService } from "@/application/navigation/navigation-service"
import { SelectionService } from "@/application/selection/selection-service"
import { parseCollectionDocument } from "@/domain/collection/validation"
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

/**
 * Phase 3: the nesting operations exactly as the editor performs them.
 */
describe("nesting flow", () => {
  let repository: ReturnType<typeof testRepository>
  let collections: CollectionService
  let entries: EntryService
  let navigation: NavigationService
  let nested: NestedCollectionService

  beforeEach(() => {
    repository = testRepository()
    collections = new CollectionService(repository)
    entries = new EntryService(repository)
    navigation = new NavigationService(repository)
    nested = new NestedCollectionService(repository)
  })

  const root = async (name = "Root") => {
    const created = await collections.createCollection({ name })
    await navigation.openRoot(created.id)
    return {
      id: created.id,
      parent: { collectionId: created.id, entryPath: [] },
    }
  }

  it("turns a plain entry into a wheel, then builds inside it", async () => {
    const { id, parent } = await root()
    const entryId = await entries.addEntry(parent, { name: "Italian" })

    await nested.convertEntryToNested(
      { ...parent, entryId },
      {
        name: "Italian",
      }
    )
    await navigation.revalidate()

    let state = navigation.getState()
    expect(state?.currentCollection.entries[0].collection).toBeDefined()
    // The inner wheel takes the entry's name, as the UI passes it.
    expect(state?.currentCollection.entries[0].collection?.name).toBe("Italian")

    // Descend and add entries at depth 1.
    await navigation.enter(entryId)
    const inner = { collectionId: id, entryPath: [entryId] }
    await entries.addEntry(inner, { name: "Pizza" })
    await entries.addEntry(inner, { name: "Pasta" })
    await navigation.revalidate()

    state = navigation.getState()
    expect(state?.depth).toBe(1)
    expect(state?.currentCollection.entries.map((e) => e.name)).toEqual([
      "Pizza",
      "Pasta",
    ])
    expect(state?.path.map((step) => step.entry.name)).toEqual(["Italian"])

    await navigation.goBack()
    expect(navigation.getState()?.depth).toBe(0)
  })

  it("nests several levels deep", async () => {
    const { id, parent } = await root()
    const a = await entries.addEntry(parent, { name: "A" })
    await nested.convertEntryToNested({ ...parent, entryId: a }, { name: "A" })

    const level1 = { collectionId: id, entryPath: [a] }
    const b = await entries.addEntry(level1, { name: "B" })
    await nested.convertEntryToNested({ ...level1, entryId: b }, { name: "B" })

    const level2 = { collectionId: id, entryPath: [a, b] }
    await entries.addEntry(level2, { name: "C" })

    await navigation.revalidate()
    await navigation.enter(a)
    await navigation.enter(b)

    const state = navigation.getState()
    expect(state?.depth).toBe(2)
    expect(state?.currentCollection.entries.map((e) => e.name)).toEqual(["C"])
    expect(state?.path.map((step) => step.entry.name)).toEqual(["A", "B"])
  })

  it("refuses to give an entry a second wheel", async () => {
    const { parent } = await root()
    const entryId = await entries.addEntry(parent, { name: "One" })
    await nested.convertEntryToNested({ ...parent, entryId }, { name: "One" })

    await expect(
      nested.convertEntryToNested({ ...parent, entryId }, { name: "One" })
    ).rejects.toThrow()
  })

  it("removes an inner wheel, keeping the entry and its other properties", async () => {
    const { id, parent } = await root()
    const entryId = await entries.addEntry(parent, {
      name: "Keep me",
      weight: 4,
      enabled: false,
    })
    await nested.convertEntryToNested(
      { ...parent, entryId },
      { name: "Keep me" }
    )
    await entries.addEntry(
      { collectionId: id, entryPath: [entryId] },
      { name: "Doomed" }
    )

    await nested.removeNestedCollection({ ...parent, entryId })

    const stored = await collections.getCollection(id)
    const entry = stored?.entries[0]
    expect(entry?.collection).toBeUndefined()
    expect(entry?.name).toBe("Keep me")
    expect(entry?.weight).toBe(4)
    expect(entry?.enabled).toBe(false)
  })

  it("lands navigation on the nearest valid ancestor when the wheel it was inside is removed", async () => {
    const { parent } = await root()
    const entryId = await entries.addEntry(parent, { name: "Inner" })
    await nested.convertEntryToNested({ ...parent, entryId }, { name: "Inner" })
    await navigation.revalidate()
    await navigation.enter(entryId)
    expect(navigation.getState()?.depth).toBe(1)

    await nested.removeNestedCollection({ ...parent, entryId })
    await navigation.revalidate()

    expect(navigation.getState()?.depth).toBe(0)
  })

  it("renames the inner wheel along with its entry", async () => {
    const { id, parent } = await root()
    const entryId = await entries.addEntry(parent, { name: "Old" })
    const ref = { ...parent, entryId }
    await nested.convertEntryToNested(ref, { name: "Old" })

    // The editor's save path: rename the entry, then the wheel with it.
    await entries.editEntry(ref, { name: "New" })
    await nested.editNestedCollection(ref, { name: "New" })

    const stored = await collections.getCollection(id)
    expect(stored?.entries[0].name).toBe("New")
    expect(stored?.entries[0].collection?.name).toBe("New")
  })

  it("selects a nesting entry without descending into it", async () => {
    const { parent } = await root()
    const entryId = await entries.addEntry(parent, { name: "Only" })
    await nested.convertEntryToNested({ ...parent, entryId }, { name: "Only" })
    await entries.addEntry(
      { collectionId: parent.collectionId, entryPath: [entryId] },
      { name: "Hidden" }
    )
    await navigation.revalidate()

    const state = navigation.getState()
    const selection = new SelectionService()
    const outcome = await selection.select(
      state?.currentCollection ?? {
        version: "1.0",
        id: "x",
        name: "x",
        entries: [],
      }
    )

    // Decision 2: the engine reports the nesting entry and never walks in.
    expect(outcome.kind).toBe("selected")
    if (outcome.kind === "selected") {
      expect(outcome.result.entry.name).toBe("Only")
      // The result carries the subtree, which is what lets the UI offer
      // "Spin inside" rather than guessing.
      expect(outcome.result.entry.collection?.entries[0].name).toBe("Hidden")
    }
    expect(navigation.getState()?.depth).toBe(0)
  })

  it("keeps entries with the same id in different wheels distinct", async () => {
    const { id, parent } = await root()
    const a = await entries.addEntry(parent, { name: "Branch A" })
    const b = await entries.addEntry(parent, { name: "Branch B" })
    await nested.convertEntryToNested({ ...parent, entryId: a }, { name: "A" })
    await nested.convertEntryToNested({ ...parent, entryId: b }, { name: "B" })

    await entries.addEntry(
      { collectionId: id, entryPath: [a] },
      { name: "in A" }
    )
    await entries.addEntry(
      { collectionId: id, entryPath: [b] },
      { name: "in B" }
    )
    await navigation.revalidate()

    await navigation.enter(a)
    expect(
      navigation.getState()?.currentCollection.entries.map((e) => e.name)
    ).toEqual(["in A"])
    await navigation.goToRoot()
    await navigation.enter(b)
    expect(
      navigation.getState()?.currentCollection.entries.map((e) => e.name)
    ).toEqual(["in B"])
  })

  it("exports a converted wheel as a valid nested document", async () => {
    const { id, parent } = await root("Exportable")
    const entryId = await entries.addEntry(parent, { name: "Sub" })
    await nested.convertEntryToNested({ ...parent, entryId }, { name: "Sub" })
    await entries.addEntry(
      { collectionId: id, entryPath: [entryId] },
      { name: "Leaf" }
    )

    const stored = await collections.getCollection(id)
    const parsed = parseCollectionDocument(structuredClone(stored))

    expect(parsed.success).toBe(true)
    expect(stored?.entries[0].collection?.version).toBe("1.0")
  })
})
