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
import type { Collection, Entry } from "@/domain/collection/types"
import type {
  SelectionOutcome,
  SelectionResult,
} from "@/domain/selection/types"

const CX = 100
const CY = 104
const RADIUS = 88
const LABEL_RADIUS = 58
const SPIN_DURATION_MS = 3200
const FULL_TURNS = 5
/** Segment tint cycle; value = foreground fill opacity. */
const TINTS = [0.06, 0.14, 0.22, 0.3]

/**
 * The wheel for one collection. Segment sizes are equal (visual only);
 * true probability comes from the weighted selection service, whose draw
 * is decided before the animation starts and merely steers the wheel so
 * the winning segment ends under the pointer.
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
  const eligibleCount = entries.filter(
    (entry) => entry.enabled !== false
  ).length
  const signature = [collection.id, ...entries.map((e) => e.id)].join("|")

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)")
    const update = () => setReducedMotion(query.matches)
    update()
    query.addEventListener("change", update)
    return () => query.removeEventListener("change", update)
  }, [])

  // Reset when the wheel geometry changes — a different collection, or
  // entries added, removed or reordered. Deliberately NOT on every new
  // state object: `navigation.revalidate()` publishes a fresh snapshot
  // after each entry toggle, and keying on object identity meant every
  // toggle wiped the announced winner and snapped the wheel back to 0.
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
    } finally {
      setDrawing(false)
    }
    if (drawn.kind === "empty") {
      setOutcome(drawn)
      return
    }
    const index = entries.findIndex(
      (entry) => entry.id === drawn.result.entryId
    )
    if (reducedMotion) {
      // Still aim the pointer at the winner — announcing one entry while
      // the pointer sits over another is worse than no animation.
      setRotation(restingRotation(index, entries.length))
      setOutcome(drawn)
      return
    }
    pendingResult.current = drawn.result
    setSpinning(true)
    setRotation(targetRotation(rotation, index, entries.length))
  }

  const handleTransitionEnd = (event: TransitionEvent<SVGSVGElement>) => {
    if (!spinning || event.propertyName !== "transform") {
      return
    }
    const result = pendingResult.current
    pendingResult.current = undefined
    setSpinning(false)
    if (result !== undefined) {
      setOutcome({ kind: "selected", result })
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-4 p-4 sm:gap-5 sm:p-6">
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        <svg
          viewBox="0 0 200 200"
          role="img"
          aria-label={`Wheel with ${entries.length} entries.`}
          className="aspect-square h-full max-w-full"
          onTransitionEnd={handleTransitionEnd}
        >
          {entries.length === 1 ? (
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
              {/* mid-angle of a single full-circle segment */}
              {label(entries[0], 180)}
            </>
          ) : entries.length > 1 ? (
            <g
              className={
                spinning
                  ? "[transform-box:fill-box] [transform-origin:center] transition-transform ease-[cubic-bezier(0.15,0.66,0.2,1)]"
                  : "[transform-box:fill-box] [transform-origin:center]"
              }
              style={{
                transform: `rotate(${rotation}deg)`,
                transitionDuration: spinning
                  ? `${SPIN_DURATION_MS}ms`
                  : undefined,
              }}
            >
              {segments(entries)}
            </g>
          ) : (
            <circle
              cx={CX}
              cy={CY}
              r={RADIUS}
              fill="var(--muted)"
              stroke="var(--border)"
            />
          )}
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
      <div className="flex shrink-0 flex-col items-center gap-2">
        <Button
          size="lg"
          disabled={spinning || drawing || eligibleCount === 0}
          onClick={() => void spin()}
        >
          {drawing ? (
            <LoaderCircle aria-hidden="true" className="animate-spin" />
          ) : (
            <Play aria-hidden="true" />
          )}
          {spinning || drawing ? "Spinning…" : "Spin"}
        </Button>
        <p
          aria-live="polite"
          className="min-h-5 text-center text-sm text-muted-foreground"
        >
          {outcome !== undefined
            ? outcomeMessage(outcome)
            : entries.length === 0
              ? "This collection has no entries yet."
              : "Every entry is disabled. Enable one to spin."}
        </p>
      </div>
    </div>
  )
}

function segments(entries: Entry[]): ReactNode[] {
  const step = 360 / entries.length
  return entries.map((entry, index) => {
    const startDeg = index * step
    const midDeg = startDeg + step / 2
    const baseTint = TINTS[index % TINTS.length]
    const tint = entry.enabled === false ? baseTint * 0.3 : baseTint
    return (
      <g key={entry.id}>
        <path
          d={segmentPath(startDeg, startDeg + step)}
          fill="var(--foreground)"
          fillOpacity={tint}
          stroke="var(--background)"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {label(entry, midDeg)}
      </g>
    )
  })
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

function label(entry: Entry, midDeg: number): ReactNode | undefined {
  const x = CX + LABEL_RADIUS
  return (
    <g transform={`rotate(${midDeg} ${CX} ${CY})`}>
      <text
        x={x}
        y={CY}
        transform={`rotate(90 ${x} ${CY})`}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={9}
        fill="var(--foreground)"
        fillOpacity={entry.enabled === false ? 0.35 : 0.9}
      >
        {clampLabel(entry.name)}
      </text>
    </g>
  )
}

function clampLabel(name: string): string {
  return name.length > 10 ? `${name.slice(0, 9)}…` : name
}

/**
 * The wheel rotation that puts the center of segment `index` under the
 * pointer, reached by always adding full turns plus a short final delta
 * so the wheel keeps spinning clockwise.
 */
/** The angle that parks segment `index` under the pointer, without turns. */
function restingRotation(index: number, count: number): number {
  const midDeg = index * (360 / count) + 360 / count / 2
  const desired = 270 - midDeg
  return ((desired % 360) + 360) % 360
}

function targetRotation(current: number, index: number, count: number): number {
  const midDeg = index * (360 / count) + 360 / count / 2
  const desired = 270 - midDeg // pointer sits at the top (270°)
  const delta = (((desired - current) % 360) + 360) % 360
  return current + FULL_TURNS * 360 + delta
}

function outcomeMessage(outcome: SelectionOutcome): string {
  if (outcome.kind === "empty") {
    return outcome.reason === "no-entries"
      ? "This collection has no entries yet."
      : "Every entry is disabled. Enable one to spin."
  }
  return `“${outcome.result.entry.name}” wins.`
}
