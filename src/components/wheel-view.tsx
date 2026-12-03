import { Layers } from "lucide-react"
import {
  type TransitionEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react"
import { useServices } from "@/components/services"
import { Button } from "@/components/ui/button"
import type { Collection } from "@/domain/collection/types"
import type {
  SelectionOutcome,
  SelectionResult,
} from "@/domain/selection/types"
import { layoutWheel, wheelColorVar } from "@/lib/wheel-geometry"

const CX = 100
const CY = 100
const RADIUS = 90
const SPIN_DURATION_MS = 3200
const FULL_TURNS = 5
/**
 * How long after a spin should have finished to settle it anyway. The
 * transition event is the normal path, but it is not guaranteed to arrive —
 * a backgrounded tab or an interrupted transition can swallow it, and
 * without a fallback the wheel would stay disabled for the rest of the
 * session.
 */
const SETTLE_FALLBACK_MS = SPIN_DURATION_MS + 600
/** The pointer sits at the top of the wheel; 270 degrees in SVG angles. */
const POINTER_DEG = 270

/**
 * The wheel for one collection.
 *
 * Segment arcs are proportional to each entry's share of the total weight,
 * so the picture matches the real odds, and each segment is identified by
 * colour rather than by a label crammed into its arc — the entries list is
 * the legend. Disabled entries are left off the wheel, because their
 * probability is zero.
 *
 * The draw is decided by the selection service before the animation starts;
 * the animation only steers the winning segment under the pointer. The whole
 * wheel is the spin control.
 */
export function WheelView({
  collection,
  onDescend,
}: {
  collection: Collection
  /** Descends into the winning entry's own wheel, when it has one. */
  onDescend?: (entryId: string) => void
}) {
  const { selection } = useServices()
  const [rotation, setRotation] = useState(0)
  const [spinning, setSpinning] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const [outcome, setOutcome] = useState<SelectionOutcome>()
  const [reducedMotion, setReducedMotion] = useState(false)
  const pendingResult = useRef<SelectionResult | undefined>(undefined)
  const settleTimer = useRef<number | undefined>(undefined)

  const entries = collection.entries
  const layout = layoutWheel(entries)
  const segments = layout.segments
  // Changes when the wheel's geometry changes, and not when a flag flips.
  const signature = [
    collection.id,
    ...entries.map(
      (entry) => `${entry.id}:${entry.enabled !== false}:${entry.weight ?? 1}`
    ),
  ].join("|")

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)")
    const update = () => setReducedMotion(query.matches)
    update()
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])

  // Reset when the wheel geometry changes — a different collection, or
  // entries added, removed, reordered, re-weighted or toggled. Deliberately
  // NOT on every new state object: `navigation.revalidate()` publishes a
  // fresh snapshot after each edit, and keying on object identity meant
  // every edit wiped the announced winner and snapped the wheel back to 0.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `signature` is the reset trigger
  useEffect(() => {
    pendingResult.current = undefined
    setSpinning(false)
    setRotation(0)
    setOutcome(undefined)
  }, [signature])

  const busy = spinning || drawing
  const spinnable = segments.length > 0 && !busy

  const spin = async () => {
    if (!spinnable) {
      return
    }
    setOutcome(undefined)
    setDrawing(true)
    let drawn: SelectionOutcome
    try {
      // The decision happens first, independent of the animation.
      drawn = await selection.select(collection)
    } catch {
      setDrawing(false)
      return
    }
    setDrawing(false)
    if (drawn.kind === "empty") {
      return
    }
    const target = segments.find(
      (segment) => segment.entry.id === drawn.result.entryId
    )
    if (target === undefined) {
      // The wheel is showing something older than the draw; report the
      // result without pointing at a segment that is not there.
      setOutcome(drawn)
      return
    }
    if (reducedMotion) {
      // Still aim the pointer at the winner — announcing one entry while
      // the pointer sits over another is worse than no animation.
      setRotation(normalizeDeg(POINTER_DEG - target.midDeg))
      setOutcome(drawn)
      return
    }
    pendingResult.current = drawn.result
    setSpinning(true)
    setRotation(targetRotation(rotation, target.midDeg))
    settleTimer.current = window.setTimeout(settle, SETTLE_FALLBACK_MS)
  }

  /** Idempotent: whichever of the two paths arrives first wins. */
  const settle = useCallback(() => {
    if (settleTimer.current !== undefined) {
      clearTimeout(settleTimer.current)
      settleTimer.current = undefined
    }
    const result = pendingResult.current
    pendingResult.current = undefined
    setSpinning(false)
    // Collapse the accumulated full turns back into a single revolution so
    // the transform value cannot grow without bound across many spins. The
    // transition class is gone in the same render, so this does not animate.
    setRotation(normalizeDeg)
    if (result !== undefined) {
      setOutcome({ kind: "selected", result })
    }
  }, [])

  const handleTransitionEnd = (event: TransitionEvent<SVGGElement>) => {
    if (!spinning || event.propertyName !== "transform") {
      return
    }
    settle()
  }

  // Never leave a timer running past this wheel.
  useEffect(
    () => () => {
      if (settleTimer.current !== undefined) {
        clearTimeout(settleTimer.current)
      }
    },
    []
  )

  const winner =
    outcome !== undefined && outcome.kind === "selected"
      ? outcome.result
      : undefined
  const winningSegment = segments.find(
    (segment) => segment.entry.id === winner?.entryId
  )
  const winningColor = winningSegment?.colorIndex
  // Decision 2: a win on an entry that holds a wheel is announced and
  // *offered*; descending is the user's choice, never automatic.
  const canDescend =
    winner !== undefined &&
    onDescend !== undefined &&
    winningSegment?.entry.collection !== undefined

  return (
    <div className="relative flex min-h-0 flex-1 flex-col p-3 sm:p-4">
      <button
        type="button"
        onClick={() => void spin()}
        disabled={!spinnable}
        aria-label={
          segments.length === 0
            ? "Nothing to spin"
            : busy
              ? "Spinning"
              : `Spin the wheel, ${segments.length} ${
                  segments.length === 1 ? "entry" : "entries"
                }`
        }
        className="flex min-h-0 flex-1 cursor-pointer items-center justify-center rounded-none outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-default"
      >
        <svg
          viewBox="0 0 200 200"
          aria-hidden="true"
          className="h-full max-h-full w-full max-w-full"
        >
          <g
            className={
              spinning
                ? "[transform-box:view-box] [transform-origin:center] transition-transform ease-[cubic-bezier(0.15,0.66,0.2,1)]"
                : "[transform-box:view-box] [transform-origin:center]"
            }
            style={{
              transform: `rotate(${rotation}deg)`,
              transitionDuration: spinning
                ? `${SPIN_DURATION_MS}ms`
                : undefined,
            }}
            onTransitionEnd={handleTransitionEnd}
          >
            {segments.length === 0 ? (
              <circle
                cx={CX}
                cy={CY}
                r={RADIUS}
                fill="var(--muted)"
                stroke="var(--border)"
              />
            ) : segments.length === 1 ? (
              <circle
                cx={CX}
                cy={CY}
                r={RADIUS}
                fill={wheelColorVar(segments[0].colorIndex)}
              />
            ) : (
              segments.map((segment) => (
                <path
                  key={segment.entry.id}
                  d={segmentPath(segment.startDeg, segment.endDeg)}
                  fill={wheelColorVar(segment.colorIndex)}
                  // A 2px gap in the surface colour separates adjacent
                  // fills, which is what lets neighbouring hues read apart.
                  stroke="var(--background)"
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
              ))
            )}
          </g>
          <path
            d={`M ${CX} ${CY - RADIUS + 14} L ${CX - 8} ${CY - RADIUS - 4} L ${
              CX + 8
            } ${CY - RADIUS - 4} Z`}
            fill="var(--foreground)"
            stroke="var(--background)"
            strokeWidth={2}
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {winner !== undefined && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
          <div
            // Keyed on the selection event so a fresh win replays the
            // entrance instead of silently swapping the name.
            key={winner.id}
            className="wheel-pop pointer-events-auto flex max-w-full flex-col items-center gap-2 border border-border bg-popover px-5 py-4 text-center shadow-xl"
          >
            <span className="text-[0.65rem] font-medium tracking-[0.12em] text-muted-foreground uppercase">
              Winner
            </span>
            <span className="flex min-w-0 items-center gap-2">
              {winningColor !== undefined && (
                <span
                  aria-hidden="true"
                  className="size-3 shrink-0"
                  style={{ backgroundColor: wheelColorVar(winningColor) }}
                />
              )}
              <span className="min-w-0 truncate font-heading text-xl font-semibold">
                {winner.entry.name}
              </span>
            </span>
            <div className="flex items-center gap-1.5">
              {canDescend && (
                <Button
                  size="sm"
                  onClick={() => {
                    setOutcome(undefined)
                    onDescend?.(winner.entryId)
                  }}
                >
                  <Layers />
                  Spin inside
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setOutcome(undefined)}
                className="text-muted-foreground"
              >
                Dismiss
              </Button>
            </div>
          </div>
        </div>
      )}

      <span aria-live="polite" className="sr-only">
        {winner === undefined ? "" : `${winner.entry.name} wins.`}
      </span>
    </div>
  )
}

function segmentPath(startDeg: number, endDeg: number): string {
  const start = (startDeg * Math.PI) / 180
  const end = (endDeg * Math.PI) / 180
  const x1 = CX + RADIUS * Math.cos(start)
  const y1 = CY + RADIUS * Math.sin(start)
  const x2 = CX + RADIUS * Math.cos(end)
  const y2 = CY + RADIUS * Math.sin(end)
  const largeArc = endDeg - startDeg > 180 ? 1 : 0
  const r = (n: number) => Math.round(n * 100) / 100
  return [
    `M ${CX} ${CY}`,
    `L ${r(x1)} ${r(y1)}`,
    `A ${RADIUS} ${RADIUS} 0 ${largeArc} 1 ${r(x2)} ${r(y2)}`,
    "Z",
  ].join(" ")
}

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360
}

/**
 * The rotation that puts the centre of the winning segment under the
 * pointer, always adding full turns plus a short final delta so the wheel
 * keeps spinning clockwise.
 */
function targetRotation(current: number, midDeg: number): number {
  const delta = normalizeDeg(POINTER_DEG - midDeg - current)
  return current + FULL_TURNS * 360 + delta
}
