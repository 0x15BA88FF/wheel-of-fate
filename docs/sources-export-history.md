# Sources, Export and History

Getting collections in and out, keeping URL-tracked ones fresh, and looking
at past spins (Phase 4).

## Files

```
src/domain/source/{types,repository,errors}.ts        the source model
src/infrastructure/db/dexie-collection-source-repository.ts  the sources table
src/infrastructure/files/fetch-json.ts                fetch + timeout + parse
src/application/source/source-service.ts              register / refresh / forget
src/components/sources-panel.tsx                      the Sources tab
src/components/history-panel.tsx                      the History tab
```

The Library sheet now has three tabs: Collections, Sources, History.

## Export

`CollectionExportService` was already built and tested; it needed a button.
The library row menu gains **Export JSON**, which serialises the whole
hierarchy and hands it to `downloadJsonFile`. Nothing about storage leaks
into the document — what comes out is exactly the collection schema, so an
export round-trips back through import.

## Sources

A source is deliberately thin:

```ts
{ collectionId, url, lastFetchedAt, lastError? }
```

It lives in its own Dexie table (schema version 3), not inside the
collection document, so forgetting a source never touches the data it
fetched. One source per collection, so `collectionId` is the key.

Importing from a URL now **registers** the source, which is what was
missing before — the URL used to be fetched once and thrown away, leaving
nothing to refresh. Deleting a collection forgets its source too, so the
tab cannot accumulate records pointing at collections that no longer exist.

### Refresh

Refresh is **only ever manual**. Nothing polls, and the tab reads nothing
over the network until you ask it to — there is a test asserting exactly
that.

`SourceService.refresh` deliberately **delegates validation and persistence
to `CollectionImportService` with the `replace` policy** rather than writing
the document itself. That inherits the whole already-tested pipeline —
structural validation, entry-ID uniqueness, version compatibility, and a
single transactional write after every check passes — and with it the
guarantee that matters most: **a failed refresh never replaces the last
valid cached document.**

Six failure modes are covered by a test table, each asserting the stored
document is untouched byte for byte and that `lastFetchedAt` does not move:
an unreachable or CORS-blocked host, a non-JSON body, a structurally invalid
document, duplicate entry IDs, a version from the future, and a response
that is not an object at all.

A failed attempt records `lastError` on the source, so the row can say
plainly that it is showing an older copy rather than silently looking fine.

### The registered ID wins

If the remote document comes back with a different top-level `id`, the
registered ID is kept and the incoming one discarded. A source means "this
URL feeds this collection", and holding the ID steady is what lets
navigation, selection history and the source record stay attached across a
refresh that re-identified the document upstream.

### Local edits are discarded

Per decision 3 there is no override store, so refreshing overwrites local
changes. That makes the warning load-bearing rather than decorative, so
refresh is always confirmed first and the dialog says what will happen —
including that nothing changes if the fetch fails.

### CORS, honestly

A cross-origin host without CORS headers fails as an opaque `TypeError`
with no detail, indistinguishable from being offline. `fetchJsonDocument`
says so plainly, because it is the single most common reason a URL that
works in a browser tab does not work here. It also adds the request timeout
the app previously lacked, via `AbortController`.

No backend or CORS proxy was added; that remains explicitly out of bounds.

## History

`SelectionHistoryService` was already recording every successful spin — it
just had no view and was not even exposed on `AppServices`. The History tab
lists spins newest first, with a filter for the open collection and a
confirmed **Clear history**.

Records are self-contained: each snapshots the entry and the collection name
at selection time, so the list stays readable after the entry, or its whole
collection, has been deleted. That is also why clearing history leaves
collections untouched, and vice versa.

## A Dexie gotcha worth knowing

`fake-indexeddb` must be installed **before anything that pulls in Dexie is
evaluated**, because Dexie snapshots `globalThis.indexedDB` when its module
first runs. Importing `@/testing/collection-testing` does the install, but
module evaluation follows import order — so a test file whose first import
reaches Dexie by another path gets a Dexie holding `undefined`, and every
case fails with `MissingAPIError`. `source-service.test.ts` therefore leads
with a bare `import "fake-indexeddb/auto"`.

## Testing

- `source-service.test.ts` — 15 tests: register / list / forget, the
  registered-ID rule, timestamp and error-clearing behaviour, the six-case
  "a failed refresh never replaces the cached document" table, local edits
  being overwritten, sources staying independent, and that nothing fetches
  until asked.
- `fetch-json.test.ts` — 7 tests: parsing, request shape, the CORS
  explanation, non-OK status, non-JSON bodies, and that a hanging request
  both times out and is actually aborted.

## Not done yet

- Export is per collection; there is no "export everything".
- A source cannot be re-pointed at a different URL; forget it and import
  again.
- History is not exportable and has no retention limit.
- Phase 5 covers the remaining polish: a11y passes, empty and error states,
  the ~750 kB single-chunk bundle, and component tests.
