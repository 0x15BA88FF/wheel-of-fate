import { z } from "zod"
import type { Collection, Entry } from "./types"

const nonEmptyString = z.string().min(1)

const positiveFiniteNumber = z.number().positive()

export const collectionSchema: z.ZodType<Collection> = z.lazy(() =>
  z.looseObject({
    version: nonEmptyString,
    id: nonEmptyString,
    name: nonEmptyString,
    description: z.string().optional(),
    entries: z.array(z.lazy(() => entrySchema)),
  })
)

export const entrySchema: z.ZodType<Entry> = z.lazy(() =>
  z.looseObject({
    id: nonEmptyString,
    name: nonEmptyString,
    description: z.string().optional(),
    enabled: z.boolean().optional(),
    weight: positiveFiniteNumber.optional(),
    collection: z.lazy(() => collectionSchema).optional(),
  })
)
