import { useCallback, useSyncExternalStore } from "react"
import type { NavigationState } from "@/application/navigation/types"
import { useServices } from "@/components/services"

/**
 * Subscribes the component to the navigation service's state.
 * `useSyncExternalStore` pairs naturally with the service's cached,
 * immutable state snapshots. `undefined` while no collection is open.
 */
export function useNavigation(): NavigationState | undefined {
  const { navigation } = useServices()
  const subscribe = useCallback(
    (listener: () => void) => navigation.subscribe(listener),
    [navigation]
  )
  const getSnapshot = useCallback(() => navigation.getState(), [navigation])
  return useSyncExternalStore(subscribe, getSnapshot)
}
