import { createContext, type ReactNode, useContext, useRef } from "react"
import { CollectionExportService } from "@/application/collection/collection-export-service"
import { CollectionImportService } from "@/application/collection/collection-import-service"
import { CollectionService } from "@/application/collection/collection-service"
import { EntryService } from "@/application/collection/entry-service"
import { NestedCollectionService } from "@/application/collection/nested-collection-service"
import { NavigationService } from "@/application/navigation/navigation-service"
import { SelectionHistoryService } from "@/application/selection/selection-history-service"
import { SelectionService } from "@/application/selection/selection-service"
import { SourceService } from "@/application/source/source-service"
import { WheelDatabase } from "@/infrastructure/db/database"
import { DexieCollectionRepository } from "@/infrastructure/db/dexie-collection-repository"
import { DexieCollectionSourceRepository } from "@/infrastructure/db/dexie-collection-source-repository"
import { DexieSelectionHistoryRepository } from "@/infrastructure/db/dexie-selection-history-repository"
import { fetchJsonDocument } from "@/infrastructure/files/fetch-json"
import { createPreferenceStore, type PreferenceStore } from "@/lib/preferences"
import { createRevision, type Revision } from "@/lib/revision"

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
  history: SelectionHistoryService
  exports: CollectionExportService
  nested: NestedCollectionService
  sources: SourceService
  preferences: PreferenceStore
  /** Shared "stored data changed" signal; see `useAction`. */
  revision: Revision
}

const ServicesContext = createContext<AppServices | undefined>(undefined)

function createAppServices(): AppServices {
  const database = new WheelDatabase()
  const collectionRepository = new DexieCollectionRepository(database)
  const historyRepository = new DexieSelectionHistoryRepository(database)
  const sourceRepository = new DexieCollectionSourceRepository(database)
  const history = new SelectionHistoryService(historyRepository, {
    collections: collectionRepository,
  })
  const imports = new CollectionImportService(collectionRepository)
  return {
    collections: new CollectionService(collectionRepository),
    imports,
    entries: new EntryService(collectionRepository),
    navigation: new NavigationService(collectionRepository),
    selection: new SelectionService({ history }),
    history,
    exports: new CollectionExportService(collectionRepository),
    nested: new NestedCollectionService(collectionRepository),
    sources: new SourceService(sourceRepository, imports, {
      fetchJson: (url) => fetchJsonDocument(url),
    }),
    preferences: createPreferenceStore(),
    revision: createRevision(),
  }
}

export function ServicesProvider({
  children,
  services,
}: {
  children: ReactNode
  /**
   * Overrides the browser-backed services. Only for tests: it lets a
   * component be rendered without opening a real IndexedDB database.
   */
  services?: AppServices
}) {
  const servicesRef = useRef<AppServices | undefined>(undefined)
  if (services !== undefined) {
    servicesRef.current = services
  } else if (servicesRef.current === undefined) {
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
