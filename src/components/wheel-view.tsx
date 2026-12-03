import { LoaderCircle, Play } from "lucide-react"
import {
  type ReactNode,
  type TransitionEvent,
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
import { layoutWheel, type WheelSegment } from "@/lib/wheel-geometry"

const CX = 120
const CY = 120
const RADIUS = 74
const INSIDE_LABEL_RADIUS = 48
const OUTSIDE_LABEL_GAP = 6
/**
 * Outside labels start at `CX + RADIUS + OUTSIDE_LABEL_GAP` and run
 * outward, so the radius, the clamp and the font size together have to keep
 * the widest possible label inside the 240-unit viewBox — otherwise the SVG
 * viewport clips it. 8 chars of wide glyphs at font size 8 ends near 240.
 */
const SPIN_DURATION_MS = 3200
const FULL_TURNS = 5
/** The pointer sits at the top of the wheel; 270 degrees in SVG angles. */
const POINTER_DEG = 270
/** Segment tint cycle; value = foreground fill opacity. */
const TINTS = [0.06, 0.14, 0.22, 0.3]
const MAX_INSIDE_LABEL = 10
const MAX_OUTSIDE_LABEL = 8

/**
 * The wheel for one collection.
 *
 * Segment arcs are proportional to each entry's share of the total weight,
 * so the picture matches the real odds. Disabled entries are left off the
 * wheel entirely, because their probability is zero. The draw itself is
 * decided by the selection service before the animation starts; the
 * animation only steers the winning segment under the pointer.
 */
export function WheelView({ collection }: { collection: Collection }) {
  const { selection } = useServices()
  const [rotation, setRotation] = useState(0)
  const [spinning, setSpinning] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const [outcome, setOutcome] = useState<SelectionOutcome>()
  const [reducedMotion, setReducedMotion] = useState(false)
  const pendingResult = useRef<SelectionResult | undefined>(undefined)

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

  const spin = async () => {
    if (spinning || drawing) {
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
      setOutcome({
        kind: "empty",
        collectionId: collection.id,
        reason: "no-enabled-entries",
      })
      return
    }
    setDrawing(false)
    if (drawn.kind === "empty") {
      setOutcome(drawn)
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
  }

  const handleTransitionEnd = (event: TransitionEvent<SVGGElement>) => {
    if (!spinning || event.propertyName !== "transform") {
      return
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
  }

  const busy = spinning || drawing

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-4 p-4 sm:gap-5 sm:p-6">
      <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden">
        <svg
          viewBox="0 0 240 240"
          role="img"
          aria-label={wheelLabel(layout.segments.length, layout.disabledCount)}
          className="aspect-square h-full max-h-full max-w-full"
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
              <>
                <circle
                  cx={CX}
                  cy={CY}
                  r={RADIUS}
                  fill="var(--foreground)"
                  fillOpacity={TINTS[0]}
                  stroke="var(--background)"
                  strokeWidth={2}
                />
                {label(segments[0], 0)}
              </>
            ) : (
              segments.map((segment, index) => (
                <g key={segment.entry.id}>
                  <path
                    d={segmentPath(segment.startDeg, segment.endDeg)}
                    fill="var(--foreground)"
                    fillOpacity={TINTS[index % TINTS.length]}
                    stroke="var(--background)"
                    strokeWidth={2}
                    strokeLinejoin="round"
                  />
                  {label(segment, index)}
                </g>
              ))
            )}
          </g>
          <path
            d={`M ${CX} ${CY - RADIUS + 2} L ${CX - 6} ${CY - RADIUS - 12} L ${
              CX + 6
            } ${CY - RADIUS - 12} Z`}
            fill="var(--foreground)"
            stroke="var(--foreground)"
            strokeWidth={2}
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div className="flex w-full shrink-0 flex-col items-center gap-2">
        <Button
          size="lg"
          disabled={busy || segments.length === 0}
          onClick={() => void spin()}
        >
          {drawing ? (
            <LoaderCircle aria-hidden="true" className="animate-spin" />
          ) : (
            <Play aria-hidden="true" />
          )}
          {busy ? "Spinning…" : "Spin"}
        </Button>
        <p
          aria-live="polite"
          className="min-h-5 text-center text-sm text-muted-foreground"
        >
          {statusMessage(outcome, layout.segments.length, layout.disabledCount)}
        </p>
      </div>
    </div>
  )
}

function label(segment: WheelSegment, index: number): ReactNode {
  const dimmed = segment.share < 0.02
  if (!segment.labelFitsInside) {
    // Narrow slices get their name outside the rim, reading radially
    // outward, so a sliver is still identifiable.
    const x = CX + RADIUS + OUTSIDE_LABEL_GAP
    const flip = segment.midDeg > 90 && segment.midDeg < 270
    return (
      <g transform={`rotate(${segment.midDeg} ${CX} ${CY})`}>
        <text
          x={x}
          y={CY}
          transform={flip ? `rotate(180 ${x} ${CY})` : undefined}
          textAnchor={flip ? "end" : "start"}
          dominantBaseline="central"
          fontSize={8}
          fill="var(--foreground)"
          fillOpacity={dimmed ? 0.55 : 0.8}
        >
          {clamp(segment.entry.name, MAX_OUTSIDE_LABEL)}
        </text>
      </g>
    )
  }

  const x = CX + INSIDE_LABEL_RADIUS
  return (
    <g
      key={`label-${index}`}
      transform={`rotate(${segment.midDeg} ${CX} ${CY})`}
    >
      <text
        x={x}
        y={CY}
        transform={`rotate(90 ${x} ${CY})`}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={9}
        fill="var(--foreground)"
        fillOpacity={0.9}
      >
        {clamp(segment.entry.name, MAX_INSIDE_LABEL)}
      </text>
    </g>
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

function clamp(name: string, max: number): string {
  return name.length > max ? `${name.slice(0, max - 1)}…` : name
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

function wheelLabel(segmentCount: number, disabledCount: number): string {
  if (segmentCount === 0) {
    return "Wheel with no entries to spin."
  }
  const disabled =
    disabledCount === 0 ? "" : ` ${disabledCount} disabled and not shown.`
  return `Wheel with ${segmentCount} ${
    segmentCount === 1 ? "entry" : "entries"
  }.${disabled}`
}

function statusMessage(
  outcome: SelectionOutcome | undefined,
  segmentCount: number,
  disabledCount: number
): string {
  if (outcome !== undefined) {
    if (outcome.kind === "empty") {
      return outcome.reason === "no-entries"
        ? "This collection has no entries yet."
        : "Every entry is disabled. Enable one to spin."
    }
    return `“${outcome.result.entry.name}” wins.`
  }
  if (segmentCount === 0) {
    return disabledCount === 0
      ? "This collection has no entries yet."
      : "Every entry is disabled. Enable one to spin."
  }
  if (disabledCount > 0) {
    return `${disabledCount} disabled ${
      disabledCount === 1 ? "entry is" : "entries are"
    } not on the wheel.`
  }
  return ""
}
