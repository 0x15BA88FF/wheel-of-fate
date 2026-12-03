import { cn } from "cn"
import { Database, Library, Monitor, Moon, Sun, SunMoon } from "lucide-react"
import { type CSSProperties, useState } from "react"
import { CollectionsPanel } from "@/components/collections-panel"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useSidebarResize } from "@/hooks/use-sidebar-resize"

const SIDEBAR_MIN_WIDTH = 300
const SIDEBAR_DEFAULT_WIDTH = 400
const SIDEBAR_MAX_WIDTH = 550
const SIDEBAR_RAIL_WIDTH = 50

const SECTIONS = [
  {
    id: "collections",
    label: "Collections",
    icon: Library,
    description: "Create and manage decision collections.",
  },
  {
    id: "sources",
    label: "Sources",
    icon: Database,
    description: "Connect and configure data sources.",
  },
] as const

const THEME_OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const

type Theme = (typeof THEME_OPTIONS)[number]["value"]

type SectionId = (typeof SECTIONS)[number]["id"]

export function AppSidebar() {
  const { theme, setTheme } = useTheme()
  const [activeSection, setActiveSection] = useState<SectionId>("collections")

  const { expanded, width, dragging, expand, startDrag, moveDrag, endDrag } =
    useSidebarResize({
      minWidth: SIDEBAR_MIN_WIDTH,
      defaultWidth: SIDEBAR_DEFAULT_WIDTH,
      maxWidth: SIDEBAR_MAX_WIDTH,
    })

  const section = SECTIONS.find((s) => s.id === activeSection) ?? SECTIONS[0]

  const handleSectionClick = (id: SectionId) => {
    setActiveSection(id)
    if (!expanded) {
      expand()
    }
  }

  return (
    <aside
      id="app-sidebar"
      data-dragging={dragging || undefined}
      data-expanded={expanded || undefined}
      style={
        {
          width: expanded ? width : SIDEBAR_RAIL_WIDTH,
          "--sidebar-width": `${width}px`,
        } as CSSProperties
      }
      className={cn(
        "relative flex h-full shrink-0 border-l border-border bg-sidebar text-sidebar-foreground",
        !dragging && "transition-[width] duration-200 ease-out"
      )}
    >
      <nav
        aria-label="Sidebar sections"
        className="w-12 flex gap-2 shrink-0 flex-col p-2 border-r"
      >
        <TooltipProvider delay={200}>
          {SECTIONS.map((s) => {
            const isActive = expanded && activeSection === s.id
            return (
              <Tooltip key={s.id}>
                <TooltipTrigger
                  render={
                    <Button
                      variant={isActive ? "secondary" : "ghost"}
                      size="icon"
                      aria-label={s.label}
                      aria-current={isActive || undefined}
                      onClick={() => handleSectionClick(s.id)}
                      className="size-8 text-muted-foreground hover:text-foreground"
                    >
                      <s.icon />
                    </Button>
                  }
                />
                <TooltipContent>{s.label}</TooltipContent>
              </Tooltip>
            )
          })}
        </TooltipProvider>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label="Theme"
                className="mt-auto size-8 text-muted-foreground hover:text-foreground"
              >
                <SunMoon />
              </Button>
            }
          />
          <DropdownMenuContent side="bottom">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Theme</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={theme}
                onValueChange={(value: Theme) => setTheme(value)}
              >
                {THEME_OPTIONS.map((option) => (
                  <DropdownMenuRadioItem
                    key={option.value}
                    value={option.value}
                  >
                    <option.icon />
                    {option.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>

      <div className="min-w-0 flex-1 overflow-hidden">
        <div className="flex h-full w-(--sidebar-width) flex-col">
          <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4">
            <section.icon className="size-4 text-muted-foreground" />
            <h2 className="truncate text-sm font-semibold">{section.label}</h2>
          </header>
          <div className="min-h-0 flex-1 flex-col">
            {section.id === "collections" ? (
              <CollectionsPanel />
            ) : (
              <p className="text-xs leading-relaxed text-muted-foreground">
                {section.description}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Resize handle. Sits on the sidebar's left edge, offset so it also covers
          the rail's edge while collapsed — drag outwards to expand. */}
      {/* biome-ignore lint/a11y/useSemanticElements: draggable resize handle, not a document divider */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-controls="app-sidebar"
        title="Drag to resize · double-click to reset"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={() => expand()}
        className="group absolute inset-y-0 left-0 z-10 w-2.5 -translate-x-1/2 cursor-col-resize touch-none select-none"
      >
        <span
          className={cn(
            "pointer-events-none absolute inset-y-0 left-1/2 flex -translate-x-1/2 items-center justify-center",
            "opacity-0 transition-opacity duration-100 group-hover:opacity-100 group-data-[dragging]:opacity-100"
          )}
        >
          <span className="h-full w-0.5 rounded-full bg-ring/50" />
        </span>
      </div>
    </aside>
  )
}
