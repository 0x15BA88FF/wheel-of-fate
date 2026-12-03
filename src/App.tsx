import { AppSidebar } from "@/components/app-sidebar"
import { ServicesProvider } from "@/components/services"
import { WorkingArea } from "@/components/working-area"

export function App() {
  return (
    <ServicesProvider>
      <a
        href="#working-area"
        className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-3 focus-visible:left-3 focus-visible:z-50 focus-visible:rounded-3xl focus-visible:bg-background focus-visible:px-3 focus-visible:py-1.5 focus-visible:text-sm focus-visible:shadow-md"
      >
        Skip to working area
      </a>
      <div className="flex h-svh overflow-hidden">
        <main
          id="working-area"
          className="min-w-0 flex-1"
          aria-label="Working area"
        >
          <WorkingArea />
        </main>
        <AppSidebar />
      </div>
    </ServicesProvider>
  )
}

export default App
