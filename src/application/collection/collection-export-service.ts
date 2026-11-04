import { CollectionNotFoundError } from "@/domain/collection/errors"
import type { CollectionRepository } from "@/domain/collection/repository"
import type { Collection } from "@/domain/collection/types"
import { serializeCollectionDocument } from "@/infrastructure/files/json-document"

/**
 * Application service for exporting a registered top-level collection as a
 * portable JSON document. Exports are read-only: the stored document and
 * any object previously handed out are never modified, and nothing about
 * the persistence layer is written into the document.
 *
 * Note: this application service imports the pure JSON serializer from
 * `@/infrastructure/files/json-document`, which deliberately contains no
 * browser-file or storage concern.
 */

export interface CollectionExport {
  /** The exported collection document (a detached copy of the stored data). */
  collection: Collection
  /** The document serialized as human-readable JSON, ready to save. */
  json: string
  /** Suggested download file name derived from the collection name. */
  filename: string
}

export class CollectionExportService {
  readonly #repository: CollectionRepository

  constructor(repository: CollectionRepository) {
    this.#repository = repository
  }

  /**
   * Loads a stored collection and serializes the complete hierarchy
   * (IDs, names, descriptions, enabled states, weights, nested
   * collections, version) without writing anything back.
   *
   * @throws `CollectionNotFoundError` when the collection is not registered.
   * @throws `StorageError` on unexpected storage failures.
   */
  async exportCollection(collectionId: string): Promise<CollectionExport> {
    const collection = await this.#repository.get(collectionId)
    if (collection === undefined) {
      throw new CollectionNotFoundError(collectionId)
    }
    return {
      collection,
      json: serializeCollectionDocument(collection),
      filename: collectionExportFilename(collection),
    }
  }
}

/** Derives a safe, human-friendly download file name from a collection. */
export function collectionExportFilename(collection: Collection): string {
  const slug = collection.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return `${slug === "" ? "collection" : slug}.json`
}
