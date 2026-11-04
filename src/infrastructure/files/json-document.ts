import type { Collection } from "@/domain/collection/types"

/**
 * Pure JSON serialization/parsing for collection documents. Deliberately
 * free of browser-file and IndexedDB concerns; the application export and
 * import services compose with it read-only.
 */

export class InvalidJsonError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = "InvalidJsonError"
  }
}

/**
 * Serializes a collection document as valid, human-readable JSON
 * (2-space indent, line breaks, trailing newline).
 */
export function serializeCollectionDocument(collection: Collection): string {
  return `${JSON.stringify(collection, null, 2)}\n`
}

/**
 * Parses JSON text into an untyped document value. Throws
 * `InvalidJsonError` when the text is not syntactically valid JSON.
 */
export function parseJsonDocument(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new InvalidJsonError(
      `The supplied text is not valid JSON (${detail}).`,
      {
        cause: error,
      }
    )
  }
}
