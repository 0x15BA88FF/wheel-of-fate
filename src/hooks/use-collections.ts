import { useCallback, useEffect, useState, useSyncExternalStore } from "react"
import { useServices } from "@/components/services"
import type { Collection } from "@/domain/collection/types"

export interface UseCollectionsResult {
  collections: Collection[]
  loading: boolean
  error: string | undefined
}

/**
 * The stored top-level collections, reloaded whenever the shared revision
 * is bumped by a successful mutation.
 *
 * Callers used to have to remember to call a `refresh()` themselves, which
 * meant edits made anywhere else (entry toggles, for instance) left this
 * list stale. Subscribing to one signal removes that class of bug.
 */
export function useCollections(): UseCollectionsResult {
  const { collections: collectionService, revision } = useServices()
  const [collections, setCollections] = useState<Collection[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()

  const subscribe = useCallback(
    (listener: () => void) => revision.subscribe(listener),
    [revision]
  )
  const version = useSyncExternalStore(subscribe, revision.getVersion)

  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` is the reload trigger, not a value the body reads
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    collectionService
      .listCollections()
      .then((loaded) => {
        if (cancelled) {
          return
        }
        setCollections(loaded)
        setError(undefined)
      })
      .catch(() => {
        if (cancelled) {
          return
        }
        setError("Collections could not be loaded. Try again.")
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [collectionService, version])

  return { collections, loading, error }
}
