import { parseJsonDocument } from "./json-document"

/**
 * Browser-facing JSON file mechanisms: reading files chosen by the user and
 * downloading JSON content as a file. Framework/UI independent — callers
 * (future UI components) wire these to the import/export services.
 */

export class FileReadError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = "FileReadError"
  }
}

/**
 * Reads a user-selected file (a `File` or `Blob`) and parses its contents
 * as JSON. Throws `FileReadError` when the file cannot be read and
 * `InvalidJsonError` (from `parseJsonDocument`) when the contents are not
 * valid JSON.
 */
export async function readJsonFile(file: Blob): Promise<unknown> {
  let text: string
  try {
    text = await file.text()
  } catch (error) {
    throw new FileReadError("The file could not be read.", { cause: error })
  }
  return await Promise.resolve(parseJsonDocument(text))
}

/**
 * Triggers a client-side download of JSON content without any backend.
 * Requires a browser DOM context.
 */
export function downloadJsonFile(filename: string, content: string): void {
  if (typeof document === "undefined") {
    throw new Error("Downloading files requires a browser DOM context.")
  }
  const url = URL.createObjectURL(
    new Blob([content], { type: "application/json" })
  )
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
