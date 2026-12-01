import test from "node:test"
import assert from "node:assert/strict"
import { EditorState } from "@codemirror/state"
import { EditorView } from "@codemirror/view"
import { executionHighlight, followExecution } from "../src/execution.ts"

test("execution follow highlights the source line without moving the selection or changing text", () => {
    const view = {
        state: EditorState.create({ doc: "  NOP\n  HALT\n", selection: { anchor: 2 }, extensions: executionHighlight }),
        dispatch(spec) {
            this.state = this.state.update(spec).state
        },
    }
    followExecution(view, 2)
    const marker = view.state.facet(EditorView.decorations)[0]
    assert.equal(marker.size, 1)
    assert.equal(marker.iter().from, view.state.doc.line(2).from)
    assert.equal(view.state.selection.main.anchor, 2)
    assert.equal(view.state.doc.toString(), "  NOP\n  HALT\n")
    followExecution(view, null)
    assert.equal(view.state.facet(EditorView.decorations)[0].size, 0)
})

test("source edits and invalid line numbers clear the execution marker", () => {
    const view = {
        state: EditorState.create({ doc: "  HALT", extensions: executionHighlight }),
        dispatch(spec) {
            this.state = this.state.update(spec).state
        },
    }
    followExecution(view, 1)
    view.dispatch({ changes: { from: 0, insert: "; changed\n" } })
    assert.equal(view.state.facet(EditorView.decorations)[0].size, 0)
    followExecution(view, 999)
    assert.equal(view.state.facet(EditorView.decorations)[0].size, 0)
})

test("like z80_emulator, changed execution lines scroll even when paused and unchanged lines do not redispatch", () => {
    const transactions = []
    const view = {
        state: EditorState.create({ doc: "  NOP\n  HALT", extensions: executionHighlight }),
        dispatch(spec) {
            transactions.push(spec)
            this.state = this.state.update(spec).state
        },
    }
    followExecution(view, 1)
    assert.equal(transactions[0].effects.length, 2) // marker and nearest scroll
    followExecution(view, 1)
    assert.equal(transactions.length, 1)
    followExecution(view, 2)
    assert.equal(transactions.length, 2)
    assert.equal(transactions[1].effects.length, 2)
    assert.equal(view.state.facet(EditorView.decorations)[0].iter().value.spec.class, "executing-line")
})
