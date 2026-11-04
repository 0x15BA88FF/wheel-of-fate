import { useCallback, useEffect, useRef, useState } from "react"

export interface SidebarResizeOptions {
  minWidth: number
  maxWidth: number
  defaultWidth: number
  expandThreshold?: number
}

export function useSidebarResize({
  minWidth,
  defaultWidth,
  maxWidth,
  expandThreshold = 32,
}: SidebarResizeOptions) {
  const [width, setWidth] = useState(defaultWidth)
  const [expanded, setExpanded] = useState(true)
  const [dragging, setDragging] = useState(false)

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

  const expand = useCallback(
    (nextWidth: number = defaultWidth) => {
      setExpanded(true)
      setWidth(clamp(nextWidth))
    },
    [clamp, defaultWidth]
  )

  const collapse = useCallback(() => setExpanded(false), [])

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
