import type { CollectionRepository } from "@/domain/collection/repository"
import { toHistoricalEntry } from "@/domain/selection/historical-entry"
import type { SelectionHistoryRepository } from "@/domain/selection/repository"
import type {
  SelectionHistoryRecord,
  SelectionResult,
} from "@/domain/selection/types"

export interface SelectionHistoryServiceOptions {
  /**
   * A read-only lookup used to snapshot the collection name at selection
   * time; without it records still persist, just without a display name.
   */
  collections?: CollectionRepository
}

/**
 * Application service for selection history. History is stored separately
 * from collection documents and is append-only until cleared: each record
 * is a self-contained snapshot (entry data without nested subtrees, plus
 * collection and entry names at selection time), so records remain
 * readable even after the entry, or its entire collection, is later
 * edited, renamed, or deleted.
 */
export class SelectionHistoryService {
  readonly #repository: SelectionHistoryRepository
  readonly #collections: CollectionRepository | undefined

  constructor(
    historyRepository: SelectionHistoryRepository,
    options: SelectionHistoryServiceOptions = {}
  ) {
    this.#repository = historyRepository
    this.#collections = options.collections
  }

  /**
   * Persists one successful selection as a self-contained record.
   *
   * @throws `CollectionNotFoundError` is never thrown: an unknown
   * collection ID simply records without a display name.
   */
  async record(result: SelectionResult): Promise<void> {
    const collection = await this.#loadCollection(result.collectionId)
    const record: SelectionHistoryRecord = {
      id: result.id,
      collectionId: result.collectionId,
      collectionName: collection?.name ?? "",
      entryId: result.entryId,
      entry: toHistoricalEntry(result.entry),
      timestamp: result.timestamp,
    }
    await this.#repository.record(record)
  }

  /** All recorded selections, newest first. */
  async getHistory(): Promise<SelectionHistoryRecord[]> {
    return await this.#repository.getAll()
  }

  /** All recorded selections for one top-level collection, newest first. */
  async getHistoryForCollection(
    collectionId: string
  ): Promise<SelectionHistoryRecord[]> {
    return await this.#repository.getByCollection(collectionId)
  }

  /**
   * The most recent selections, newest first. A non-positive limit means
   * "everything"; fractional limits are floored.
   */
  async getRecent(limit: number): Promise<SelectionHistoryRecord[]> {
    return limit > 0
      ? await this.#repository.getRecent(Math.floor(limit))
      : await this.#repository.getAll()
  }

  /** Deletes the entire history. */
  async clearHistory(): Promise<void> {
    await this.#repository.clear()
  }

  /** Name lookup that never fails a recording. */
  async #loadCollection(collectionId: string) {
    if (this.#collections === undefined) {
      return undefined
    }
    return await this.#collections.get(collectionId)
  }
}
