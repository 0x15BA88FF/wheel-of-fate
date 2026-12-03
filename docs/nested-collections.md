# Nested Collections in the UI

How wheels inside wheels are created, navigated, and removed (Phase 3).
Sources, export and selection history are out of scope here.

## Files

```
src/components/entries-panel.tsx         the two nesting menu items
src/components/collection-view.tsx       wiring, plus the flatten confirmation
src/components/wheel-view.tsx            the "Spin inside" offer
src/components/collection-breadcrumb.tsx how deep you are (Phase 1)
src/application/editor-flow.test.ts      the nesting flows, through real services
```

Everything here surfaces `NestedCollectionService`, which was already
complete and tested; no new domain or application code was needed.

## What became possible

| Operation                       | Where                              |
| ------------------------------- | ---------------------------------- |
| Turn a plain entry into a wheel | Row menu -> Turn into a wheel      |
| Open an entry's wheel           | Click the row, or row menu -> Open |
| Build inside it                 | The same editor, one level down    |
| Leave it                        | Back button, or a breadcrumb link  |
| Remove an inner wheel           | Row menu -> Remove inner wheel     |

Nesting works at any depth: an entry inside an inner wheel can itself
become a wheel, because every operation is addressed by an `EntryRef`
carrying the full entry-path chain rather than by an ID alone.

## One name, not two

The document format gives an entry a name _and_ its nested collection a
name. Showing both would be confusing — they describe the same thing from
the user's point of view — so the UI only ever shows the entry name, and:

- converting an entry to a wheel seeds the inner wheel's name from the
  entry's name, and
- renaming the entry renames the inner wheel with it.

That keeps the two from drifting, which matters because the stale one would
still be visible in exported JSON. It is also the only place
`editNestedCollection` is used.

## What a spin onto a sub-wheel does

Per decision 2 in `AGENTS.md`: the win is **announced, and descending is
offered**. The winner callout grows a "Spin inside" button when the winning
entry holds a wheel; it never descends on its own and never re-spins on its
own.

This is purely a UI decision — `SelectionService` deliberately never
navigates, it only reports a result. The result's entry snapshot carries the
whole subtree, which is what lets the callout know to offer the descent
instead of guessing.

A nesting entry is an ordinary candidate on the wheel: it takes a segment
sized by its own weight, and the inner entries do not compete with it.

## Removing an inner wheel

`removeNestedCollection` deletes the subtree and converts the entry back to
a plain entry, keeping its id, name, weight and enabled flag. Because the
inner entries go with it, this is confirmed first, and the confirmation
states how many entries will be lost — or says plainly that nothing will be,
when the inner wheel is empty.

If navigation is currently _inside_ the wheel being removed, the user lands
on the nearest valid ancestor: `revalidate()` already drops frames whose
nested collection no longer exists. There is a test for exactly that.

## Testing

Nine flows in `editor-flow.test.ts`, each driving the services in the order
the editor does:

- convert a plain entry, then build and navigate inside it
- nest three levels deep and check the breadcrumb chain
- refuse a second wheel on the same entry
- remove an inner wheel and confirm the entry keeps its name, weight and
  enabled flag
- removing the wheel you are inside lands you on the nearest ancestor
- renaming an entry renames its inner wheel
- a spin selects a nesting entry and does **not** descend, and the result
  carries the subtree that lets the UI offer the descent
- entries sharing an id in different wheels stay distinct
- a converted wheel still parses as a valid nested document

## Not done yet

- Export, registered sources with manual refresh, and selection history are
  Phase 4. A URL import still fetches once and discards the URL.
- No undo. Removing an inner wheel is confirmed but not reversible.
- An inner wheel cannot be moved to a different parent, and entries cannot
  be dragged between wheels.
