import { createContext, type ReactNode, useContext, useRef } from "react"
import { CollectionImportService } from "@/application/collection/collection-import-service"
import { CollectionService } from "@/application/collection/collection-service"
import { EntryService } from "@/application/collection/entry-service"
import { NavigationService } from "@/application/navigation/navigation-service"
import { SelectionHistoryService } from "@/application/selection/selection-history-service"
import { SelectionService } from "@/application/selection/selection-service"
import { WheelDatabase } from "@/infrastructure/db/database"
import { DexieCollectionRepository } from "@/infrastructure/db/dexie-collection-repository"
import { DexieSelectionHistoryRepository } from "@/infrastructure/db/dexie-selection-history-repository"

/**
 * The set of application services the UI works against. Built once on
 * first render over browser-backed infrastructure (Dexie/IndexedDB), so
 * components stay persistence-agnostic and testable.
 */
export interface AppServices {
  collections: CollectionService
  imports: CollectionImportService
  entries: EntryService
  navigation: NavigationService
  selection: SelectionService
}

const ServicesContext = createContext<AppServices | undefined>(undefined)

function createAppServices(): AppServices {
  const database = new WheelDatabase()
  const collectionRepository = new DexieCollectionRepository(database)
  const historyRepository = new DexieSelectionHistoryRepository(database)
  const history = new SelectionHistoryService(historyRepository, {
    collections: collectionRepository,
  })
  return {
    collections: new CollectionService(collectionRepository),
    imports: new CollectionImportService(collectionRepository),
    entries: new EntryService(collectionRepository),
    navigation: new NavigationService(collectionRepository),
    selection: new SelectionService({ history }),
  }
}

export function ServicesProvider({ children }: { children: ReactNode }) {
  const servicesRef = useRef<AppServices | undefined>(undefined)
  if (servicesRef.current === undefined) {
    servicesRef.current = createAppServices()
  }
  return (
    <ServicesContext value={servicesRef.current}>{children}</ServicesContext>
  )
}

export function useServices(): AppServices {
  const services = useContext(ServicesContext)
  if (services === undefined) {
    throw new Error("useServices must be used inside a ServicesProvider.")
  }
  return services
}
