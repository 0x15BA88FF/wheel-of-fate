/**
 * A registered remote origin for one top-level collection.
 *
 * Sources are deliberately thin: a URL plus when it last succeeded. The
 * collection document itself stays in the collections store, so a source
 * record can be forgotten without touching the data it fetched.
 */
export interface CollectionSource {
  /**
   * The registered top-level collection this source feeds. One source per
   * collection, so this is the record's primary key.
   */
  collectionId: string
  url: string
  /** Epoch milliseconds of the last successful fetch. */
  lastFetchedAt: number
  /**
   * Why the most recent refresh attempt failed. Cleared on success, so its
   * presence means "the cached document is older than the last attempt".
   */
  lastError?: string
}
