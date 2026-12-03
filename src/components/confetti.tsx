import { useEffect, useRef } from "react"
import { WHEEL_COLOR_COUNT } from "@/lib/wheel-geometry"

const PARTICLE_COUNT = 110
const GRAVITY = 0.12
const DRAG = 0.992
const FADE_START_MS = 900
const LIFETIME_MS = 2200

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  spin: number
  angle: number
  color: string
}

/**
 * A confetti burst on a canvas, drawn by hand rather than pulled in as a
 * dependency — it is a few dozen rectangles under gravity.
 *
 * Bursts whenever `burstKey` changes to a new defined value, so the caller
 * triggers it by passing the id of the thing being celebrated. Skipped
 * entirely under `prefers-reduced-motion`.
 */
export function Confetti({ burstKey }: { burstKey: string | undefined }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const frameRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (burstKey === undefined) {
      return
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return
    }
    const canvas = canvasRef.current
    if (canvas === null) {
      return
    }
    // Wrapped because environments without canvas support (jsdom, some
    // privacy modes) throw here rather than returning null.
    let context: CanvasRenderingContext2D | null = null
    try {
      context = canvas.getContext("2d")
    } catch {
      return
    }
    if (context === null) {
      return
    }

    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    context.setTransform(ratio, 0, 0, ratio, 0, 0)

    // Read the palette off the document so the burst matches the wheel in
    // whichever theme is active.
    const styles = getComputedStyle(document.documentElement)
    const palette = Array.from({ length: WHEEL_COLOR_COUNT }, (_, slot) =>
      styles.getPropertyValue(`--wheel-${slot + 1}`).trim()
    ).filter((color) => color !== "")

    const originX = width / 2
    const originY = height * 0.45
    const particles: Particle[] = Array.from({ length: PARTICLE_COUNT }, () => {
      // Biased upward and outward, like a party popper rather than a
      // fountain.
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.1
      const speed = 4 + Math.random() * 7
      return {
        x: originX + (Math.random() - 0.5) * 40,
        y: originY + (Math.random() - 0.5) * 20,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 4 + Math.random() * 5,
        spin: (Math.random() - 0.5) * 0.3,
        angle: Math.random() * Math.PI,
        color: palette[Math.floor(Math.random() * palette.length)] ?? "#888",
      }
    })

    const start = performance.now()
    const draw = (now: number) => {
      const elapsed = now - start
      context.clearRect(0, 0, width, height)
      const fade =
        elapsed < FADE_START_MS
          ? 1
          : Math.max(
              0,
              1 - (elapsed - FADE_START_MS) / (LIFETIME_MS - FADE_START_MS)
            )

      for (const particle of particles) {
        particle.vy += GRAVITY
        particle.vx *= DRAG
        particle.vy *= DRAG
        particle.x += particle.vx
        particle.y += particle.vy
        particle.angle += particle.spin

        context.save()
        context.translate(particle.x, particle.y)
        context.rotate(particle.angle)
        context.globalAlpha = fade
        context.fillStyle = particle.color
        context.fillRect(
          -particle.size / 2,
          -particle.size / 4,
          particle.size,
          particle.size / 2
        )
        context.restore()
      }

      if (elapsed < LIFETIME_MS) {
        frameRef.current = requestAnimationFrame(draw)
      } else {
        context.clearRect(0, 0, width, height)
        frameRef.current = undefined
      }
    }
    frameRef.current = requestAnimationFrame(draw)

    return () => {
      if (frameRef.current !== undefined) {
        cancelAnimationFrame(frameRef.current)
        frameRef.current = undefined
      }
      context.clearRect(0, 0, width, height)
    }
  }, [burstKey])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      // Canvas counts as focusable, so aria-hidden alone would hide a
      // tabbable element from assistive tech.
      tabIndex={-1}
      className="pointer-events-none absolute inset-0 z-20 size-full"
    />
  )
}
