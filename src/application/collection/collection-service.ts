import { CURRENT_COLLECTION_VERSION } from "@/domain/collection/constants"
import { CollectionNotFoundError } from "@/domain/collection/errors"
import type { CollectionRepository } from "@/domain/collection/repository"
import type { Collection, Entry } from "@/domain/collection/types"
import {
  type CollectionWithDefaults,
  toCollectionWithDefaults,
} from "@/domain/collection/validation"
import { createUuidGenerator, type IdGenerator } from "@/lib/id"
import {
  cloneCollectionWithFreshIds,
  mutateStoredCollection,
} from "./collection-tree"

export interface CreateCollectionInput {
  name: string
  description?: string
  /** Seed entries; omitted entries default to `enabled: true` and `weight: 1` at read time. */
  entries?: Entry[]
}

export interface CollectionServiceOptions {
  generateId?: IdGenerator
}

/**
 * Application service for managing registered top-level collections.
 * Works at any abstraction: documents are stored whole, so renames,
 * description edits and deletions all operate on the single stored record.
 */
export class CollectionService {
  readonly #repository: CollectionRepository
  readonly #generateId: IdGenerator

  constructor(
    repository: CollectionRepository,
    options: CollectionServiceOptions = {}
  ) {
    this.#repository = repository
    this.#generateId = options.generateId ?? createUuidGenerator()
  }

  /** Creates and registers a new collection, returning the stored document. */
  async createCollection(input: CreateCollectionInput): Promise<Collection> {
    const collection: Collection = {
      version: CURRENT_COLLECTION_VERSION,
      id: this.#generateId(),
      name: input.name,
      entries: input.entries ?? [],
      ...(input.description === undefined
        ? {}
        : { description: input.description }),
    }
    await this.#repository.create(collection)
    return collection
  }

  /** Renames a collection without touching its identity or hierarchy. */
  async renameCollection(collectionId: string, name: string): Promise<void> {
    await mutateStoredCollection(this.#repository, collectionId, (draft) => {
      draft.name = name
    })
  }

  /**
   * Edits the description of a collection. Pass `null` to remove the
   * property; an empty string is stored as-is.
   */
  async editCollectionDescription(
    collectionId: string,
    description: string | null
  ): Promise<void> {
    await mutateStoredCollection(this.#repository, collectionId, (draft) => {
      if (description === null) {
        delete draft.description
      } else {
        draft.description = description
      }
    })
  }

  /** Deletes one registered collection; unrelated collections are unaffected. */
  async deleteCollection(collectionId: string): Promise<void> {
    await this.#repository.delete(collectionId)
  }

  /** Retrieves the stored document of a collection, or `undefined`. */
  async getCollection(collectionId: string): Promise<Collection | undefined> {
    return await this.#repository.get(collectionId)
  }

  /**
   * Retrieves a read-time view in which every entry has explicit
   * `enabled` and `weight` values (defaults are applied without touching
   * the stored document).
   */
  async getCollectionWithDefaults(
    collectionId: string
  ): Promise<CollectionWithDefaults | undefined> {
    const stored = await this.#repository.get(collectionId)
    if (stored === undefined) {
      return undefined
    }
    return toCollectionWithDefaults(stored)
  }

  /** Lists every registered top-level collection. */
  async listCollections(): Promise<Collection[]> {
    return await this.#repository.getAll()
  }

  /**
   * Duplicates a collection, deep copying its hierarchy with freshly
   * generated collection and entry IDs at every level.
   */
  async duplicateCollection(collectionId: string): Promise<Collection> {
    const stored = await this.#repository.get(collectionId)
    if (stored === undefined) {
      throw new CollectionNotFoundError(collectionId)
    }
    const copy = cloneCollectionWithFreshIds(stored, this.#generateId)
    await this.#repository.create(copy)
    return copy
  }
}
