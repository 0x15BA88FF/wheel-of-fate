import type { CollectionSource } from "./types"

/**
 * Persistence contract for registered sources. Kept separate from the
 * collection store: a source is metadata about where a document came from,
 * never part of the document itself.
 */
export interface CollectionSourceRepository {
  /** Creates or replaces the source for a collection. */
  put(source: CollectionSource): Promise<void>
  get(collectionId: string): Promise<CollectionSource | undefined>
  /** Every registered source, newest fetch first. */
  getAll(): Promise<CollectionSource[]>
  delete(collectionId: string): Promise<void>
}
