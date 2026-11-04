import { CURRENT_COLLECTION_VERSION } from "@/domain/collection/constants"
import {
  NestedCollectionAlreadyExistsError,
  NestedCollectionNotFoundError,
} from "@/domain/collection/errors"
import type { CollectionRepository } from "@/domain/collection/repository"
import type { Collection, Entry } from "@/domain/collection/types"
import { createUuidGenerator, type IdGenerator } from "@/lib/id"
import type { EntryRef } from "./addresses"
import { mutateStoredCollection, resolveEntryRef } from "./collection-tree"

export interface NestedCollectionServiceOptions {
  generateId?: IdGenerator
}

export interface NewNestedCollectionInput {
  name: string
  description?: string
  entries?: Entry[]
}

export interface NestedCollectionPatch {
  name?: string
  description?: string | null
}

export class NestedCollectionService {
  readonly #repository: CollectionRepository
  readonly #generateId: IdGenerator

  constructor(
    repository: CollectionRepository,
    options: NestedCollectionServiceOptions = {}
  ) {
    this.#repository = repository
    this.#generateId = options.generateId ?? createUuidGenerator()
  }

  async createNestedCollection(
    entry: EntryRef,
    input: NewNestedCollectionInput
  ): Promise<string> {
    let createdId = ""
    await mutateStoredCollection(
      this.#repository,
      entry.collectionId,
      (draft) => {
        const location = resolveEntryRef(draft, entry)
        if (location.entry.collection !== undefined) {
          throw new NestedCollectionAlreadyExistsError(
            entry.entryId,
            entry.entryPath
          )
        }
        const nested: Collection = {
          version: CURRENT_COLLECTION_VERSION,
          id: this.#generateId(),
          name: input.name,
          entries: input.entries ?? [],
          ...(input.description === undefined
            ? {}
            : { description: input.description }),
        }
        createdId = nested.id
        location.entry.collection = nested
      }
    )
    return createdId
  }

  /** Edits the name and/or description of the nested collection. */
  async editNestedCollection(
    entry: EntryRef,
    patch: NestedCollectionPatch
  ): Promise<void> {
    await mutateStoredCollection(
      this.#repository,
      entry.collectionId,
      (draft) => {
        const nested = this.#requireNested(draft, entry)
        if (patch.name !== undefined) {
          nested.name = patch.name
        }
        if (patch.description !== undefined) {
          if (patch.description === null) {
            delete nested.description
          } else {
            nested.description = patch.description
          }
        }
      }
    )
  }

  /**
   * Removes the nested collection, converting the entry back into a terminal
   * entry. The entry's own identity and other properties are preserved.
   */
  async removeNestedCollection(entry: EntryRef): Promise<void> {
    await mutateStoredCollection(
      this.#repository,
      entry.collectionId,
      (draft) => {
        const location = resolveEntryRef(draft, entry)
        if (location.entry.collection === undefined) {
          throw new NestedCollectionNotFoundError(
            entry.entryId,
            entry.entryPath
          )
        }
        delete location.entry.collection
      }
    )
  }

  /** Converts an entry with a nested collection into a terminal entry. */
  async convertEntryToTerminal(entry: EntryRef): Promise<void> {
    await this.removeNestedCollection(entry)
  }

  /**
   * Converts a terminal entry into an entry containing a new nested
   * collection. Returns the new collection ID.
   */
  async convertEntryToNested(
    entry: EntryRef,
    input: NewNestedCollectionInput
  ): Promise<string> {
    return await this.createNestedCollection(entry, input)
  }

  #requireNested(draft: Collection, entry: EntryRef): Collection {
    const target = resolveEntryRef(draft, entry).entry
    const nested = target.collection
    if (nested === undefined) {
      throw new NestedCollectionNotFoundError(entry.entryId, entry.entryPath)
    }
    return nested
  }
}
