import {
  CollectionNotFoundError,
  EntryNotFoundError,
  TerminalEntryError,
  ValidationError,
} from "@/domain/collection/errors"
import type { CollectionRepository } from "@/domain/collection/repository"
import type { Collection, Entry } from "@/domain/collection/types"
import { parseCollectionDocument } from "@/domain/collection/validation"
import type { IdGenerator } from "@/lib/id"
import type { CollectionRef, EntryRef } from "./addresses"

/**
 * Pure helpers shared by the collection management services: path resolution,
 * fresh-ID deep cloning, and the load → clone → mutate → validate → persist
 * pipeline used by every modifying operation.
 */

export type CollectionMutator = (draft: Collection) => void

/**
 * Resolves the collection addressed by `ref`, descending from the stored
 * top-level document through the entries listed in `entryPath`.
 */
export function resolveCollectionRef(
  root: Collection,
  ref: CollectionRef
): Collection {
  let current: Collection = root
  for (const [index, entryId] of ref.entryPath.entries()) {
    const entry: Entry | undefined = current.entries.find(
      (candidate) => candidate.id === entryId
    )
    if (entry === undefined) {
      throw new EntryNotFoundError(entryId, ref.entryPath.slice(0, index))
    }
    if (entry.collection === undefined) {
      throw new TerminalEntryError(entryId, ref.entryPath.slice(0, index))
    }
    current = entry.collection
  }
  return current
}

export interface EntryLocation {
  /** The collection containing the entry. */
  parent: Collection
  /** Index of the entry within `parent.entries`. */
  index: number
  /** The entry itself. */
  entry: Entry
}

/** Locates an entry referenced by `ref` within a collection document. */
export function resolveEntryRef(
  root: Collection,
  ref: EntryRef
): EntryLocation {
  const parent = resolveCollectionRef(root, {
    collectionId: ref.collectionId,
    entryPath: ref.entryPath,
  })
  const index = parent.entries.findIndex(
    (candidate) => candidate.id === ref.entryId
  )
  if (index === -1) {
    throw new EntryNotFoundError(ref.entryId, ref.entryPath)
  }
  return { parent, index, entry: parent.entries[index] }
}

/**
 * Clones an entry subtree and regenerates the entry ID plus, recursively,
 * every entry and embedded collection ID below it.
 */
export function cloneEntryWithFreshIds(
  entry: Entry,
  generateId: IdGenerator
): Entry {
  const clone: Entry = structuredClone(entry)
  clone.id = generateId()
  const embedded = clone.collection
  if (embedded !== undefined) {
    embedded.id = generateId()
    embedded.entries = embedded.entries.map((child) =>
      cloneEntryWithFreshIds(child, generateId)
    )
  }
  return clone
}

/** Clones a top-level collection and regenerates IDs throughout its hierarchy. */
export function cloneCollectionWithFreshIds(
  collection: Collection,
  generateId: IdGenerator
): Collection {
  const clone: Collection = structuredClone(collection)
  clone.id = generateId()
  clone.entries = clone.entries.map((entry) =>
    cloneEntryWithFreshIds(entry, generateId)
  )
  return clone
}

/**
 * Validates a draft against the full document schema (including duplicate
 * entry-ID checks at every depth) and throws `ValidationError` on failure.
 */
export function validateCollectionDraft(draft: Collection): void {
  const result = parseCollectionDocument(draft)
  if (!result.success) {
    throw new ValidationError(result.issues, result.warnings)
  }
}

/**
 * Loads a stored collection, applies a mutation to a defensive clone,
 * validates the result, and persists it atomically. The stored document and
 * any object previously handed out to callers are never mutated.
 */
export async function mutateStoredCollection(
  repository: CollectionRepository,
  collectionId: string,
  mutator: CollectionMutator
): Promise<void> {
  const stored = await repository.get(collectionId)
  if (stored === undefined) {
    throw new CollectionNotFoundError(collectionId)
  }
  const draft: Collection = structuredClone(stored)
  mutator(draft)
  validateCollectionDraft(draft)
  await repository.update(draft)
}
