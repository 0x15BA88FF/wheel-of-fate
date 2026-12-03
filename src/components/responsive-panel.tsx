import type { ReactNode } from "react"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { useIsDesktop } from "@/hooks/use-media-query"

export interface ResponsivePanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  children: ReactNode
}

/**
 * One panel, two containers: a bottom drawer that can be swiped on touch
 * viewports, and a right-hand sheet on desktop.
 *
 * Both come from `@base-ui/react`, which is already the primitive behind
 * every `ui/*` component here — so the responsive behaviour needs no extra
 * dependency, and the content inside is written once.
 */
export function ResponsivePanel({
  open,
  onOpenChange,
  title,
  description,
  children,
}: ResponsivePanelProps) {
  const isDesktop = useIsDesktop()

  if (isDesktop) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 p-0 sm:max-w-md"
        >
          <SheetHeader className="shrink-0 p-3 pr-12">
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      swipeDirection="down"
      showSwipeHandle
    >
      {/* A constant height rather than the content's own, so short and long
          panels open the same amount and the overflow scrolls inside. What
          is left above the drawer is the backdrop: tap it, or drag the
          handle down, to dismiss. */}
      <DrawerContent className="[--drawer-content-height:68svh]">
        {/* The swipe handle already supplies ~12px above this, so the
            header does not add its own top padding. */}
        <DrawerHeader className="px-3 pt-1 pb-2.5 text-left">
          <DrawerTitle>{title}</DrawerTitle>
          <DrawerDescription>{description}</DrawerDescription>
        </DrawerHeader>
        <div className="flex min-h-0 flex-1 flex-col pb-[env(safe-area-inset-bottom)]">
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  )
}
