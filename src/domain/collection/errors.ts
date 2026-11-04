import type { ValidationIssue, ValidationWarning } from "./validation"

export type ErrorOptions = { cause?: unknown }

function pathLabel(entryPath: readonly string[]): string {
  return entryPath.length === 0
    ? "the top-level collection"
    : entryPath.join(" > ")
}

function quoteList(ids: readonly string[]): string {
  return ids.map((id) => `"${id}"`).join(", ")
}

export class CollectionError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = "CollectionError"
  }
}

export class ValidationError extends CollectionError {
  readonly issues: ValidationIssue[]
  readonly warnings: ValidationWarning[]

  constructor(
    issues: ValidationIssue[],
    warnings: ValidationWarning[] = [],
    message = "The collection document is invalid."
  ) {
    super(message)
    this.name = "ValidationError"
    this.issues = issues
    this.warnings = warnings
  }
}

export class CollectionNotFoundError extends CollectionError {
  readonly collectionId: string

  constructor(collectionId: string, options?: ErrorOptions) {
    super(`Collection "${collectionId}" was not found.`, options)
    this.name = "CollectionNotFoundError"
    this.collectionId = collectionId
  }
}

export class DuplicateCollectionIdError extends CollectionError {
  readonly collectionId: string

  constructor(collectionId: string) {
    super(`A collection with ID "${collectionId}" already exists.`)
    this.name = "DuplicateCollectionIdError"
    this.collectionId = collectionId
  }
}

export class EntryNotFoundError extends CollectionError {
  readonly entryId: string
  readonly containingPath: string[]

  constructor(entryId: string, containingPath: string[]) {
    super(`Entry "${entryId}" was not found in ${pathLabel(containingPath)}.`)
    this.name = "EntryNotFoundError"
    this.entryId = entryId
    this.containingPath = containingPath
  }
}

export class TerminalEntryError extends CollectionError {
  readonly entryId: string
  readonly containingPath: string[]

  constructor(entryId: string, containingPath: string[]) {
    super(
      `Entry "${entryId}" in ${pathLabel(containingPath)} is terminal and does not contain a nested collection.`
    )
    this.name = "TerminalEntryError"
    this.entryId = entryId
    this.containingPath = containingPath
  }
}

export class NestedCollectionNotFoundError extends CollectionError {
  readonly entryId: string
  readonly containingPath: string[]

  constructor(entryId: string, containingPath: string[]) {
    super(
      `Entry "${entryId}" in ${pathLabel(containingPath)} contains no nested collection.`
    )
    this.name = "NestedCollectionNotFoundError"
    this.entryId = entryId
    this.containingPath = containingPath
  }
}

export class NestedCollectionAlreadyExistsError extends CollectionError {
  readonly entryId: string
  readonly containingPath: string[]

  constructor(entryId: string, containingPath: string[]) {
    super(
      `Entry "${entryId}" in ${pathLabel(containingPath)} already contains a nested collection.`
    )
    this.name = "NestedCollectionAlreadyExistsError"
    this.entryId = entryId
    this.containingPath = containingPath
  }
}

export class EntryOrderMismatchError extends CollectionError {
  readonly unknownEntryIds: string[]
  readonly missingEntryIds: string[]
  readonly duplicateEntryIds: string[]

  constructor(
    unknownEntryIds: string[],
    missingEntryIds: string[],
    duplicateEntryIds: string[]
  ) {
    const parts: string[] = []
    if (unknownEntryIds.length > 0) {
      parts.push(`unknown entry IDs: ${quoteList(unknownEntryIds)}`)
    }
    if (missingEntryIds.length > 0) {
      parts.push(`missing entry IDs: ${quoteList(missingEntryIds)}`)
    }
    if (duplicateEntryIds.length > 0) {
      parts.push(`duplicated entry IDs: ${quoteList(duplicateEntryIds)}`)
    }
    super(
      `The requested entry order does not match the entries of the collection (${parts.join("; ")}).`
    )
    this.name = "EntryOrderMismatchError"
    this.unknownEntryIds = unknownEntryIds
    this.missingEntryIds = missingEntryIds
    this.duplicateEntryIds = duplicateEntryIds
  }
}

export class StorageError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = "StorageError"
  }
}
