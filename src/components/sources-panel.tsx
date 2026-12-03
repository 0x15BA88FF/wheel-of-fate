import { Database, Link2, RefreshCw, TriangleAlert } from "lucide-react"
import { useCallback, useEffect, useState, useSyncExternalStore } from "react"
import { toast } from "sonner"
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { ScrollArea } from "@/components/ui/scroll-area"
import type { Collection } from "@/domain/collection/types"
import type { CollectionSource } from "@/domain/source/types"
import { useAction } from "@/hooks/use-action"
import { useCollections } from "@/hooks/use-collections"

/**
 * Collections that track a remote URL. Refreshing is **only** ever manual:
 * nothing here polls, and a failed refresh leaves the cached document
 * exactly as it was.
 */
export function SourcesPanel() {
  const { sources: sourceService, revision } = useServices()
  const { collections } = useCollections()
  const { run, pending } = useAction()
  const [sources, setSources] = useState<CollectionSource[]>()
  const [loadError, setLoadError] = useState(false)
  const [confirmTarget, setConfirmTarget] = useState<CollectionSource>()

  const subscribe = useCallback(
    (listener: () => void) => revision.subscribe(listener),
    [revision]
  )
  const version = useSyncExternalStore(subscribe, revision.getVersion)

  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` is the reload trigger
  useEffect(() => {
    let cancelled = false
    sourceService
      .list()
      .then((listed) => {
        if (!cancelled) {
          setSources(listed)
          setLoadError(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSources([])
          setLoadError(true)
        }
      })
    return () => {
      cancelled = true
    }
  }, [sourceService, version])

  const byId = new Map(collections.map((c: Collection) => [c.id, c]))

  const confirmRefresh = async () => {
    const target = confirmTarget
    if (target === undefined) {
      return
    }
    setConfirmTarget(undefined)
    const result = await run(() => sourceService.refresh(target.collectionId))
    if (!result.ok) {
      return
    }
    // The service reports expected failures as a result rather than
    // throwing, so the mutation seam cannot see them. Its messages are
    // already written for a user, so they are shown as-is.
    const outcome = result.value
    if (outcome.status === "failed") {
      toast.error(outcome.issues[0]?.message ?? "The refresh failed.")
      return
    }
    toast.success(`Refreshed from the source.`)
  }

  const forget = (source: CollectionSource) =>
    run(() => sourceService.forget(source.collectionId), {
      success: "Source forgotten. The collection was kept.",
    })

  if (sources === undefined) {
    return <p className="px-3 py-3 text-sm text-muted-foreground">Loading…</p>
  }

  if (loadError) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <TriangleAlert />
          </EmptyMedia>
          <EmptyTitle>Sources could not be loaded</EmptyTitle>
          <EmptyDescription>
            Local storage is unavailable. Your collections are unaffected.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  if (sources.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Database />
          </EmptyMedia>
          <EmptyTitle>No sources yet</EmptyTitle>
          <EmptyDescription>
            Import a collection from a URL and it will be listed here, ready to
            refresh whenever you ask.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <>
      <ScrollArea className="min-h-0 flex-1">
        <ul className="pb-3">
          {sources.map((source) => (
            <SourceRow
              key={source.collectionId}
              source={source}
              name={byId.get(source.collectionId)?.name}
              busy={pending}
              onRefresh={() => setConfirmTarget(source)}
              onForget={() => void forget(source)}
            />
          ))}
        </ul>
      </ScrollArea>

      <Dialog
        open={confirmTarget !== undefined}
        onOpenChange={(open: boolean) => {
          if (!open) {
            setConfirmTarget(undefined)
          }
        }}
      >
        <DialogContent showCloseButton={false} className="sm:max-w-xs">
          <DialogHeader>
            <DialogTitle>Refresh from the source?</DialogTitle>
            <DialogDescription>
              The collection will be replaced by whatever the URL returns, so
              any changes you made here are discarded. If the fetch fails,
              nothing changes.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" size="sm" />}>
              Cancel
            </DialogClose>
            <Button size="sm" onClick={() => void confirmRefresh()}>
              Refresh
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function SourceRow({
  source,
  name,
  busy,
  onRefresh,
  onForget,
}: {
  source: CollectionSource
  name: string | undefined
  busy: boolean
  onRefresh: () => void
  onForget: () => void
}) {
  return (
    <li className="group flex items-start gap-2 px-2.5 py-2.5 hover:bg-muted/60">
      <Link2
        aria-hidden="true"
        className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">{name ?? "Unknown collection"}</p>
        <p
          className="truncate text-xs text-muted-foreground"
          title={source.url}
        >
          {source.url}
        </p>
        {source.lastError === undefined ? (
          <p className="text-xs text-muted-foreground">
            Updated {formatWhen(source.lastFetchedAt)}
          </p>
        ) : (
          <p className="flex items-start gap-1 text-xs text-destructive">
            <TriangleAlert
              aria-hidden="true"
              className="mt-0.5 size-3 shrink-0"
            />
            <span className="min-w-0">
              Last refresh failed. Showing the copy from{" "}
              {formatWhen(source.lastFetchedAt)}.
            </span>
          </p>
        )}
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Refresh ${name ?? "collection"}`}
        disabled={busy}
        onClick={onRefresh}
        className="shrink-0 text-muted-foreground"
      >
        <RefreshCw />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for ${name ?? "collection"}`}
              disabled={busy}
              className="shrink-0 text-muted-foreground"
            >
              <Database />
            </Button>
          }
        />
        <DropdownMenuContent align="end" side="bottom">
          <DropdownMenuItem onClick={onRefresh}>Refresh now…</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onForget}>
            Stop tracking the URL
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}

/** Relative time, falling back to a date once it stops being useful. */
export function formatWhen(
  timestamp: number,
  now: number = Date.now()
): string {
  const seconds = Math.round((now - timestamp) / 1000)
  if (seconds < 60) {
    return "just now"
  }
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) {
    return `${minutes}m ago`
  }
  const hours = Math.round(minutes / 60)
  if (hours < 24) {
    return `${hours}h ago`
  }
  const days = Math.round(hours / 24)
  if (days < 7) {
    return `${days}d ago`
  }
  return new Date(timestamp).toLocaleDateString()
}
