import { cn } from "cn"
import { Link2, LoaderCircle, Upload } from "lucide-react"
import { type FormEvent, type ReactNode, useState } from "react"
import type {
  ImportConflictPolicy,
  ImportIssue,
} from "@/application/collection/collection-import-service"
import { useServices } from "@/components/services"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import type { Collection } from "@/domain/collection/types"
import { readJsonFile } from "@/infrastructure/files/json-file"

const MAX_SHOWN_ISSUES = 5

/**
 * Dialog for adding a collection as a new source. Two ways are offered:
 * uploading a JSON document from disk, or fetching one from a URL. The
 * document is validated by the import service before it is persisted;
 * an ID conflict is surfaced with an explicit caller-confirmed choice
 * (import as copy / replace existing) rather than being resolved
 * silently.
 */
export function AddCollectionDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported: (collection: Collection) => Promise<void>
}) {
  const { imports } = useServices()
  const [url, setUrl] = useState("")
  const [pending, setPending] = useState(false)
  const [errors, setErrors] = useState<ImportIssue[]>()
  const [conflict, setConflict] = useState<{
    content: unknown
    message: string
  }>()

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setUrl("")
      setPending(false)
      setErrors(undefined)
      setConflict(undefined)
    }
    onOpenChange(nextOpen)
  }

  const runImport = async (content: unknown, policy?: ImportConflictPolicy) => {
    setPending(true)
    setErrors(undefined)
    setConflict(undefined)
    try {
      const result = await imports.importCollection(
        content,
        policy === undefined ? undefined : { conflictPolicy: policy }
      )
      if (result.status === "imported") {
        await onImported(result.collection)
        handleOpenChange(false)
      } else if (result.status === "conflict") {
        setConflict({ content, message: result.message })
      } else {
        setErrors(result.issues)
      }
    } catch {
      setErrors([
        {
          code: "PERSISTENCE_FAILURE",
          message: "The import failed unexpectedly. Try again.",
        },
      ])
    } finally {
      setPending(false)
    }
  }

  const handleFiles = async (files: FileList | null) => {
    const file = files?.[0]
    if (file === undefined || pending) {
      return
    }
    setPending(true)
    setErrors(undefined)
    setConflict(undefined)
    try {
      const content = await readJsonFile(file)
      await runImport(content)
    } catch (error) {
      setErrors([
        {
          code: "INVALID_DOCUMENT",
          message:
            error instanceof Error
              ? error.message
              : "The file could not be read.",
        },
      ])
      setPending(false)
    }
  }

  const handleUrlSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const target = url.trim()
    if (target === "" || pending) {
      return
    }
    setPending(true)
    setErrors(undefined)
    setConflict(undefined)
    let content: unknown
    try {
      const response = await fetch(target, {
        headers: { accept: "application/json" },
      })
      if (!response.ok) {
        throw new Error(`The URL responded with status ${response.status}.`)
      }
      content = await response.json()
    } catch (error) {
      setPending(false)
      setErrors([
        {
          code: "INVALID_DOCUMENT",
          message:
            error instanceof TypeError
              ? "The URL could not be fetched. The host may block browser requests (CORS)."
              : error instanceof Error
                ? error.message
                : "The URL could not be fetched.",
        },
      ])
      return
    }
    await runImport(content)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="overscroll-contain sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add Collection</DialogTitle>
          <DialogDescription>
            Import an existing collection document. It is stored locally and
            read-only.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <label
            htmlFor="add-collection-file-input"
            className={cn(
              "relative flex min-h-24 flex-col items-center justify-center gap-1 rounded-3xl border border-dashed border-border bg-input/30 px-4 py-5 text-center text-sm transition-[background-color,box-shadow]",
              "focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30",
              pending
                ? "cursor-not-allowed opacity-50"
                : "cursor-pointer hover:bg-input/50"
            )}
          >
            <Input
              id="add-collection-file-input"
              type="file"
              accept="application/json,.json"
              className="sr-only"
              disabled={pending}
              onChange={(event) => {
                void handleFiles(event.target.files)
                event.target.value = ""
              }}
            />
            <Upload
              aria-hidden="true"
              className="size-4 text-muted-foreground"
            />
            <span className="font-medium">Upload a JSON File…</span>
            <span className="text-xs text-muted-foreground">
              Pick a collection document from disk.
            </span>
          </label>

          <form
            className="grid gap-1.5"
            onSubmit={(event) => void handleUrlSubmit(event)}
          >
            <div className="flex gap-2">
              <Input
                type="url"
                name="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://example.com/wheel.json…"
                autoComplete="off"
                spellCheck={false}
                aria-label="Collection URL"
                aria-invalid={errors !== undefined}
                disabled={pending}
              />
              <Button type="submit" disabled={pending || url.trim() === ""}>
                {pending ? (
                  <LoaderCircle aria-hidden="true" className="animate-spin" />
                ) : (
                  <Link2 aria-hidden="true" />
                )}
                Import
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Fetches the JSON document directly from the URL.
            </p>
          </form>

          {conflict !== undefined ? (
            <div className="rounded-2xl border border-border bg-muted/40 p-3 text-sm">
              <p className="min-w-0 break-words">{conflict.message}</p>
              <div className="mt-2 flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() => void runImport(conflict.content, "copy")}
                >
                  Import as Copy
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={pending}
                  onClick={() => void runImport(conflict.content, "replace")}
                >
                  Replace Existing
                </Button>
              </div>
            </div>
          ) : errors !== undefined ? (
            <IssuesBlock issues={errors} />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function IssuesBlock({ issues }: { issues: ImportIssue[] }): ReactNode {
  const shown = issues.slice(0, MAX_SHOWN_ISSUES)
  return (
    <div
      role="alert"
      className="rounded-2xl border border-destructive/30 bg-destructive/5 p-3"
    >
      <ul className="grid gap-1">
        {shown.map((issue) => (
          <li
            key={`${issue.path ?? ""} ${issue.message}`}
            className="break-words text-xs text-destructive"
          >
            {issue.message}
          </li>
        ))}
      </ul>
      {issues.length > shown.length ? (
        <p className="mt-1 text-xs text-destructive/70">
          and {issues.length - shown.length} more issue
          {issues.length - shown.length === 1 ? "" : "s"}.
        </p>
      ) : null}
    </div>
  )
}
