import "fake-indexeddb/auto"

import { Dexie } from "dexie"
import { DexieCollectionRepository } from "@/infrastructure/db/dexie-collection-repository"
import type { IdGenerator } from "@/lib/id"

/**
 * Test support for services and repositories that use IndexedDB. Importing
 * this module installs fake-indexeddb in the current test file's globals.
 */

const databaseNames = new Set<string>()
const repositories = new Set<DexieCollectionRepository>()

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

/** Opens a repository backed by a fresh fake IndexedDB database. */
export function testRepository(
  name: string = testDatabaseName()
): DexieCollectionRepository {
  const repository = new DexieCollectionRepository(name)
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
