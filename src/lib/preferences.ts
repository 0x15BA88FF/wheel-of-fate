/**
 * Small user preferences that are not part of any collection document.
 *
 * Kept in `localStorage` rather than IndexedDB: these are per-browser
 * settings, not data, and keeping them out of the Dexie schema avoids a
 * migration for something a user would never miss if it were lost.
 *
 * Shaped like `Revision` — `subscribe` plus a snapshot getter — so views can
 * read it through `useSyncExternalStore`.
 */

const STORAGE_KEY = "wheel-preferences"

export interface Preferences {
  /** Per-collection: hold back entries that already won. */
  skipPastWinners: Record<string, boolean>
  /** Whether the wheel makes any sound. */
  sound: boolean
}

const DEFAULTS: Preferences = {
  skipPastWinners: {},
  sound: true,
}

export interface PreferenceStore {
  get(): Preferences
  skipsPastWinners(collectionId: string): boolean
  setSkipPastWinners(collectionId: string, enabled: boolean): void
  setSound(enabled: boolean): void
  subscribe(listener: () => void): () => void
}

function read(): Preferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === null) {
      return DEFAULTS
    }
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== "object" || parsed === null) {
      return DEFAULTS
    }
    const value = parsed as Partial<Preferences>
    return {
      skipPastWinners:
        typeof value.skipPastWinners === "object" &&
        value.skipPastWinners !== null
          ? value.skipPastWinners
          : {},
      sound: typeof value.sound === "boolean" ? value.sound : DEFAULTS.sound,
    }
  } catch {
    // Private mode can deny localStorage, and a hand-edited value can be
    // anything at all. Defaults are always a safe answer.
    return DEFAULTS
  }
}

export function createPreferenceStore(): PreferenceStore {
  let current = read()
  const listeners = new Set<() => void>()

  const commit = (next: Preferences) => {
    current = next
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Keep the in-memory value even when it cannot be persisted.
    }
    for (const listener of [...listeners]) {
      listener()
    }
  }

  return {
    get: () => current,
    skipsPastWinners: (collectionId) =>
      current.skipPastWinners[collectionId] === true,
    setSkipPastWinners(collectionId, enabled) {
      const skipPastWinners = { ...current.skipPastWinners }
      if (enabled) {
        skipPastWinners[collectionId] = true
      } else {
        delete skipPastWinners[collectionId]
      }
      commit({ ...current, skipPastWinners })
    },
    setSound(enabled) {
      commit({ ...current, sound: enabled })
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
