import Dexie, { type EntityTable } from "dexie"
import type { Collection } from "@/domain/collection/types"
import type { SelectionHistoryRecord } from "@/domain/selection/types"
import type { CollectionSource } from "@/domain/source/types"

export const WHEEL_DB_NAME = "wheel-of-fate"
export const WHEEL_DB_VERSION = 3
export const WHEEL_COLLECTIONS_TABLE = "collections"
export const WHEEL_HISTORY_TABLE = "history"
export const WHEEL_SOURCES_TABLE = "sources"

export class WheelDatabase extends Dexie {
  readonly collections: EntityTable<Collection, "id">
  readonly history: EntityTable<SelectionHistoryRecord, "id">
  readonly sources: EntityTable<CollectionSource, "collectionId">

  constructor(name: string = WHEEL_DB_NAME) {
    super(name)
    // Version 1 existed before selection history; both versions stay
    // declared so Dexie can upgrade in-place installs without data loss.
    this.version(1).stores({
      [WHEEL_COLLECTIONS_TABLE]: "id",
    })
    this.version(2).stores({
      [WHEEL_COLLECTIONS_TABLE]: "id",
      [WHEEL_HISTORY_TABLE]: "id, collectionId, timestamp",
    })
    // Version 3 adds registered remote sources. Every prior version stays
    // declared so Dexie upgrades in-place installs without data loss.
    this.version(WHEEL_DB_VERSION).stores({
      [WHEEL_COLLECTIONS_TABLE]: "id",
      [WHEEL_HISTORY_TABLE]: "id, collectionId, timestamp",
      [WHEEL_SOURCES_TABLE]: "collectionId, lastFetchedAt",
    })
    this.collections = this.table(WHEEL_COLLECTIONS_TABLE) as EntityTable<
      Collection,
      "id"
    >
    this.history = this.table(WHEEL_HISTORY_TABLE) as EntityTable<
      SelectionHistoryRecord,
      "id"
    >
    this.sources = this.table(WHEEL_SOURCES_TABLE) as EntityTable<
      CollectionSource,
      "collectionId"
    >
  }
}
