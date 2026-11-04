# Collection Management and Local Persistence

How collections are managed, addressed, and stored locally (Task 2 of the
spec). The UI, JSON import/export, navigation, and random selection are out
of scope here.

## Architecture

Three layers, strictly one-directional in dependencies:

```
src/application/collection/*   application services (business operations)
src/domain/collection/*        domain model, validation, repository interface
src/infrastructure/db/*        IndexedDB (Dexie) configuration + repository
src/lib/id.ts                  ID generation
```

- **Domain** (`src/domain/collection/`) — the `Collection`/`Entry` model
  (Task 1), `parseCollectionDocument` validation, plus the
  `CollectionRepository` interface and the error taxonomy (`errors.ts`).
  The domain knows nothing about IndexedDB or Dexie.
- **Application** (`src/application/collection/`) — three services built on
  the repository interface only: `CollectionService` (create, rename,
  edit description, delete, get, list, duplicate, defaults view),
  `EntryService` (add, edit, enabled/weight, delete, duplicate, reorder),
  and `NestedCollectionService` (create, edit, remove, convert
  terminal ↔ nested). Shared pure helpers live in `collection-tree.ts`
  (path resolution, fresh-ID deep cloning, validate-and-persist pipeline).
- **Infrastructure** (`src/infrastructure/db/`) — `WheelDatabase` (Dexie
  schema: one `collections` store keyed by `id`, no secondary indexes) and
  `DexieCollectionRepository`, the only code that touches IndexedDB.

## Addressing model

Entry IDs are unique only within their immediate parent collection, so an
entry at arbitrary depth is addressed by a container chain:

- `CollectionRef` = `{ collectionId, entryPath }` — the registered
  top-level collection (`entryPath: []`) or the collection embedded in
  the entry reached one level per ID of `entryPath`.
- `EntryRef` = `{ collectionId, entryPath, entryId }` — an entry inside
  the collection addressed by `collectionId` + `entryPath`.

## How mutations work

Every modifying operation (in any service) runs the same pipeline:

1. Load the top-level collection document from the repository.
2. `structuredClone` it — the stored document and any object previously
   handed out are never mutated.
3. Apply the change to the clone (embedded nested collections are edited
   in place inside the clone, so only the containing top-level record is
   rewritten).
4. Validate the whole draft with `parseCollectionDocument` (schema + entry
   ID uniqueness at every depth); failures raise `ValidationError` before
   anything is written.
5. Persist through `repository.update`, which validates again
   (defense in depth) and writes inside a Dexie read-write transaction.

`enabled` / `weight` defaults (`true` / `1`) are applied at read time via
`getCollectionWithDefaults` → `toCollectionWithDefaults`; stored documents
only carry these keys when explicitly set.

## Persistence guarantees

- One record per registered collection; nothing else is stored, so there
  is no duplication of collection documents.
- Creating an already-registered ID throws `DuplicateCollectionIdError`;
  the duplicate check and the write share one transaction.
- Deleting affects exactly the targeted record.
- Reads return structured clones; callers cannot corrupt stored data.
- Unexpected storage failures are wrapped in `StorageError` (with the
  original error as `cause`); domain errors pass through unchanged.

## Errors

`CollectionError` base, then per case: `ValidationError`,
`CollectionNotFoundError`, `DuplicateCollectionIdError`,
`EntryNotFoundError`, `TerminalEntryError`,
`NestedCollectionNotFoundError`, `NestedCollectionAlreadyExistsError`,
`EntryOrderMismatchError`, plus `StorageError` for storage failures.

## Usage

```ts
import { DexieCollectionRepository } from "@/infrastructure/db/dexie-collection-repository"
import { CollectionService } from "@/application/collection/collection-service"
import { EntryService } from "@/application/collection/entry-service"
import { NestedCollectionService } from "@/application/collection/nested-collection-service"

const repository = new DexieCollectionRepository() // DB name "wheel-of-fate"
const collections = new CollectionService(repository)
const entries = new EntryService(repository)
const nested = new NestedCollectionService(repository)

const created = await collections.createCollection({ name: "Research" })
await entries.addEntry(
  { collectionId: created.id, entryPath: [] },
  { name: "Philosophy" }
)
const entryId = "philosophy"
const nestedId = await nested.convertEntryToNested(
  { collectionId: created.id, entryPath: [], entryId },
  { name: "Philosophy" }
)
```

## Testing

Vitest with `fake-indexeddb` (auto-installed as the global `indexedDB` by
`src/testing/collection-testing.ts`, which also hands out unique database
names and cleans them up after each test). Service tests run against the
real `DexieCollectionRepository`, so persistence-across-instances and
transaction behavior are exercised end to end.
