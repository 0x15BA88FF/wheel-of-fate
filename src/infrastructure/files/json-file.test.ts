import { describe, expect, it } from "vitest"
import {
  InvalidJsonError,
  parseJsonDocument,
  serializeCollectionDocument,
} from "./json-document"
import { downloadJsonFile, FileReadError, readJsonFile } from "./json-file"

const document = {
  version: "1.0",
  id: "root",
  name: "Root",
  entries: [{ id: "a", name: "A" }],
}

describe("parseJsonDocument", () => {
  it("parses valid JSON", () => {
    expect(parseJsonDocument(JSON.stringify(document))).toEqual(document)
  })

  it("throws InvalidJsonError for invalid JSON syntax", () => {
    try {
      parseJsonDocument("{ not json ]")
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidJsonError)
      if (error instanceof InvalidJsonError) {
        expect(error.message).toContain("not valid JSON")
        expect(error.cause).toBeInstanceOf(Error)
      }
    }
  })
})

describe("serializeCollectionDocument", () => {
  it("produces pretty-printed JSON with a trailing newline", () => {
    const serialized: typeof document = {
      version: "1.0",
      id: "root",
      name: "Root",
      entries: [],
    }
    const text = serializeCollectionDocument(serialized)

    expect(text.split("\n")).toEqual([
      "{",
      '  "version": "1.0",',
      '  "id": "root",',
      '  "name": "Root",',
      '  "entries": []',
      "}",
      "",
    ])
    expect(parseJsonDocument(text)).toEqual(serialized)
  })
})

describe("readJsonFile", () => {
  it("reads and parses a JSON file blob", async () => {
    const file = new Blob([JSON.stringify(document)], {
      type: "application/json",
    })

    await expect(readJsonFile(file)).resolves.toEqual(document)
  })

  it("throws InvalidJsonError when the file is not valid JSON", async () => {
    const file = new Blob(["{ broken"])

    await expect(readJsonFile(file)).rejects.toThrowError(InvalidJsonError)
  })

  it("throws FileReadError when the file cannot be read", async () => {
    const unreadable = {
      text: () => Promise.reject(new Error("permission denied")),
    } as unknown as Blob

    await expect(readJsonFile(unreadable)).rejects.toThrowError(FileReadError)
  })
})

describe("downloadJsonFile", () => {
  it("refuses to run outside a browser DOM context", () => {
    expect(() => downloadJsonFile("collection.json", "{}")).toThrowError(
      /browser DOM/
    )
  })
})
