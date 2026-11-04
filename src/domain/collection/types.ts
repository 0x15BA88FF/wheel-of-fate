export interface Collection {
  version: string
  id: string
  name: string
  description?: string
  entries: Entry[]
}

export interface Entry {
  id: string
  name: string
  description?: string
  enabled?: boolean
  weight?: number
  collection?: Collection
}
