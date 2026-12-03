import { ArrowLeft, ChevronRight } from "lucide-react"
import { Fragment } from "react"
import type {
  CollectionRef,
  EntryRef,
} from "@/application/collection/addresses"
import type { NavigationState } from "@/application/navigation/types"
import { useServices } from "@/components/services"
import { Button } from "@/components/ui/button"
import { EntriesPanel } from "./entries-panel"
import { WheelView } from "./wheel-view"

/**
 * The working-area view of one opened collection: the wheel for the
 * current navigation level plus a minimal entries panel on the side.
 */
export function CollectionView({ state }: { state: NavigationState }) {
  const { navigation, entries: entryService } = useServices()

  // Addresses are derived from the navigation path so entry operations
  // always target the collection currently being viewed at its depth.
  const entryPath = state.path.map((step) => step.entry.id)
  const parent: CollectionRef = {
    collectionId: state.rootCollectionId,
    entryPath: [...entryPath],
  }

  const toggleEntryEnabled = async (entryId: string, enabled: boolean) => {
    const entry: EntryRef = { ...parent, entryId }
    await entryService.setEntryEnabled(entry, enabled)
    // Publishes fresh collection snapshots for wheel and panel alike.
    await navigation.revalidate()
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-12 shrink-0 items-center gap-1 overflow-hidden border-b border-border px-3">
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Go Back"
          disabled={!state.canGoBack}
          onClick={() => void navigation.goBack()}
          className="shrink-0 text-muted-foreground"
        >
          <ArrowLeft />
        </Button>
        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 items-center gap-1 overflow-x-auto"
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void navigation.goToDepth(0)}
            aria-current={state.depth === 0 || undefined}
            className="shrink-0 max-w-48 px-2 font-normal"
          >
            <span className="truncate">{state.rootCollection.name}</span>
          </Button>
          {state.path.map((step, index) => (
            <Fragment key={step.entry.id}>
              <ChevronRight
                aria-hidden="true"
                className="size-3 shrink-0 text-muted-foreground/60"
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void navigation.goToDepth(index + 1)}
                aria-current={index === state.depth - 1 || undefined}
                className="shrink-0 max-w-48 px-2 font-normal"
              >
                <span className="truncate">{step.entry.name}</span>
              </Button>
            </Fragment>
          ))}
        </nav>
      </header>
      <div className="grid min-h-0 flex-1 lg:grid-cols-[1fr_18rem]">
        <WheelView collection={state.currentCollection} />
        <EntriesPanel state={state} onToggle={toggleEntryEnabled} />
      </div>
    </div>
  )
}
