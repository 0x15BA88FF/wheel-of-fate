// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SelectionService } from "@/application/selection/selection-service"
import type { Collection, Entry } from "@/domain/collection/types"
import { createPreferenceStore } from "@/lib/preferences"
import { type AppServices, ServicesProvider } from "./services"
import { WheelView } from "./wheel-view"

/** jsdom has no matchMedia, which the wheel reads for reduced motion. */
function stubMatchMedia(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

beforeEach(() => {
  // Reduced motion by default: the result is then committed immediately
  // instead of waiting on a CSS transition jsdom will never run. The
  // animated path has its own test below.
  stubMatchMedia(true)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function collection(entries: Entry[]): Collection {
  return { version: "1.0", id: "root", name: "Root", entries }
}

/**
 * Only the selection service is reachable from this component; the rest of
 * the container is present so `useServices` is satisfied.
 */
function servicesWith(selection: SelectionService): AppServices {
  // A real preference store: jsdom provides localStorage, and the sound it
  // enables falls back to silence without an AudioContext.
  return {
    selection,
    preferences: createPreferenceStore(),
  } as unknown as AppServices
}

function setup(
  entries: Entry[],
  options: { pick?: number; onDescend?: (entryId: string) => void } = {}
) {
  render(
    <ServicesProvider
      services={servicesWith(
        new SelectionService({ random: () => options.pick ?? 0 })
      )}
    >
      <WheelView
        collection={collection(entries)}
        onDescend={options.onDescend}
      />
    </ServicesProvider>
  )
  return { user: userEvent.setup() }
}

const wheel = () =>
  screen.getByRole("button", {
    name: /spin the wheel|nothing to spin|spinning/i,
  })

const nested = (id: string, name: string, inner: Entry[]): Entry => ({
  id,
  name,
  collection: collection(inner),
})

describe("WheelView", () => {
  it("draws one segment per eligible entry and omits disabled ones", () => {
    setup([
      { id: "a", name: "Alpha" },
      { id: "b", name: "Beta" },
      { id: "c", name: "Gamma", enabled: false },
    ])

    expect(wheel().getAttribute("aria-label")).toContain("2 entries")
  })

  it("carries no text on the wheel itself", () => {
    setup([
      { id: "a", name: "Alpha" },
      { id: "b", name: "Beta" },
    ])

    // Identity comes from colour plus the entries list, never a label.
    expect(screen.queryByText("Alpha")).toBeNull()
    expect(screen.queryByText("Beta")).toBeNull()
  })

  it("cannot be spun when nothing is eligible", () => {
    setup([{ id: "a", name: "Alpha", enabled: false }])

    expect(wheel().hasAttribute("disabled")).toBe(true)
  })

  it("cannot be spun when the collection is empty", () => {
    setup([])

    expect(wheel().hasAttribute("disabled")).toBe(true)
  })

  it("spins when the wheel is clicked and announces the winner", async () => {
    // A draw of 0 lands in the first eligible segment.
    const { user } = setup(
      [
        { id: "a", name: "Alpha" },
        { id: "b", name: "Beta" },
      ],
      { pick: 0 }
    )

    await user.click(wheel())

    expect(await screen.findByText("Alpha")).toBeTruthy()
    expect(screen.getByText("Winner")).toBeTruthy()
  })

  it("respects the weighted draw when picking the winner", async () => {
    // 0.99 lands in the last segment of the cumulative walk.
    const { user } = setup(
      [
        { id: "a", name: "Alpha" },
        { id: "b", name: "Beta" },
      ],
      { pick: 0.99 }
    )

    await user.click(wheel())

    expect(await screen.findByText("Beta")).toBeTruthy()
  })

  it("never picks a disabled entry", async () => {
    const { user } = setup(
      [
        { id: "a", name: "Alpha", enabled: false },
        { id: "b", name: "Beta" },
      ],
      { pick: 0 }
    )

    await user.click(wheel())

    expect(await screen.findByText("Beta")).toBeTruthy()
    expect(screen.queryByText("Alpha")).toBeNull()
  })

  it("offers to descend when the winner holds a wheel", async () => {
    const onDescend = vi.fn()
    const { user } = setup(
      [nested("sub", "Italian", [{ id: "x", name: "Pizza" }])],
      {
        pick: 0,
        onDescend,
      }
    )

    await user.click(wheel())
    const descend = await screen.findByRole("button", { name: /spin inside/i })

    // Decision 2: offered, never automatic.
    expect(onDescend).not.toHaveBeenCalled()

    await user.click(descend)
    expect(onDescend).toHaveBeenCalledWith("sub")
  })

  it("does not offer to descend for a plain winner", async () => {
    const { user } = setup([{ id: "a", name: "Alpha" }], {
      pick: 0,
      onDescend: vi.fn(),
    })

    await user.click(wheel())
    await screen.findByText("Winner")

    expect(screen.queryByRole("button", { name: /spin inside/i })).toBeNull()
  })

  it("dismisses the winner callout", async () => {
    const { user } = setup([{ id: "a", name: "Alpha" }], { pick: 0 })

    await user.click(wheel())
    await user.click(await screen.findByRole("button", { name: /dismiss/i }))

    expect(screen.queryByText("Winner")).toBeNull()
  })

  it("announces the result to assistive technology", async () => {
    const { user } = setup([{ id: "a", name: "Alpha" }], { pick: 0 })

    await user.click(wheel())

    await waitFor(() => {
      const live = document.querySelector("[aria-live='polite']")
      expect(live?.textContent).toContain("Alpha wins")
    })
  })

  it("settles an animated spin even if the transition event never arrives", async () => {
    // The regression this guards: the spin used to settle only on
    // `transitionend`. A backgrounded tab or an interrupted transition can
    // swallow that event, which left the wheel disabled for good.
    stubMatchMedia(false)
    vi.useFakeTimers()
    // fireEvent rather than userEvent here: userEvent's own internal
    // delays deadlock against fake timers.
    render(
      <ServicesProvider
        services={servicesWith(new SelectionService({ random: () => 0 }))}
      >
        <WheelView collection={collection([{ id: "a", name: "Alpha" }])} />
      </ServicesProvider>
    )

    await act(async () => {
      fireEvent.click(wheel())
    })

    // Mid-spin: no winner yet, and the wheel is busy.
    expect(screen.queryByText("Winner")).toBeNull()
    expect(wheel().hasAttribute("disabled")).toBe(true)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(8_000)
    })

    expect(screen.getByText("Winner")).toBeTruthy()
    expect(screen.getByText("Alpha")).toBeTruthy()
    // And it is clickable again rather than stuck.
    expect(wheel().hasAttribute("disabled")).toBe(false)
  })
})
