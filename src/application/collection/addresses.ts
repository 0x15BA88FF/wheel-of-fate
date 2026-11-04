/**
 * Addresses used by the application layer to locate collections and entries
 * inside a stored top-level collection document.
 *
 * Because entry IDs are unique only within their immediate parent collection,
 * an entry at arbitrary depth is addressed by descending through the chain of
 * containers: the top-level collection, then each entry whose embedded
 * collection leads one level deeper.
 */

/**
 * References a collection: either the registered top-level collection itself
 * (`entryPath` is empty) or the collection embedded in the entry reached by
 * following `entryPath` from the top level, one level per ID.
 */
export interface CollectionRef {
  /** ID of the registered top-level collection containing the hierarchy. */
  collectionId: string
  /**
   * Entry IDs leading from the top-level collection down to the referenced
   * collection. Each ID locates an entry whose embedded collection is the
   * next level. Empty refers to the top-level collection itself.
   */
  entryPath: string[]
}

/** References an entry contained in the collection addressed by `entryPath`. */
export interface EntryRef {
  /** ID of the registered top-level collection containing the hierarchy. */
  collectionId: string
  /**
   * Entry IDs leading to the collection that contains the referenced entry
   * (same semantics as `CollectionRef.entryPath`). Empty means the entry
   * lives directly in the top-level collection.
   */
  entryPath: string[]
  /** ID of the referenced entry, unique within its immediate parent collection. */
  entryId: string
}
