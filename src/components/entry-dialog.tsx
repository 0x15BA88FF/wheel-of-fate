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

export interface EntryDraft {
  name: string
  description: string
  weight: number
}

const DEFAULT_WEIGHT = 1

/**
 * Edits one entry's name, description and weight.
 *
 * Weight is validated here rather than relying on the service throwing,
 * so the user gets the explanation next to the field instead of a toast.
 */
export function EntryDialog({
  open,
  onOpenChange,
  initial,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initial: EntryDraft
  onSubmit: (draft: EntryDraft) => Promise<boolean>
}) {
  const [name, setName] = useState(initial.name)
  const [description, setDescription] = useState(initial.description)
  const [weight, setWeight] = useState(String(initial.weight))
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (open) {
      setName(initial.name)
      setDescription(initial.description)
      setWeight(String(initial.weight))
      setPending(false)
    }
  }, [open, initial.name, initial.description, initial.weight])

  const trimmedName = name.trim()
  const parsedWeight = Number(weight.trim())
  const weightValid =
    weight.trim() !== "" && Number.isFinite(parsedWeight) && parsedWeight > 0
  const canSubmit = trimmedName !== "" && weightValid && !pending

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canSubmit) {
      return
    }
    setPending(true)
    const succeeded = await onSubmit({
      name: trimmedName,
      description: description.trim(),
      weight: parsedWeight,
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
          <DialogTitle>Edit entry</DialogTitle>
          <DialogDescription>
            Weight is a multiplier, not a percentage: an entry with weight 2 is
            twice as likely as one with weight 1.
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-3" onSubmit={(e) => void handleSubmit(e)}>
          <div className="grid gap-1.5">
            <Label htmlFor="entry-name">Name</Label>
            <Input
              id="entry-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="off"
              autoFocus
              required
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="entry-description">
              Description{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </Label>
            <Input
              id="entry-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              autoComplete="off"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="entry-weight">Weight</Label>
            <Input
              id="entry-weight"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.1"
              value={weight}
              onChange={(event) => setWeight(event.target.value)}
              aria-invalid={!weightValid}
              aria-describedby="entry-weight-hint"
              className="max-w-32"
            />
            <p
              id="entry-weight-hint"
              className={
                weightValid
                  ? "text-xs text-muted-foreground"
                  : "text-xs text-destructive"
              }
            >
              {weightValid
                ? `Default is ${DEFAULT_WEIGHT}.`
                : "Enter a number above zero."}
            </p>
          </div>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={!canSubmit}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
