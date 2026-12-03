import { useCallback, useRef, useState } from "react"
import { toast } from "sonner"
import { useServices } from "@/components/services"
import { errorMessage } from "@/lib/error-message"

export interface ActionOptions {
  /** Shown as a toast when the operation succeeds. */
  success?: string
  /**
   * Skips the shared revision bump. Only for operations that read rather
   * than change stored data.
   */
  readOnly?: boolean
}

/**
 * Tagged so that `void`-returning service calls can still be distinguished
 * from failures — `undefined` alone would be ambiguous for them.
 */
export type ActionResult<T> = { ok: true; value: T } | { ok: false }

export interface UseActionResult {
  /**
   * Runs a service call, reporting failure as a toast and signalling the
   * shared revision on success. Never rejects, so callers need no `catch`
   * and a rejected service promise can no longer vanish silently.
   */
  run: <T>(
    operation: () => Promise<T>,
    options?: ActionOptions
  ) => Promise<ActionResult<T>>
  /** True while at least one operation from this hook is in flight. */
  pending: boolean
}

/**
 * The single seam between UI event handlers and the application services.
 *
 * Before this existed every call site was a bare `void promise`, so a
 * `StorageError` produced an unhandled rejection and a dead-looking click.
 */
export function useAction(): UseActionResult {
  const { revision } = useServices()
  const [pending, setPending] = useState(false)
  const inFlight = useRef(0)

  const settle = useCallback((delta: number) => {
    inFlight.current += delta
    setPending(inFlight.current > 0)
  }, [])

  const run = useCallback(
    async <T>(
      operation: () => Promise<T>,
      options: ActionOptions = {}
    ): Promise<ActionResult<T>> => {
      settle(1)
      try {
        const value = await operation()
        if (options.readOnly !== true) {
          revision.bump()
        }
        if (options.success !== undefined) {
          toast.success(options.success)
        }
        return { ok: true, value }
      } catch (error) {
        toast.error(errorMessage(error))
        return { ok: false }
      } finally {
        settle(-1)
      }
    },
    [revision, settle]
  )

  return { run, pending }
}
