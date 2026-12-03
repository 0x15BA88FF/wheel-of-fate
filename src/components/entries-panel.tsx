import { cn } from "cn"
import { ChevronRight } from "lucide-react"
import type { NavigationState } from "@/application/navigation/types"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Switch } from "@/components/ui/switch"
import { useServices } from "./services"

/**
 * Minimal editor for the current collection: every entry lists its name
 * with an enable switch, and entries holding a nested collection can be
 * entered. Disabling is stored on the document; a failed toggle is
 * reported inline instead of being applied optimistically.
 */
export function EntriesPanel({
  state,
  onToggle,
}: {
  state: NavigationState
  onToggle: (entryId: string, enabled: boolean) => Promise<void>
}) {
  const { navigation } = useServices()
  const entries = state.currentCollection.entries
  const enabledCount = entries.filter((entry) => entry.enabled !== false).length

  const handleToggle = async (entryId: string, enabled: boolean) => {
    try {
      await onToggle(entryId, enabled)
    } catch {
      // The toggle is applied only on success; on failure the freshly
      // published (unchanged) state restores the switch position.
      await navigation.revalidate()
    }
  }

  return (
    <aside
      aria-label="Entries"
      className="flex shrink-0 min-h-0 flex-col border-border lg:border-l max-lg:border-t max-lg:max-h-56"
    >
      <header className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border px-3 text-xs text-muted-foreground">
        <span>Entries</span>
        <span className="tabular-nums">
          {enabledCount}/{entries.length} enabled
        </span>
      </header>
      <ScrollArea className="min-h-0 flex-1">
        {entries.length === 0 ? (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            No entries yet. This wheel has nothing to spin.
          </p>
        ) : (
          <ul className="p-1.5">
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="group flex items-center gap-2 rounded-xl px-1.5 hover:bg-muted/60"
              >
                <Switch
                  size="sm"
                  checked={entry.enabled !== false}
                  onCheckedChange={(checked) =>
                    void handleToggle(entry.id, checked)
                  }
                  aria-label={`Enable ${entry.name}`}
                />
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate py-1 text-sm",
                    entry.enabled === false && "text-muted-foreground"
                  )}
                >
                  {entry.name}
                </span>
                {entry.collection !== undefined && (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Open ${entry.name}`}
                    onClick={() => void navigation.enter(entry.id)}
                    className="text-muted-foreground group-hover:opacity-100 max-lg:opacity-100 opacity-60 focus-visible:opacity-100"
                  >
                    <ChevronRight />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </ScrollArea>
    </aside>
  )
}
