import { StorageError } from "@/domain/collection/errors"
import type { CollectionSourceRepository } from "@/domain/source/repository"
import type { CollectionSource } from "@/domain/source/types"
import { WHEEL_DB_NAME, WHEEL_SOURCES_TABLE, WheelDatabase } from "./database"
import type { DatabaseInput } from "./dexie-collection-repository"

/**
 * The only code that touches IndexedDB for registered sources. Follows the
 * same shape as the collection and history repositories: transactional
 * writes, detached reads, and unexpected failures wrapped in `StorageError`.
 */
export class DexieCollectionSourceRepository
  implements CollectionSourceRepository
{
  readonly #db: WheelDatabase

  constructor(database: DatabaseInput = WHEEL_DB_NAME) {
    this.#db =
      typeof database === "string" ? new WheelDatabase(database) : database
  }

  get databaseName(): string {
    return this.#db.name
  }

  async put(source: CollectionSource): Promise<void> {
    await this.#run(async () => {
      const record = structuredClone(source)
      await this.#db.transaction("rw", WHEEL_SOURCES_TABLE, async () => {
        await this.#db.sources.put(record)
      })
    })
  }

  async get(collectionId: string): Promise<CollectionSource | undefined> {
    return await this.#run(async () => {
      const found = await this.#db.sources.get(collectionId)
      return found === undefined ? undefined : structuredClone(found)
    })
  }

  async getAll(): Promise<CollectionSource[]> {
    return await this.#run(async () => {
      const all = await this.#db.sources
        .orderBy("lastFetchedAt")
        .reverse()
        .toArray()
      return all.map((source) => structuredClone(source))
    })
  }

  async delete(collectionId: string): Promise<void> {
    await this.#run(async () => {
      await this.#db.transaction("rw", WHEEL_SOURCES_TABLE, async () => {
        await this.#db.sources.delete(collectionId)
      })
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
      throw new StorageError("An unexpected source storage failure occurred.", {
        cause: error,
      })
    }
  }
}
