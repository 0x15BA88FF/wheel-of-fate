import { LoaderPinwheel } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useNavigation } from "@/hooks/use-navigation"
import { CollectionView } from "./collection-view"

/**
 * The main working area. Shows the view for the currently open collection
 * when navigation is active, and an empty placeholder otherwise.
 */
export function WorkingArea({ onOpenLibrary }: { onOpenLibrary: () => void }) {
  const navigation = useNavigation()

  if (navigation === undefined) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
        <LoaderPinwheel
          aria-hidden="true"
          className="size-10 text-muted-foreground/50"
        />
        <div className="space-y-1">
          <p className="font-medium">No collection open</p>
          <p className="max-w-xs text-sm text-muted-foreground">
            Open a collection from the library to spin the wheel.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={onOpenLibrary}>
          Open the library
        </Button>
      </div>
    )
  }

  return <CollectionView state={navigation} />
}
