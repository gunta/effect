// @vitest-environment happy-dom
import { assert, describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema, View } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import { collectGarbage } from "../utils/gc.ts"

// `h.list` builds again only the rows whose item or selection changed, and
// tells the runtime how the list changed, so a render patches and moves those
// rows only. These tests use plain rows; `Template.test.ts` uses templates.

const tick = Effect.promise(() => new Promise<void>((resolve) => setTimeout(resolve, 10)))

const container = Effect.acquireRelease(
  Effect.sync(() => document.body.appendChild(document.createElement("div"))),
  (element) => Effect.sync(() => element.remove())
)

const Item = Schema.Struct({ id: Schema.Number, label: Schema.String })
type Item = typeof Item.Type

const itemsOf = (from: number, count: number): Array<Item> =>
  Array.from({ length: count }, (_, index) => ({
    id: from + index,
    label: "item " + (from + index)
  }))

const idOf = (item: Item) => item.id

const Message = UiSchema.TaggedEnum({
  Set: { items: Schema.Array(Item) },
  Select: { id: Schema.Number },
  Picked: { id: Schema.Number }
})
type Message = typeof Message.Type

const Model = Schema.Struct({
  items: Schema.Array(Item),
  selected: Schema.Number,
  picked: Schema.Array(Schema.Number)
})
type Model = typeof Model.Type

const row = (h: Html.H<Message>, item: Item, selected: boolean) =>
  h.li.key(String(item.id)).class(selected && "selected").children(
    h.span.class("label").children(item.label),
    h.button.on("click", Message.Picked({ id: item.id })).children("pick")
  )

const List = Html.component({ name: "List", model: Model, message: Message })
  .make({
    init: () => ({ items: [], selected: 0, picked: [] }),
    update: ({ model }, message) => {
      switch (message._tag) {
        case "Set":
          return { ...model, items: message.items }
        case "Select":
          return { ...model, selected: message.id }
        case "Picked":
          return { ...model, picked: [...model.picked, message.id] }
      }
    },
    view: (h, model) =>
      h.ul.children(
        h.list(model.items, { key: idOf, selected: model.selected }, row)
      )
  })

const expected = (model: Model): string =>
  model.items.map((item) =>
    `<li${item.id === model.selected ? ` class="selected"` : ""}>` +
    `<span class="label">${item.label}</span><button>pick</button></li>`
  ).join("")

const mount = Effect.gen(function*() {
  const app = yield* container
  const root = yield* BrowserHost.mountEffect(List, {}, app)
  const rows = () => [...app.querySelectorAll("li")]
  const send = (message: Message) => Effect.andThen(Effect.sync(() => root.send(message)), tick)
  const check = () =>
    assert.strictEqual(
      app.querySelector("ul")!.innerHTML,
      expected(root.model()!)
    )
  return { app, root, rows, send, check }
})

describe("h.list in the browser", { concurrent: false }, () => {
  it.effect("patches the rows whose item changed and keeps every row's node", () =>
    Effect.gen(function*() {
      const { root, rows, send, check } = yield* mount
      yield* send(Message.Set({ items: itemsOf(1, 6) }))
      check()
      const before = rows()
      const items = root.model()!.items.map((item) =>
        item.id === 2 || item.id === 5 ? { ...item, label: "changed" } : item
      )
      yield* send(Message.Set({ items }))
      check()
      assert.deepStrictEqual(rows(), before)
    }).pipe(Effect.scoped))

  it.effect("inserts and removes rows in one place and leaves the others' nodes alone", () =>
    Effect.gen(function*() {
      const { root, rows, send, check } = yield* mount
      yield* send(Message.Set({ items: itemsOf(1, 5) }))
      const before = rows()
      const items = root.model()!.items
      yield* send(
        Message.Set({
          items: [...items.slice(0, 2), ...itemsOf(10, 3), ...items.slice(2)]
        })
      )
      check()
      const inserted = rows()
      assert.deepStrictEqual(
        [...inserted.slice(0, 2), ...inserted.slice(5)],
        before
      )
      yield* send(Message.Set({ items }))
      check()
      assert.deepStrictEqual(rows(), before)
      yield* send(Message.Set({ items: items.filter((item) => item.id !== 1) }))
      check()
      assert.deepStrictEqual(rows(), before.slice(1))
    }).pipe(Effect.scoped))

  it.effect("moves the nodes of two rows that traded places, distant or neighbours", () =>
    Effect.gen(function*() {
      const { root, rows, send, check } = yield* mount
      yield* send(Message.Set({ items: itemsOf(1, 8) }))
      for (const [from, to] of [[1, 6], [3, 4]] as const) {
        const before = rows()
        const items = [...root.model()!.items]
        const first = items[from]!
        items[from] = items[to]!
        items[to] = first
        yield* send(Message.Set({ items }))
        check()
        const after = rows()
        assert.strictEqual(after[from], before[to])
        assert.strictEqual(after[to], before[from])
        for (let index = 0; index < 8; index++) {
          if (index !== from && index !== to) {
            assert.strictEqual(after[index], before[index])
          }
        }
      }
    }).pipe(Effect.scoped))

  it.effect("moves the selection and keeps clicks on rows built from it", () =>
    Effect.gen(function*() {
      const { app, root, rows, send, check } = yield* mount
      yield* send(Message.Set({ items: itemsOf(1, 4) }))
      const before = rows()
      yield* send(Message.Select({ id: 2 }))
      check()
      yield* send(Message.Select({ id: 4 }))
      check()
      assert.deepStrictEqual(rows(), before)
      app.querySelectorAll<HTMLElement>("button")[3]!.click()
      yield* tick
      app.querySelectorAll<HTMLElement>("button")[0]!.click()
      yield* tick
      assert.deepStrictEqual(root.model()!.picked, [4, 1])
    }).pipe(Effect.scoped))

  it.effect("sets a controlled value in a row given again unchanged again", () =>
    Effect.gen(function*() {
      const field = (h: Html.H<"Touched">, value: string) => h.li.key(value).children(h.input.value(value))
      const Fields = Html.component({
        name: "Fields",
        model: Schema.Array(Schema.String),
        message: Schema.Literal("Touched")
      }).make({
        init: () => ["a", "b", "c"],
        update: ({ model }) => [...model],
        view: (h, model) => h.ul.children(h.list(model, { key: (value) => value }, field))
      })
      const app = yield* container
      const root = yield* BrowserHost.mountEffect(Fields, {}, app)
      yield* tick
      const input = app.querySelectorAll("input")[1]!
      input.value = "typed"
      root.send("Touched")
      yield* tick
      assert.strictEqual(input.value, "b")
    }).pipe(Effect.scoped))

  it.effect("keeps uncontrolled inputs by position when unkeyed rows move or disappear", () =>
    Effect.gen(function*() {
      const row = (h: Html.H<Message>, item: Item) => h.li(h.input, item.label)
      const App = Html.component({
        name: "Inputs",
        model: Schema.Array(Item),
        message: Message
      }).make({
        init: () => itemsOf(1, 3),
        update: ($, msg) => msg._tag === "Set" ? msg.items : $.model,
        view: (h, items) => h.ul(h.list(items, { key: idOf }, row))
      })
      const box = yield* container
      const root = yield* BrowserHost.mountEffect(App, {}, box)
      const [a, b, c] = root.model()!
      const inputs = box.querySelectorAll("input")
      inputs[1]!.value = "typed in the middle"
      for (const items of [[c!, b!, a!], [c!, a!], [b!, c!, a!]]) {
        root.send(Message.Set({ items }))
        yield* tick
        assert.strictEqual(box.querySelector("input"), inputs[0])
        assert.strictEqual(box.querySelectorAll("input")[1], inputs[1])
        assert.strictEqual(inputs[1]!.value, "typed in the middle")
      }
    }).pipe(Effect.scoped))

  it.effect("builds new rows for items of new keys, and patches unkeyed rows in place", () =>
    Effect.gen(function*() {
      const { app, root, rows, send, check } = yield* mount
      yield* send(Message.Set({ items: itemsOf(1, 5) }))
      check()
      const first = rows()
      // No key is one of the last render's: every row is a new node.
      yield* send(Message.Set({ items: itemsOf(100, 5) }))
      check()
      const second = rows()
      for (let i = 0; i < 5; i++) assert.notStrictEqual(second[i], first[i])
      app.querySelectorAll<HTMLElement>("button")[2]!.click()
      yield* tick
      assert.deepStrictEqual(root.model()!.picked, [102])

      // Rows without a key pair with the ones before, whatever `key` says.
      const unkeyedRow = (h: Html.H<Message>, item: Item) => h.li.children(h.span.children(item.label))
      const Unkeyed = Html.component({
        name: "Unkeyed",
        model: Schema.Array(Item),
        message: Message
      }).make({
        init: () => itemsOf(1, 3),
        update: ($, msg) => msg._tag === "Set" ? msg.items : $.model,
        view: (h, items) => h.ul.children(h.list(items, { key: idOf }, unkeyedRow))
      })
      const box = yield* container
      const uRoot = yield* BrowserHost.mountEffect(Unkeyed, {}, box)
      const beforeUnkeyed = [...box.querySelectorAll("li")]
      uRoot.send(Message.Set({ items: itemsOf(50, 3) }))
      yield* tick
      const afterUnkeyed = [...box.querySelectorAll("li")]
      assert.strictEqual(afterUnkeyed.length, 3)
      for (let i = 0; i < 3; i++) {
        assert.strictEqual(afterUnkeyed[i], beforeUnkeyed[i])
      }
      assert.strictEqual(
        box.querySelector("ul")!.innerHTML,
        "<li><span>item 50</span></li><li><span>item 51</span></li><li><span>item 52</span></li>"
      )
    }).pipe(Effect.scoped))
})

const listRow = (
  h: View.Helper<never, {}>,
  item: Item,
  isSelected: boolean
) => h.el("li").key(String(item.id)).attr("data-selected", String(isSelected))

describe("h.list", () => {
  const render = (
    store: View.LazyStore,
    items: ReadonlyArray<Item>,
    selected: number
  ) => {
    const h = View.makeHelper<never, {}>({}, undefined, undefined, "/L", store)
    const lazies = store.lazy as View.Lazies | undefined
    lazies?.begin()
    const nodes = h.list(items, { key: idOf, selected }, listRow)
    ;(store.lazy as View.Lazies).end()
    ;(store.lazy as View.Lazies).endLists()
    return nodes
  }

  it("builds again only the rows whose item or selection changed", () => {
    // `render` is declared once: it tells the lists of a view apart.
    const store: View.LazyStore = { lazy: undefined }
    const items = itemsOf(1, 5)
    const first = render(store, items, 2)
    assert.strictEqual(render(store, items, 2), first)
    const moved = render(store, items, 4)
    assert.notStrictEqual(moved, first)
    for (const index of [0, 2, 4]) {
      assert.strictEqual(moved[index], first[index])
    }
    assert.notStrictEqual(moved[1], first[1])
    assert.notStrictEqual(moved[3], first[3])
    const changed = items.map((item) => item.id === 3 ? { ...item } : item)
    const next = render(store, changed, 4)
    assert.notStrictEqual(next[2], moved[2])
    for (const index of [0, 1, 3, 4]) {
      assert.strictEqual(next[index], moved[index])
    }
    const removed = render(store, changed.filter((item) => item.id !== 2), 4)
    assert.deepStrictEqual(
      removed.map((node) => (node as View.Element<never>).elementKey),
      ["1", "3", "4", "5"]
    )
    assert.strictEqual(removed[0], next[0])
    assert.strictEqual(removed[1], next[2])
  })

  it("builds an edited row once when other rows move in the same render", () => {
    const store: View.LazyStore = { lazy: undefined }
    const h = View.makeHelper<never, {}>({}, undefined, undefined, "/L", store)
    const calls: Array<number> = []
    const row = (helper: typeof h, item: Item, selected: boolean) => {
      calls.push(item.id)
      return listRow(helper, item, selected)
    }
    const items = itemsOf(1, 3)
    const options = { key: idOf, selected: 1 }
    const first = h.list(items, options, row)
    ;(store.lazy as View.Lazies).begin()
    calls.length = 0
    const next = h.list(
      [{ ...items[0]!, label: "edited" }, items[2]!, items[1]!],
      options,
      row
    )
    assert.deepStrictEqual(calls, [1])
    assert.notStrictEqual(next[0], first[0])
    assert.strictEqual(next[1], first[2])
    assert.strictEqual(next[2], first[1])
  })

  it("moves the selection off every row whose key is the selected one", () => {
    const store: View.LazyStore = { lazy: undefined }
    // Two items share a label, which is the key here.
    const items = [
      { id: 1, label: "same" },
      { id: 2, label: "same" },
      { id: 3, label: "other" }
    ]
    const byLabel = (
      store: View.LazyStore,
      selected: string | undefined
    ) => {
      const h = View.makeHelper<never, {}>(
        {},
        undefined,
        undefined,
        "/L",
        store
      )
      ;(store.lazy as View.Lazies | undefined)?.begin()
      const nodes = h.list(
        items,
        { key: (item: Item) => item.label, selected },
        listRow
      )
      ;(store.lazy as View.Lazies).end()
      ;(store.lazy as View.Lazies).endLists()
      return nodes.map((node) => (node as View.Element<never>).attrs["data-selected"])
    }
    assert.deepStrictEqual(byLabel(store, "same"), ["true", "true", "false"])
    assert.deepStrictEqual(byLabel(store, undefined), [
      "false",
      "false",
      "false"
    ])
    assert.deepStrictEqual(byLabel(store, "same"), ["true", "true", "false"])
  })

  // collectGarbage uses Node's V8 flags, unavailable on Bun and Deno.
  it.effect.skipIf(
    process.versions.bun !== undefined || process.versions.deno !== undefined
  )(
    "keeps no earlier render's nodes alive through what it tells the runtime",
    () =>
      Effect.gen(function*() {
        const store: View.LazyStore = { lazy: undefined }
        let items = itemsOf(1, 5)
        const first = new WeakRef(render(store, items, 0))
        // Each render changes a row, so each tells the runtime how; none is taken.
        for (let round = 0; round < 3; round++) {
          items = items.map((item, index) => index === round ? { ...item } : item)
          render(store, items, 0)
        }
        yield* collectGarbage
        assert.isUndefined(first.deref())
      })
  )
})
