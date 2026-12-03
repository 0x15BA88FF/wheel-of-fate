import {
  CollectionNotFoundError,
  DuplicateCollectionIdError,
  EntryNotFoundError,
  EntryOrderMismatchError,
  NestedCollectionAlreadyExistsError,
  NestedCollectionNotFoundError,
  StorageError,
  TerminalEntryError,
  ValidationError,
} from "@/domain/collection/errors"
import { InvalidEntryWeightError } from "@/domain/selection/errors"

const FALLBACK = "Something went wrong. Try again."

/**
 * Translates a thrown service error into a message worth showing a user.
 *
 * Domain error messages are written for developers — they quote raw IDs and
 * name API calls — so they are deliberately not surfaced verbatim. Anything
 * unrecognized becomes a generic message rather than leaking internals.
 */
export function errorMessage(error: unknown): string {
  if (error instanceof ValidationError) {
    return "That change would make the collection invalid, so it was not saved."
  }
  if (error instanceof CollectionNotFoundError) {
    return "That collection no longer exists."
  }
  if (error instanceof DuplicateCollectionIdError) {
    return "A collection with that ID already exists."
  }
  if (error instanceof EntryNotFoundError) {
    return "That entry no longer exists."
  }
  if (error instanceof TerminalEntryError) {
    return "That entry has no wheel inside it."
  }
  if (error instanceof NestedCollectionNotFoundError) {
    return "That entry has no wheel inside it."
  }
  if (error instanceof NestedCollectionAlreadyExistsError) {
    return "That entry already has a wheel inside it."
  }
  if (error instanceof EntryOrderMismatchError) {
    return "The entry order was out of date. Reloaded the latest version."
  }
  if (error instanceof InvalidEntryWeightError) {
    return "An entry has an invalid weight. Weights must be above zero."
  }
  if (error instanceof StorageError) {
    return "Local storage is unavailable, so the change was not saved."
  }
  return FALLBACK
}
