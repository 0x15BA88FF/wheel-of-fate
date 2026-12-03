import { cn } from "cn"
import { ChevronRight } from "lucide-react"
import type { NavigationState } from "@/application/navigation/types"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Switch } from "@/components/ui/switch"

/**
 * Editor for the current collection: every entry lists its name with an
 * enable switch, and entries holding a nested collection can be entered.
 *
 * Toggling is not optimistic — the switch position comes from the published
 * navigation state, so a failed write simply leaves it where it was while
 * the caller reports the error.
 */
export function EntriesPanel({
  state,
  onToggle,
  onEnter,
}: {
  state: NavigationState
  onToggle: (entryId: string, enabled: boolean) => Promise<void>
  onEnter: (entryId: string) => void
}) {
  const entries = state.currentCollection.entries
  const enabledCount = entries.filter((entry) => entry.enabled !== false).length

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border px-3 text-xs text-muted-foreground max-lg:hidden">
        <span>Entries</span>
        <span className="tabular-nums">
          {enabledCount}/{entries.length} enabled
        </span>
      </header>
      <ScrollArea className="min-h-0 flex-1">
        {entries.length === 0 ? (
          <p className="px-3 py-3 text-sm text-muted-foreground">
            No entries yet. This wheel has nothing to spin.
          </p>
        ) : (
          <ul className="p-1.5 pb-3">
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="group flex items-center gap-3 rounded-xl px-1.5 hover:bg-muted/60 lg:gap-2"
              >
                <Switch
                  checked={entry.enabled !== false}
                  onCheckedChange={(checked) =>
                    void onToggle(entry.id, checked)
                  }
                  aria-label={`Enable ${entry.name}`}
                  className="shrink-0"
                />
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate py-2 text-sm lg:py-1",
                    entry.enabled === false && "text-muted-foreground"
                  )}
                >
                  {entry.name}
                </span>
                {entry.collection !== undefined && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Open ${entry.name}`}
                    onClick={() => onEnter(entry.id)}
                    className="shrink-0 text-muted-foreground opacity-100 lg:opacity-60 lg:group-hover:opacity-100 lg:focus-visible:opacity-100"
                  >
                    <ChevronRight />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </ScrollArea>
    </div>
  )
}
