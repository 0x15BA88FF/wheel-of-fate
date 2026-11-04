import { CollectionError } from "@/domain/collection/errors"

export type ErrorOptions = { cause?: unknown }

export class NavigationError extends CollectionError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = "NavigationError"
  }
}

export class NavigationNotOpenError extends NavigationError {
  constructor(message = "No collection is open. Call openRoot() first.") {
    super(message)
    this.name = "NavigationNotOpenError"
  }
}
