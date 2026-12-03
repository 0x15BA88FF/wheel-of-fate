import { type FormEvent, useEffect, useState } from "react"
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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export interface CollectionDraft {
  name: string
  description: string
}

/**
 * Creates a collection or edits an existing one's name and description.
 * `initial` being undefined means "create"; passing a draft means "edit".
 */
export function CollectionDialog({
  open,
  onOpenChange,
  initial,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initial?: CollectionDraft
  onSubmit: (draft: CollectionDraft) => Promise<boolean>
}) {
  const isEdit = initial !== undefined
  const [name, setName] = useState(initial?.name ?? "")
  const [description, setDescription] = useState(initial?.description ?? "")
  const [pending, setPending] = useState(false)

  // Re-seed whenever the dialog opens, so a reused instance never shows the
  // previous target's values.
  useEffect(() => {
    if (open) {
      setName(initial?.name ?? "")
      setDescription(initial?.description ?? "")
      setPending(false)
    }
  }, [open, initial?.name, initial?.description])

  const trimmedName = name.trim()

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (trimmedName === "" || pending) {
      return
    }
    setPending(true)
    const succeeded = await onSubmit({
      name: trimmedName,
      description: description.trim(),
    })
    setPending(false)
    if (succeeded) {
      onOpenChange(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overscroll-contain sm:max-w-sm">
        <DialogHeader className="pr-10">
          <DialogTitle>
            {isEdit ? "Edit collection" : "New collection"}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Rename this collection or change its description."
              : "Create an empty collection, then add entries to it."}
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-3" onSubmit={(e) => void handleSubmit(e)}>
          <div className="grid gap-1.5">
            <Label htmlFor="collection-name">Name</Label>
            <Input
              id="collection-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Dinner options"
              autoComplete="off"
              autoFocus
              required
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="collection-description">
              Description{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </Label>
            <Input
              id="collection-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What this wheel decides"
              autoComplete="off"
            />
          </div>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={pending || trimmedName === ""}>
              {isEdit ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
