import test from "node:test"
import assert from "node:assert/strict"
import { EditorState, StateEffect } from "@codemirror/state"
import { linter, lintGutter, setDiagnostics, diagnosticCount, forEachDiagnostic } from "@codemirror/lint"
import { buildDiagnostics } from "../src/diagnostics.ts"

test("build errors map to their line and survive editor reconfiguration", () => {
    const extensions = [linter(null, { autoPanel: true }), lintGutter()]
    let state = EditorState.create({ doc: "  NOP\n  LD BC,DE\n", extensions })
    const diagnostics = buildDiagnostics(state.doc, [{ file: "main.asm", line: 2, severity: "error", message: "Invalid operands" }])
    assert.equal(diagnostics[0].from, state.doc.line(2).from)
    assert.equal(diagnostics[0].to, state.doc.line(2).to)
    state = state.update(setDiagnostics(state, diagnostics)).state
    assert.equal(diagnosticCount(state), 1)
    state = state.update({ effects: StateEffect.reconfigure.of([...extensions, EditorState.readOnly.of(true)]) }).state
    assert.equal(diagnosticCount(state), 1)
    const visible = []
    forEachDiagnostic(state, (diagnostic) => visible.push(diagnostic.message))
    assert.deepEqual(visible, ["Invalid operands"])
    state = state.update(setDiagnostics(state, [])).state
    assert.equal(diagnosticCount(state), 0)
})
test("global, foreign-file and invalid-line diagnostics remain visible without false locations", () => {
    const state = EditorState.create({ doc: "  HALT" })
    const diagnostics = buildDiagnostics(state.doc, [
        { severity: "error", message: "Assembler not found" },
        { file: "include.asm", line: 12, severity: "error", message: "Missing label" },
        { file: "main.asm", line: 99, severity: "warning", message: "Out of range" },
        { file: "C:\\temp\\main.asm", line: 1, severity: "error", message: "Bad instruction" },
    ])
    assert.equal(diagnostics.length, 4)
    for (const diagnostic of diagnostics.slice(0, 3)) assert.equal(diagnostic.to, 0)
    assert.equal(diagnostics[1].message, "include.asm:12: Missing label")
    assert.equal(diagnostics[3].to, state.doc.length)
    assert.doesNotThrow(() => buildDiagnostics(EditorState.create().doc, [{ severity: "error", message: "Empty build" }]))
})
