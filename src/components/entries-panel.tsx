import { cn } from "cn"
import { ArrowDown, ArrowUp, EllipsisVertical, Plus } from "lucide-react"
import { type FormEvent, useState } from "react"
import type { NavigationState } from "@/application/navigation/types"
import { Hint } from "@/components/hint"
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
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import type { Entry } from "@/domain/collection/types"
import { formatShare, layoutWheel, wheelColorVar } from "@/lib/wheel-geometry"

export interface EntryActions {
  toggle: (entryId: string, enabled: boolean) => void
  add: (name: string) => Promise<boolean>
  edit: (entry: Entry) => void
  duplicate: (entryId: string) => void
  remove: (entryId: string) => void
  move: (entryId: string, direction: -1 | 1) => void
  enter: (entryId: string) => void
  /** Gives a terminal entry a wheel of its own. */
  convertToWheel: (entry: Entry) => void
  /** Asks to drop an entry's wheel, keeping the entry itself. */
  removeWheel: (entry: Entry) => void
}

/**
 * The editor for the current collection, which doubles as the wheel's
 * legend: each row carries the colour of its segment and the chance of
 * landing on it, so no text has to be crammed into an arc.
 *
 * Nothing here is optimistic — rows render from the published navigation
 * state, so a rejected write leaves the row as it was while the caller
 * reports the error.
 */
export function EntriesPanel({
  state,
  actions,
  busy,
  skippedEntryIds,
  skipPastWinners,
  onSkipPastWinnersChange,
}: {
  state: NavigationState
  actions: EntryActions
  busy: boolean
  /** Entries held back because they already won; see `skipPastWinners`. */
  skippedEntryIds: ReadonlySet<string>
  skipPastWinners: boolean
  onSkipPastWinnersChange: (enabled: boolean) => void
}) {
  const entries = state.currentCollection.entries
  const [draftName, setDraftName] = useState("")
  const [adding, setAdding] = useState(false)

  // Shares and colours come from the same layout the wheel uses, so the
  // legend and the arcs can never disagree.
  const layout = layoutWheel(entries)
  const byEntryId = new Map(
    layout.segments.map((segment) => [segment.entry.id, segment])
  )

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

  const skippedCount = entries.filter((entry) =>
    skippedEntryIds.has(entry.id)
  ).length

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-3 px-2.5 py-2">
        <div className="min-w-0">
          <span id="skip-past-winners-label" className="block text-xs">
            Skip past winners
          </span>
          <span className="block text-xs text-muted-foreground">
            {skipPastWinners
              ? skippedCount === 0
                ? "Nothing won yet"
                : `${skippedCount} held back`
              : "Entries can win more than once"}
          </span>
        </div>
        <Switch
          checked={skipPastWinners}
          onCheckedChange={(checked: boolean) =>
            onSkipPastWinnersChange(checked)
          }
          aria-labelledby="skip-past-winners-label"
          disabled={busy}
          className="mt-0.5 shrink-0"
        />
      </div>
      <Separator className="shrink-0" />

      <ScrollArea className="min-h-0 flex-1">
        {entries.length === 0 ? (
          <p className="px-3 py-3 text-sm text-muted-foreground">
            No entries yet. Add the first one below.
          </p>
        ) : (
          <ul>
            {entries.map((entry, index) => (
              <EntryRow
                key={entry.id}
                entry={entry}
                share={byEntryId.get(entry.id)?.share}
                colorIndex={byEntryId.get(entry.id)?.colorIndex}
                skipped={skippedEntryIds.has(entry.id)}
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
          placeholder="Add an entry"
          aria-label="New entry name"
          autoComplete="off"
          disabled={busy}
          className="min-w-0 flex-1"
        />
        <Hint label="Add entry">
          <Button
            type="submit"
            size="icon"
            variant="secondary"
            aria-label="Add entry"
            disabled={busy || adding || draftName.trim() === ""}
            className="shrink-0 border-border"
          >
            <Plus />
          </Button>
        </Hint>
      </form>
    </div>
  )
}

function EntryRow({
  entry,
  share,
  colorIndex,
  skipped,
  isFirst,
  isLast,
  busy,
  actions,
}: {
  entry: Entry
  share: number | undefined
  colorIndex: number | undefined
  /** Held back by "skip past winners" rather than switched off by hand. */
  skipped: boolean
  isFirst: boolean
  isLast: boolean
  busy: boolean
  actions: EntryActions
}) {
  const off = entry.enabled === false || skipped
  const nested = entry.collection
  const insideCount = nested?.entries.length

  return (
    // The segment colour is the row's left edge rather than a chip, so the
    // legend reads down the side of the list.
    <li
      className="group flex items-start gap-2 border-l-4 py-2 pr-1 pl-2.5 hover:bg-muted/60"
      style={{
        borderLeftColor:
          colorIndex === undefined
            ? "var(--border)"
            : wheelColorVar(colorIndex),
      }}
    >
      <Switch
        checked={entry.enabled !== false}
        onCheckedChange={(checked) => actions.toggle(entry.id, checked)}
        aria-label={`Enable ${entry.name}`}
        disabled={busy}
        className="mt-1 shrink-0"
      />

      <button
        type="button"
        // An entry holding a wheel opens it; a plain entry opens its editor.
        onClick={() =>
          nested === undefined ? actions.edit(entry) : actions.enter(entry.id)
        }
        disabled={busy}
        className="min-w-0 flex-1 text-left outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <span
          className={cn(
            "block truncate text-sm",
            off && "text-muted-foreground"
          )}
        >
          {entry.name}
        </span>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
          {skipped ? (
            <span>already won</span>
          ) : entry.enabled === false ? (
            <span>off the wheel</span>
          ) : (
            <span>{share === undefined ? "—" : formatShare(share)}</span>
          )}
          {insideCount !== undefined && <span>· {insideCount} inside</span>}
        </span>
      </button>

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Hint label="Entry actions">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${entry.name}`}
                disabled={busy}
                className="mt-0.5 shrink-0 text-muted-foreground opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100 lg:aria-expanded:opacity-100"
              >
                <EllipsisVertical />
              </Button>
            </Hint>
          }
        />
        <DropdownMenuContent align="end" side="bottom">
          {nested !== undefined && (
            <DropdownMenuItem onClick={() => actions.enter(entry.id)}>
              Open wheel
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => actions.edit(entry)}>
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => actions.duplicate(entry.id)}>
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {nested === undefined ? (
            <DropdownMenuItem onClick={() => actions.convertToWheel(entry)}>
              Add inner
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onClick={() => actions.removeWheel(entry)}>
              Remove inner
            </DropdownMenuItem>
          )}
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
