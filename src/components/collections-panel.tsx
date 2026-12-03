import { cn } from "cn"
import { EllipsisVertical, Library, Plus, Upload } from "lucide-react"
import { useState } from "react"
import {
  CollectionDialog,
  type CollectionDraft,
} from "@/components/collection-dialog"
import { Hint } from "@/components/hint"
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
import { useAction } from "@/hooks/use-action"
import { useCollections } from "@/hooks/use-collections"
import { useNavigation } from "@/hooks/use-navigation"
import { downloadJsonFile } from "@/infrastructure/files/json-file"
import { AddCollectionDialog } from "./add-collection-dialog"

/**
 * The collection library: add a collection (upload / URL) and open,
 * duplicate or delete any stored top-level collection.
 *
 * `onOpened` lets the containing panel dismiss itself once a collection is
 * open, so the user lands straight on the wheel.
 */
export function CollectionsPanel({ onOpened }: { onOpened: () => void }) {
  const {
    navigation,
    collections: collectionService,
    exports: exportService,
    sources: sourceService,
  } = useServices()
  const navigationState = useNavigation()
  const { collections, loading, error } = useCollections()
  const { run, pending } = useAction()
  const [addOpen, setAddOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [renameTarget, setRenameTarget] = useState<Collection>()
  const [deleteTarget, setDeleteTarget] = useState<Collection>()

  const activeRootId = navigationState?.rootCollectionId

  const openCollection = async (collectionId: string) => {
    const result = await run(() => navigation.openRoot(collectionId), {
      readOnly: true,
    })
    if (result.ok) {
      onOpened()
    }
  }

  const createCollection = async (draft: CollectionDraft) => {
    const result = await run(
      () =>
        collectionService.createCollection({
          name: draft.name,
          ...(draft.description === ""
            ? {}
            : { description: draft.description }),
        }),
      { success: "Collection created." }
    )
    if (!result.ok) {
      return false
    }
    await openCollection(result.value.id)
    return true
  }

  const renameCollection = async (draft: CollectionDraft) => {
    const target = renameTarget
    if (target === undefined) {
      return false
    }
    const result = await run(
      async () => {
        await collectionService.renameCollection(target.id, draft.name)
        await collectionService.editCollectionDescription(
          target.id,
          draft.description === "" ? null : draft.description
        )
        await navigation.revalidate()
      },
      { success: "Collection updated." }
    )
    return result.ok
  }

  const exportCollection = (collectionId: string) =>
    run(
      async () => {
        const exported = await exportService.exportCollection(collectionId)
        downloadJsonFile(exported.filename, exported.json)
      },
      { readOnly: true }
    )

  const duplicate = (collectionId: string) =>
    run(() => collectionService.duplicateCollection(collectionId), {
      success: "Collection duplicated.",
    })

  const confirmDelete = async () => {
    const target = deleteTarget
    if (target === undefined) {
      return
    }
    setDeleteTarget(undefined)
    await run(
      async () => {
        await collectionService.deleteCollection(target.id)
        // Otherwise the Sources tab keeps a record pointing at a collection
        // that no longer exists.
        await sourceService.forget(target.id)
        // A deleted open collection clears navigation, or truncates to the
        // nearest valid ancestor.
        await navigation.revalidate()
      },
      { success: `“${target.name}” deleted.` }
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 p-3">
        <Button
          size="sm"
          onClick={() => setCreateOpen(true)}
          className="min-w-0 flex-1"
        >
          <Plus />
          New collection
        </Button>
        <Hint label="Import from a file or URL">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Import a collection from a file or URL"
            onClick={() => setAddOpen(true)}
            className="shrink-0 text-muted-foreground"
          >
            <Upload />
          </Button>
        </Hint>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {loading && collections.length === 0 ? (
          <p className="px-3 text-sm text-muted-foreground">Loading</p>
        ) : error !== undefined ? (
          <p className="px-3 text-sm text-destructive">{error}</p>
        ) : collections.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Library />
              </EmptyMedia>
              <EmptyTitle>No collections yet</EmptyTitle>
              <EmptyDescription>
                Create one to start building a wheel, or import an existing JSON
                document.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ScrollArea className="h-full">
            <ul className="p-3">
              {collections.map((collection) => (
                <CollectionRow
                  key={collection.id}
                  collection={collection}
                  isActive={collection.id === activeRootId}
                  disabled={pending}
                  onOpen={() => void openCollection(collection.id)}
                  onRename={() => setRenameTarget(collection)}
                  onExport={() => void exportCollection(collection.id)}
                  onDuplicate={() => void duplicate(collection.id)}
                  onDelete={() => setDeleteTarget(collection)}
                />
              ))}
            </ul>
          </ScrollArea>
        )}
      </div>

      <AddCollectionDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onImported={async (collection, sourceUrl) => {
          // A URL import becomes a tracked source, so it can be refreshed
          // later from the Sources tab.
          if (sourceUrl !== undefined) {
            await run(() => sourceService.register(collection.id, sourceUrl))
          }
          await openCollection(collection.id)
        }}
      />

      <CollectionDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSubmit={createCollection}
      />

      {renameTarget !== undefined && (
        <CollectionDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setRenameTarget(undefined)
            }
          }}
          initial={{
            name: renameTarget.name,
            description: renameTarget.description ?? "",
          }}
          onSubmit={renameCollection}
        />
      )}

      <Dialog
        open={deleteTarget !== undefined}
        onOpenChange={(open: boolean) => {
          if (!open) {
            setDeleteTarget(undefined)
          }
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="overscroll-contain sm:max-w-xs"
        >
          <DialogHeader>
            <DialogTitle>
              Delete{" "}
              {deleteTarget !== undefined ? `“${deleteTarget.name}”` : ""}?
            </DialogTitle>
            <DialogDescription>
              The collection and all of its entries will be removed. This can’t
              be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" size="sm" />}>
              Cancel
            </DialogClose>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => void confirmDelete()}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function CollectionRow({
  collection,
  isActive,
  disabled,
  onOpen,
  onRename,
  onExport,
  onDuplicate,
  onDelete,
}: {
  collection: Collection
  isActive: boolean
  disabled: boolean
  onOpen: () => void
  onRename: () => void
  onExport: () => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  return (
    // The row itself carries the highlight, so the actions button sits
    // inside the selected surface rather than beside it.
    <li
      className={cn(
        "group flex items-center gap-1 pr-1 pl-2.5 transition-colors",
        isActive
          ? "bg-secondary text-secondary-foreground"
          : "hover:bg-muted/60"
      )}
    >
      <button
        type="button"
        disabled={disabled}
        aria-current={isActive ? "page" : undefined}
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-2 py-2.5 text-left outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
      >
        <span className="min-w-0 flex-1 truncate text-sm">
          {collection.name}
        </span>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {collection.entries.length}
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for ${collection.name}`}
              className={cn(
                "shrink-0 text-muted-foreground hover:bg-transparent",
                "opacity-60 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 lg:opacity-0"
              )}
            >
              <EllipsisVertical />
            </Button>
          }
        />
        <DropdownMenuContent align="start" side="bottom">
          <DropdownMenuItem onClick={onOpen}>Open</DropdownMenuItem>
          <DropdownMenuItem onClick={onRename}>Rename</DropdownMenuItem>
          <DropdownMenuItem onClick={onDuplicate}>Duplicate</DropdownMenuItem>
          <DropdownMenuItem onClick={onExport}>Export JSON</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={onDelete}
            className="text-destructive data-[highlighted]:text-destructive"
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}
