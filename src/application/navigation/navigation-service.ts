import {
  CollectionNotFoundError,
  EntryNotFoundError,
  TerminalEntryError,
} from "@/domain/collection/errors"
import type { CollectionRepository } from "@/domain/collection/repository"
import type { Collection, Entry } from "@/domain/collection/types"
import { NavigationError, NavigationNotOpenError } from "./navigation-errors"
import {
  createStack,
  currentEntryPath,
  popFrame,
  pushFrame,
  stackDepth,
  truncateToDepth,
} from "./navigation-stack"
import type {
  NavigationFrame,
  NavigationListener,
  NavigationPathStep,
  NavigationState,
  Unsubscribe,
} from "./types"

function findEntry(collection: Collection, entryId: string): Entry | undefined {
  // Entry IDs are unique within their immediate parent collection
  // (enforced by document validation), so a scoped find-by-id is sound.
  return collection.entries.find((entry) => entry.id === entryId)
}

/**
 * Application service for navigating between nested collections inside a
 * top-level collection document.
 *
 * - State lives in a single navigation stack of addressing frames; the
 *   published `NavigationState` is derived from that stack on every commit,
 *   so there is only ever one source of truth.
 * - Every state commit is built from a snapshot freshly read through the
 *   repository. Navigation never writes to collection documents.
 * - After collections are modified, call `revalidate()` (or re-run any
 *   navigation operation): the stack is re-resolved against stored data and
 *   truncated to the nearest valid ancestor, or cleared when the root
 *   collection no longer exists.
 *
 * The service is framework-free. UI components receive state through
 * `getState()` and `subscribe()`, which pair naturally with
 * `useSyncExternalStore`.
 */
export class NavigationService {
  readonly #repository: CollectionRepository
  readonly #listeners = new Set<NavigationListener>()
  #stack: NavigationFrame[] = createStack()
  #rootCollectionId = ""
  #open = false
  #state: NavigationState | undefined

  constructor(repository: CollectionRepository) {
    this.#repository = repository
  }

  /**
   * Opens a top-level collection. Initializes a fresh stack whose only
   * frame is the root, so the current collection is the root and the
   * navigation path is empty. Replaces any previously open navigation.
   */
  async openRoot(collectionId: string): Promise<void> {
    const document = await this.#repository.get(collectionId)
    if (document === undefined) {
      throw new CollectionNotFoundError(collectionId)
    }
    this.#stack = createStack()
    this.#rootCollectionId = document.id
    this.#open = true
    this.#synchronizeWith(document)
  }

  /**
   * Enters the nested collection held by `entryId` in the current
   * collection, pushing a frame and increasing the depth by one.
   *
   * Throws `EntryNotFoundError` for an unknown entry and
   * `TerminalEntryError` for an entry without a nested collection; in both
   * cases the navigation context is left unchanged.
   */
  async enter(entryId: string): Promise<void> {
    // Re-descend the stored document along the current stack instead of
    // trusting cached snapshots, so validation and the new context always
    // use fresh data.
    const document = await this.#openDocument()
    const entryPath = currentEntryPath(this.#stack)
    let collection = document
    for (const [index, id] of entryPath.entries()) {
      const holdingEntry = findEntry(collection, id)
      if (holdingEntry === undefined) {
        throw new EntryNotFoundError(id, entryPath.slice(0, index))
      }
      if (holdingEntry.collection === undefined) {
        throw new TerminalEntryError(id, entryPath.slice(0, index))
      }
      collection = holdingEntry.collection
    }
    const entry = findEntry(collection, entryId)
    if (entry === undefined) {
      throw new EntryNotFoundError(entryId, entryPath)
    }
    if (entry.collection === undefined) {
      throw new TerminalEntryError(entryId, entryPath)
    }
    this.#stack = pushFrame(this.#stack, entryId)
    this.#synchronizeWith(document)
  }

  /**
   * Returns to the parent collection by popping the top frame. Does nothing
   * when already at the root.
   */
  async goBack(): Promise<void> {
    this.#requireOpen()
    const frames = popFrame(this.#stack)
    if (frames === null) {
      return
    }
    this.#stack = frames
    await this.#refresh()
  }

  /** Returns directly to the root collection, dropping all deeper frames. */
  async goToRoot(): Promise<void> {
    this.#requireOpen()
    this.#stack = truncateToDepth(this.#stack, 0)
    await this.#refresh()
  }

  /**
   * Navigates to any ancestor along the current path: the collection at
   * `depth` becomes the current collection and all deeper frames are
   * removed. Depth 0 is equivalent to `goToRoot()`.
   */
  async goToDepth(depth: number): Promise<void> {
    this.#requireOpen()
    if (depth < 0 || depth > stackDepth(this.#stack)) {
      throw new NavigationError(
        `No ancestor exists at depth ${depth} (current depth: ${stackDepth(this.#stack)}).`
      )
    }
    this.#stack = truncateToDepth(this.#stack, depth)
    await this.#refresh()
  }

  /**
   * Re-resolves the navigation stack against the stored collections and
   * publishes updated state. Call after collections are created, edited or
   * deleted while navigation is active:
   *
   * - frames whose parent entry or nested collection no longer exists are
   *   dropped, returning the user to the nearest valid ancestor;
   * - if the root collection was deleted, the navigation context is cleared
   *   (`getState()` becomes `undefined` again).
   */
  async revalidate(): Promise<void> {
    if (!this.#open) {
      return
    }
    await this.#refresh()
  }

  /** Latest navigation state, or `undefined` while nothing is open. */
  getState(): NavigationState | undefined {
    return this.#state
  }

  /**
   * Registers a navigation listener, which is invoked with the latest state
   * on every successful commit (and with `undefined` when the context is
   * cleared). The published state object is frozen; its identity changes on
   * every commit. Returns an unsubscribe function.
   */
  subscribe(listener: NavigationListener): Unsubscribe {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  /** Re-reads the root document and republishes state from the stack. */
  async #refresh(): Promise<void> {
    const document = await this.#repository.get(this.#rootCollectionId)
    if (document === undefined) {
      this.#clear()
      return
    }
    this.#synchronizeWith(document)
  }

  /** Loads the stored root document, clearing navigation if it is gone. */
  async #openDocument(): Promise<Collection> {
    this.#requireOpen()
    const document = await this.#repository.get(this.#rootCollectionId)
    if (document === undefined) {
      this.#clear()
      throw new CollectionNotFoundError(this.#rootCollectionId)
    }
    return document
  }

  /**
   * Rebuilds the public state by walking the stack down the given document.
   * When a frame's parent entry or nested collection no longer exists, the
   * stack is truncated to the nearest valid ancestor first.
   */
  #synchronizeWith(document: Collection): void {
    let collection = document
    const steps: NavigationPathStep[] = []
    for (let frameIndex = 1; frameIndex < this.#stack.length; frameIndex++) {
      const entryId = this.#stack[frameIndex].entryPath[frameIndex - 1]
      const entry = findEntry(collection, entryId)
      if (entry?.collection === undefined) {
        this.#stack = truncateToDepth(this.#stack, frameIndex - 1)
        break
      }
      steps.push({ entry, collection: entry.collection })
      collection = entry.collection
    }
    const depth = stackDepth(this.#stack)
    const lastStep = steps.at(-1)
    this.#publish({
      rootCollectionId: document.id,
      rootCollection: document,
      currentCollection: collection,
      depth,
      path: Object.freeze(steps),
      parentEntry: lastStep?.entry,
      canGoBack: depth >= 1,
    })
  }

  #publish(state: NavigationState | undefined): void {
    this.#state = state === undefined ? undefined : Object.freeze(state)
    for (const listener of [...this.#listeners]) {
      listener(this.#state)
    }
  }

  #clear(): void {
    this.#open = false
    this.#rootCollectionId = ""
    this.#stack = createStack()
    this.#publish(undefined)
  }

  #requireOpen(): void {
    if (!this.#open) {
      throw new NavigationNotOpenError()
    }
  }
}
