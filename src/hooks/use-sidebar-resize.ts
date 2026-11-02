import { useCallback, useEffect, useRef, useState } from "react"

export interface SidebarResizeOptions {
  /** Width is clamped to this while expanded. Dragging below it collapses the sidebar. */
  minWidth: number
  /** Width the sidebar snaps to when it is expanded by dragging out from the collapsed rail. */
  defaultWidth: number
  /** Upper bound for the expanded width. */
  maxWidth: number
  /** Distance (in px) the collapsed rail's edge must be dragged outwards before it expands. */
  expandThreshold?: number
}

/**
 * Pointer-drag resizing for a right-hand sidebar.
 *
 * - Expanded: dragging the handle sets the width, clamped between `minWidth` and
 *   `maxWidth`. Once the width would fall below `minWidth`, the sidebar collapses
 *   (and starts tracking outwards drag distance again).
 * - Collapsed: only the rail is visible. Dragging the handle outwards by more than
 *   `expandThreshold` expands it to `defaultWidth` (or further, up to `maxWidth`,
 *   if the drag continues outward), growing 1:1 with the drag.
 */
export function useSidebarResize({
  minWidth,
  defaultWidth,
  maxWidth,
  expandThreshold = 32,
}: SidebarResizeOptions) {
  const [expanded, setExpanded] = useState(true)
  const [width, setWidth] = useState(defaultWidth)
  const [dragging, setDragging] = useState(false)

  // Mirrors so pointermove handlers always read latest state mid-gesture.
  const expandedRef = useRef(expanded)
  expandedRef.current = expanded
  const widthRef = useRef(width)
  widthRef.current = width

  const clamp = useCallback(
    (value: number) => Math.min(maxWidth, Math.max(minWidth, value)),
    [maxWidth, minWidth]
  )

  const dragRef = useRef<{
    lastX: number
    /** Net outwards (dragged-out) distance tracked while collapsed. */
    out: number
  } | null>(null)

  const startDrag = useCallback((event: React.PointerEvent) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { lastX: event.clientX, out: 0 }
    setDragging(true)
  }, [])

  const moveDrag = useCallback(
    (event: React.PointerEvent) => {
      const drag = dragRef.current
      if (!drag) return

      // Positive delta = pointer moved left = sidebar grows (it hangs off the right edge).
      const delta = drag.lastX - event.clientX
      drag.lastX = event.clientX

      if (expandedRef.current) {
        const next = widthRef.current + delta
        if (next < minWidth) {
          drag.out = 0
          setExpanded(false)
          return
        }
        setExpanded(true)
        setWidth(clamp(next))
      } else {
        drag.out = Math.max(0, drag.out + delta)
        if (drag.out > expandThreshold) {
          setExpanded(true)
          setWidth(clamp(defaultWidth + (drag.out - expandThreshold)))
        }
      }
    },
    [clamp, defaultWidth, expandThreshold, minWidth]
  )

  const endDrag = useCallback((event: React.PointerEvent) => {
    const target = event.currentTarget
    const pointerId = event.pointerId
    if (target.hasPointerCapture(pointerId)) {
      target.releasePointerCapture(pointerId)
    }
    dragRef.current = null
    setDragging(false)
  }, [])

  /** Expands the sidebar (optionally at a specific width, clamped to min/max). */
  const expand = useCallback(
    (nextWidth: number = defaultWidth) => {
      setExpanded(true)
      setWidth(clamp(nextWidth))
    },
    [clamp, defaultWidth]
  )

  /** Collapses the sidebar; expanding afterwards starts from `defaultWidth` again. */
  const collapse = useCallback(() => setExpanded(false), [])

  // Keep pointer drags from selecting text in the surrounding layout.
  useEffect(() => {
    if (!dragging) return
    document.body.classList.add("select-none")
    return () => document.body.classList.remove("select-none")
  }, [dragging])

  return {
    expanded,
    width,
    dragging,
    expand,
    collapse,
    startDrag,
    moveDrag,
    endDrag,
  }
}
