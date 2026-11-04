import type { Collection } from "./types"

export interface CollectionRepository {
  create(collection: Collection): Promise<void>
  get(id: string): Promise<Collection | undefined>
  getAll(): Promise<Collection[]>
  update(collection: Collection): Promise<void>
  delete(id: string): Promise<void>
  exists(id: string): Promise<boolean>
}
