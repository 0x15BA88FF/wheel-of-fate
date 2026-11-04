/**
 * Random number generation for selection, kept independent of the selection
 * algorithm itself.
 *
 * A `RandomSource` returns a uniform number in the half-open interval
 * `[0, 1)`, the same contract as `Math.random()`, so implementations can be
 * trivially injected into the weighted selection algorithm for deterministic
 * tests.
 */
export type RandomSource = () => number

/**
 * Cryptographically secure random source for production use.
 *
 * Draws four random bytes at a time via `crypto.getRandomValues()` and
 * masks them down to a uniform 52-bit integer. Masking is unbiased, since
 * `getRandomValues()` fills each bit uniformly, and 52 bits align exactly
 * with the significand of an IEEE-754 double:
 *
 *   r = integer / 2^52  →  uniform on [0, 1)
 *
 * This avoids the modulo / floating-point bias that `Math.random()`-style
 * arithmetic can introduce, and it never falls back to `Math.random()`.
 */
export function createCryptoRandomSource(): RandomSource {
  return () => {
    const cryptoRef = globalThis.crypto
    if (typeof cryptoRef?.getRandomValues !== "function") {
      throw new Error(
        "No cryptographic random source is available in this environment."
      )
    }
    const bytes = new Uint32Array(2)
    cryptoRef.getRandomValues(bytes)
    const high = bytes[0] ?? 0
    const low = bytes[1] ?? 0
    // Top 20 bits of the first word + all 32 bits of the second = 52 bits.
    const integer = (high & 0xfffff) * 2 ** 32 + low
    return integer / 2 ** 52
  }
}
