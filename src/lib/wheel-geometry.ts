import type { Entry } from "@/domain/collection/types"

/** Default smallest arc a segment may occupy, in degrees. */
export const MIN_SWEEP_DEG = 7

/**
 * How many categorical colour slots the wheel has. Segments take slots in
 * fixed order; the palette lives in `src/index.css` as `--wheel-1..8`.
 */
export const WHEEL_COLOR_COUNT = 8

/** The CSS colour for a slot, for use as an SVG fill or a legend swatch. */
export function wheelColorVar(colorIndex: number): string {
  return `var(--wheel-${(colorIndex % WHEEL_COLOR_COUNT) + 1})`
}

/**
 * Assigns a colour slot per segment in fixed order, never by rank, so an
 * entry keeps its colour as other entries are enabled or disabled around it.
 *
 * A wheel wraps, so the last segment touches the first. Plain `i % 8` would
 * collide there whenever the count leaves a remainder of one, so that single
 * case is nudged to the next slot — which is distinct from both its
 * neighbour and the first segment.
 *
 * Unlike a chart series set, a wheel cannot fold its surplus into "Other":
 * every segment has to stay identifiable. Past eight, slots therefore repeat,
 * and identity leans on the entries list, which names every segment in text
 * beside its colour.
 */
export function assignColorIndex(position: number, total: number): number {
  const slot = position % WHEEL_COLOR_COUNT
  const wrapsOntoFirst =
    total > 1 &&
    total % WHEEL_COLOR_COUNT === 1 &&
    position === total - 1 &&
    slot === 0
  return wrapsOntoFirst ? 1 : slot
}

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
  /** Index into the categorical palette; see `assignColorIndex`. */
  colorIndex: number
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
      colorIndex: assignColorIndex(index, eligible.length),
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

/** Where the pointer sits, in the same angle space as the segments. */
export const POINTER_DEG = 270

/** Keeps a landing clear of a segment edge, so it never looks ambiguous. */
export const LANDING_EDGE_INSET_DEG = 4

export function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360
}

/**
 * An angle inside the segment, inset from both edges so the wheel can stop
 * anywhere within the winning slice — including a near miss — without ever
 * appearing to straddle a boundary. `fraction` is in `[0, 1)`.
 *
 * Cosmetic only. The winner is already decided by the selection service
 * before this is called, so the fraction may come from `Math.random` and
 * can never influence the odds.
 */
export function landingAngle(segment: WheelSegment, fraction: number): number {
  const inset = Math.min(LANDING_EDGE_INSET_DEG, segment.sweepDeg / 3)
  const usable = segment.sweepDeg - inset * 2
  if (usable <= 0) {
    return segment.midDeg
  }
  const clamped = Math.min(Math.max(fraction, 0), 0.999999)
  return segment.startDeg + inset + clamped * usable
}

/**
 * Which segment currently sits under the pointer, or -1.
 *
 * A segment drawn at wheel-angle `t` appears on screen at `t + rotation`,
 * so the wheel-space angle beneath a fixed pointer is
 * `POINTER_DEG - rotation`.
 */
export function segmentIndexAtPointer(
  segments: readonly WheelSegment[],
  rotationDeg: number
): number {
  const angle = normalizeDeg(POINTER_DEG - rotationDeg)
  return segments.findIndex(
    (segment) => angle >= segment.startDeg && angle < segment.endDeg
  )
}
