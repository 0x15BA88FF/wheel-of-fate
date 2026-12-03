import { describe, expect, it, vi } from "vitest"
import { SourceFetchError } from "@/domain/source/errors"
import { fetchJsonDocument } from "./fetch-json"
import { InvalidJsonError } from "./json-document"

const URL_UNDER_TEST = "https://example.com/wheel.json"

function okResponse(body: string): Response {
  return new Response(body, { status: 200 })
}

describe("fetchJsonDocument", () => {
  it("returns the parsed document", async () => {
    const fetchImpl = vi.fn(async () => okResponse('{"name":"Wheel"}'))

    const result = await fetchJsonDocument(URL_UNDER_TEST, { fetchImpl })

    expect(result).toEqual({ name: "Wheel" })
  })

  it("asks for JSON and follows redirects", async () => {
    const fetchImpl = vi.fn(async () => okResponse("{}"))

    await fetchJsonDocument(URL_UNDER_TEST, { fetchImpl })

    expect(fetchImpl).toHaveBeenCalledWith(
      URL_UNDER_TEST,
      expect.objectContaining({
        headers: { accept: "application/json" },
        redirect: "follow",
      })
    )
  })

  it("explains an opaque network failure as a likely CORS block", async () => {
    // This is what a cross-origin host without CORS headers actually looks
    // like from a browser: a bare TypeError with no detail.
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("Failed to fetch")
    })

    const error = await fetchJsonDocument(URL_UNDER_TEST, {
      fetchImpl,
    }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(SourceFetchError)
    expect((error as SourceFetchError).message).toContain("CORS")
    expect((error as SourceFetchError).url).toBe(URL_UNDER_TEST)
  })

  it("reports a non-OK status with the status code", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 404 }))

    const error = await fetchJsonDocument(URL_UNDER_TEST, {
      fetchImpl,
    }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(SourceFetchError)
    expect((error as SourceFetchError).status).toBe(404)
    expect((error as SourceFetchError).message).toContain("404")
  })

  it("raises InvalidJsonError for a body that is not JSON", async () => {
    const fetchImpl = vi.fn(async () => okResponse("<html>nope</html>"))

    await expect(
      fetchJsonDocument(URL_UNDER_TEST, { fetchImpl })
    ).rejects.toThrow(InvalidJsonError)
  })

  it("times out rather than hanging forever", async () => {
    // Resolves only when aborted, which is what a dead host does.
    const fetchImpl = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError"))
          )
        })
    )

    const error = await fetchJsonDocument(URL_UNDER_TEST, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      timeoutMs: 20,
    }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(SourceFetchError)
    expect((error as SourceFetchError).message).toContain("timed out")
  })

  it("aborts the request when it times out", async () => {
    let seenSignal: AbortSignal | undefined
    const fetchImpl = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          seenSignal = init?.signal ?? undefined
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError"))
          )
        })
    )

    await fetchJsonDocument(URL_UNDER_TEST, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      timeoutMs: 20,
    }).catch(() => undefined)

    expect(seenSignal?.aborted).toBe(true)
  })
})
