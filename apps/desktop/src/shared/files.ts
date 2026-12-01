export interface SourceFile {
    path: string
    source: string
}
export interface FilesAPI {
    restoreDrafts(legacy: import("./drafts").LegacyDraft | null): Promise<import("./drafts").DraftWorkspace>
    getDrafts(): Promise<import("./drafts").DraftWorkspace>
    updateDraft(id: string, source: string): Promise<void>
    activateDraft(id: string): Promise<import("./drafts").DraftWorkspace>
    removeDraft(id: string): Promise<import("./drafts").DraftWorkspace>
    onDraftFlush(listener: () => Promise<void>): () => void

    openFolder(): Promise<import("./project").ProjectSnapshot | null>
    restoreProject(): Promise<import("./project").ProjectSnapshot | null>
    refreshProject(): Promise<import("./project").ProjectSnapshot | null>
    openProjectFile(path: string): Promise<SourceFile>
    newProject(): Promise<import("./project").ProjectSnapshot | null>
    projectAction(action: import("./project").ProjectAction, path: string, name?: string): Promise<import("./project").ProjectMutation>
    restore(): Promise<SourceFile | null>
    newFile(): Promise<void>
    open(): Promise<SourceFile | null>
    save(source: string, saveAs?: boolean): Promise<string | null>
}
