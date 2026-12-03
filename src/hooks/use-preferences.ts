import { useCallback, useSyncExternalStore } from "react"
import { useServices } from "@/components/services"
import type { Preferences } from "@/lib/preferences"

/** Subscribes the component to the preference store's current snapshot. */
export function usePreferences(): Preferences {
  const { preferences } = useServices()
  const subscribe = useCallback(
    (listener: () => void) => preferences.subscribe(listener),
    [preferences]
  )
  return useSyncExternalStore(subscribe, preferences.get)
}
