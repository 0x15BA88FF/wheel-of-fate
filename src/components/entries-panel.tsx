import { cn } from "cn"
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  EllipsisVertical,
  Plus,
} from "lucide-react"
import { type FormEvent, useState } from "react"
import type { NavigationState } from "@/application/navigation/types"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Switch } from "@/components/ui/switch"
import type { Entry } from "@/domain/collection/types"
import { formatShare, layoutWheel } from "@/lib/wheel-geometry"

export interface EntryActions {
  toggle: (entryId: string, enabled: boolean) => void
  add: (name: string) => Promise<boolean>
  edit: (entry: Entry) => void
  duplicate: (entryId: string) => void
  remove: (entryId: string) => void
  move: (entryId: string, direction: -1 | 1) => void
  enter: (entryId: string) => void
}

/**
 * The visual editor for the current collection: one row per entry with its
 * enable switch, name, and the odds it actually carries, plus the full set
 * of entry operations.
 *
 * Nothing here is optimistic — rows render from the published navigation
 * state, so a rejected write simply leaves the row as it was while the
 * caller reports the error.
 */
export function EntriesPanel({
  state,
  actions,
  busy,
}: {
  state: NavigationState
  actions: EntryActions
  busy: boolean
}) {
  const entries = state.currentCollection.entries
  const [draftName, setDraftName] = useState("")
  const [adding, setAdding] = useState(false)

  // Shares come from the same layout the wheel uses, so the numbers in the
  // list and the arcs on the wheel can never disagree.
  const layout = layoutWheel(entries)
  const shareByEntryId = new Map(
    layout.segments.map((segment) => [segment.entry.id, segment.share])
  )
  const enabledCount = layout.segments.length

  const handleAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = draftName.trim()
    if (name === "" || adding) {
      return
    }
    setAdding(true)
    const succeeded = await actions.add(name)
    setAdding(false)
    if (succeeded) {
      setDraftName("")
    }
  }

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
            No entries yet. Add the first one below.
          </p>
        ) : (
          <ul className="p-1.5">
            {entries.map((entry, index) => (
              <EntryRow
                key={entry.id}
                entry={entry}
                share={shareByEntryId.get(entry.id)}
                isFirst={index === 0}
                isLast={index === entries.length - 1}
                busy={busy}
                actions={actions}
              />
            ))}
          </ul>
        )}
      </ScrollArea>

      <form
        onSubmit={(event) => void handleAdd(event)}
        className="flex shrink-0 items-center gap-2 border-t border-border p-2"
      >
        <Input
          value={draftName}
          onChange={(event) => setDraftName(event.target.value)}
          placeholder="Add an entry…"
          aria-label="New entry name"
          autoComplete="off"
          disabled={busy}
          className="h-9 min-w-0 flex-1"
        />
        <Button
          type="submit"
          size="icon-sm"
          variant="secondary"
          aria-label="Add entry"
          disabled={busy || adding || draftName.trim() === ""}
          className="shrink-0"
        >
          <Plus />
        </Button>
      </form>
    </div>
  )
}

function EntryRow({
  entry,
  share,
  isFirst,
  isLast,
  busy,
  actions,
}: {
  entry: Entry
  share: number | undefined
  isFirst: boolean
  isLast: boolean
  busy: boolean
  actions: EntryActions
}) {
  const disabled = entry.enabled === false
  const weight = entry.weight ?? 1

  return (
    <li className="group flex items-center gap-2 rounded-xl px-1.5 hover:bg-muted/60">
      <Switch
        checked={!disabled}
        onCheckedChange={(checked) => actions.toggle(entry.id, checked)}
        aria-label={`Enable ${entry.name}`}
        disabled={busy}
        className="shrink-0"
      />

      <button
        type="button"
        onClick={() => actions.edit(entry)}
        disabled={busy}
        className="min-w-0 flex-1 rounded-lg py-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 lg:py-1.5"
      >
        <span
          className={cn("block truncate", disabled && "text-muted-foreground")}
        >
          {entry.name}
        </span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
          {disabled ? (
            <span>off the wheel</span>
          ) : (
            <>
              <span>{share === undefined ? "—" : formatShare(share)}</span>
              {weight !== 1 && <span>· weight {weight}</span>}
            </>
          )}
        </span>
      </button>

      {entry.collection !== undefined && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Open ${entry.name}`}
          onClick={() => actions.enter(entry.id)}
          disabled={busy}
          className="shrink-0 text-muted-foreground"
        >
          <ChevronRight />
        </Button>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for ${entry.name}`}
              disabled={busy}
              className="shrink-0 text-muted-foreground opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100 lg:aria-expanded:opacity-100"
            >
              <EllipsisVertical />
            </Button>
          }
        />
        <DropdownMenuContent align="end" side="bottom">
          <DropdownMenuItem onClick={() => actions.edit(entry)}>
            Edit…
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => actions.duplicate(entry.id)}>
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={isFirst}
            onClick={() => actions.move(entry.id, -1)}
          >
            <ArrowUp />
            Move up
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={isLast}
            onClick={() => actions.move(entry.id, 1)}
          >
            <ArrowDown />
            Move down
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => actions.remove(entry.id)}
            className="text-destructive data-[highlighted]:text-destructive"
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}
