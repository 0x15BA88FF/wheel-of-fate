import type { Entry } from "../collection/types"

export type SelectionResult = {
  /** Unique selection event ID. */
  id: string
  /** ID of the top-level collection the selection was made from. */
  collectionId: string
  /** ID of the selected entry (unique within its immediate collection). */
  entryId: string
  /**
   * A snapshot (deep clone) of the selected entry, so later edits or
   * deletions cannot mutate the result an application still holds.
   */
  entry: Entry
  /** Time of selection, as epoch milliseconds. */
  timestamp: number
}

/**
 * Entry snapshot as stored in history: the embedded nested collection is
 * stripped so selecting from large trees cannot blow up storage; embedded
 * subtrees remain reachable through the collection documents themselves.
 */
export type HistoricalEntry = Omit<Entry, "collection">

/**
 * A persisted selection event. History is append-only and self-contained:
 * it carries a snapshot of the entry and the collection name at selection
 * time, so records stay meaningful after entries or collections are later
 * edited, renamed, or deleted. Detection of duplicates or re-occurrence is
 * out of scope; records are keyed by their selection event ID.
 */
export type SelectionHistoryRecord = {
  /** The selection event ID; the primary key of the record. */
  id: string
  collectionId: string
  /** Name of the top-level collection at selection time. */
  collectionName: string
  entryId: string
  /** Snapshot of the selected entry, without any nested collection. */
  entry: HistoricalEntry
  timestamp: number
}

/**
 * Outcome of a single attempt to select from a collection. Selection never
 * throws for empty or all-disabled collections; it reports an empty outcome
 * so callers (and future wheel UIs) can react explicitly.
 */
export type SelectionOutcome =
  | { kind: "selected"; result: SelectionResult }
  | { kind: "empty"; collectionId: string; reason: EmptySelectionReason }

/** Why a draw produced no selection. */
export type EmptySelectionReason = "no-entries" | "no-enabled-entries"
