export { indentWithTab } from "@codemirror/commands"
export * from "@codemirror/language"
export { linter, lintKeymap, lintGutter, setDiagnostics } from "@codemirror/lint"
export type { Diagnostic } from "@codemirror/lint"
export * from "@codemirror/view"
export { vim } from "@replit/codemirror-vim"
export { basicSetup, minimalSetup } from "codemirror"
export { z80Assembly } from "./asm"
export { default as CodeMirror } from "./CodeMirror.svelte"
export type { CodeMirrorChange, CodeMirrorProps } from "./CodeMirror.svelte"
export { executionHighlight, followExecution } from "./execution"
export { saveBinding } from "./save"
export { githubTheme } from "./theme"
import { EditorView } from "@codemirror/view"

import { EditorState, type Extension } from "@codemirror/state"
import { vim } from "@replit/codemirror-vim"
import { basicSetup } from "codemirror"

export interface EditorOptions {
    doc?: string
    extensions?: Extension[]
}

/** Create an editor state with Vim enabled by default. */
export function createEditorState({ doc = "", extensions = [] }: EditorOptions = {}): EditorState {
    return EditorState.create({
        doc,
        extensions: [vim(), basicSetup, ...extensions],
    })
}

/**
 * Mount an editor when a UI host is available. Call view.destroy() on cleanup.
 */
export function createEditor({ parent, ...options }: EditorOptions & { parent: HTMLElement }): EditorView {
    return new EditorView({ parent, state: createEditorState(options) })
}

/** Read-only CodeMirror preview that still supports selection and copying. */
export const readOnly = [EditorState.readOnly.of(true), EditorView.editable.of(false)]

export { buildDiagnostics } from "./diagnostics"

export { includeCompletions } from "./include-completion"
