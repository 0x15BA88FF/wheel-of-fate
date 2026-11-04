import type { CollectionRepository } from "@/domain/collection/repository"
import type { Collection } from "@/domain/collection/types"
import type { ValidationWarning } from "@/domain/collection/validation"
import { parseCollectionDocument } from "@/domain/collection/validation"
import { createUuidGenerator, type IdGenerator } from "@/lib/id"
import { cloneCollectionWithFreshIds } from "./collection-tree"
import { collectDocumentVersionIssues } from "./document-version"

/**
 * Application service for importing a collection document (a parsed JSON
 * value) into the local library. The pipeline is:
 *
 * 1. Structural validation (`parseCollectionDocument`: schema, entry-ID
 *    uniqueness at every depth, unknown-property warnings).
 * 2. Version compatibility check (separate from structural validation).
 * 3. Conflict detection against registered top-level collection IDs.
 * 4. Persistence through the repository — but only after every check has
 *    passed, so invalid documents are never written.
 *
 * File reading and JSON parsing are infrastructure concerns
 * (`readJsonFile`, `parseJsonDocument`); this service receives the already
 * parsed `unknown` value so it stays testable and UI-independent.
 */

export type ImportErrorCode =
  | "INVALID_DOCUMENT"
  | "UNSUPPORTED_VERSION"
  | "ID_CONFLICT"
  | "PERSISTENCE_FAILURE"

export interface ImportIssue {
  code: ImportErrorCode
  /** Property path in the document, where applicable. */
  path?: string
  message: string
}

/**
 * How to resolve an ID conflict with an already registered top-level
 * collection. There is no default resolution: silently overwriting is
 * never an option.
 *
 * - `"reject"` — report the conflict and import nothing.
 * - `"copy"` — import as a copy: generate a fresh ID for the imported
 *   top-level collection and regenerate every collection and entry ID in
 *   the hierarchy, preserving names, descriptions, enabled states and
 *   weights. The existing collection is untouched.
 * - `"replace"` — explicitly replaces the registered collection under its
 *   existing ID. Choosing this policy is the explicit caller
 *   confirmation; a caller should only reach it after asking the user.
 */
export type ImportConflictPolicy = "reject" | "copy" | "replace"

export interface ImportCollectionOptions {
  conflictPolicy?: ImportConflictPolicy
}

export interface CollectionImportServiceOptions {
  generateId?: IdGenerator
}

type PersistOutcome = { ok: true } | { ok: false; issue: ImportIssue }

export type ImportResult =
  | {
      status: "imported"
      collection: Collection
      /** Whether an already registered collection was replaced. */
      replacedExisting: boolean
      /** Whether IDs were regenerated for the whole hierarchy (copy). */
      generatedNewIds: boolean
      /** Unknown-property warnings collected during validation. */
      warnings: ValidationWarning[]
    }
  | {
      status: "conflict"
      /** The already registered collection ID. */
      collectionId: string
      message: string
      issues: ImportIssue[]
    }
  | { status: "failed"; issues: ImportIssue[] }

export class CollectionImportService {
  readonly #repository: CollectionRepository
  readonly #generateId: IdGenerator

  constructor(
    repository: CollectionRepository,
    options: CollectionImportServiceOptions = {}
  ) {
    this.#repository = repository
    this.#generateId = options.generateId ?? createUuidGenerator()
  }

  /**
   * Imports a parsed collection document. Invalid documents never reach
   * the repository, and a failed import never modifies existing data.
   */
  async importCollection(
    content: unknown,
    options: ImportCollectionOptions = {}
  ): Promise<ImportResult> {
    const parsed = parseCollectionDocument(content)
    if (!parsed.success) {
      return {
        status: "failed",
        issues: parsed.issues.map((issue) => ({
          code: "INVALID_DOCUMENT",
          path: issue.path,
          message: issue.message,
        })),
      }
    }

    const document = parsed.data
    const versionIssues = collectDocumentVersionIssues(document).map(
      (issue): ImportIssue => ({
        code: "UNSUPPORTED_VERSION",
        path: issue.path,
        message: issue.message,
      })
    )
    if (versionIssues.length > 0) {
      return { status: "failed", issues: versionIssues }
    }

    const conflictPolicy = options.conflictPolicy ?? "reject"
    const conflictingId = (await this.#repository.exists(document.id))
      ? document.id
      : undefined
    if (conflictingId !== undefined) {
      const issue: ImportIssue = {
        code: "ID_CONFLICT",
        path: "id",
        message: `A top-level collection with ID "${conflictingId}" is already registered.`,
      }
      if (conflictPolicy === "reject") {
        return {
          status: "conflict",
          collectionId: conflictingId,
          message: issue.message,
          issues: [issue],
        }
      }
      if (conflictPolicy === "copy") {
        // Regenerate every collection and entry ID in the hierarchy.
        const copy = cloneCollectionWithFreshIds(document, this.#generateId)
        const persisted = await this.#persist(copy, "create")
        if (!persisted.ok) {
          return { status: "failed", issues: [persisted.issue] }
        }
        return {
          status: "imported",
          collection: copy,
          replacedExisting: false,
          generatedNewIds: true,
          warnings: parsed.warnings,
        }
      }
      // "replace": overwrite the registered collection under its existing
      // ID. `repository.update` re-validates and writes the full document
      // in one transaction, so a failure cannot leave partial data.
      const persisted = await this.#persist(document, "update")
      if (!persisted.ok) {
        return { status: "failed", issues: [persisted.issue] }
      }
      return {
        status: "imported",
        collection: document,
        replacedExisting: true,
        generatedNewIds: false,
        warnings: parsed.warnings,
      }
    }

    const persisted = await this.#persist(document, "create")
    if (!persisted.ok) {
      return { status: "failed", issues: [persisted.issue] }
    }
    return {
      status: "imported",
      collection: document,
      replacedExisting: false,
      generatedNewIds: false,
      warnings: parsed.warnings,
    }
  }

  /**
   * Persists a fully validated document, mapping persistence failures into
   * a structured issue instead of letting storage errors escape.
   */
  async #persist(
    document: Collection,
    mode: "create" | "update"
  ): Promise<PersistOutcome> {
    try {
      if (mode === "create") {
        await this.#repository.create(document)
      } else {
        await this.#repository.update(document)
      }
      return { ok: true }
    } catch (error) {
      const detail =
        error instanceof Error ? error.message : "Unknown persistence failure."
      return {
        ok: false,
        issue: {
          code: "PERSISTENCE_FAILURE",
          message: `Failed to save the imported collection: ${detail}`,
        },
      }
    }
  }
}
