import { StorageError } from "@/domain/collection/errors"
import type { SelectionHistoryRepository } from "@/domain/selection/repository"
import type { SelectionHistoryRecord } from "@/domain/selection/types"
import { WHEEL_DB_NAME, WHEEL_HISTORY_TABLE, WheelDatabase } from "./database"
import type { DatabaseInput } from "./dexie-collection-repository"

export class DexieSelectionHistoryRepository
  implements SelectionHistoryRepository
{
  readonly #db: WheelDatabase

  constructor(database: DatabaseInput = WHEEL_DB_NAME) {
    this.#db =
      typeof database === "string" ? new WheelDatabase(database) : database
  }

  get databaseName(): string {
    return this.#db.name
  }

  async record(record: SelectionHistoryRecord): Promise<void> {
    await this.#run(async () => {
      const document = this.#sanitize(record)
      await this.#db.transaction("rw", WHEEL_HISTORY_TABLE, async () => {
        await this.#db.history.put(document)
      })
    })
  }

  async getAll(): Promise<SelectionHistoryRecord[]> {
    return await this.#run(async () => {
      return await this.#db.history.orderBy("timestamp").reverse().toArray()
    })
  }

  async getByCollection(
    collectionId: string
  ): Promise<SelectionHistoryRecord[]> {
    return await this.#run(async () => {
      return await this.#db.history
        .where("collectionId")
        .equals(collectionId)
        .reverse()
        .sortBy("timestamp")
    })
  }

  async getRecent(limit: number): Promise<SelectionHistoryRecord[]> {
    return await this.#run(async () => {
      return await this.#db.history
        .orderBy("timestamp")
        .reverse()
        .limit(Math.max(0, limit))
        .toArray()
    })
  }

  async clear(): Promise<void> {
    await this.#run(async () => {
      await this.#db.transaction("rw", WHEEL_HISTORY_TABLE, async () => {
        await this.#db.history.clear()
      })
    })
  }

  /** Closes the underlying database connection (used on teardown). */
  async close(): Promise<void> {
    this.#db.close()
  }

  /**
   * Strips private Dexie state and guards against malformed inputs; the
   * record must be a plain IndexedDB-storable value keyed by its event ID.
   */
  #sanitize(record: SelectionHistoryRecord): SelectionHistoryRecord {
    return structuredClone(record)
  }

  async #run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation()
    } catch (error) {
      throw new StorageError(
        "An unexpected selection history storage failure occurred.",
        { cause: error }
      )
    }
  }
}
