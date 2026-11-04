import type { Collection, Entry } from "../collection/types"
import type { RandomSource } from "./rand"
import type { EmptySelectionReason } from "./types"

/** An entry paired with its effective (defaulted or explicit) weight. */
export interface SelectionCandidate {
  entry: Entry
  weight: number
}

export function selectEligibleEntry(
  collection: Collection,
  random: RandomSource
): {
  entry?: Entry
  weight?: number
  reason?: EmptySelectionReason
} {
  const eligible = collection.entries.filter((entry) => entry.enabled !== false)

  if (eligible.length === 0) {
    const reason =
      collection.entries.length === 0 ? "no-entries" : "no-enabled-entries"
    return { reason }
  }

  const candidates: SelectionCandidate[] = eligible.map((entry) => ({
    entry,
    weight: effectiveWeight(entry),
  }))

  // Scale by the maximum weight, an exact rescaling that preserves every
  // probability ratio: P(E_i) = a_i / Σ a_j still holds after dividing all
  // weights by max(w). This keeps Σ a finite even when the raw sum would
  // overflow to Infinity, and ≥ 1 since the maximum scales to exactly 1.
  const maxWeight = Math.max(...candidates.map(({ weight }) => weight))
  const scaled = candidates.map(({ entry, weight }) => ({
    entry,
    weight: weight / maxWeight,
  }))
  const total = scaled.reduce((sum, { weight }) => sum + weight, 0)
  const pointer = clampUniform(random) * total

  let cumulative = 0
  let selected: SelectionCandidate | undefined
  for (const candidate of scaled) {
    cumulative += candidate.weight
    if (pointer < cumulative) {
      selected = candidate
      break
    }
  }

  return {
    entry: selected?.entry,
    weight: selected?.weight,
  }
}

/**
 * An entry is eligible unless `enabled` is explicitly `false`; missing
 * weights default to `1`. Invalid weights (non-positive, non-finite) are a
 * caller error and are surfaced by the application layer, not silently
 * re-weighted here.
 */
export function effectiveWeight(entry: Entry): number {
  return entry.weight ?? 1
}

/** Narrows a random value into `[0, 1)` for the pointer calculation. */
function clampUniform(random: RandomSource): number {
  const value = random()
  if (Number.isNaN(value)) {
    throw new Error("The random source returned NaN.")
  }
  // Defensive clamping keeps misbehaving sources (r < 0 or r ≥ 1) from
  // pointing outside the cumulative distribution; the uniform contract
  // itself is verified in tests.
  const largestBelowOne = 1 - Number.EPSILON / 2
  return Math.min(Math.max(value, 0), largestBelowOne)
}
