export type ErrorOptions = { cause?: unknown }

export class SelectionError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = "SelectionError"
  }
}

/**
 * An entry carried a `weight` that is not a positive finite number.
 * Raised before any draw happens; nothing is selected or recorded.
 */
export class InvalidEntryWeightError extends SelectionError {
  readonly entryId: string
  readonly weight: unknown

  constructor(entryId: string, weight: unknown, options?: ErrorOptions) {
    super(
      `Entry "${entryId}" has an invalid weight: weights must be positive finite numbers (got ${String(weight)}).`,
      options
    )
    this.name = "InvalidEntryWeightError"
    this.entryId = entryId
    this.weight = weight
  }
}
