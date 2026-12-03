import { SourceFetchError } from "@/domain/source/errors"
import { parseJsonDocument } from "./json-document"

/** How long a source fetch may take before it is abandoned. */
export const DEFAULT_FETCH_TIMEOUT_MS = 15_000

export interface FetchJsonOptions {
  timeoutMs?: number
  /** Injectable for tests; defaults to the global `fetch`. */
  fetchImpl?: typeof fetch
}

/**
 * Fetches and parses a JSON document from a URL.
 *
 * Browser reality shapes the error messages here: a cross-origin host that
 * does not send CORS headers fails as an opaque `TypeError` with no detail,
 * which is indistinguishable from being offline. Saying so plainly is more
 * useful than a generic failure, because it is the single most common
 * reason a URL that works in a browser tab does not work here.
 *
 * @throws `SourceFetchError` when the request fails, times out, or returns
 * a non-OK status.
 * @throws `InvalidJsonError` when the body is not valid JSON.
 */
export async function fetchJsonDocument(
  url: string,
  options: FetchJsonOptions = {}
): Promise<unknown> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS
  const fetchImpl = options.fetchImpl ?? fetch
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  let response: Response
  try {
    response = await fetchImpl(url, {
      headers: { accept: "application/json" },
      signal: controller.signal,
      redirect: "follow",
    })
  } catch (error) {
    if (controller.signal.aborted) {
      throw new SourceFetchError(
        url,
        `The request timed out after ${Math.round(timeoutMs / 1000)}s.`,
        { cause: error }
      )
    }
    throw new SourceFetchError(
      url,
      "Could not reach the URL. The host may be blocking browser requests (CORS), or the network is unavailable.",
      { cause: error }
    )
  } finally {
    clearTimeout(timer)
  }

  if (!response.ok) {
    throw new SourceFetchError(
      url,
      `The URL responded with status ${response.status}.`,
      { status: response.status }
    )
  }

  let text: string
  try {
    text = await response.text()
  } catch (error) {
    throw new SourceFetchError(url, "The response could not be read.", {
      cause: error,
    })
  }
  // Parsed here rather than via response.json() so a malformed body raises
  // InvalidJsonError with the parser's detail, matching the file path.
  return parseJsonDocument(text)
}
