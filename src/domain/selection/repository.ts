import type { SelectionHistoryRecord, SelectionResult } from "./types"

/**
 * Persistence contract for selection history. History storage is kept
 * separate from collection documents (its own table, its own repository);
 * the domain layer only defines the interface, implementations live in the
 * infrastructure layer.
 */
export interface SelectionHistoryRepository {
  /** Appends one selection event, keyed by its unique event ID. */
  record(record: SelectionHistoryRecord): Promise<void>
  /** All recorded selections, newest first. */
  getAll(): Promise<SelectionHistoryRecord[]>
  /** All recorded selections for one top-level collection, newest first. */
  getByCollection(collectionId: string): Promise<SelectionHistoryRecord[]>
  /** The `limit` most recent selections, newest first. */
  getRecent(limit: number): Promise<SelectionHistoryRecord[]>
  /** Deletes the entire history. */
  clear(): Promise<void>
}

/**
 * What the selection engine needs in order to persist successful
 * selections, kept as a narrow interface so any history implementation
 * (or a test double) can be wired in.
 */
export interface SelectionHistoryRecorder {
  record(result: SelectionResult): Promise<void>
}
