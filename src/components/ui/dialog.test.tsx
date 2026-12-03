// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./dialog"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "./sheet"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function Inner({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Inner dialog</DialogTitle>
          <DialogDescription>Nested inside a sheet.</DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  )
}

const backdrops = () =>
  Array.from(document.querySelectorAll("[data-slot='dialog-overlay']"))

describe("Dialog backdrop", () => {
  it("renders a backdrop on its own", () => {
    render(<Inner onOpenChange={() => {}} />)

    expect(backdrops()).toHaveLength(1)
  })

  it("still renders a backdrop when nested inside an open sheet", () => {
    // The regression this guards: Base UI disables the backdrop for a
    // nested dialog unless forceRender is set, and every dialog in this app
    // is opened from inside the library sheet.
    render(
      <Sheet open onOpenChange={() => {}}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Library</SheetTitle>
            <SheetDescription>Outer sheet.</SheetDescription>
          </SheetHeader>
          <Inner onOpenChange={() => {}} />
        </SheetContent>
      </Sheet>
    )

    expect(screen.getByText("Inner dialog")).toBeTruthy()
    expect(backdrops()).toHaveLength(1)
  })

  it("sits above the sheet so the scrim actually covers it", () => {
    render(
      <Sheet open onOpenChange={() => {}}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Library</SheetTitle>
            <SheetDescription>Outer sheet.</SheetDescription>
          </SheetHeader>
          <Inner onOpenChange={() => {}} />
        </SheetContent>
      </Sheet>
    )

    const dialogBackdrop = backdrops()[0]
    const sheetPopup = document.querySelector("[data-slot='sheet-content']")
    // Tailwind classes, so compare the tokens rather than computed styles.
    expect(dialogBackdrop.className).toContain("z-[60]")
    expect(sheetPopup?.className).toContain("z-50")
  })

  it("closes when the backdrop is clicked", async () => {
    const onOpenChange = vi.fn()
    const user = userEvent.setup()
    render(<Inner onOpenChange={onOpenChange} />)

    await user.click(backdrops()[0])

    expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything())
  })

  it("closes on Escape", async () => {
    const onOpenChange = vi.fn()
    const user = userEvent.setup()
    render(<Inner onOpenChange={onOpenChange} />)

    await user.keyboard("{Escape}")

    expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything())
  })
})
