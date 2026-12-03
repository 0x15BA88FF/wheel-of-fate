import { LoaderPinwheel } from "lucide-react"
import { useNavigation } from "@/hooks/use-navigation"
import { CollectionView } from "./collection-view"

/**
 * The main working area. Shows the view for the currently open collection
 * when navigation is active, and an empty placeholder otherwise.
 */
export function WorkingArea() {
  const navigation = useNavigation()

  if (navigation === undefined) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <LoaderPinwheel
          aria-hidden="true"
          className="size-10 text-muted-foreground/50"
        />
        <div className="space-y-1">
          <p className="font-medium">No Collection Open</p>
          <p className="text-sm text-muted-foreground">
            Pick a collection from the sidebar to spin the wheel.
          </p>
        </div>
      </div>
    )
  }

  return <CollectionView state={navigation} />
}
