import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip"
import { cn } from "cn"

function TooltipProvider({ ...props }: TooltipPrimitive.Provider.Props) {
  return <TooltipPrimitive.Provider data-slot="tooltip-provider" {...props} />
}

function Tooltip({ ...props }: TooltipPrimitive.Root.Props) {
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} />
}

function TooltipTrigger({ ...props }: TooltipPrimitive.Trigger.Props) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />
}

function TooltipContent({
  className,
  sideOffset = 8,
  side = "left",
  children,
  ...props
}: TooltipPrimitive.Positioner.Props & {
  className?: string
}) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner
        data-slot="tooltip-positioner"
        className={cn(
          "outline-none data-[side=bottom]:scroll-mt-6 data-[side=left]:scroll-mr-6 data-[side=right]:scroll-ml-6 data-[side=top]:scroll-mb-6",
          className
        )}
        side={side}
        sideOffset={sideOffset}
        {...props}
      >
        <TooltipPrimitive.Popup
          data-slot="tooltip-popup"
          className={cn(
            "data-[ending-style]:zoom-95 data-[ending-style]:opacity-0 data-[instant]:data-[ending-style]:opacity-100 data-[starting-style]:zoom-95 data-[starting-style]:opacity-0 z-50 h-(--tooltip-height) origin-(--transform-origin) px-2 py-1 text-xs transition-[scale,opacity,translate] duration-150 data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1 data-[ending-style]:data-[side=bottom]:translate-y-0 data-[ending-style]:data-[side=left]:translate-x-0 data-[ending-style]:data-[side=right]:translate-x-0 data-[ending-style]:data-[side=top]:translate-y-0 data-[starting-style]:data-[side=bottom]:translate-y-1 data-[starting-style]:data-[side=left]:-translate-x-1 data-[starting-style]:data-[side=right]:translate-x-1 data-[starting-style]:data-[side=top]:-translate-y-1 data-[ending-style]:data-[side=bottom]:[translate:0] data-[ending-style]:data-[side=left]:[translate:0] data-[ending-style]:data-[side=right]:[translate:0] data-[ending-style]:data-[side=top]:[translate:0] dark:bg-popover dark:text-popover-foreground rounded-2xl bg-foreground text-background max-w-(--available-width) truncate text-xs bg-background text-balance text-foreground shadow-lg",
            className
          )}
        >
          {children}
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  )
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger }
