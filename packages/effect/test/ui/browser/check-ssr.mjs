import { run } from "./run.mts"

await run("ssr", "", async (page, expect) => {
  const { dialog, details, form, modal, nativeDefaults, popover, radios } = await page.evaluate(() =>
    globalThis.results
  )
  expect(
    form,
    "an adopted form drops stale attributes with named controls",
    form
  )
  expect(
    details.join() === "true,false,true",
    "each disclosure group opens independently",
    details
  )
  expect(
    radios.join() === "false,true,true",
    "each radio group retains its checked input",
    radios
  )
  expect(popover.open, "a popover open from the start hydrates open", popover)
  expect(modal.open, "a dialog modal from the start hydrates modal", modal)
  expect(
    dialog.open && !dialog.window,
    "a dialog open but not modal hydrates without an iframe",
    dialog
  )
  expect(
    Array.isArray(nativeDefaults) && nativeDefaults.join() === "Input movedRange=26,Change pick=a",
    "untouched range and radio inputs stay silent while moved ones report once",
    nativeDefaults
  )
})
