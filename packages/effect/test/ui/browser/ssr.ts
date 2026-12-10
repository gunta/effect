import { Effect, Layer, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html, HtmlHydrate, HtmlServer } from "effect/ui/html"
import { ssr } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
// The `effect/testing` barrel pulls in `node:assert`.
import * as TestClock from "effect/testing/TestClock"

const app = Html.component({
  name: "App",
  model: Schema.Struct({}),
  message: Schema.Never
})

const Popover = app.make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.div.popover("manual", true).children("Cookies")
})

const Modal = app.make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.dialog.modal(true).children("Terms")
})

// An open dialog that isn't modal needs no window, so it hydrates without the iframe.
const Dialog = app.make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => h.dialog.open(true).children("Notes")
})

const hydrates = (App: typeof Popover, selector: string) =>
  Effect.runPromise(
    ssr(App, {}).pipe(
      Effect.map(({ container, document }) => ({
        open: container.querySelector(selector) !== null,
        window: document.defaultView !== null
      })),
      Effect.scoped,
      Effect.provide(Layer.mergeAll(TestHost.layer(), TestClock.layer()))
    )
  ).catch(String)

const NativeDefaultsMsg = UiSchema.TaggedEnum({
  Input: { field: Schema.String, value: Schema.String },
  Change: { field: Schema.String, value: Schema.String }
})

const makeNativeDefaults = (seen: Array<string>) =>
  Html.component({
    name: "NativeDefaults",
    model: Schema.Struct({
      boundedRange: Schema.String,
      movedRange: Schema.String,
      size: Schema.String,
      pick: Schema.String
    }),
    message: NativeDefaultsMsg
  }).make({
    init: () => ({
      boundedRange: "20",
      movedRange: "20",
      size: "b",
      pick: "b"
    }),
    update: ($, message) => {
      seen.push(`${message._tag} ${message.field}=${message.value}`)
      return { ...$.model, [message.field]: message.value }
    },
    view: (h) =>
      h.form(
        h.input.attrs({ type: "range", name: "boundedRange", min: "10", max: "30" }).on(
          "input",
          ({ value }) => NativeDefaultsMsg.Input({ field: "boundedRange", value })
        ),
        h.input.attrs({ type: "range", name: "movedRange", min: "10", max: "30" }).on(
          "input",
          ({ value }) => NativeDefaultsMsg.Input({ field: "movedRange", value })
        ),
        // The browser selects the last of several `checked` radios.
        ...["size", "pick"].flatMap((name) =>
          ["a", "b"].map((value) =>
            h.input.attrs({ type: "radio", name, value, checked: "" }).on(
              "change",
              ({ value }) => NativeDefaultsMsg.Change({ field: name, value })
            )
          )
        )
      )
  })

const hydrateNativeDefaults = () =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function*() {
        const seen: Array<string> = []
        const Form = makeNativeDefaults(seen)
        const rendered = yield* HtmlServer.renderToHtml(Form, {})
        const app = document.createElement("div")
        app.innerHTML = rendered.html
        document.body.appendChild(app)
        yield* Effect.addFinalizer(() => Effect.sync(() => app.remove()))
        app.querySelector<HTMLInputElement>("[name=\"movedRange\"]")!.value = "26"
        app.querySelector<HTMLInputElement>("[name=\"pick\"][value=\"a\"]")!.checked = true
        const root = yield* HtmlHydrate.hydrateEffect(Form, {}, app, rendered.state)
        yield* root.adopted
        yield* Effect.promise(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
        return seen
      })
    )
  ).catch(String)

const namedControls = Effect.gen(function*() {
  const form = (client: boolean) =>
    app.make({
      init: () => ({}),
      update: ($) => $.model,
      view: (h) =>
        h.form.attr("data-keep", "yes").attr(
          "data-stale",
          client ? undefined : "yes"
        ).attr("action", client ? "javascript:alert(1)" : undefined).children(
          h.select.attr("name", "attributes").children(h.option("one")),
          h.input.attr("name", "localName")
        )
    })
  const server = yield* HtmlServer.renderToHtml(form(false), {})
  const container = document.createElement("div")
  container.innerHTML = server.html
  const served = container.querySelector("form")!
  const root = yield* HtmlHydrate.hydrateEffect(
    form(true),
    {},
    container,
    server.state
  )
  yield* root.adopted
  return container.querySelector("form") === served &&
    !served.hasAttribute("data-stale") &&
    !served.hasAttribute("action")
})

const groupedControls = Effect.gen(function*() {
  const App = app.make({
    init: () => ({}),
    update: ($) => $.model,
    view: (h) =>
      h.div(
        h.details.attr("name", "one").attr("open", ""),
        ...["one", "two"].map((name) => h.section(h.details.attr("name", name).attr("open", ""))),
        ...["one", "one", "two"].map((name) =>
          h.label(
            h.input.attr("type", "radio").attr("name", name).attr("checked", "")
          )
        )
      )
  })
  const container = document.body.appendChild(document.createElement("div"))
  yield* BrowserHost.mountEffect(App, {}, container)
  return {
    details: [...container.querySelectorAll("details")].map((node) => node.open),
    radios: [...container.querySelectorAll("input")].map((node) => node.checked)
  }
})
// One page per case, so each is checked against the iframe gate on its own.
Promise.all([
  hydrates(Popover, ":popover-open"),
  hydrates(Modal, ":modal"),
  hydrates(Dialog, "dialog[open]"),
  hydrateNativeDefaults(),
  Effect.runPromise(Effect.scoped(namedControls)),
  Effect.runPromise(Effect.scoped(groupedControls))
]).then(([popover, modal, dialog, nativeDefaults, form, groups]) => {
  Object.assign(globalThis, {
    results: { popover, modal, dialog, nativeDefaults, form, ...groups }
  })
  document.body.setAttribute("data-ready", "")
})
