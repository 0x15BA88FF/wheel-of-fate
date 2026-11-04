import type { Collection, Entry } from "@/domain/collection/types"

/**
 * One level of the navigation stack. Frames carry only addressing
 * information — the entry-path chain inside the top-level document — while
 * the resolved `Collection` views are rebuilt from the repository whenever
 * state is committed. Navigation therefore never retains mutated or
 * duplicated collection data and never writes to collection documents.
 */
export interface NavigationFrame {
  /**
   * Entry IDs leading from the top-level document down to the frame's
   * collection. The root frame's path is empty; each deeper frame extends
   * its parent frame's path by one entry ID.
   */
  readonly entryPath: string[]
}

/** One breadcrumb link: the entry that was entered and the collection it opens. */
export interface NavigationPathStep {
  /** The entry whose nested collection is entered at this step. */
  readonly entry: Entry
  /** The nested collection the entry leads to. */
  readonly collection: Collection
}

/** Immutable view of the current navigation context, or `undefined` while no collection is open. */
export interface NavigationState {
  /** ID of the top-level collection currently open. */
  readonly rootCollectionId: string
  /** Resolved root collection (a snapshot read from the repository). */
  readonly rootCollection: Collection
  /** Resolved collection the user is currently viewing. */
  readonly currentCollection: Collection
  /** Nesting depth; the root collection has depth 0. */
  readonly depth: number
  /**
   * Steps from the root collection to the current collection; empty at
   * the root. Step `i` corresponds to the collection at depth `i + 1`.
   */
  readonly path: readonly NavigationPathStep[]
  /**
   * The entry through which the current collection was entered; `undefined`
   * at the root.
   */
  readonly parentEntry?: Entry
  /** Whether `goBack()` can leave the current collection. */
  readonly canGoBack: boolean
}

/** Listener invoked with the latest state on every navigation commit. */
export type NavigationListener = (state: NavigationState | undefined) => void

/** Cancels a `NavigationService.subscribe` registration. */
export type Unsubscribe = () => void
