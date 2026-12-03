import "fake-indexeddb/auto"

import { Dexie } from "dexie"
import type { Collection, Entry } from "@/domain/collection/types"
import {
  type DatabaseInput,
  DexieCollectionRepository,
} from "@/infrastructure/db/dexie-collection-repository"
import { DexieSelectionHistoryRepository } from "@/infrastructure/db/dexie-selection-history-repository"
import type { IdGenerator } from "@/lib/id"

/**
 * Test support for services and repositories that use IndexedDB. Importing
 * this module installs fake-indexeddb in the current test file's globals.
 */

const databaseNames = new Set<string>()
const repositories = new Set<{ close(): void }>()

/** Registers and returns a unique test database name (deleted in `afterEach`). */
export function testDatabaseName(): string {
  const name = `wheel-test-${crypto.randomUUID()}`
  databaseNames.add(name)
  return name
}

/** Deterministic `IdGenerator` producing `prefix-1`, `prefix-2`, ... */
export function createTestIdGenerator(prefix: string): IdGenerator {
  let counter = 0
  return () => `${prefix}-${++counter}`
}

/**
 * Deterministic `RandomSource` replaying the given sequence and repeating
 * its last value once the sequence runs out.
 */
export function createSequentialRandomSource(values: number[]): () => number {
  let index = 0
  return () => {
    const value = values[Math.min(index, values.length - 1)]
    index += 1
    return value ?? 0
  }
}

/** Opens a repository backed by a fresh fake IndexedDB database. */
export function testRepository(
  name: string = testDatabaseName()
): DexieCollectionRepository {
  const repository = new DexieCollectionRepository(name)
  repositories.add(repository)
  return repository
}

/**
 * Opens a selection-history repository on the same database input (name or
 * open `WheelDatabase`) so history and collections can share one install.
 */
export function testSelectionHistoryRepository(
  database: DatabaseInput = testDatabaseName()
): DexieSelectionHistoryRepository {
  const repository = new DexieSelectionHistoryRepository(database)
  repositories.add(repository)
  return repository
}

/** Closes and deletes every test database created so far; call after each test. */
export async function deleteTestDatabases(): Promise<void> {
  for (const repository of repositories) {
    repository.close()
    repositories.delete(repository)
  }
  for (const name of databaseNames) {
    await Dexie.delete(name)
  }
  databaseNames.clear()
}

/**
 * The collection embedded in an entry, for tests that walk a known
 * hierarchy. `Entry.collection` is optional on the domain type, so this
 * turns "the test author knows it is there" into one explicit throw rather
 * than a non-null assertion at every step of a chain.
 */
export function nestedCollection(entry: Entry): Collection {
  if (entry.collection === undefined) {
    throw new Error(`Entry "${entry.id}" has no nested collection.`)
  }
  return entry.collection
}
