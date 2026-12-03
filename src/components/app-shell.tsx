import { LibraryBig } from "lucide-react"
import { useState } from "react"
import { CollectionBreadcrumb } from "@/components/collection-breadcrumb"
import { Hint } from "@/components/hint"
import { LibraryPanel } from "@/components/library-panel"
import { ResponsivePanel } from "@/components/responsive-panel"
import { Button } from "@/components/ui/button"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { WorkingArea } from "@/components/working-area"
import { useNavigation } from "@/hooks/use-navigation"

/**
 * The application frame: a slim top bar holding navigation chrome and the
 * one button that reveals everything else, the working area beneath it, and
 * the library panel itself.
 *
 * There is no persistent sidebar at any width. The wheel and its editor own
 * the working area; the collection library, sources and appearance all live
 * behind the panel, which is a bottom drawer on touch viewports and a
 * right-hand sheet on desktop.
 */
export function AppShell() {
  const navigation = useNavigation()
  const [libraryOpen, setLibraryOpen] = useState(false)

  return (
    <TooltipProvider delay={450}>
      <div className="flex h-svh flex-col overflow-hidden bg-background">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-2 sm:px-3">
          {navigation === undefined ? (
            <span className="min-w-0 flex-1 truncate px-2 text-sm font-semibold">
              Wheel of Fate
            </span>
          ) : (
            <CollectionBreadcrumb state={navigation} />
          )}
          <Hint label="Library" side="bottom">
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Library"
              onClick={() => setLibraryOpen(true)}
              className="shrink-0"
            >
              <LibraryBig />
            </Button>
          </Hint>
        </header>

        <main
          id="working-area"
          aria-label="Working area"
          className="flex min-h-0 flex-1 flex-col"
        >
          <WorkingArea onOpenLibrary={() => setLibraryOpen(true)} />
        </main>

        <ResponsivePanel
          open={libraryOpen}
          onOpenChange={setLibraryOpen}
          title="Library"
          description="Collections, sources and appearance."
        >
          <LibraryPanel onOpened={() => setLibraryOpen(false)} />
        </ResponsivePanel>

        <Toaster position="bottom-left" />
      </div>
    </TooltipProvider>
  )
}
