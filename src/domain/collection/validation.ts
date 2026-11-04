import { collectionSchema } from "./schema"
import type { Collection, Entry } from "./types"

export interface ValidationWarning {
  code: "UNKNOWN_PROPERTY"
  key: string
  path: string
  message: string
}

export interface ValidationIssue {
  code: "INVALID_DOCUMENT" | "DUPLICATE_ENTRY_ID"
  path: string
  message: string
}

export type CollectionParseResult =
  | { success: true; data: Collection; warnings: ValidationWarning[] }
  | {
      success: false
      issues: ValidationIssue[]
      warnings: ValidationWarning[]
    }

const collectionKeys = new Set([
  "version",
  "id",
  "name",
  "description",
  "entries",
])

const entryKeys = new Set([
  "id",
  "name",
  "description",
  "enabled",
  "weight",
  "collection",
])

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function joinPath(path: string, key: string): string {
  return path === "" ? key : `${path}.${key}`
}

function formatZodPath(segments: readonly PropertyKey[]): string {
  let path = ""
  for (const segment of segments) {
    if (typeof segment === "number") {
      path = `${path}[${segment}]`
    } else if (typeof segment === "symbol") {
      path = path === "" ? String(segment) : `${path}.${String(segment)}`
    } else {
      path = path === "" ? segment : `${path}.${segment}`
    }
  }
  return path
}

function collectWarnings(
  input: unknown,
  level: "collection" | "entry",
  path: string,
  warnings: ValidationWarning[]
): void {
  if (!isPlainObject(input)) {
    return
  }
  const knownKeys = level === "collection" ? collectionKeys : entryKeys
  for (const [key, value] of Object.entries(input)) {
    if (!knownKeys.has(key)) {
      warnings.push({
        code: "UNKNOWN_PROPERTY",
        path,
        key,
        message: `Unknown property "${key}" at "${joinPath(path, key)}" was preserved as an extra property of the document.`,
      })
    }
    if (key === "entries" && Array.isArray(value)) {
      value.forEach((item, index) => {
        collectWarnings(
          item,
          "entry",
          joinPath(path, `entries[${index}]`),
          warnings
        )
      })
    }
    if (key === "collection" && isPlainObject(value)) {
      collectWarnings(
        value,
        "collection",
        joinPath(path, "collection"),
        warnings
      )
    }
  }
}

function collectDuplicateEntryIds(
  collection: Collection,
  path: string,
  issues: ValidationIssue[]
): void {
  const seen = new Set<string>()
  collection.entries.forEach((entry, index) => {
    const childPath = joinPath(path, `entries[${index}]`)
    if (seen.has(entry.id)) {
      issues.push({
        code: "DUPLICATE_ENTRY_ID",
        path: joinPath(childPath, "id"),
        message: `Duplicate entry ID "${entry.id}" in collection "${collection.id}". Entry IDs must be unique within their immediate collection.`,
      })
    }
    seen.add(entry.id)
    if (entry.collection !== undefined) {
      collectDuplicateEntryIds(
        entry.collection,
        joinPath(childPath, "collection"),
        issues
      )
    }
  })
}

export function parseCollectionDocument(input: unknown): CollectionParseResult {
  const warnings: ValidationWarning[] = []
  collectWarnings(input, "collection", "", warnings)

  const parsed = collectionSchema.safeParse(input)

  if (!parsed.success) {
    const issues: ValidationIssue[] = parsed.error.issues.map((issue) => ({
      code: "INVALID_DOCUMENT",
      path: formatZodPath(issue.path),
      message: issue.message,
    }))
    return { success: false, issues, warnings }
  }

  const duplicateIssues: ValidationIssue[] = []
  collectDuplicateEntryIds(parsed.data, "", duplicateIssues)

  if (duplicateIssues.length > 0) {
    return { success: false, issues: duplicateIssues, warnings }
  }

  return { success: true, data: parsed.data, warnings }
}

export interface EntryDefaults {
  enabled: boolean
  weight: number
}

export const applicationEntryDefaults: EntryDefaults = {
  enabled: true,
  weight: 1,
}

type EntryFields = Omit<Entry, "enabled" | "weight" | "collection">

export interface EntryWithDefaults extends EntryFields {
  enabled: boolean
  weight: number
  collection?: CollectionWithDefaults
}

export interface CollectionWithDefaults {
  version: string
  id: string
  name: string
  description?: string
  entries: EntryWithDefaults[]
}

export function withEntryDefaults(entry: Entry): EntryWithDefaults {
  const { collection: embedded, ...fields } = entry
  return {
    ...fields,
    enabled: entry.enabled ?? applicationEntryDefaults.enabled,
    weight: entry.weight ?? applicationEntryDefaults.weight,
    ...(embedded === undefined
      ? {}
      : { collection: toCollectionWithDefaults(embedded) }),
  }
}

export function toCollectionWithDefaults(
  collection: Collection
): CollectionWithDefaults {
  return {
    ...collection,
    entries: collection.entries.map((entry) => withEntryDefaults(entry)),
  }
}
