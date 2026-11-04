import {
  CollectionError,
  CollectionNotFoundError,
  DuplicateCollectionIdError,
  StorageError,
  ValidationError,
} from "@/domain/collection/errors"
import type { CollectionRepository } from "@/domain/collection/repository"
import type { Collection } from "@/domain/collection/types"
import { parseCollectionDocument } from "@/domain/collection/validation"
import {
  WHEEL_COLLECTIONS_TABLE,
  WHEEL_DB_NAME,
  WheelDatabase,
} from "./database"

export type DatabaseInput = WheelDatabase | string

export class DexieCollectionRepository implements CollectionRepository {
  readonly #db: WheelDatabase

  constructor(database: DatabaseInput = WHEEL_DB_NAME) {
    this.#db =
      typeof database === "string" ? new WheelDatabase(database) : database
  }

  get databaseName(): string {
    return this.#db.name
  }

  async create(collection: Collection): Promise<void> {
    await this.#run(async () => {
      const document = this.#validate(collection)
      await this.#db.transaction("rw", WHEEL_COLLECTIONS_TABLE, async () => {
        const existing = await this.#db.collections.get(document.id)
        if (existing !== undefined) {
          throw new DuplicateCollectionIdError(document.id)
        }
        await this.#db.collections.add(document)
      })
    })
  }

  async get(collectionId: string): Promise<Collection | undefined> {
    return await this.#run(async () => {
      return await this.#db.collections.get(collectionId)
    })
  }

  async getAll(): Promise<Collection[]> {
    return await this.#run(async () => {
      return await this.#db.collections.toArray()
    })
  }

  async update(collection: Collection): Promise<void> {
    await this.#run(async () => {
      const document = this.#validate(collection)
      await this.#db.transaction("rw", WHEEL_COLLECTIONS_TABLE, async () => {
        const existing = await this.#db.collections.get(document.id)
        if (existing === undefined) {
          throw new CollectionNotFoundError(document.id)
        }
        await this.#db.collections.put(document)
      })
    })
  }

  async delete(collectionId: string): Promise<void> {
    await this.#run(async () => {
      await this.#db.transaction("rw", WHEEL_COLLECTIONS_TABLE, async () => {
        const existing = await this.#db.collections.get(collectionId)
        if (existing === undefined) {
          throw new CollectionNotFoundError(collectionId)
        }
        await this.#db.collections.delete(collectionId)
      })
    })
  }

  async exists(collectionId: string): Promise<boolean> {
    return await this.#run(async () => {
      const existing = await this.#db.collections.get(collectionId)
      return existing !== undefined
    })
  }

  /** Closes the underlying database connection (used on teardown). */
  async close(): Promise<void> {
    this.#db.close()
  }

  async #run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation()
    } catch (error) {
      if (error instanceof CollectionError) {
        throw error
      }
      throw new StorageError(
        "An unexpected collection storage failure occurred.",
        { cause: error }
      )
    }
  }

  #validate(collection: Collection): Collection {
    const result = parseCollectionDocument(collection)
    if (!result.success) {
      throw new ValidationError(
        result.issues,
        result.warnings,
        `Collection "${collection.id}" is not a valid collection document.`
      )
    }
    return collection
  }
}
