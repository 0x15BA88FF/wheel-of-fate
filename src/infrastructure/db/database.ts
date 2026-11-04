import Dexie, { type EntityTable } from "dexie"
import type { Collection } from "@/domain/collection/types"

export const WHEEL_DB_NAME = "wheel-of-fate"
export const WHEEL_DB_VERSION = 1
export const WHEEL_COLLECTIONS_TABLE = "collections"

export class WheelDatabase extends Dexie {
  readonly collections: EntityTable<Collection, "id">

  constructor(name: string = WHEEL_DB_NAME) {
    super(name)
    this.version(WHEEL_DB_VERSION).stores({
      [WHEEL_COLLECTIONS_TABLE]: "id",
    })
    this.collections = this.table(WHEEL_COLLECTIONS_TABLE) as EntityTable<
      Collection,
      "id"
    >
  }
}
