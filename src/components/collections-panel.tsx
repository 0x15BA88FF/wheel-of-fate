import { cn } from "cn"
import { EllipsisVertical, Plus } from "lucide-react"
import { useState } from "react"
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
import { ScrollArea } from "@/components/ui/scroll-area"
import type { Collection } from "@/domain/collection/types"
import { useAction } from "@/hooks/use-action"
import { useCollections } from "@/hooks/use-collections"
import { useNavigation } from "@/hooks/use-navigation"
import { AddCollectionDialog } from "./add-collection-dialog"

/**
 * The collection library: add a collection (upload / URL) and open,
 * duplicate or delete any stored top-level collection.
 *
 * `onOpened` lets the containing panel dismiss itself once a collection is
 * open, so the user lands straight on the wheel.
 */
export function CollectionsPanel({ onOpened }: { onOpened: () => void }) {
  const { navigation, collections: collectionService } = useServices()
  const navigationState = useNavigation()
  const { collections, loading, error } = useCollections()
  const { run, pending } = useAction()
  const [addOpen, setAddOpen] = useState(false)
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
        // A deleted open collection clears navigation, or truncates to the
        // nearest valid ancestor.
        await navigation.revalidate()
      },
      { success: `“${target.name}” deleted.` }
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
        <h3 className="truncate text-xs font-medium text-muted-foreground">
          Your Collections
        </h3>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Add Collection"
          onClick={() => setAddOpen(true)}
          className="text-muted-foreground"
        >
          <Plus />
        </Button>
      </div>

      <div className="min-h-0 flex-1">
        {loading && collections.length === 0 ? (
          <p className="px-1 text-xs text-muted-foreground">Loading…</p>
        ) : error !== undefined ? (
          <p className="px-1 text-xs text-destructive">{error}</p>
        ) : collections.length === 0 ? (
          <p className="px-1 text-xs leading-relaxed text-muted-foreground">
            No collections yet. Use + to import one.
          </p>
        ) : (
          <ScrollArea className="h-full">
            <ul className="space-y-0.5 pb-4">
              {collections.map((collection) => (
                <CollectionRow
                  key={collection.id}
                  collection={collection}
                  isActive={collection.id === activeRootId}
                  disabled={pending}
                  onOpen={() => void openCollection(collection.id)}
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
        onImported={async (collection) => {
          await openCollection(collection.id)
        }}
      />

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
  onDuplicate,
  onDelete,
}: {
  collection: Collection
  isActive: boolean
  disabled: boolean
  onOpen: () => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  return (
    <li className="group flex items-center gap-0.5">
      <Button
        variant={isActive ? "secondary" : "ghost"}
        size="sm"
        disabled={disabled}
        aria-current={isActive ? "page" : undefined}
        onClick={onOpen}
        className="min-w-0 flex-1 justify-start gap-2 rounded-2xl px-2.5 font-normal"
      >
        <span className="min-w-0 flex-1 truncate text-left">
          {collection.name}
        </span>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {collection.entries.length}
        </span>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Actions for ${collection.name}`}
              className={cn(
                "shrink-0 text-muted-foreground",
                "opacity-60 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 lg:opacity-0"
              )}
            >
              <EllipsisVertical />
            </Button>
          }
        />
        <DropdownMenuContent align="start" side="bottom">
          <DropdownMenuItem onClick={onOpen}>Open</DropdownMenuItem>
          <DropdownMenuItem onClick={onDuplicate}>Duplicate</DropdownMenuItem>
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
