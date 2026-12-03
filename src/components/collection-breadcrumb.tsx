import { ArrowLeft, ChevronRight } from "lucide-react"
import { Fragment } from "react"
import type { NavigationState } from "@/application/navigation/types"
import { Hint } from "@/components/hint"
import { useServices } from "@/components/services"
import { Button } from "@/components/ui/button"
import { useAction } from "@/hooks/use-action"

/**
 * Navigation chrome for the open collection: a back button plus one
 * breadcrumb link per level. Lives in the shell's top bar rather than in
 * the collection view, so the working area below holds only the wheel and
 * its editor.
 */
export function CollectionBreadcrumb({ state }: { state: NavigationState }) {
  const { navigation } = useServices()
  const { run } = useAction()

  const goToDepth = (depth: number) =>
    void run(() => navigation.goToDepth(depth), { readOnly: true })

  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <Hint label="Back" side="bottom">
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Go Back"
          disabled={!state.canGoBack}
          onClick={() =>
            void run(() => navigation.goBack(), { readOnly: true })
          }
          className="shrink-0 text-muted-foreground"
        >
          <ArrowLeft />
        </Button>
      </Hint>
      <nav
        aria-label="Breadcrumb"
        className="flex min-w-0 items-center gap-1 overflow-x-auto"
      >
        <Button
          variant="ghost"
          size="sm"
          onClick={() => goToDepth(0)}
          aria-current={state.depth === 0 || undefined}
          className="shrink-0 max-w-40 px-2 font-normal sm:max-w-48"
        >
          <span className="truncate">{state.rootCollection.name}</span>
        </Button>
        {state.path.map((step, index) => (
          <Fragment key={step.entry.id}>
            <ChevronRight
              aria-hidden="true"
              className="size-3 shrink-0 text-muted-foreground/60"
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => goToDepth(index + 1)}
              aria-current={index === state.depth - 1 || undefined}
              className="shrink-0 max-w-40 px-2 font-normal sm:max-w-48"
            >
              <span className="truncate">{step.entry.name}</span>
            </Button>
          </Fragment>
        ))}
      </nav>
    </div>
  )
}
