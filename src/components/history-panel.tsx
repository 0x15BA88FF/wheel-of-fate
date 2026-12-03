import { History, TriangleAlert } from "lucide-react"
import { useCallback, useEffect, useState, useSyncExternalStore } from "react"
import { useServices } from "@/components/services"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import type { SelectionHistoryRecord } from "@/domain/selection/types"
import { useAction } from "@/hooks/use-action"
import { useNavigation } from "@/hooks/use-navigation"
import { formatWhen } from "./sources-panel"

/**
 * Past spins, newest first. History is append-only and self-contained —
 * each record snapshots the entry and collection name at selection time —
 * so it stays readable after the entry or its whole collection is gone.
 */
export function HistoryPanel() {
  const { history: historyService, revision } = useServices()
  const navigation = useNavigation()
  const { run, pending } = useAction()
  const [records, setRecords] = useState<SelectionHistoryRecord[]>()
  const [loadError, setLoadError] = useState(false)
  const [thisCollectionOnly, setThisCollectionOnly] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)

  const openCollectionId = navigation?.rootCollectionId
  const filtering = thisCollectionOnly && openCollectionId !== undefined

  const subscribe = useCallback(
    (listener: () => void) => revision.subscribe(listener),
    [revision]
  )
  const version = useSyncExternalStore(subscribe, revision.getVersion)

  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` is the reload trigger
  useEffect(() => {
    let cancelled = false
    const load =
      filtering && openCollectionId !== undefined
        ? historyService.getHistoryForCollection(openCollectionId)
        : historyService.getHistory()
    load
      .then((loaded) => {
        if (!cancelled) {
          setRecords(loaded)
          setLoadError(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRecords([])
          setLoadError(true)
        }
      })
    return () => {
      cancelled = true
    }
  }, [historyService, version, filtering, openCollectionId])

  const clear = async () => {
    setConfirmClear(false)
    await run(() => historyService.clearHistory(), {
      success: "History cleared.",
    })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {openCollectionId !== undefined && (
        // Not a <label>: the Base UI switch renders a button, which a label
        // cannot be bound to, so the text is referenced by id instead.
        <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2 text-xs text-muted-foreground">
          <span id="history-filter-label">This collection only</span>
          <Switch
            checked={thisCollectionOnly}
            onCheckedChange={setThisCollectionOnly}
            aria-labelledby="history-filter-label"
          />
        </div>
      )}
      {openCollectionId !== undefined && <Separator className="shrink-0" />}

      {records === undefined ? (
        <p className="px-3 py-3 text-sm text-muted-foreground">Loading</p>
      ) : loadError ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TriangleAlert />
            </EmptyMedia>
            <EmptyTitle>History could not be loaded</EmptyTitle>
            <EmptyDescription>
              Local storage is unavailable. Your collections are unaffected.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : records.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <History />
            </EmptyMedia>
            <EmptyTitle>
              {filtering ? "Nothing from this collection" : "No spins yet"}
            </EmptyTitle>
            <EmptyDescription>
              {filtering
                ? "Spins from other collections are still listed when the filter is off."
                : "Every spin is recorded here, so you can see what the wheel has been choosing."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <ScrollArea className="min-h-0 flex-1">
            <ul className="pb-3">
              {records.map((record) => (
                <li
                  key={record.id}
                  className="flex items-baseline gap-2 px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{record.entry.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {record.collectionName}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {formatWhen(record.timestamp)}
                  </span>
                </li>
              ))}
            </ul>
          </ScrollArea>
          <div className="shrink-0 border-t border-border px-2 pt-2">
            <Button
              variant="destructive"
              size="sm"
              disabled={pending}
              onClick={() => setConfirmClear(true)}
              className="w-full"
            >
              Clear history
            </Button>
          </div>
        </>
      )}

      <Dialog open={confirmClear} onOpenChange={setConfirmClear}>
        <DialogContent showCloseButton={false} className="sm:max-w-xs">
          <DialogHeader>
            <DialogTitle>Clear the whole history?</DialogTitle>
            <DialogDescription>
              Every recorded spin is deleted, across all collections. Your
              collections themselves are untouched. This can’t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" size="sm" />}>
              Cancel
            </DialogClose>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => void clear()}
            >
              Clear history
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
