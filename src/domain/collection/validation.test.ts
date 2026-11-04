import { describe, expect, it } from "vitest"

import type { Collection, Entry } from "./types"
import {
  applicationEntryDefaults,
  parseCollectionDocument,
  toCollectionWithDefaults,
  withEntryDefaults,
} from "./validation"

const VERSION = "1.0"

function makeCollection(overrides: Partial<Collection> = {}): Collection {
  return {
    version: VERSION,
    id: "root",
    name: "Root",
    entries: [],
    ...overrides,
  }
}

function entry(
  overrides: Record<string, unknown> = {}
): Entry & Record<string, unknown> {
  return {
    id: "entry-1",
    name: "Entry 1",
    ...overrides,
  } as Entry & Record<string, unknown>
}

describe("applicationEntryDefaults", () => {
  it("defaults enabled to true", () => {
    expect(applicationEntryDefaults.enabled).toBe(true)
  })

  it("defaults weight to 1", () => {
    expect(applicationEntryDefaults.weight).toBe(1)
  })
})

describe("parseCollectionDocument: valid documents", () => {
  it("accepts an empty collection", () => {
    const result = parseCollectionDocument(makeCollection())

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.warnings).toEqual([])
      expect(result.data.entries).toEqual([])
      expect(result.data.id).toBe("root")
    }
  })

  it("accepts a collection with terminal entries only", () => {
    const result = parseCollectionDocument(
      makeCollection({
        entries: [
          { id: "a", name: "A" },
          { id: "b", name: "B" },
        ],
      })
    )

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.entries).toHaveLength(2)
      expect(result.data.entries[0]?.collection).toBeUndefined()
      expect(result.data.entries[1]?.collection).toBeUndefined()
    }
  })

  it("accepts optional properties being omitted", () => {
    const result = parseCollectionDocument(makeCollection())

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.version).toBe("1.0")
      expect(result.data.description).toBeUndefined()
    }
  })

  it("accepts a collection with an embedded nested collection", () => {
    const document = makeCollection({
      entries: [
        {
          id: "philosophy",
          name: "Philosophy",
          collection: makeCollection({
            id: "philosophy",
            name: "Philosophy",
            entries: [{ id: "knowledge", name: "What is knowledge?" }],
          }),
        },
      ],
    })

    const result = parseCollectionDocument(document)

    expect(result.success).toBe(true)
    if (result.success) {
      const embedded = result.data.entries[0]?.collection
      expect(embedded?.id).toBe("philosophy")
      expect(embedded?.entries[0]?.id).toBe("knowledge")
    }
  })

  it("accepts collections nested several levels deep", () => {
    const deepest = makeCollection({
      id: "level-3",
      name: "Level 3",
      entries: [{ id: "leaf", name: "Leaf" }],
    })
    const middle = makeCollection({
      id: "level-2",
      name: "Level 2",
      entries: [{ id: "mid", name: "Mid", collection: deepest }],
    })
    const root = makeCollection({
      entries: [{ id: "top", name: "Top", collection: middle }],
    })

    const result = parseCollectionDocument(root)

    expect(result.success).toBe(true)
    if (result.success) {
      const level2 = result.data.entries[0]?.collection
      const level3 = level2?.entries[0]?.collection
      expect(level2?.id).toBe("level-2")
      expect(level3?.id).toBe("level-3")
      expect(level3?.entries[0]?.id).toBe("leaf")
    }
  })

  it("accepts the example document from the spec", () => {
    const result = parseCollectionDocument({
      version: "1.0",
      id: "research",
      name: "Research",
      description: "Topics I want to investigate.",
      entries: [
        {
          id: "philosophy",
          name: "Philosophy",
          collection: {
            version: "1.0",
            id: "philosophy",
            name: "Philosophy",
            entries: [
              {
                id: "epistemology",
                name: "Epistemology",
                collection: {
                  version: "1.0",
                  id: "epistemology",
                  name: "Epistemology",
                  entries: [
                    { id: "knowledge", name: "What is knowledge?" },
                    { id: "truth", name: "Objective vs subjective truth" },
                  ],
                },
              },
              { id: "metaphysics", name: "Metaphysics" },
            ],
          },
        },
        { id: "mathematics", name: "Mathematics" },
      ],
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.warnings).toEqual([])
      expect(result.data.entries).toHaveLength(2)
    }
  })

  it("accepts empty descriptions", () => {
    const result = parseCollectionDocument(
      makeCollection({
        description: "",
        entries: [{ id: "a", name: "A", description: "" }],
      })
    )

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.description).toBe("")
      expect(result.data.entries[0]?.description).toBe("")
    }
  })

  it("does not mutate the input document", () => {
    const input = makeCollection({
      entries: [{ id: "a", name: "A", weight: 2 }],
    })
    const snapshot = structuredClone(input)

    const result = parseCollectionDocument(input)

    expect(result.success).toBe(true)
    expect(input).toEqual(snapshot)
  })
})

describe("parseCollectionDocument: missing required properties", () => {
  it.each([
    ["version", { id: "root", name: "Root", entries: [] }],
    ["id", { version: VERSION, name: "Root", entries: [] }],
    ["name", { version: VERSION, id: "root", entries: [] }],
    ["entries", { version: VERSION, id: "root", name: "Root" }],
  ])("rejects a collection missing %s", (_property, document) => {
    const result = parseCollectionDocument(document)

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(
        result.issues.some((issue) => issue.code === "INVALID_DOCUMENT")
      ).toBe(true)
    }
  })

  it("rejects an entry missing id", () => {
    const result = parseCollectionDocument(
      makeCollection({ entries: [{ name: "A" } as never] })
    )

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.issues[0]?.path).toBe("entries[0].id")
    }
  })

  it("rejects an entry missing name", () => {
    const result = parseCollectionDocument(
      makeCollection({ entries: [{ id: "a" } as never] })
    )

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.issues[0]?.path).toBe("entries[0].name")
    }
  })

  it("rejects a nested collection missing required properties", () => {
    const result = parseCollectionDocument(
      makeCollection({
        entries: [
          {
            id: "philosophy",
            name: "Philosophy",
            collection: {
              version: VERSION,
              id: "philosophy",
              entries: [],
            } as unknown as Collection["entries"][number]["collection"],
          },
        ],
      })
    )

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.issues[0]?.path).toBe("entries[0].collection.name")
    }
  })
})

describe("parseCollectionDocument: empty identifiers", () => {
  it("rejects an empty collection id", () => {
    const result = parseCollectionDocument(makeCollection({ id: "" }))

    expect(result.success).toBe(false)
  })

  it("rejects an empty collection name", () => {
    const result = parseCollectionDocument(makeCollection({ name: "" }))

    expect(result.success).toBe(false)
  })

  it("rejects an empty entry id", () => {
    const result = parseCollectionDocument(
      makeCollection({ entries: [entry({ id: "" })] })
    )

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.issues[0]?.path).toBe("entries[0].id")
    }
  })

  it("rejects an empty entry name", () => {
    const result = parseCollectionDocument(
      makeCollection({ entries: [entry({ name: "" })] })
    )

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.issues[0]?.path).toBe("entries[0].name")
    }
  })
})

describe("parseCollectionDocument: invalid property types", () => {
  it("rejects a non-string version", () => {
    const result = parseCollectionDocument(
      makeCollection({ version: 1 as never })
    )

    expect(result.success).toBe(false)
  })

  it("rejects entries that are not an array", () => {
    const result = parseCollectionDocument(
      makeCollection({ entries: "nope" as never })
    )

    expect(result.success).toBe(false)
  })

  it("rejects a non-string description", () => {
    const result = parseCollectionDocument(
      makeCollection({ description: 42 as never })
    )

    expect(result.success).toBe(false)
  })

  it("rejects a non-boolean enabled on an entry", () => {
    const result = parseCollectionDocument(
      makeCollection({ entries: [entry({ enabled: "yes" })] })
    )

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.issues[0]?.path).toBe("entries[0].enabled")
    }
  })

  it("rejects a non-number weight on an entry", () => {
    const result = parseCollectionDocument(
      makeCollection({ entries: [entry({ weight: "3" })] })
    )

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.issues[0]?.path).toBe("entries[0].weight")
    }
  })
})

describe("parseCollectionDocument: invalid weights", () => {
  it.each([
    ["zero", 0],
    ["negative", -1],
    ["negative infinity", Number.NEGATIVE_INFINITY],
    ["positive infinity", Number.POSITIVE_INFINITY],
    ["NaN", Number.NaN],
  ])("rejects %s as a weight", (_label, weight) => {
    const result = parseCollectionDocument(
      makeCollection({ entries: [entry({ weight })] })
    )

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.issues[0]?.path).toBe("entries[0].weight")
    }
  })

  it("accepts positive fractional weights", () => {
    const result = parseCollectionDocument(
      makeCollection({ entries: [entry({ weight: 0.5 })] })
    )

    expect(result.success).toBe(true)
  })
})

describe("parseCollectionDocument: duplicate entry IDs", () => {
  it("rejects duplicate entry IDs within the same collection", () => {
    const result = parseCollectionDocument(
      makeCollection({
        entries: [
          { id: "a", name: "A one" },
          { id: "a", name: "A two" },
        ],
      })
    )

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.issues).toHaveLength(1)
      expect(result.issues[0]?.code).toBe("DUPLICATE_ENTRY_ID")
      expect(result.issues[0]?.path).toBe("entries[1].id")
    }
  })

  it("only checks IDs within their immediate collection", () => {
    const result = parseCollectionDocument(
      makeCollection({
        entries: [
          {
            id: "shared",
            name: "Parent entry",
            collection: makeCollection({
              id: "child",
              name: "Child",
              entries: [{ id: "shared", name: "Nested entry" }],
            }),
          },
        ],
      })
    )

    expect(result.success).toBe(true)
  })
})

describe("parseCollectionDocument: unknown properties", () => {
  it("preserves unknown properties in the parsed document", () => {
    const result = parseCollectionDocument({
      version: VERSION,
      id: "root",
      name: "Root",
      entries: [],
      custom: { nested: true },
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(
        (result.data as unknown as Record<string, unknown>).custom
      ).toEqual({
        nested: true,
      })
    }
  })

  it("preserves unknown properties on nested entries", () => {
    const result = parseCollectionDocument(
      makeCollection({
        entries: [entry({ tags: ["a", "b"] })],
      })
    )

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.entries[0]).toMatchObject({ tags: ["a", "b"] })
    }
  })

  it("reports unknown properties as warnings with paths", () => {
    const result = parseCollectionDocument({
      version: VERSION,
      id: "root",
      name: "Root",
      entries: [
        entry({
          extra: 1,
          collection: makeCollection({ mystery: "x" } as never),
        }),
      ],
    })

    expect(result.success).toBe(true)
    if (result.success) {
      const paths = result.warnings.map(
        (warning) => `${warning.path}.${warning.key}`
      )
      expect(paths).toContain("entries[0].extra")
      expect(paths).toContain("entries[0].collection.mystery")
      expect(result.warnings.every((w) => w.code === "UNKNOWN_PROPERTY")).toBe(
        true
      )
    }
  })

  it("preserves unknown properties through JSON round-tripping", () => {
    const result = parseCollectionDocument(
      makeCollection({ entries: [entry({ extra: true })] })
    )

    expect(result.success).toBe(true)
    if (result.success) {
      const roundTripped = JSON.parse(JSON.stringify(result.data)) as {
        entries: Array<{ extra?: boolean }>
      }
      expect(roundTripped.entries[0]?.extra).toBe(true)
    }
  })
})

describe("withEntryDefaults", () => {
  it("fills in enabled and weight when omitted", () => {
    const defaulted = withEntryDefaults({ id: "a", name: "A" })

    expect(defaulted.enabled).toBe(true)
    expect(defaulted.weight).toBe(1)
    expect(applicationEntryDefaults.enabled).toBe(true)
    expect(applicationEntryDefaults.weight).toBe(1)
  })

  it("keeps source-defined values", () => {
    const defaulted = withEntryDefaults({
      id: "a",
      name: "A",
      enabled: false,
      weight: 3,
    })

    expect(defaulted.enabled).toBe(false)
    expect(defaulted.weight).toBe(3)
  })

  it("defaults entries inside embedded collections recursively", () => {
    const defaulted = withEntryDefaults({
      id: "a",
      name: "A",
      enabled: false,
      collection: makeCollection({
        entries: [{ id: "b", name: "B" }],
      }),
    })

    expect(defaulted.collection?.entries[0]?.enabled).toBe(true)
    expect(defaulted.collection?.entries[0]?.weight).toBe(1)
  })

  it("does not mutate the original entry", () => {
    const original: Collection["entries"][number] = {
      id: "a",
      name: "A",
      collection: makeCollection({
        entries: [{ id: "b", name: "B" }],
      }),
    }
    const snapshot = structuredClone(original)

    withEntryDefaults(original)

    expect(original).toEqual(snapshot)
  })

  it("preserves unknown properties while defaulting", () => {
    const defaulted = withEntryDefaults(
      entry({ foo: "bar" })
    ) as unknown as Record<string, unknown>

    expect(defaulted.foo).toBe("bar")
    expect(defaulted.enabled).toBe(true)
    expect(defaulted.weight).toBe(1)
  })
})

describe("toCollectionWithDefaults", () => {
  it("defaults every entry at every depth without mutating the document", () => {
    const input = makeCollection({
      entries: [
        {
          id: "a",
          name: "A",
          enabled: false,
          collection: makeCollection({
            id: "child",
            name: "Child",
            entries: [{ id: "b", name: "B", weight: 4 }],
          }),
        },
        { id: "c", name: "C" },
      ],
    })
    const snapshot = structuredClone(input)

    const result = toCollectionWithDefaults(input)

    expect(input).toEqual(snapshot)
    expect(result.entries[0]?.enabled).toBe(false)
    expect(result.entries[0]?.weight).toBe(1)
    expect(result.entries[0]?.collection?.entries[0]?.weight).toBe(4)
    expect(result.entries[0]?.collection?.entries[0]?.enabled).toBe(true)
    expect(result.entries[1]?.enabled).toBe(true)
    expect(result.entries[1]?.weight).toBe(1)
  })
})
