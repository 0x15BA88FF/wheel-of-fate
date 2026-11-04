# Collection JSON Import and Export

How collections move in and out of the app as JSON documents (Phase 1,
Task 3). The UI wiring, navigation, and random selection are out of scope
here.

## Architecture

```
src/application/collection/
  collection-export-service.ts   loads a stored collection and serializes it
  collection-import-service.ts   validated import pipeline + conflict policy
  document-version.ts            version compatibility checks (separate from
                                 structural validation)
src/infrastructure/files/
  json-document.ts               pure JSON serialization/parsing of documents
  json-file.ts                   browser file mechanisms: readJsonFile,
                                 downloadJsonFile (plus FileReadError and the
                                 InvalidJsonError from json-document)
```

Layering notes:

- The export service imports the _pure_ serializer from
  `infrastructure/files/json-document`; that module has no browser or
  storage concern.
- The import service receives an **already parsed** `unknown` value. File
  reading and JSON parsing stay in infrastructure, so the services are
  UI-independent and trivially testable. A future UI component wires the
  flow as: `readJsonFile(file)` → `importCollection(result)`, mapping
  `InvalidJsonError`/`FileReadError` into user-facing error state.
- Both services go through the existing `CollectionRepository` interface
  (and therefore reuse its validation, duplicate-prevention, and
  transactional writes). `cloneCollectionWithFreshIds` from
  `collection-tree.ts` regenerates IDs for the copy strategy.

## Export

`CollectionExportService.exportCollection(collectionId)` returns:

- `collection` — the full stored document (detached copy),
- `json` — the document serialized as human-readable JSON (2-space indent,
  line breaks, trailing newline) via `serializeCollectionDocument`,
- `filename` — a download name slugified from the collection name
  (`ResearchTopics!` → `researchtopics.json`).

Guarantees:

- The complete hierarchy is exported: nested collections at any depth,
  IDs, names, descriptions, `enabled`, `weight`, and the schema `version`.
- Nothing about persistence is written into the document — the exported
  JSON is exactly the collection schema content.

## Import

`CollectionImportService.importCollection(content, options)` runs this
pipeline and returns a structured `ImportResult` — it does not throw for
expected failures:

1. **Structural validation** — `parseCollectionDocument` (schema,
   entry-ID uniqueness at every depth). Failures →
   `{ status: "failed" }` with `INVALID_DOCUMENT` issues that carry the
   document path (e.g. `entries[0].collection.name`).
2. **Version compatibility** — `collectDocumentVersionIssues`, separate
   from structural validation. Unsupported versions → `failed` with
   `UNSUPPORTED_VERSION` issues pointing at the offending `version`
   property (the check also walks nested collections).
3. **Conflict detection** — compares the top-level ID against registered
   top-level collections.
4. **Persistence** — only after every check passes; storage failures are
   mapped to a `PERSISTENCE_FAILURE` issue instead of being thrown.

Result states:

- `{ status: "imported", collection, replacedExisting, generatedNewIds, warnings }`
- `{ status: "conflict", collectionId, message, issues }` — conflict found
  and policy `reject` (the default); nothing was imported
- `{ status: "failed", issues }` — invalid document, unsupported version,
  or persistence failure; nothing was imported or modified

Invalid documents never reach the repository, and a failed import never
modifies stored data.

## Conflict handling

Conflicts are **never silently overwritten**; the
caller states intent explicitly via `conflictPolicy`:

| Policy    | Behaviour                                                                                                                                                                                                                                                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `reject`  | Result `conflict` with the registered ID; a caller (UI) can then ask the user how to proceed and re-import with one of the other policies.                                                                                                                                                                                                        |
| `copy`    | Imports as a copy: a fresh ID for the top-level collection and fresh IDs for **every** collection and entry in the hierarchy; names, descriptions, `enabled`, and `weight` are preserved. The existing collection is untouched.                                                                                                                   |
| `replace` | Replaces the registered collection under its **existing** ID. Choosing this policy is the explicit caller confirmation — it should only be selected after the user confirms. The document is written by `repository.update` (one transactional write after full validation), so a failure cannot leave partial data. There is no automatic merge. |

## Version compatibility

- `version: "major.minor"`; currently supported: `1.0`
  (`CURRENT_COLLECTION_VERSION`).
- Same major with an equal or older minor is accepted; any newer major,
  newer minor, or non-`major.minor` format is rejected with a clear
  error identifying the property path (`version` at the root,
  `entries[i].collection.version` nested).
- Version checking lives in `document-version.ts`, deliberately separate
  from the Zod structural validation so a migration step
  (`migrateDocument`, keyed on the observed version) can be inserted later
  without touching the parsing pipeline.

## File utilities

- `readJsonFile(file: Blob)` — reads user-selected files, throwing `FileReadError`
  on read failure and `InvalidJsonError` on parse failure (message includes
  the JSON parser's detail).
- `downloadJsonFile(filename, content)` — triggers a client-side download
  via Blob + anchor; requires a DOM context and is intended for the UI layer.

## Testing

- `src/application/collection/collection-export-service.test.ts` — export
  (shallow/deep/deeply nested), schema-only output, no mutation of stored
  data, unknown IDs, filename derivation.
- `src/application/collection/collection-import-service.test.ts` — valid
  - deeply nested imports, round-trip (export → parse → import), invalid
    structures with paths, duplicate entry IDs, unsupported versions
    (root and nested), conflict reporting, copy/replace strategies,
    optional-property preservation, atomicity on late failures, and
    persistence-failure mapping.
- `src/infrastructure/files/json-file.test.ts` — parsing, serialization
  shape, file reading (success / invalid JSON / unreadable), and the
  non-DOM guard of the downloader.
