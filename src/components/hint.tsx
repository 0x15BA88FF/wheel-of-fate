import type { ReactElement } from "react"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

/**
 * A tooltip on a single control.
 *
 * Wraps the Base UI trio so call sites stay one element deep:
 *
 * ```tsx
 * <Hint label="Library">
 *   <Button aria-label="Library">…</Button>
 * </Hint>
 * ```
 *
 * The child keeps its own `aria-label`: the tooltip is a hover and focus
 * affordance, not the accessible name, and it never appears on touch.
 */
export function Hint({
  label,
  side = "top",
  children,
}: {
  label: string
  side?: "top" | "bottom" | "left" | "right"
  children: ReactElement
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  )
}
