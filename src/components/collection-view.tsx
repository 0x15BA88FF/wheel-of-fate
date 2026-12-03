import { ListChecks } from "lucide-react"
import { useState } from "react"
import type {
  CollectionRef,
  EntryRef,
} from "@/application/collection/addresses"
import type { NavigationState } from "@/application/navigation/types"
import { ResponsivePanel } from "@/components/responsive-panel"
import { useServices } from "@/components/services"
import { Button } from "@/components/ui/button"
import { useAction } from "@/hooks/use-action"
import { useIsDesktop } from "@/hooks/use-media-query"
import { EntriesPanel } from "./entries-panel"
import { WheelView } from "./wheel-view"

/**
 * The working-area view of one opened collection.
 *
 * On desktop the entry editor sits permanently beside the wheel. Below the
 * `lg` breakpoint it moves into a drawer opened from a summary bar, so the
 * wheel keeps the full width of a phone screen instead of sharing it with a
 * cramped list.
 */
export function CollectionView({ state }: { state: NavigationState }) {
  const { navigation, entries: entryService } = useServices()
  const { run } = useAction()
  const isDesktop = useIsDesktop()
  const [entriesOpen, setEntriesOpen] = useState(false)

  // Addresses are derived from the navigation path so entry operations
  // always target the collection currently being viewed at its depth.
  const entryPath = state.path.map((step) => step.entry.id)
  const parent: CollectionRef = {
    collectionId: state.rootCollectionId,
    entryPath: [...entryPath],
  }

  const entries = state.currentCollection.entries
  const enabledCount = entries.filter((entry) => entry.enabled !== false).length

  const toggleEntryEnabled = async (entryId: string, enabled: boolean) => {
    const entry: EntryRef = { ...parent, entryId }
    await run(async () => {
      await entryService.setEntryEnabled(entry, enabled)
      // Publishes fresh collection snapshots for wheel and panel alike.
      await navigation.revalidate()
    })
  }

  const enterEntry = (entryId: string) =>
    void run(() => navigation.enter(entryId), { readOnly: true })

  const panel = (
    <EntriesPanel
      state={state}
      onToggle={toggleEntryEnabled}
      onEnter={enterEntry}
    />
  )

  if (isDesktop) {
    return (
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_18rem]">
        <WheelView collection={state.currentCollection} />
        <aside
          aria-label="Entries"
          className="flex min-h-0 flex-col border-l border-border"
        >
          {panel}
        </aside>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WheelView collection={state.currentCollection} />
      <div className="shrink-0 border-t border-border p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <Button
          variant="outline"
          onClick={() => setEntriesOpen(true)}
          className="w-full justify-between font-normal"
        >
          <span className="flex items-center gap-2">
            <ListChecks />
            Entries
          </span>
          <span className="text-xs tabular-nums text-muted-foreground">
            {enabledCount}/{entries.length} enabled
          </span>
        </Button>
      </div>
      <ResponsivePanel
        open={entriesOpen}
        onOpenChange={setEntriesOpen}
        title="Entries"
        description={`${enabledCount} of ${entries.length} enabled in ${state.currentCollection.name}.`}
      >
        {panel}
      </ResponsivePanel>
    </div>
  )
}
