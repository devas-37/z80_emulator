import type { Text } from "@codemirror/state"
import type { Diagnostic } from "@codemirror/lint"

export interface BuildDiagnostic {
    file?: string
    line?: number
    severity: "error" | "warning"
    message: string
}
/** Global/foreign-file errors remain visible without claiming an unrelated source line. */
export function buildDiagnostics(doc: Text, items: readonly BuildDiagnostic[], activeFile = "main.asm"): Diagnostic[] {
    return items.map((item) => {
        const file = item.file?.replaceAll("\\", "/")
        const normalized = file?.replace(/^\.\//, "")
        const main = !normalized || normalized === activeFile || normalized.endsWith("/" + activeFile) || normalized === activeFile.split("/").at(-1)
        const located = main && Number.isInteger(item.line) && item.line! >= 1 && item.line! <= doc.lines
        const line = located ? doc.line(item.line!) : null
        const location =
            !located && item.file ? `${item.file}${item.line ? `:${item.line}` : ""}: ` : !located && item.line ? `Line ${item.line}: ` : ""
        return {
            from: line?.from ?? 0,
            to: line?.to ?? 0,
            severity: item.severity,
            source: located ? "Assembler" : "Build",
            message: location + item.message,
        }
    })
}
