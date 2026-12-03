export type ErrorOptions = { cause?: unknown }

export class SourceError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = "SourceError"
  }
}

/** No source is registered for the given collection. */
export class SourceNotFoundError extends SourceError {
  readonly collectionId: string

  constructor(collectionId: string, options?: ErrorOptions) {
    super(`No source is registered for collection "${collectionId}".`, options)
    this.name = "SourceNotFoundError"
    this.collectionId = collectionId
  }
}

/**
 * The document could not be retrieved. Separate from validation failures:
 * the bytes never arrived, so nothing about the document is known.
 */
export class SourceFetchError extends SourceError {
  readonly url: string
  /** HTTP status, when the request completed with a non-OK response. */
  readonly status?: number

  constructor(
    url: string,
    message: string,
    options?: ErrorOptions & { status?: number }
  ) {
    super(message, options)
    this.name = "SourceFetchError"
    this.url = url
    this.status = options?.status
  }
}
