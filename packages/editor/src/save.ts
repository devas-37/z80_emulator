import { Facet, Prec, type Extension } from "@codemirror/state"
import { type EditorView, keymap } from "@codemirror/view"
import { Vim } from "@replit/codemirror-vim"

const saveHandler = Facet.define<() => void, (() => void) | undefined>({ combine: (handlers) => handlers[0] })
Vim.defineEx("write", "w", (cm) => {
    const view: EditorView = cm.cm6
    view.state.facet(saveHandler)?.()
})

/** Per-editor callback shared by Vim :w and Mod-S in every editing mode. */
export function saveBinding(onsave: () => void): Extension {
    return [
        saveHandler.of(onsave),
        Prec.highest(
            keymap.of([
                {
                    key: "Mod-s",
                    preventDefault: true,
                    run: (view) => {
                        view.state.facet(saveHandler)?.()
                        return true
                    },
                },
            ]),
        ),
    ]
}
