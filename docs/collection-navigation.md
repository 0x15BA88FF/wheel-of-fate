# Collection Navigation

How users move between nested collections inside one top-level collection
document (Task 4 of the spec). UI components, random selection, and wheel
animation are out of scope here.

## Files

```
src/application/navigation/types.ts              navigation context types
src/application/navigation/navigation-stack.ts   pure stack operations
src/application/navigation/navigation-service.ts NavigationService
src/application/navigation/navigation-errors.ts  navigation error types
docs/collection-navigation.md                    this document
```

## Navigation model

A user is always positioned somewhere inside the hierarchy of one top-level
collection document. Position is a stack of **frames**, each addressed by an
entry-path chain inside that document (the same addressing rules as
`CollectionRef` in the collection services):

- `frames[0]` is the root collection (empty entry path, depth 0).
- `frames[n]` extends `frames[n - 1]`'s path by the entry ID through which it
  was entered; depth is `frames.length - 1`.
- The top of the stack is the collection currently being viewed; the stack
  always represents a valid path through the hierarchy.

Because a frame is scoped by its full entry-path chain, entry IDs that repeat
in different parent collections are handled correctly (entry IDs are unique
only within their immediate parent collection; finding an entry by ID is
always done inside its parent).

Each successful operation commits a fully derived, frozen
`NavigationState` object (root collection id, resolved root collection,
resolved current collection, depth, breadcrumb path — one
`NavigationPathStep` per entered entry — the parent entry, and
`canGoBack`). The stack is the single source of truth; the state is rebuilt
from it plus a freshly read repository snapshot on every commit, so there are
no independent copies that can drift out of sync.

## NavigationService API

```ts
await navigation.openRoot(collectionId) // attach to a top-level collection; rejects CollectionNotFoundError
await navigation.enter(entryId) // descend into the entry's nested collection; rejects
// EntryNotFoundError / TerminalEntryError, leaving state unchanged
await navigation.goBack() // pop one frame; no-op at the root
await navigation.goToRoot() // truncate to the root frame
await navigation.goToDepth(depth) // truncate so the ancestor at depth becomes current; rejects NavigationError
await navigation.revalidate() // re-resolve the stack against stored data (see below)
navigation.getState() // NavigationState | undefined
navigation.subscribe(listener) // called on every commit, also with undefined on clear; returns unsubscribe
```

All operations throw `NavigationNotOpenError` until `openRoot()` succeeds,
except `getState()`, `subscribe()`, and `revalidate()` (which is a harmless
no-op when nothing is open). Opening another root replaces the previous
navigation. Navigation state is intentionally not persisted.

## Invalidation

Navigation only reads collections (repository reads return detached clones,
and nothing in navigation writes collection documents), but collections can
be modified while navigation is open by any service. Therefore:

- After any creating, editing or deleting operation, callers invoke
  `revalidate()`. Each frame is re-resolved against the freshest document;
  frames whose parent entry or nested collection no longer exists are
  dropped so the user lands on the **nearest valid ancestor**.
- If the root collection itself was deleted, the navigation context is
  cleared: `revalidate()` and operations that internally re-read the document
  publish `undefined` to subscribers, returning navigation to its closed
  state. Deletion is detected automatically by `goBack`/`goToRoot`/`goToDepth`
  and `enter` (the latter throws `CollectionNotFoundError` after clearing).

The breadcrumb path is rebuilt on every commit, so renamed entries and
collections at every level show up after the next `revalidate()`.

## State management

The service is framework-free and holds no global state; instances are plain
application objects. UI wiring pairs `subscribe()` with `getState()`, e.g.:

```ts
const [state, setState] = useState<NavigationState>()
useEffect(() => navigation.subscribe(setState), [navigation])
```

## Errors

`NavigationError` (extends `CollectionError`) and
`NavigationNotOpenError`; unknown collections, entries and terminals raise
the domain errors `CollectionNotFoundError`, `EntryNotFoundError` and
`TerminalEntryError` respectively.

## Testing

`src/application/navigation/navigation-service.test.ts` covers opening,
multi-level entering, terminal rejection, backward/root/ancestor navigation,
depth and breadcrumb tracking, repeated entry IDs in different parents,
edits reflected after `revalidate()`, parent-entry deletion, removed nested
collections, root deletion, subscriber behavior, and non-mutation of
collection documents.
