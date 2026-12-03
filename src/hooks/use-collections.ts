import { useCallback, useEffect, useState } from "react"
import { useServices } from "@/components/services"
import type { Collection } from "@/domain/collection/types"

export interface UseCollectionsResult {
  collections: Collection[]
  loading: boolean
  error: string | undefined
  /** Reloads the list from the repository; call after any mutation. */
  refresh: () => Promise<void>
}

export function useCollections(): UseCollectionsResult {
  const { collections: collectionService } = useServices()
  const [collections, setCollections] = useState<Collection[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      setCollections(await collectionService.listCollections())
      setError(undefined)
    } catch {
      setError("Collections could not be loaded. Try again.")
    } finally {
      setLoading(false)
    }
  }, [collectionService])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { collections, loading, error, refresh }
}
