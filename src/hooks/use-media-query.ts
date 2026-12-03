import { useCallback, useSyncExternalStore } from "react"

/**
 * Tracks a CSS media query. The app is client-rendered only, so reading
 * `matchMedia` during the initial snapshot is safe and avoids a layout
 * flash on the first paint.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (listener: () => void) => {
      const list = window.matchMedia(query)
      list.addEventListener("change", listener)
      return () => list.removeEventListener("change", listener)
    },
    [query]
  )

  const getSnapshot = useCallback(
    () => window.matchMedia(query).matches,
    [query]
  )

  return useSyncExternalStore(subscribe, getSnapshot)
}

/** Matches Tailwind's `lg` breakpoint, where the layout gains a side panel. */
export const DESKTOP_QUERY = "(min-width: 64rem)"

export function useIsDesktop(): boolean {
  return useMediaQuery(DESKTOP_QUERY)
}
