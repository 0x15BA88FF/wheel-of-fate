import { LibraryBig } from "lucide-react"
import { useState } from "react"
import { CollectionBreadcrumb } from "@/components/collection-breadcrumb"
import { LibraryPanel } from "@/components/library-panel"
import { ResponsivePanel } from "@/components/responsive-panel"
import { Button } from "@/components/ui/button"
import { Toaster } from "@/components/ui/sonner"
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
    <div className="flex h-svh flex-col overflow-hidden bg-background">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-2 sm:px-3">
        {navigation === undefined ? (
          <span className="min-w-0 flex-1 truncate px-2 text-sm font-semibold">
            Wheel of Fate
          </span>
        ) : (
          <CollectionBreadcrumb state={navigation} />
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() => setLibraryOpen(true)}
          className="shrink-0"
        >
          <LibraryBig />
          <span className="max-sm:sr-only">Library</span>
        </Button>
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
        description="Your collections, remote sources and appearance."
        hideDescription
      >
        <LibraryPanel onOpened={() => setLibraryOpen(false)} />
      </ResponsivePanel>

      <Toaster position="bottom-center" />
    </div>
  )
}
