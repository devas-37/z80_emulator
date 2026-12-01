import { StateEffect, StateField, type Extension } from "@codemirror/state"
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view"

const setExecutionLine = StateEffect.define<number | null>()
const lineDecoration = Decoration.line({ class: "executing-line" })
const executionMarker = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(markers, transaction) {
        // Source edits invalidate the loaded source mapping immediately.
        let next = transaction.docChanged ? Decoration.none : markers
        for (const effect of transaction.effects) {
            if (!effect.is(setExecutionLine)) continue
            const line = effect.value
            next =
                line !== null && line >= 1 && line <= transaction.state.doc.lines
                    ? Decoration.set([lineDecoration.range(transaction.state.doc.line(line).from)])
                    : Decoration.none
        }
        return next
    },
    provide: (field) => EditorView.decorations.from(field),
})

export const executionHighlight: Extension = [
    executionMarker,
    EditorView.theme({
        ".executing-line": {
            backgroundColor: "var(--editor-execution-line-background) !important",
            boxShadow: "inset 2px 0 var(--editor-execution-line-border)",
        },
    }),
]

/** Reveal execution without moving the user's cursor, selection or focus. */
export function followExecution(view: EditorView, line: number | null): void {
    const validLine = line !== null && line >= 1 && line <= view.state.doc.lines ? line : null
    const markers = view.state.field(executionMarker, false)
    const position = validLine === null ? null : view.state.doc.line(validLine).from
    // Like z80_emulator, reveal only when the execution line changes.
    if (markers && (position === null ? markers.size === 0 : markers.size === 1 && markers.iter().from === position)) return
    view.dispatch({
        effects:
            position !== null ? [setExecutionLine.of(validLine), EditorView.scrollIntoView(position, { y: "nearest" })] : setExecutionLine.of(null),
    })
}
