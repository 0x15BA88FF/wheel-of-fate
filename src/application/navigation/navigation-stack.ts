import type { NavigationFrame } from "./types"

/**
 * Pure stack operations for the navigation history.
 *
 * The stack is a plain, immutable array of frames with these invariants:
 *
 * - `frames[0]` always represents the root collection (`entryPath: []`).
 * - `frames[frames.length - 1]` is the top of the stack and represents the
 *   collection the user is currently viewing; depth is `frames.length - 1`.
 * - `entryPath` chains scope every frame's entry IDs to their position in
 *   the hierarchy, so entry IDs need not be globally unique.
 * - The stack always represents a valid path through the hierarchy; the
 *   owning `NavigationService` re-resolves it against collection documents.
 *
 * Every operation returns a new array and never mutates its input.
 */

/** Creates the initial stack containing only the root frame. */
export function createStack(): NavigationFrame[] {
  return [{ entryPath: [] }]
}

/** Current nesting depth; the root frame is depth 0. */
export function stackDepth(frames: readonly NavigationFrame[]): number {
  return Math.max(frames.length - 1, 0)
}

/** Entry path addressing the collection at the top of the stack. */
export function currentEntryPath(frames: readonly NavigationFrame[]): string[] {
  const top = frames[frames.length - 1]
  if (top === undefined) {
    throw new RangeError("The navigation stack is empty.")
  }
  return [...top.entryPath]
}

/**
 * Pushes the nested collection referenced by `entryId` onto a copy of the
 * stack, increasing the depth by one.
 */
export function pushFrame(
  frames: readonly NavigationFrame[],
  entryId: string
): NavigationFrame[] {
  return [...frames, { entryPath: [...currentEntryPath(frames), entryId] }]
}

/**
 * Pops the top frame off a copy of the stack, decreasing the depth by one.
 * Returns `null` when already at the root, which callers treat as a no-op.
 */
export function popFrame(
  frames: readonly NavigationFrame[]
): NavigationFrame[] | null {
  return frames.length <= 1 ? null : frames.slice(0, -1)
}

/**
 * Truncates a copy of the stack so the collection at `depth` becomes the
 * top and all deeper frames are removed. Valid range: `0 <= depth`.
 */
export function truncateToDepth(
  frames: readonly NavigationFrame[],
  depth: number
): NavigationFrame[] {
  if (!Number.isInteger(depth) || depth < 0 || depth > stackDepth(frames)) {
    throw new RangeError(
      `Depth ${depth} is outside the navigation stack (0–${stackDepth(frames)}).`
    )
  }
  return frames.slice(0, depth + 1)
}
