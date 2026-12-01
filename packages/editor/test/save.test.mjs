import test from "node:test"
import assert from "node:assert/strict"
import { EditorState } from "@codemirror/state"
import { keymap } from "@codemirror/view"
import { Vim } from "@replit/codemirror-vim"
import { saveBinding } from "../src/save.ts"

test("Vim :w/:write and Mod-s invoke the current editor save handler", () => {
    let writes = 0
    const state = EditorState.create({ extensions: saveBinding(() => writes++) })
    const view = { state }
    const cm = {
        cm6: view,
        state: { vim: {} },
        operation(callback) {
            callback()
        },
        getCursor() {
            return { line: 0, ch: 0 }
        },
    }
    Vim.handleEx(cm, "w")
    Vim.handleEx(cm, "write")
    assert.equal(writes, 2)
    const shortcut = state
        .facet(keymap)
        .flat()
        .find((binding) => binding.key === "Mod-s")
    assert.equal(shortcut.preventDefault, true)
    assert.equal(shortcut.run(view), true)
    assert.equal(writes, 3)
})

test("save callbacks are scoped to each editor state", () => {
    const calls = []
    const one = EditorState.create({ extensions: saveBinding(() => calls.push("one")) })
    const two = EditorState.create({ extensions: saveBinding(() => calls.push("two")) })
    for (const state of [two, one])
        state
            .facet(keymap)
            .flat()
            .find((binding) => binding.key === "Mod-s")
            .run({ state })
    assert.deepEqual(calls, ["two", "one"])
})
