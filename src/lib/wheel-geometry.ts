import type { Entry } from "@/domain/collection/types"

/** Default smallest arc a segment may occupy, in degrees. */
export const MIN_SWEEP_DEG = 7

/** Arcs narrower than this cannot hold a label inside them. */
export const LABEL_INSIDE_MIN_DEG = 16

export interface WheelSegment {
  entry: Entry
  /** Effective weight, with the read-time default of 1 applied. */
  weight: number
  /**
   * True probability of this entry being drawn, `0..1`. This is the honest
   * number, taken straight from the weights — unlike `sweepDeg`, which may
   * have been widened so a tiny slice stays visible.
   */
  share: number
  startDeg: number
  endDeg: number
  midDeg: number
  sweepDeg: number
  /** Whether the arc is wide enough to hold its label inside the wheel. */
  labelFitsInside: boolean
}

export interface WheelLayout {
  /** One segment per eligible entry, in document order. */
  segments: WheelSegment[]
  /** Entries left off the wheel because they are disabled. */
  disabledCount: number
  /**
   * True when a minimum arc was enforced, so at least one segment is wider
   * than its share. Callers should lean on `share` for exact odds.
   */
  minimumApplied: boolean
}

export interface WheelLayoutOptions {
  minSweepDeg?: number
  labelInsideMinDeg?: number
}

/**
 * Lays out the wheel so each arc is proportional to its entry's share of
 * the total weight — the wheel tells the truth about the odds rather than
 * showing equal slices for unequal weights.
 *
 * Disabled entries are omitted entirely: their probability is zero, so
 * giving them an arc would misrepresent the draw. Callers surface them
 * separately via `disabledCount`.
 *
 * Very small shares are widened to `minSweepDeg` so they stay clickable and
 * visible, with the deficit taken proportionally from the larger segments.
 * That makes the geometry approximate at extreme weight spreads, which is
 * why `share` is reported alongside it.
 */
export function layoutWheel(
  entries: readonly Entry[],
  options: WheelLayoutOptions = {}
): WheelLayout {
  const labelInsideMinDeg = options.labelInsideMinDeg ?? LABEL_INSIDE_MIN_DEG
  const eligible = entries.filter((entry) => entry.enabled !== false)
  const disabledCount = entries.length - eligible.length

  if (eligible.length === 0) {
    return { segments: [], disabledCount, minimumApplied: false }
  }

  const weights = eligible.map((entry) => entry.weight ?? 1)
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0)
  // A non-positive total would be rejected by the selection service before
  // any draw; fall back to equal slices rather than dividing by zero.
  const shares =
    totalWeight > 0
      ? weights.map((weight) => weight / totalWeight)
      : weights.map(() => 1 / eligible.length)

  const sweeps = applyMinimumSweep(shares, options.minSweepDeg ?? MIN_SWEEP_DEG)
  const minimumApplied = sweeps.some(
    (sweep, index) => sweep - shares[index] * 360 > 1e-9
  )

  const segments: WheelSegment[] = []
  let cursor = 0
  for (let index = 0; index < eligible.length; index++) {
    const sweepDeg = sweeps[index]
    const startDeg = cursor
    // The final segment closes the circle exactly, so rounding cannot leave
    // a hairline gap at the seam.
    const endDeg = index === eligible.length - 1 ? 360 : cursor + sweepDeg
    segments.push({
      entry: eligible[index],
      weight: weights[index],
      share: shares[index],
      startDeg,
      endDeg,
      midDeg: startDeg + (endDeg - startDeg) / 2,
      sweepDeg: endDeg - startDeg,
      labelFitsInside: endDeg - startDeg >= labelInsideMinDeg,
    })
    cursor = endDeg
  }

  return { segments, disabledCount, minimumApplied }
}

/**
 * Scales shares to degrees, holding every segment at or above `minDeg` by
 * taking the shortfall proportionally from the segments that have room.
 *
 * The minimum is itself capped at an equal share, so the requested floor can
 * never exceed what the circle can supply and the loop always terminates.
 */
function applyMinimumSweep(
  shares: readonly number[],
  minSweepDeg: number
): number[] {
  const count = shares.length
  const minDeg = Math.min(minSweepDeg, 360 / count)
  const sweeps = shares.map((share) => share * 360)
  const pinned = new Array<boolean>(count).fill(false)

  for (let pass = 0; pass < count; pass++) {
    const newlyPinned: number[] = []
    for (let index = 0; index < count; index++) {
      if (!pinned[index] && sweeps[index] < minDeg) {
        newlyPinned.push(index)
      }
    }
    if (newlyPinned.length === 0) {
      break
    }
    for (const index of newlyPinned) {
      pinned[index] = true
      sweeps[index] = minDeg
    }

    const freeIndices: number[] = []
    for (let index = 0; index < count; index++) {
      if (!pinned[index]) {
        freeIndices.push(index)
      }
    }
    if (freeIndices.length === 0) {
      break
    }

    const remaining = 360 - minDeg * (count - freeIndices.length)
    const freeShareTotal = freeIndices.reduce(
      (sum, index) => sum + shares[index],
      0
    )
    for (const index of freeIndices) {
      sweeps[index] =
        freeShareTotal > 0
          ? (shares[index] / freeShareTotal) * remaining
          : remaining / freeIndices.length
    }
  }

  return sweeps
}

/** Formats a share as a compact percentage, e.g. `0.0725` -> `"7%"`. */
export function formatShare(share: number): string {
  const percent = share * 100
  if (percent > 0 && percent < 1) {
    return "<1%"
  }
  return `${Math.round(percent)}%`
}
