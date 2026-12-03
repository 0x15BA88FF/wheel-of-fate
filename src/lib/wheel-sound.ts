/**
 * The wheel's sounds, synthesised with Web Audio rather than shipped as
 * audio files — a tick and a short fanfare do not justify binary assets or
 * a dependency, and generated tones stay crisp at any volume.
 *
 * The context is created lazily on first use. That is deliberate: browsers
 * refuse to start audio before a user gesture, and the first sound always
 * follows a click on the wheel.
 */

type AudioContextConstructor = new () => AudioContext

function audioContextConstructor(): AudioContextConstructor | undefined {
  if (typeof window === "undefined") {
    return undefined
  }
  const candidate =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextConstructor })
      .webkitAudioContext
  return candidate
}

export interface WheelSound {
  /** One detent click, as the pointer crosses into a new segment. */
  tick(): void
  /** Played once when a winner is announced. */
  win(): void
  /** Releases the audio context. */
  dispose(): void
}

/** A sound player that does nothing, for muted or unsupported environments. */
export function createSilentSound(): WheelSound {
  return { tick: () => {}, win: () => {}, dispose: () => {} }
}

export function createWheelSound(): WheelSound {
  const Ctor = audioContextConstructor()
  if (Ctor === undefined) {
    return createSilentSound()
  }

  let context: AudioContext | undefined
  /** Rate-limits ticks so a fast early spin cannot become a buzz. */
  let lastTickAt = 0

  const ready = (): AudioContext | undefined => {
    try {
      context ??= new Ctor()
      if (context.state === "suspended") {
        void context.resume()
      }
      return context
    } catch {
      return undefined
    }
  }

  /** A short shaped blip. Envelopes avoid the click of a hard gate. */
  const blip = (
    frequency: number,
    durationMs: number,
    peak: number,
    type: OscillatorType
  ) => {
    const ctx = ready()
    if (ctx === undefined) {
      return
    }
    const now = ctx.currentTime
    const duration = durationMs / 1000
    const oscillator = ctx.createOscillator()
    const gain = ctx.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, now)
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(peak, now + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    oscillator.connect(gain).connect(ctx.destination)
    oscillator.start(now)
    oscillator.stop(now + duration + 0.02)
  }

  return {
    tick() {
      const now = Date.now()
      if (now - lastTickAt < 28) {
        return
      }
      lastTickAt = now
      blip(1500, 38, 0.07, "triangle")
    },
    win() {
      const ctx = ready()
      if (ctx === undefined) {
        return
      }
      // A rising major triad: unmistakably a reward, and over fast enough
      // not to delay the next spin.
      const notes = [523.25, 659.25, 783.99, 1046.5]
      notes.forEach((frequency, index) => {
        setTimeout(() => blip(frequency, 260, 0.1, "sine"), index * 85)
      })
    },
    dispose() {
      try {
        void context?.close()
      } catch {
        // Already closed, or never opened.
      }
      context = undefined
    },
  }
}
