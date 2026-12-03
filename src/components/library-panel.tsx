import { Database, Library, Monitor, Moon, Sun } from "lucide-react"
import { CollectionsPanel } from "@/components/collections-panel"
import { useTheme } from "@/components/theme-provider"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

const THEME_OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const

type Theme = (typeof THEME_OPTIONS)[number]["value"]

/**
 * Everything that is not the wheel: the collection library, remote sources,
 * and appearance. Rendered inside `ResponsivePanel`, so this component knows
 * nothing about whether it is currently a drawer or a sheet.
 */
export function LibraryPanel({ onOpened }: { onOpened: () => void }) {
  const { theme, setTheme } = useTheme()

  return (
    <Tabs defaultValue="collections" className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-4">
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

      <TabsContent
        value="collections"
        className="flex min-h-0 flex-1 flex-col px-4 pt-3"
      >
        <CollectionsPanel onOpened={onOpened} />
      </TabsContent>

      <TabsContent value="sources" className="min-h-0 flex-1">
        <ScrollArea className="h-full">
          <div className="px-4 pt-3 pb-4">
            <p className="text-sm text-muted-foreground">
              Collections imported from a URL will be listed here, with a manual
              refresh. Not built yet.
            </p>
          </div>
        </ScrollArea>
      </TabsContent>

      <Separator className="shrink-0" />
      <div className="flex shrink-0 items-center justify-between gap-3 p-4">
        <span className="text-sm text-muted-foreground">Appearance</span>
        <ToggleGroup
          value={[theme]}
          onValueChange={(value: string[]) => {
            const next = value[0]
            if (next !== undefined) {
              setTheme(next as Theme)
            }
          }}
          aria-label="Theme"
          size="sm"
          className="shrink-0"
        >
          {THEME_OPTIONS.map((option) => (
            <ToggleGroupItem
              key={option.value}
              value={option.value}
              aria-label={option.label}
            >
              <option.icon />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </Tabs>
  )
}
