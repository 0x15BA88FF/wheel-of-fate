# Random Selection and Selection History

How entries are picked from a collection, and how selection history is
stored (Task 5 of the spec). The UI, wheel animation, and automatic
navigation are out of scope here.

## Architecture

Three layers are involved, all strictly one-directional in dependencies,
matching the existing collection architecture:

```
src/domain/selection/*       domain model, random source, weighted pick, result types, history contract
src/application/selection/*  SelectionService (engine), SelectionHistoryService (history)
src/infrastructure/db/*        DexieSelectionHistoryRepository, WheelDatabase (history table)
src/lib/id.ts                  ID generation
```

- **Domain** (`src/domain/selection/`) — the pure selection machinery:
  the `RandomSource` abstraction, the weighted selection algorithm, the
  `SelectionResult` / `SelectionOutcome` types, the history record types,
  the `SelectionHistoryRepository` interface, and the
  `InvalidEntryWeightError` error.
- **Application** (`src/application/selection/`) — `SelectionService` and
  `SelectionHistoryService`, built only on the repository interfaces (or an
  injected history recorder for the engine).
- **Infrastructure** (`src/infrastructure/db/`) — `DexieSelectionHistoryRepository`
  persisting into a dedicated `history` table of the `wheel-of-fate` Dexie
  database (schema version 2 added).

The layer rules follow the same pattern as collections: domain knows nothing
about storage, application knows nothing about IndexedDB, and infrastructure
is the only code touching the database.

## Random number generation

- The default source is `createCryptoRandomSource()` (`src/domain/selection/rand.ts`),
  which draws two `Uint32` words from `crypto.getRandomValues()` and masks
  them to a uniform 52-bit integer, returning `integer / 2^52` ∈ [0, 1).
  Masking stays unbiased and maps exactly onto an IEEE-754 double interval.
- No production code path uses `Math.random()`; the source is injectable
  (`SelectionServiceOptions.random`) so tests can drive deterministic draws.
- The selection algorithm and the random source are deliberately independent:
  the algorithm only consumes a uniform value, the source only produces one.

## Weighted selection

- Eligible entries are those whose `enabled` is not explicitly `false`
  (missing means enabled). Disabled entries are excluded before weighting.
- Missing `weight` defaults to `1`; an explicit weight must be a positive,
  finite number or `InvalidEntryWeightError` is thrown before any draw is
  attempted.
- Probability of entry `E_i` is `P(E_i) = w_i / Σ w_j`, where the weights are
  the _effective_ weights (with defaults applied). Weights are probabilities
  _multipliers_, not percentages.

Algorithm (inverse-CDF "pointer walk"):

1. Build the eligible candidate list with effective weights.
2. Scale all weights by their maximum and normalize (`Σ a_j ≥ 1`, finite even
   for extreme inputs, since Σ `w_j` itself may overflow). This is an exact
   rescaling that preserves every probability ratio.
3. Compute the pointer `p = r · total`.
4. Walk the cumulative weights `c_i = Σ_{j≤i} w_j` and pick the first entry
   with `p < c_i`.

Because the walk uses comparisons instead of modulo arithmetic, there is no
bucket bias, and fractional weights fall out of the arithmetic exactly.

## Selection result

A selection yields a discriminated outcome:

- `{ kind: "selected", result: SelectionResult }` — success.
- `{ kind: "empty", collectionId, reason }` — no eligible entries
  (`reason: "no-entries"` or `"no-enabled-entries"`).

`SelectionResult` contains the selection event `id`, the `collectionId`,
the `entryId`, a `timestamp`, and a `entry` snapshot (deep clone) of the
chosen entry. It never contains the collection itself, and the original
input collection is never mutated.

Empty outcomes are reported to the caller (never thrown); unsuccessful or
empty selections are not recorded.

## Selection history

- History is an append-only list of selection events, stored in a separate
  `history` Dexie table (`SelectionHistoryRecord`), keyed by the selection
  event `id`.
- A record is self-contained: `id`, `collectionId`, `collectionName`, `entryId`,
  an `entry` snapshot (nested collections stripped so big trees cannot bloat
  history; embedded subtrees stay reachable via the collection documents), and
  `timestamp`.
- Successful selections are recorded automatically when a history service is
  injected into `SelectionService`; clear history through
  `SelectionHistoryService.clearHistory()`.
- Records are queried newest-first, filtered by collection, limited
  (`getRecent`), or cleared. Deleting the source entry/collection later does
  not touch stored history records.
- Keeping history in its own table (and out of collection documents) is what
  satisfies the "never write back into source documents" invariant.

## Behaviour

`SelectionService.select(collection)` only produces a selection result.
It never navigates into a nested collection; navigating is the caller's
separate, application-level operation (see the navigation services).

## Usage

```ts
import { DexieCollectionRepository } from "@/infrastructure/db/dexie-collection-repository"
import { DexieSelectionHistoryRepository } from "@/infrastructure/db/dexie-selection-history-repository"
import { SelectionHistoryService } from "@/application/selection/selection-history-service"
import { SelectionService } from "@/application/selection/selection-service"
import { createCryptoRandomSource } from "@/domain/selection/rand"

const database = new DexieCollectionRepository()
const history = new SelectionHistoryService(
  new DexieSelectionHistoryRepository(database)
)

const selection = new SelectionService({
  random: createCryptoRandomSource(),
  history,
})

const outcome = await selection.select(await database.get("root"))
if (outcome.kind === "selected") {
  // outcome.result — id, collectionId, entryId, entry, timestamp
  await history.getHistory()
}
```

## Testing

Vitest with `fake-indexeddb` (via `src/testing/collection-testing.ts`), covering
single/multi-entry picks, disabled exclusion, empty and all-disabled outcomes,
default and fractional weights, deterministic probability boundaries, invalid
weights, random-source injection, result shape, history recording, and history
survival after entry deletion.

## Unresolved design decisions

- Invalid weights are treated as a hard error (`InvalidEntryWeightError`)
  rather than being silently coerced to the default; the alternative (fall back
  to weight 1) was rejected to avoid silent mis-weights.
- History records snapshot the entry without its nested collection; consumers
  needing full subtrees read them from the collection documents.
