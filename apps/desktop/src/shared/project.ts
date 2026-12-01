export interface ProjectEntry {
    path: string
    directory: boolean
}
export interface ProjectSnapshot {
    root: string
    name: string
    entry: string | null
    entries: ProjectEntry[]
}
/** Main-process-only context. Never accepted from renderer assembly requests. */
export interface ProjectAssemblyContext {
    root: string
    entry: string
    active: string
}
export const isAssemblyFile = (path: string): boolean => /\.(asm|z80|s)$/i.test(path)
export const isProjectTextFile = (path: string): boolean => /\.(asm|z80|s|inc|txt|md|json)$/i.test(path)

export type ProjectAction = "new-file" | "new-folder" | "rename" | "trash" | "copy-path" | "reveal" | "close"
export interface ProjectMutation {
    project: ProjectSnapshot | null
    activePath: string | null
    created?: string
}
