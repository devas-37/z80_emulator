import type { SourceFile } from "../../../shared/files"
import { readUIState, writeUIState } from "./ui-state.ts"

export interface EditorSession {
    path: string | null
    source: string
    savedSource: string
}
export function isEditorSession(value: unknown): value is EditorSession {
    if (!value || typeof value !== "object") return false
    const session = value as EditorSession
    return (
        (session.path === null || (typeof session.path === "string" && session.path.length > 0)) &&
        typeof session.source === "string" &&
        typeof session.savedSource === "string"
    )
}
export function readEditorSession(): EditorSession | null {
    return readUIState<EditorSession | null>(
        "editor.session",
        null,
        (value): value is EditorSession | null => value === null || isEditorSession(value),
    )
}
/** Only retain a disk association validated by main-process restore, never a cached path alone. */
export function recoverEditorSession(draft: EditorSession | null, disk: SourceFile | null): EditorSession {
    if (!draft) return { path: disk?.path ?? null, source: disk?.source ?? "", savedSource: disk?.source ?? "" }
    if (draft.path !== null && disk?.path === draft.path) {
        if (draft.source === draft.savedSource) return { path: disk.path, source: disk.source, savedSource: disk.source }
        if (disk.source === draft.savedSource) return draft
    }
    // Untitled/example, missing original, or externally changed original: preserve the
    // draft as a new document so the next Save cannot overwrite a different disk file.
    return { path: null, source: draft.source, savedSource: "" }
}
export function createEditorSessionWriter(delay = 250) {
    let pending: EditorSession | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    function flush(): void {
        clearTimeout(timer)
        timer = undefined
        if (pending) {
            writeUIState("editor.session", pending)
            pending = undefined
        }
    }
    return {
        schedule(session: EditorSession): void {
            pending = session
            clearTimeout(timer)
            timer = setTimeout(flush, delay)
        },
        flush,
    }
}
