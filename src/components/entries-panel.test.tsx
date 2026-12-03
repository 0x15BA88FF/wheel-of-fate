// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { NavigationState } from "@/application/navigation/types"
import type { Collection, Entry } from "@/domain/collection/types"
import { EntriesPanel, type EntryActions } from "./entries-panel"

// Vitest is not configured with globals, so testing-library does not
// register its own cleanup; without this, renders accumulate across tests
// and every query finds duplicates.
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function collection(entries: Entry[]): Collection {
  return { version: "1.0", id: "root", name: "Root", entries }
}

function navigationState(entries: Entry[]): NavigationState {
  const current = collection(entries)
  return {
    rootCollectionId: "root",
    rootCollection: current,
    currentCollection: current,
    depth: 0,
    path: [],
    parentEntry: undefined,
    canGoBack: false,
  }
}

function stubActions(): EntryActions {
  return {
    toggle: vi.fn(),
    add: vi.fn(async () => true),
    edit: vi.fn(),
    duplicate: vi.fn(),
    remove: vi.fn(),
    move: vi.fn(),
    enter: vi.fn(),
    convertToWheel: vi.fn(),
    removeWheel: vi.fn(),
  }
}

function setup(
  entries: Entry[],
  options: {
    busy?: boolean
    skipped?: string[]
    skipPastWinners?: boolean
  } = {}
) {
  const actions = stubActions()
  const onSkipPastWinnersChange = vi.fn()
  render(
    <EntriesPanel
      state={navigationState(entries)}
      actions={actions}
      busy={options.busy ?? false}
      skippedEntryIds={new Set(options.skipped ?? [])}
      skipPastWinners={options.skipPastWinners ?? false}
      onSkipPastWinnersChange={onSkipPastWinnersChange}
    />
  )
  return { actions, onSkipPastWinnersChange, user: userEvent.setup() }
}

const nested = (id: string, name: string, inner: Entry[]): Entry => ({
  id,
  name,
  collection: collection(inner),
})

describe("EntriesPanel", () => {
  it("lists every entry, disabled ones included", () => {
    setup([
      { id: "a", name: "Alpha" },
      { id: "b", name: "Beta", enabled: false },
    ])

    expect(screen.getByText("Alpha")).toBeTruthy()
    expect(screen.getByText("Beta")).toBeTruthy()
    expect(screen.getByText("off the wheel")).toBeTruthy()
  })

  it("shows the chance of each entry, and never the raw weight", () => {
    setup([
      { id: "a", name: "Alpha", weight: 3 },
      { id: "b", name: "Beta" },
    ])

    expect(screen.getByText("75%")).toBeTruthy()
    expect(screen.getByText("25%")).toBeTruthy()
    expect(screen.queryByText(/weight/i)).toBeNull()
  })

  it("prompts for the first entry when empty", () => {
    setup([])

    expect(screen.getByText(/no entries yet/i)).toBeTruthy()
  })

  it("toggles an entry through its switch", async () => {
    const { actions, user } = setup([{ id: "a", name: "Alpha" }])

    await user.click(screen.getByRole("switch", { name: "Enable Alpha" }))

    expect(actions.toggle).toHaveBeenCalledWith("a", false)
  })

  it("opens the editor when a plain entry is clicked", async () => {
    const entry: Entry = { id: "a", name: "Alpha" }
    const { actions, user } = setup([entry])

    await user.click(screen.getByText("Alpha"))

    expect(actions.edit).toHaveBeenCalledWith(entry)
    expect(actions.enter).not.toHaveBeenCalled()
  })

  it("descends when an entry holding a wheel is clicked", async () => {
    // The rule the UI exists to express: a sub-wheel opens, it does not edit.
    const { actions, user } = setup([
      nested("sub", "Italian", [{ id: "x", name: "Pizza" }]),
    ])

    await user.click(screen.getByText("Italian"))

    expect(actions.enter).toHaveBeenCalledWith("sub")
    expect(actions.edit).not.toHaveBeenCalled()
  })

  it("says how many entries are inside a sub-wheel", () => {
    setup([
      nested("sub", "Italian", [
        { id: "x", name: "Pizza" },
        { id: "y", name: "Pasta" },
      ]),
    ])

    expect(screen.getByText(/2 inside/)).toBeTruthy()
  })

  it("adds an entry and clears the field on success", async () => {
    const { actions, user } = setup([])
    const field = screen.getByRole("textbox", { name: "New entry name" })

    await user.type(field, "Ramen")
    await user.click(screen.getByRole("button", { name: "Add entry" }))

    expect(actions.add).toHaveBeenCalledWith("Ramen")
    expect((field as HTMLInputElement).value).toBe("")
  })

  it("keeps the typed name when adding fails", async () => {
    const actions = stubActions()
    actions.add = vi.fn(async () => false)
    render(
      <EntriesPanel
        state={navigationState([])}
        actions={actions}
        busy={false}
        skippedEntryIds={new Set()}
        skipPastWinners={false}
        onSkipPastWinnersChange={vi.fn()}
      />
    )
    const user = userEvent.setup()
    const field = screen.getByRole("textbox", { name: "New entry name" })

    await user.type(field, "Ramen")
    await user.click(screen.getByRole("button", { name: "Add entry" }))

    // Retyping a lost name is worse than leaving it there.
    expect((field as HTMLInputElement).value).toBe("Ramen")
  })

  it("does not submit a blank or whitespace-only name", async () => {
    const { actions, user } = setup([])
    const field = screen.getByRole("textbox", { name: "New entry name" })

    await user.type(field, "   ")

    const addButton = screen.getByRole("button", { name: "Add entry" })
    expect(addButton.hasAttribute("disabled")).toBe(true)
    await user.click(addButton)
    expect(actions.add).not.toHaveBeenCalled()
  })

  it("marks a skipped entry as already won, distinct from switched off", () => {
    setup(
      [
        { id: "a", name: "Alpha" },
        { id: "b", name: "Beta", enabled: false },
      ],
      { skipped: ["a"], skipPastWinners: true }
    )

    expect(screen.getByText("already won")).toBeTruthy()
    expect(screen.getByText("off the wheel")).toBeTruthy()
  })

  it("leaves a skipped entry's own switch on, since nothing was persisted", () => {
    setup([{ id: "a", name: "Alpha" }], {
      skipped: ["a"],
      skipPastWinners: true,
    })

    expect(
      screen
        .getByRole("switch", { name: "Enable Alpha" })
        .getAttribute("aria-checked")
    ).toBe("true")
  })

  it("reports how many entries are held back", () => {
    setup(
      [
        { id: "a", name: "Alpha" },
        { id: "b", name: "Beta" },
      ],
      { skipped: ["a", "b"], skipPastWinners: true }
    )

    expect(screen.getByText("2 held back")).toBeTruthy()
  })

  it("explains that entries can repeat while skipping is off", () => {
    setup([{ id: "a", name: "Alpha" }])

    expect(screen.getByText("Entries can win more than once")).toBeTruthy()
  })

  it("toggles skip past winners", async () => {
    const { onSkipPastWinnersChange, user } = setup([
      { id: "a", name: "Alpha" },
    ])

    await user.click(screen.getByRole("switch", { name: "Skip past winners" }))

    expect(onSkipPastWinnersChange).toHaveBeenCalledWith(true)
  })

  it("disables every control while a mutation is in flight", () => {
    setup([{ id: "a", name: "Alpha" }], { busy: true })

    // Base UI renders the switch as a span, so it carries aria-disabled
    // rather than the HTML disabled attribute.
    expect(
      screen
        .getByRole("switch", { name: "Enable Alpha" })
        .getAttribute("aria-disabled")
    ).toBe("true")
    expect(
      screen
        .getByRole("textbox", { name: "New entry name" })
        .hasAttribute("disabled")
    ).toBe(true)
  })
})
