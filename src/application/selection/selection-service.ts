import type { Collection } from "@/domain/collection/types"
import { InvalidEntryWeightError } from "@/domain/selection/errors"
import type { RandomSource } from "@/domain/selection/rand"
import { createCryptoRandomSource } from "@/domain/selection/rand"
import type { SelectionHistoryRecorder } from "@/domain/selection/repository"
import type {
  SelectionOutcome,
  SelectionResult,
} from "@/domain/selection/types"
import {
  effectiveWeight,
  selectEligibleEntry,
} from "@/domain/selection/weighted-selection"
import { createUuidGenerator, type IdGenerator } from "@/lib/id"

export interface SelectionServiceOptions {
  /** Injects the uniform random source; defaults to the crypto source. */
  random?: RandomSource
  /** Injects selection event IDs; defaults to UUID generation. */
  generateId?: IdGenerator
  /** Returns the selection time as epoch milliseconds; defaults to now. */
  now?: () => number
  /**
   * When provided, successful selections are recorded here automatically.
   * Empty selections are never recorded.
   */
  history?: SelectionHistoryRecorder
}

/**
 * Application service for random selection. It accepts a collection
 * document as input and never modifies it, never persists anything about
 * the collection, and never navigates: a selection produces only a
 * structured result; entering a nested collection remains a separate,
 * caller-driven operation.
 */
export class SelectionService {
  readonly #random: RandomSource
  readonly #generateId: IdGenerator
  readonly #now: () => number
  readonly #history: SelectionHistoryRecorder | undefined

  constructor(options: SelectionServiceOptions = {}) {
    this.#random = options.random ?? createCryptoRandom()
    this.#generateId = options.generateId ?? createUuidGenerator()
    this.#now = options.now ?? Date.now
    this.#history = options.history
  }

  /**
   * Draws one entry from the collection by weighted random selection over
   * the eligible (not explicitly disabled) entries.
   *
   * @throws `InvalidEntryWeightError` when any eligible entry carries a
   * weight that is not a positive finite number.
   */
  async select(collection: Collection): Promise<SelectionOutcome> {
    this.#validateWeights(collection)

    const picked = selectEligibleEntry(collection, this.#random)
    const pickedEntry = picked.entry

    if (pickedEntry === undefined) {
      return {
        kind: "empty",
        collectionId: collection.id,
        reason: picked.reason ?? "no-enabled-entries",
      }
    }

    const result: SelectionResult = {
      id: this.#generateId(),
      collectionId: collection.id,
      entryId: pickedEntry.id,
      // Snapshot the entry so the result stays stable even if the caller
      // mutates or deletes the original document afterwards.
      entry: structuredClone(pickedEntry),
      timestamp: this.#now(),
    }

    await this.#history?.record(result)

    return { kind: "selected", result }
  }

  /** Every eligible entry must carry a positive, finite weight. */
  #validateWeights(collection: Collection): void {
    for (const entry of collection.entries) {
      if (entry.enabled === false) {
        continue
      }
      const weight = effectiveWeight(entry)
      if (!Number.isFinite(weight) || weight <= 0) {
        throw new InvalidEntryWeightError(entry.id, entry.weight)
      }
    }
  }
}

function createCryptoRandom(): RandomSource {
  return createCryptoRandomSource()
}
