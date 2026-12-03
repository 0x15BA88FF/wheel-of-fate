import type {
  CollectionImportService,
  ImportIssue,
} from "@/application/collection/collection-import-service"
import type { Collection } from "@/domain/collection/types"
import { SourceFetchError, SourceNotFoundError } from "@/domain/source/errors"
import type { CollectionSourceRepository } from "@/domain/source/repository"
import type { CollectionSource } from "@/domain/source/types"
import { InvalidJsonError } from "@/infrastructure/files/json-document"

/** Fetches and parses a document; see `infrastructure/files/fetch-json`. */
export type JsonFetcher = (url: string) => Promise<unknown>

export interface SourceServiceOptions {
  /** Injectable for tests; production passes `fetchJsonDocument`. */
  fetchJson: JsonFetcher
  /** Returns the current time as epoch milliseconds; defaults to now. */
  now?: () => number
}

export type SourceIssueCode = ImportIssue["code"] | "FETCH_FAILED"

export interface SourceIssue {
  code: SourceIssueCode
  path?: string
  message: string
}

export type RefreshResult =
  | {
      status: "refreshed"
      source: CollectionSource
      collection: Collection
    }
  | {
      status: "failed"
      /** The source record, carrying `lastError` and the unchanged timestamp. */
      source: CollectionSource
      issues: SourceIssue[]
    }

/**
 * Registered remote sources: a URL per collection, refreshed only when
 * asked.
 *
 * Refresh deliberately delegates validation and persistence to
 * `CollectionImportService` with the `replace` policy, rather than writing
 * the document itself. That inherits the whole already-tested pipeline —
 * structural validation, version compatibility, and a single transactional
 * write after every check passes — and with it the guarantee that matters
 * most here: **a failed refresh never replaces the last valid cached
 * document.**
 */
export class SourceService {
  readonly #sources: CollectionSourceRepository
  readonly #imports: CollectionImportService
  readonly #fetchJson: JsonFetcher
  readonly #now: () => number

  constructor(
    sources: CollectionSourceRepository,
    imports: CollectionImportService,
    options: SourceServiceOptions
  ) {
    this.#sources = sources
    this.#imports = imports
    this.#fetchJson = options.fetchJson
    this.#now = options.now ?? (() => Date.now())
  }

  /**
   * Records that `collectionId` came from `url`. Called after a successful
   * import, so the fetch has already happened.
   */
  async register(collectionId: string, url: string): Promise<CollectionSource> {
    const source: CollectionSource = {
      collectionId,
      url,
      lastFetchedAt: this.#now(),
    }
    await this.#sources.put(source)
    return source
  }

  async list(): Promise<CollectionSource[]> {
    return await this.#sources.getAll()
  }

  async get(collectionId: string): Promise<CollectionSource | undefined> {
    return await this.#sources.get(collectionId)
  }

  /** Forgets the source. The collection document is left alone. */
  async forget(collectionId: string): Promise<void> {
    await this.#sources.delete(collectionId)
  }

  /**
   * Re-fetches the source and replaces the collection with what came back.
   *
   * Local edits to a tracked collection are overwritten — there is no
   * override store (decision 3) — so callers must warn before calling this.
   *
   * @throws `SourceNotFoundError` when nothing is registered for the ID.
   */
  async refresh(collectionId: string): Promise<RefreshResult> {
    const source = await this.#sources.get(collectionId)
    if (source === undefined) {
      throw new SourceNotFoundError(collectionId)
    }

    let document: unknown
    try {
      document = await this.#fetchJson(source.url)
    } catch (error) {
      return await this.#fail(source, [
        {
          code:
            error instanceof InvalidJsonError
              ? "INVALID_DOCUMENT"
              : "FETCH_FAILED",
          message:
            error instanceof SourceFetchError ||
            error instanceof InvalidJsonError
              ? error.message
              : "The document could not be fetched.",
        },
      ])
    }

    // The registered ID wins over whatever the remote document calls
    // itself. A source means "this URL feeds this collection", and keeping
    // our ID is what lets navigation, history and the source record stay
    // attached across a refresh that renamed or re-identified the document.
    const retargeted = withId(document, collectionId)
    if (retargeted === undefined) {
      return await this.#fail(source, [
        {
          code: "INVALID_DOCUMENT",
          message: "The document is not a JSON object.",
        },
      ])
    }

    const result = await this.#imports.importCollection(retargeted, {
      conflictPolicy: "replace",
    })

    if (result.status === "imported") {
      const refreshed: CollectionSource = {
        collectionId,
        url: source.url,
        lastFetchedAt: this.#now(),
      }
      await this.#sources.put(refreshed)
      return {
        status: "refreshed",
        source: refreshed,
        collection: result.collection,
      }
    }

    // A conflict cannot arise here: the ID was forced to the registered one
    // and the policy is `replace`. Reported rather than ignored so a future
    // change to the import service cannot fail silently.
    const issues: SourceIssue[] =
      result.status === "conflict"
        ? [{ code: "ID_CONFLICT", message: result.message }]
        : result.issues
    return await this.#fail(source, issues)
  }

  /** Records why the attempt failed without disturbing `lastFetchedAt`. */
  async #fail(
    source: CollectionSource,
    issues: SourceIssue[]
  ): Promise<RefreshResult> {
    const failed: CollectionSource = {
      collectionId: source.collectionId,
      url: source.url,
      lastFetchedAt: source.lastFetchedAt,
      lastError: issues[0]?.message ?? "The refresh failed.",
    }
    await this.#sources.put(failed)
    return { status: "failed", source: failed, issues }
  }
}

/**
 * Returns the document with its top-level `id` replaced, or `undefined`
 * when it is not an object at all. Structural validation stays the import
 * service's job; this only has to be safe enough to set one property.
 */
function withId(document: unknown, id: string): unknown {
  if (typeof document !== "object" || document === null) {
    return undefined
  }
  return { ...(document as Record<string, unknown>), id }
}
