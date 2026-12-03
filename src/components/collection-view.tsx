import { ListChecks } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import type {
  CollectionRef,
  EntryRef,
} from "@/application/collection/addresses"
import type { NavigationState } from "@/application/navigation/types"
import { EntryDialog, type EntryDraft } from "@/components/entry-dialog"
import { ResponsivePanel } from "@/components/responsive-panel"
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
import type { Entry } from "@/domain/collection/types"
import { useAction } from "@/hooks/use-action"
import { useIsDesktop } from "@/hooks/use-media-query"
import { usePreferences } from "@/hooks/use-preferences"
import { EntriesPanel, type EntryActions } from "./entries-panel"
import { WheelView } from "./wheel-view"

/**
 * The working-area view of one opened collection: the wheel plus its
 * editor, and the operations that mutate either.
 *
 * On desktop the editor sits permanently beside the wheel. Below the `lg`
 * breakpoint it moves into a drawer opened from a single button, so the
 * wheel keeps the full width of a phone screen.
 *
 * Renaming the collection lives in the library, not here — this view is
 * only the wheel and its entries.
 */
export function CollectionView({ state }: { state: NavigationState }) {
  const {
    navigation,
    entries: entryService,
    nested: nestedService,
    history: historyService,
    preferences,
  } = useServices()
  const { run, pending } = useAction()
  const isDesktop = useIsDesktop()
  const [entriesOpen, setEntriesOpen] = useState(false)
  const [editingEntry, setEditingEntry] = useState<Entry>()
  const [flattenTarget, setFlattenTarget] = useState<Entry>()
  const [wonEntryIds, setWonEntryIds] = useState<ReadonlySet<string>>(
    () => new Set()
  )

  // Addresses are derived from the navigation path so entry operations
  // always target the collection currently being viewed at its depth.
  const entryPath = state.path.map((step) => step.entry.id)
  const parent: CollectionRef = {
    collectionId: state.rootCollectionId,
    entryPath: [...entryPath],
  }
  const entryRef = (entryId: string): EntryRef => ({ ...parent, entryId })

  const collection = state.currentCollection
  const entries = collection.entries
  const skipPastWinners =
    usePreferences().skipPastWinners[collection.id] === true

  /**
   * Which entries have already won this wheel. Read from history rather
   * than written into the document, so turning the option off restores
   * them immediately and nothing about the collection was modified.
   */
  const refreshWonEntries = useCallback(async () => {
    if (!skipPastWinners) {
      setWonEntryIds(new Set())
      return
    }
    try {
      const records = await historyService.getHistoryForCollection(
        collection.id
      )
      setWonEntryIds(new Set(records.map((record) => record.entryId)))
    } catch {
      // Without history we simply hold nothing back.
      setWonEntryIds(new Set())
    }
  }, [historyService, collection.id, skipPastWinners])

  useEffect(() => {
    void refreshWonEntries()
  }, [refreshWonEntries])

  // Only entries actually present here count; an id could also belong to a
  // different wheel at another depth.
  const skippedEntryIds = new Set(
    entries
      .filter((entry) => wonEntryIds.has(entry.id) && entry.enabled !== false)
      .map((entry) => entry.id)
  )

  const effectiveCollection =
    skippedEntryIds.size === 0
      ? collection
      : {
          ...collection,
          entries: entries.map((entry) =>
            skippedEntryIds.has(entry.id) ? { ...entry, enabled: false } : entry
          ),
        }

  /** Runs a mutation, then republishes so the wheel and list both refresh. */
  const mutate = async (operation: () => Promise<unknown>, success?: string) =>
    run(
      async () => {
        await operation()
        await navigation.revalidate()
      },
      success === undefined ? undefined : { success }
    )

  const actions: EntryActions = {
    toggle: (entryId, enabled) => {
      void mutate(() =>
        entryService.setEntryEnabled(entryRef(entryId), enabled)
      )
    },
    add: async (name) => {
      const result = await mutate(() => entryService.addEntry(parent, { name }))
      return result.ok
    },
    edit: (entry) => setEditingEntry(entry),
    duplicate: (entryId) => {
      void mutate(
        () => entryService.duplicateEntry(entryRef(entryId)),
        "Entry duplicated."
      )
    },
    remove: (entryId) => {
      void mutate(() => entryService.deleteEntry(entryRef(entryId)))
    },
    move: (entryId, direction) => {
      const order = entries.map((entry) => entry.id)
      const from = order.indexOf(entryId)
      const to = from + direction
      if (from === -1 || to < 0 || to >= order.length) {
        return
      }
      const reordered = [...order]
      const [moved] = reordered.splice(from, 1)
      reordered.splice(to, 0, moved)
      void mutate(() => entryService.reorderEntries(parent, reordered))
    },
    enter: (entryId) => {
      setEntriesOpen(false)
      void run(() => navigation.enter(entryId), { readOnly: true })
    },
    convertToWheel: (entry) => {
      // The inner wheel takes the entry's name, so the UI never shows two
      // competing names for the same thing.
      void mutate(
        () =>
          nestedService.convertEntryToNested(entryRef(entry.id), {
            name: entry.name,
          }),
        `“${entry.name}” is now a wheel.`
      )
    },
    removeWheel: (entry) => setFlattenTarget(entry),
  }

  const confirmFlatten = async () => {
    const target = flattenTarget
    if (target === undefined) {
      return
    }
    setFlattenTarget(undefined)
    await mutate(
      () => nestedService.removeNestedCollection(entryRef(target.id)),
      `Inner wheel removed from “${target.name}”.`
    )
  }

  const saveEntry = async (draft: EntryDraft): Promise<boolean> => {
    const target = editingEntry
    if (target === undefined) {
      return false
    }
    const ref = entryRef(target.id)
    const result = await mutate(async () => {
      await entryService.editEntry(ref, {
        name: draft.name,
        description: draft.description === "" ? null : draft.description,
      })
      if (draft.weight !== (target.weight ?? 1)) {
        await entryService.setEntryWeight(ref, draft.weight)
      }
      // Keep an inner wheel's own name in step with its entry. The document
      // format stores both, but only the entry name is ever shown, so
      // letting them drift would leave a stale name in exported JSON.
      if (target.collection !== undefined && draft.name !== target.name) {
        await nestedService.editNestedCollection(ref, { name: draft.name })
      }
    })
    return result.ok
  }

  const panel = (
    <EntriesPanel
      state={state}
      actions={actions}
      busy={pending}
      skippedEntryIds={skippedEntryIds}
      skipPastWinners={skipPastWinners}
      onSkipPastWinnersChange={(enabled) =>
        preferences.setSkipPastWinners(collection.id, enabled)
      }
    />
  )

  const flattenDialog = (
    <Dialog
      open={flattenTarget !== undefined}
      onOpenChange={(open: boolean) => {
        if (!open) {
          setFlattenTarget(undefined)
        }
      }}
    >
      <DialogContent showCloseButton={false} className="sm:max-w-xs">
        <DialogHeader>
          <DialogTitle>
            Remove the wheel inside{" "}
            {flattenTarget !== undefined ? `“${flattenTarget.name}”` : ""}?
          </DialogTitle>
          <DialogDescription>
            {flattenTarget?.collection === undefined
              ? null
              : flattenTarget.collection.entries.length === 0
                ? "The entry stays, and becomes a plain entry again."
                : `Its ${flattenTarget.collection.entries.length} inner ${
                    flattenTarget.collection.entries.length === 1
                      ? "entry"
                      : "entries"
                  } will be deleted. The entry itself stays, and becomes a plain entry again. This can’t be undone.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" size="sm" />}>
            Cancel
          </DialogClose>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => void confirmFlatten()}
          >
            Remove wheel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )

  const entryDialog = editingEntry !== undefined && (
    <EntryDialog
      open
      onOpenChange={(open) => {
        if (!open) {
          setEditingEntry(undefined)
        }
      }}
      initial={{
        name: editingEntry.name,
        description: editingEntry.description ?? "",
        weight: editingEntry.weight ?? 1,
      }}
      onSubmit={saveEntry}
    />
  )

  if (isDesktop) {
    return (
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_20rem]">
        <WheelView
          collection={effectiveCollection}
          onDescend={actions.enter}
          onWin={() => void refreshWonEntries()}
        />
        <aside
          aria-label="Entries"
          className="flex min-h-0 flex-col border-l border-border"
        >
          {panel}
        </aside>
        {entryDialog}
        {flattenDialog}
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WheelView
        collection={effectiveCollection}
        onDescend={actions.enter}
        onWin={() => void refreshWonEntries()}
      />
      <div className="shrink-0 border-t border-border p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <Button
          variant="outline"
          onClick={() => setEntriesOpen(true)}
          className="w-full"
        >
          <ListChecks />
          Entries
        </Button>
      </div>
      <ResponsivePanel
        open={entriesOpen}
        onOpenChange={setEntriesOpen}
        title="Entries"
        description={`Edit what is on the ${collection.name} wheel.`}
      >
        {panel}
      </ResponsivePanel>
      {entryDialog}
      {flattenDialog}
    </div>
  )
}
