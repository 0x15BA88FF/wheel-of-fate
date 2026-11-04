import type { HistoricalEntry } from "./types"

/**
 * History snapshots an entry without its embedded nested collection, so
 * selecting from large trees cannot blow up storage; embedded subtrees
 * remain reachable through the collection documents themselves.
 */
export function toHistoricalEntry(
  entry: HistoricalEntry & { collection?: unknown }
): HistoricalEntry {
  const { collection: _embeddedCollection, ...rest } = entry
  return rest
}
