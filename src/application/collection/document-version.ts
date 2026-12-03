import { CURRENT_COLLECTION_VERSION } from "@/domain/collection/constants"
import type { Collection } from "@/domain/collection/types"

/**
 * Version compatibility checks, kept strictly separate from the structural
 * validation in `parseCollectionDocument`. A structurally valid document
 * with a future version is still rejected so that unknown formats cannot
 * be imported with silently ignored semantics.
 *
 * Versions are compared as `major.minor`: any newer major version is
 * rejected, and minor versions greater than the supported minor are
 * rejected as well. Migration escape hatch (deliberately not implemented
 * yet): when older formats must be accepted later, add a `migrateDocument`
 * step between the version check and persistence here, keyed on the
 * observed version instead of failing.
 */

export interface DocumentVersionIssue {
  /** Property path of the offending `version` field (`"version"` at the root). */
  path: string
  /** The offending version as written in the document. */
  version: string
  message: string
}

const VERSION_PATTERN = /^(\d+)\.(\d+)$/

interface DocumentVersion {
  major: number
  minor: number
}

function parseVersion(version: string): DocumentVersion | undefined {
  const match = VERSION_PATTERN.exec(version)
  if (match === null) {
    return undefined
  }
  return {
    major: Number.parseInt(match[1], 10),
    minor: Number.parseInt(match[2], 10),
  }
}

/**
 * Parses a version that must be well-formed. Keeping the guard inside a
 * function gives the result a non-optional type; TypeScript does not carry
 * a module-level `undefined` check into the function bodies below.
 */
function requireVersion(value: string): DocumentVersion {
  const parsed = parseVersion(value)
  if (parsed === undefined) {
    throw new Error(`Version "${value}" is not in "major.minor" format.`)
  }
  return parsed
}

const supportedVersion = requireVersion(CURRENT_COLLECTION_VERSION)

/** Whether a document version is importable by this build. */
export function isSupportedDocumentVersion(version: string): boolean {
  const parsed = parseVersion(version)
  if (parsed === undefined) {
    return false
  }
  return (
    parsed.major === supportedVersion.major &&
    parsed.minor <= supportedVersion.minor
  )
}

/**
 * Collects version incompatibilities for the top-level collection and
 * every embedded nested collection, so errors identify the location in
 * the document.
 */
export function collectDocumentVersionIssues(
  collection: Collection,
  path = ""
): DocumentVersionIssue[] {
  const issues: DocumentVersionIssue[] = []
  const versionPath = path === "" ? "version" : `${path}.version`
  if (!isSupportedDocumentVersion(collection.version)) {
    issues.push({
      path: versionPath,
      version: collection.version,
      message: `Unsupported document version "${collection.version}" at "${versionPath}"; this application supports versions up to "${CURRENT_COLLECTION_VERSION}".`,
    })
  }
  collection.entries.forEach((entry, index) => {
    const child = entry.collection
    if (child !== undefined) {
      const childPath =
        path === ""
          ? `entries[${index}].collection`
          : `${path}.entries[${index}].collection`
      issues.push(...collectDocumentVersionIssues(child, childPath))
    }
  })
  return issues
}
