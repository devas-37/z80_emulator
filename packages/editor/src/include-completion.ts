import type { CompletionSource } from "@codemirror/autocomplete"
import { z80Assembly } from "./asm"

/** Paths are project-relative; no filesystem access belongs in the editor. */
export function includeCompletionSource(files: readonly string[], activeFile: string): CompletionSource {
    const directory = activeFile.split("/").slice(0, -1)
    const paths = files
        .filter((file) => file !== activeFile)
        .map((file) => {
            const parts = file.split("/")
            let common = 0
            while (common < directory.length && parts[common] === directory[common]) common++
            return "../".repeat(directory.length - common) + parts.slice(common).join("/")
        })
    return (context) => {
        const line = context.state.doc.lineAt(context.pos)
        const before = line.text.slice(0, context.pos - line.from)
        const match = /^\s*(?:[\w.@?]+:\s*)?\.?include\s+(["'])([^"'\r\n]*)$/i.exec(before)
        if (!match) return null
        const typed = match[2]
        return {
            from: context.pos - typed.length,
            options: paths.map((path) => ({ label: path, type: "file" })),
            validFor: /^[^"'\r\n]*$/,
        }
    }
}

export function includeCompletions(files: readonly string[], activeFile: string) {
    return z80Assembly.data.of({ autocomplete: includeCompletionSource(files, activeFile) })
}
