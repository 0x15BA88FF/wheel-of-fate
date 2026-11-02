import { AppSidebar } from "@/components/app-sidebar"

export function App() {
  return (
    <div className="flex h-svh overflow-hidden">
      <main className="min-w-0 flex-1" aria-label="Working area" />
      <AppSidebar />
    </div>
  )
}

export default App
