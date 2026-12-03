/**
 * A monotonic counter the UI can subscribe to, bumped after every successful
 * mutation. It is the shared signal that lets independent views (the
 * collection list, navigation, the wheel) refresh from one place instead of
 * each remembering to reload after every operation.
 *
 * It carries no data — only "something changed" — so it cannot drift out of
 * sync with the repository the way a cached copy would.
 */
export interface Revision {
  /** Signals that stored data changed; notifies every subscriber. */
  bump(): void
  /** Registers a listener; returns an unsubscribe function. */
  subscribe(listener: () => void): () => void
  /** The current version, for `useSyncExternalStore`. */
  getVersion(): number
}

export function createRevision(): Revision {
  let version = 0
  const listeners = new Set<() => void>()

  return {
    bump() {
      version += 1
      for (const listener of [...listeners]) {
        listener()
      }
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    getVersion() {
      return version
    },
  }
}
