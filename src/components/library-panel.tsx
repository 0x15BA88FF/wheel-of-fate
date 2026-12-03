import { cn } from "cn"
import { Database, Library, Monitor, Moon, Sun } from "lucide-react"
import { CollectionsPanel } from "@/components/collections-panel"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

const THEME_OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const

/**
 * Everything that is not the wheel: the collection library, remote sources,
 * and appearance. Rendered inside `ResponsivePanel`, so this component knows
 * nothing about whether it is currently a drawer or a sheet.
 */
export function LibraryPanel({ onOpened }: { onOpened: () => void }) {
  return (
    <Tabs defaultValue="collections" className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-3 pb-3">
        <TabsList className="w-full">
          <TabsTrigger value="collections" className="flex-1">
            <Library />
            Collections
          </TabsTrigger>
          <TabsTrigger value="sources" className="flex-1">
            <Database />
            Sources
          </TabsTrigger>
        </TabsList>
      </div>
      <Separator className="shrink-0" />

      <TabsContent
        value="collections"
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <CollectionsPanel onOpened={onOpened} />
      </TabsContent>

      <TabsContent value="sources" className="flex min-h-0 flex-1 flex-col">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Database />
            </EmptyMedia>
            <EmptyTitle>No sources yet</EmptyTitle>
            <EmptyDescription>
              Collections imported from a URL will appear here, with a manual
              refresh. Not built yet.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </TabsContent>

      <Separator className="shrink-0" />
      <div className="flex shrink-0 items-center justify-between gap-3 px-3 py-2">
        <span className="text-xs font-medium text-muted-foreground">
          Appearance
        </span>
        <ThemeControl />
      </div>
    </Tabs>
  )
}

/**
 * A segmented control rather than a `ToggleGroup`: the buttons have to stay
 * square and flush against each other, which the toggle group's spacing
 * variants fight by forcing horizontal padding.
 */
function ThemeControl() {
  const { theme, setTheme } = useTheme()

  return (
    <fieldset className="m-0 flex min-w-0 shrink-0 items-center gap-0 border border-border p-0.5">
      <legend className="sr-only">Theme</legend>
      {THEME_OPTIONS.map((option) => {
        const active = theme === option.value
        return (
          <Button
            key={option.value}
            variant="ghost"
            size="icon-sm"
            aria-label={option.label}
            aria-pressed={active}
            onClick={() => setTheme(option.value)}
            className={cn(
              "size-7 text-muted-foreground",
              active && "bg-muted text-foreground"
            )}
          >
            <option.icon />
          </Button>
        )
      })}
    </fieldset>
  )
}
