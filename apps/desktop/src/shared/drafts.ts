export interface DraftDocument {
    id: string
    path: string | null
    title: string
    source: string
    savedSource: string
    updatedAt: number
    conflict: string | null
}
export interface DraftWorkspace {
    version: 1
    activeId: string | null
    documents: DraftDocument[]
}
export interface LegacyDraft {
    path: string | null
    source: string
    savedSource: string
}
