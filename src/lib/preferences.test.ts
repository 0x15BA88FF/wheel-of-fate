// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest"
import { createPreferenceStore } from "./preferences"

beforeEach(() => {
  localStorage.clear()
})

describe("createPreferenceStore", () => {
  it("defaults to sound on and nothing skipped", () => {
    const store = createPreferenceStore()

    expect(store.get().sound).toBe(true)
    expect(store.skipsPastWinners("anything")).toBe(false)
  })

  it("tracks skipping per collection", () => {
    const store = createPreferenceStore()

    store.setSkipPastWinners("one", true)

    expect(store.skipsPastWinners("one")).toBe(true)
    expect(store.skipsPastWinners("two")).toBe(false)
  })

  it("forgets a collection rather than storing a false", () => {
    const store = createPreferenceStore()
    store.setSkipPastWinners("one", true)

    store.setSkipPastWinners("one", false)

    expect(store.skipsPastWinners("one")).toBe(false)
    expect(Object.keys(store.get().skipPastWinners)).toEqual([])
  })

  it("survives a reload", () => {
    const first = createPreferenceStore()
    first.setSkipPastWinners("one", true)
    first.setSound(false)

    const second = createPreferenceStore()

    expect(second.skipsPastWinners("one")).toBe(true)
    expect(second.get().sound).toBe(false)
  })

  it("notifies subscribers and stops after unsubscribing", () => {
    const store = createPreferenceStore()
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)

    store.setSound(false)
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    store.setSound(true)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it("returns a new snapshot per change, so useSyncExternalStore sees it", () => {
    const store = createPreferenceStore()
    const before = store.get()

    store.setSound(false)

    expect(store.get()).not.toBe(before)
  })

  it("falls back to defaults for a corrupt stored value", () => {
    localStorage.setItem("wheel-preferences", "not json at all")

    const store = createPreferenceStore()

    expect(store.get().sound).toBe(true)
    expect(store.get().skipPastWinners).toEqual({})
  })

  it("falls back to defaults for a stored value of the wrong shape", () => {
    localStorage.setItem(
      "wheel-preferences",
      JSON.stringify({ sound: "yes please", skipPastWinners: 42 })
    )

    const store = createPreferenceStore()

    expect(store.get().sound).toBe(true)
    expect(store.get().skipPastWinners).toEqual({})
  })

  it("keeps working when localStorage refuses to write", () => {
    const store = createPreferenceStore()
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota exceeded")
    })

    // Private browsing should not break the toggle for the session.
    expect(() => store.setSound(false)).not.toThrow()
    expect(store.get().sound).toBe(false)
  })
})
