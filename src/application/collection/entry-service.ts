import { EntryOrderMismatchError } from "@/domain/collection/errors"
import type { CollectionRepository } from "@/domain/collection/repository"
import type { Entry } from "@/domain/collection/types"
import { createUuidGenerator, type IdGenerator } from "@/lib/id"
import type { CollectionRef, EntryRef } from "./addresses"
import {
  cloneEntryWithFreshIds,
  mutateStoredCollection,
  resolveCollectionRef,
  resolveEntryRef,
} from "./collection-tree"

export interface EntryServiceOptions {
  generateId?: IdGenerator
}

export interface NewEntryInput {
  name: string
  description?: string
  /** Stored explicitly; omitted values default to `true` at read time. */
  enabled?: boolean
  /** Stored explicitly; omitted values default to `1` at read time. */
  weight?: number
}

export interface EntryPatch {
  name?: string
  /** Set the description; pass `null` to remove the property. */
  description?: string | null
}

function orderEntries(
  entries: Entry[],
  orderedEntryIds: readonly string[]
): Entry[] {
  const counts = new Map<string, number>()
  for (const id of orderedEntryIds) {
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  const known = new Set(entries.map((entry) => entry.id))
  const unknownEntryIds = [...counts.keys()].filter((id) => !known.has(id))
  const missingEntryIds = entries
    .map((entry) => entry.id)
    .filter((id) => !requested(counts, id))
  const duplicateEntryIds = [...counts]
    .filter(([, count]) => count > 1)
    .map(([id]) => id)

  if (
    unknownEntryIds.length > 0 ||
    missingEntryIds.length > 0 ||
    duplicateEntryIds.length > 0
  ) {
    throw new EntryOrderMismatchError(
      unknownEntryIds,
      missingEntryIds,
      duplicateEntryIds
    )
  }

  const positioned: Entry[] = []
  for (const id of orderedEntryIds) {
    const entry = entries.find((candidate) => candidate.id === id)
    if (entry === undefined) {
      throw new EntryOrderMismatchError([id], [], [])
    }
    positioned.push(entry)
  }
  return positioned
}

function requested(counts: Map<string, number>, id: string): boolean {
  return counts.has(id)
}

/**
 * Application service for entry operations, working at arbitrary nesting
 * depth through `CollectionRef` / `EntryRef` addresses.
 */
export class EntryService {
  readonly #repository: CollectionRepository
  readonly #generateId: IdGenerator

  constructor(
    repository: CollectionRepository,
    options: EntryServiceOptions = {}
  ) {
    this.#repository = repository
    this.#generateId = options.generateId ?? createUuidGenerator()
  }

  /**
   * Adds a new entry to the collection addressed by `parent` and appends it
   * after the existing entries. Returns the new entry ID.
   */
  async addEntry(parent: CollectionRef, input: NewEntryInput): Promise<string> {
    let createdId = ""
    await mutateStoredCollection(
      this.#repository,
      parent.collectionId,
      (draft) => {
        const parentCollection = resolveCollectionRef(draft, parent)
        const entry: Entry = {
          id: this.#generateId(),
          name: input.name,
          ...(input.description === undefined
            ? {}
            : { description: input.description }),
          ...(input.enabled === undefined ? {} : { enabled: input.enabled }),
          ...(input.weight === undefined ? {} : { weight: input.weight }),
        }
        createdId = entry.id
        parentCollection.entries.push(entry)
      }
    )
    return createdId
  }

  /** Edits name and/or description. The entry ID never changes. */
  async editEntry(entry: EntryRef, patch: EntryPatch): Promise<void> {
    await mutateStoredCollection(
      this.#repository,
      entry.collectionId,
      (draft) => {
        const target = resolveEntryRef(draft, entry).entry
        if (patch.name !== undefined) {
          target.name = patch.name
        }
        if (patch.description !== undefined) {
          if (patch.description === null) {
            delete target.description
          } else {
            target.description = patch.description
          }
        }
      }
    )
  }

  /** Stores the enabled flag explicitly (read-time default is `true`). */
  async setEntryEnabled(entry: EntryRef, enabled: boolean): Promise<void> {
    await mutateStoredCollection(
      this.#repository,
      entry.collectionId,
      (draft) => {
        resolveEntryRef(draft, entry).entry.enabled = enabled
      }
    )
  }

  /** Stores the weight explicitly (must be a positive finite number). */
  async setEntryWeight(entry: EntryRef, weight: number): Promise<void> {
    await mutateStoredCollection(
      this.#repository,
      entry.collectionId,
      (draft) => {
        resolveEntryRef(draft, entry).entry.weight = weight
      }
    )
  }

  /** Deletes the entry together with any nested collection embedded in it. */
  async deleteEntry(entry: EntryRef): Promise<void> {
    await mutateStoredCollection(
      this.#repository,
      entry.collectionId,
      (draft) => {
        const location = resolveEntryRef(draft, entry)
        location.parent.entries.splice(location.index, 1)
      }
    )
  }

  /**
   * Duplicates the entry, deep copying any embedded collection with newly
   * generated entry and collection IDs at every level. The copy is inserted
   * directly after the original. Returns the new entry ID.
   */
  async duplicateEntry(entry: EntryRef): Promise<string> {
    let createdId = ""
    await mutateStoredCollection(
      this.#repository,
      entry.collectionId,
      (draft) => {
        const location = resolveEntryRef(draft, entry)
        const copy = cloneEntryWithFreshIds(location.entry, this.#generateId)
        createdId = copy.id
        location.parent.entries.splice(location.index + 1, 0, copy)
      }
    )
    return createdId
  }

  /**
   * Reorders the entries of the collection addressed by `parent`. The
   * requested order must be a permutation of the current entry IDs.
   */
  async reorderEntries(
    parent: CollectionRef,
    orderedEntryIds: readonly string[]
  ): Promise<void> {
    await mutateStoredCollection(
      this.#repository,
      parent.collectionId,
      (draft) => {
        const parentCollection = resolveCollectionRef(draft, parent)
        parentCollection.entries = orderEntries(
          parentCollection.entries,
          orderedEntryIds
        )
      }
    )
  }
}
