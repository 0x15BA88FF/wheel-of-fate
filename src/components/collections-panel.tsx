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
import { useCollections } from "@/hooks/use-collections"
import { useNavigation } from "@/hooks/use-navigation"
import { AddCollectionDialog } from "./add-collection-dialog"

/**
 * The sidebar's collections content: the entry point for adding a
 * collection (upload / URL) and the list of every stored top-level
 * collection for opening, duplicating or deleting.
 */
export function CollectionsPanel() {
  const { navigation, collections: collectionService } = useServices()
  const navigationState = useNavigation()
  const { collections, loading, error, refresh } = useCollections()
  const [addOpen, setAddOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Collection>()

  const activeRootId = navigationState?.rootCollectionId

  const openCollection = async (collectionId: string) => {
    await navigation.openRoot(collectionId)
  }

  const duplicate = async (collectionId: string) => {
    await collectionService.duplicateCollection(collectionId)
    await refresh()
  }

  const confirmDelete = async () => {
    const target = deleteTarget
    if (target === undefined) {
      return
    }
    await collectionService.deleteCollection(target.id)
    setDeleteTarget(undefined)
    // A deleted open collection clears navigation (or truncates to the
    // nearest valid ancestor) and publishes fresh state.
    await navigation.revalidate()
    await refresh()
  }

  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex shrink-0 items-center justify-between gap-2">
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
            No Collections yet. Click + to add one.
          </p>
        ) : (
          <ScrollArea className="min-h-0">
            <ul className="space-y-0.5">
              {collections.map((collection) => (
                <CollectionRow
                  key={collection.id}
                  collection={collection}
                  isActive={collection.id === activeRootId}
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
          await refresh()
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
  onOpen,
  onDuplicate,
  onDelete,
}: {
  collection: Collection
  isActive: boolean
  onOpen: () => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  return (
    <li className="group flex items-center gap-0.5">
      <Button
        variant={isActive ? "secondary" : "ghost"}
        size="sm"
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
                "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100"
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
