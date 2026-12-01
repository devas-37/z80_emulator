import { draftCloseGuard } from "./draft-close"
import { DraftStore } from "./drafts"
import { randomUUID } from "node:crypto"
import type { LegacyDraft } from "../shared/drafts"
import { relative, isAbsolute, sep } from "node:path"
import type { ProjectAction } from "../shared/project"
import { realpath } from "node:fs/promises"
import { ProjectFiles } from "./project-files"
import { BrowserWindow, dialog, ipcMain, shell, clipboard } from "electron"
import { SourceFiles } from "./source-files"

export function registerFileHandlers(settingsPath: string) {
    const sessions = new Map<number, SourceFiles>()
    const drafts = new DraftStore(`${settingsPath}.drafts.json`)
    const closeRequests = new Map<number, { token: string; resolve: (error: string | null) => void }>()
    const projects = new Map<number, ProjectFiles>()
    function session(event: Electron.IpcMainInvokeEvent) {
        const owner = BrowserWindow.fromWebContents(event.sender)
        if (!owner || event.senderFrame !== event.sender.mainFrame) throw new Error("Invalid file request")
        let files = sessions.get(event.sender.id)
        if (!files) {
            files = new SourceFiles(settingsPath)
            sessions.set(event.sender.id, files)
            projects.set(event.sender.id, new ProjectFiles(`${settingsPath}.project.json`))
            event.sender.once("destroyed", () => {
                closeRequests.get(event.sender.id)?.resolve("Window closed before draft recovery was saved")
                closeRequests.delete(event.sender.id)
                sessions.delete(event.sender.id)
                projects.delete(event.sender.id)
            })
        }
        return { owner, files, project: projects.get(event.sender.id)! }
    }
    async function changingSelection<T>(files: SourceFiles, action: () => Promise<T>): Promise<T> {
        const previous = files.currentFilePath
        try {
            return await action()
        } catch (error) {
            files.restoreSelection(previous)
            throw error
        }
    }
    async function selectDraft(files: SourceFiles, id: string) {
        return changingSelection(files, async () => {
            const doc = drafts.get(id)
            let disk = null
            if (doc.path) {
                try {
                    disk = await files.open(await realpath(doc.path))
                } catch (error) {
                    if (!["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error
                }
            }
            await drafts.activate(id, disk)
            if (!doc.path || doc.conflict) files.newFile()
        })
    }
    ipcMain.handle("drafts:restore", async (event, legacy: LegacyDraft | null) => {
        const { files } = session(event)
        await drafts.load()
        // Cached renderer paths never grant filesystem access.
        if (!drafts.active) {
            if (
                legacy !== null &&
                (!legacy ||
                    typeof legacy.source !== "string" ||
                    typeof legacy.savedSource !== "string" ||
                    !(legacy.path === null || typeof legacy.path === "string"))
            )
                throw new Error("Invalid legacy draft")
            let disk = null
            try {
                disk = await files.restore()
            } catch (error) {
                throw error
            }
            await drafts.migrate(legacy, disk)
        }
        const active = drafts.active ?? drafts.snapshot().documents.sort((a, b) => b.updatedAt - a.updatedAt)[0]
        if (active) await selectDraft(files, active.id)
        return drafts.snapshot()
    })
    ipcMain.handle("drafts:get", async (event) => {
        session(event)
        return drafts.load()
    })
    ipcMain.handle("drafts:update", async (event, id: string, source: string) => {
        session(event)
        await drafts.load()
        if (id !== drafts.active?.id) throw new Error("Inactive draft update")
        await drafts.update(id, source)
    })
    ipcMain.handle("drafts:activate", async (event, id: string) => {
        const { files } = session(event)
        await drafts.load()
        await selectDraft(files, id)
        return drafts.snapshot()
    })
    ipcMain.handle("drafts:remove", async (event, id: string) => {
        const { owner, files } = session(event)
        await drafts.load()
        const doc = drafts.get(id)
        if (doc.source !== doc.savedSource) {
            const choice = await dialog.showMessageBox(owner, {
                type: "question",
                message: `Delete draft “${doc.title}”?`,
                detail: "Unsaved changes will be removed. The source file on disk will not be deleted.",
                buttons: ["Delete Draft", "Cancel"],
                defaultId: 1,
                cancelId: 1,
            })
            if (choice.response !== 0) return drafts.snapshot()
        }
        await drafts.remove(id)
        if (!drafts.active) {
            const next = drafts.snapshot().documents.sort((a, b) => b.updatedAt - a.updatedAt)[0]
            if (next) await selectDraft(files, next.id)
            else {
                files.newFile()
                await drafts.create()
            }
        }
        return drafts.snapshot()
    })
    ipcMain.handle("drafts:flushed", (event, token: string, error: string | null) => {
        session(event)
        const request = closeRequests.get(event.sender.id)
        if (request?.token === token) request.resolve(error)
    })
    const filters = [
        { name: "Z80 Assembly", extensions: ["asm", "z80", "s"] },
        { name: "All files", extensions: ["*"] },
    ]
    ipcMain.handle("files:folder", async (event) => {
        const { owner, project } = session(event)
        const result = await dialog.showOpenDialog(owner, { properties: ["openDirectory"] })
        return result.canceled || !result.filePaths[0] ? null : project.open(result.filePaths[0])
    })
    ipcMain.handle("files:project-restore", (event) => session(event).project.restore())
    ipcMain.handle("files:project-refresh", (event) => session(event).project.refresh())
    ipcMain.handle("files:new-project", async (event) => {
        const { owner, project } = session(event)
        const selected = await dialog.showOpenDialog(owner, {
            properties: ["openDirectory", "createDirectory"],
            title: "New Project — choose a folder",
        })
        return selected.canceled || !selected.filePaths[0] ? null : project.newProject(selected.filePaths[0])
    })
    ipcMain.handle("files:project-action", async (event, action: ProjectAction, path: string, name?: string) => {
        const { owner, project, files } = session(event)
        let created: string | undefined
        if (action === "close") await project.close()
        else if (action === "new-file" || action === "new-folder") created = await project.create(path, name!, action === "new-folder")
        else {
            const target = await project.target(path, action !== "trash")
            if (action === "rename") {
                const moved = await project.rename(path, name!)
                await files.relocate(moved.from, moved.to)
                await drafts.relocate(moved.from, moved.to)
            } else if (action === "trash") {
                if (!path) throw new Error("Cannot trash the project root")
                const choice = await dialog.showMessageBox(owner, {
                    type: "question",
                    message: `Move “${path}” to Trash?`,
                    detail: "Cached drafts will be kept.",
                    buttons: ["Move to Trash", "Cancel"],
                    defaultId: 1,
                    cancelId: 1,
                })
                if (choice.response !== 0) return { project: await project.refresh(), activePath: files.currentFilePath }
                await shell.trashItem(target)
                await drafts.relocate(target, null)
                const current = files.currentFilePath
                if (current) {
                    const tail = relative(target, current)
                    if (!tail || (tail !== ".." && !tail.startsWith(`..${sep}`) && !isAbsolute(tail))) files.newFile()
                }
            } else if (action === "copy-path") clipboard.writeText(path || ".")
            else if (action === "reveal") {
                if (path) shell.showItemInFolder(target)
                else await shell.openPath(target)
            } else throw new Error("Unknown project action")
        }
        return { project: await project.refresh(), activePath: files.currentFilePath, created }
    })
    ipcMain.handle("files:project-open", async (event, path: string) => {
        const { files, project } = session(event)
        return changingSelection(files, async () => {
            const file = await files.open(await project.file(path))
            await drafts.open(file)
            if (drafts.active?.conflict) files.newFile()
            return file
        })
    })
    ipcMain.handle("files:restore", async (event) => {
        const { files } = session(event)
        const restored = await files.restore()
        if (!restored) return null
        const path = await realpath(restored.path)
        return path === restored.path ? restored : files.open(path)
    })
    ipcMain.handle("files:new", async (event) => {
        const { files } = session(event)
        await changingSelection(files, async () => {
            await drafts.create()
            files.newFile()
        })
    })
    ipcMain.handle("files:open", async (event) => {
        const { owner, files } = session(event)
        const result = await dialog.showOpenDialog(owner, { properties: ["openFile"], filters, defaultPath: files.openPath })
        if (result.canceled || !result.filePaths[0]) return null
        return changingSelection(files, async () => {
            const file = await files.open(await realpath(result.filePaths[0]))
            await drafts.open(file)
            if (drafts.active?.conflict) files.newFile()
            return file
        })
    })
    ipcMain.handle("files:save", async (event, source: string, saveAs = false) => {
        const { owner, files } = session(event)
        if (typeof source !== "string" || source.length > 1024 * 1024) throw new Error("Invalid source")
        if (!saveAs && !files.needsSavePath && !drafts.active?.conflict) {
            const path = await files.save(source)
            await drafts.saved(path, source)
            return path
        }
        const result = await dialog.showSaveDialog(owner, { filters, defaultPath: files.savePath })
        if (result.canceled || !result.filePath) return null
        const path = await files.save(source, result.filePath)
        await drafts.saved(path, source)
        return path
    })
    function watchClose(owner: BrowserWindow) {
        const guard = draftCloseGuard({
            flush: async () => {
                const id = owner.webContents.id
                const token = randomUUID()
                let timer: ReturnType<typeof setTimeout> | undefined
                try {
                    const flushed = new Promise<string | null>((resolve) => {
                        closeRequests.set(id, { token, resolve })
                        timer = setTimeout(() => resolve("Editor did not respond. Draft recovery has not been confirmed."), 10000)
                    })
                    owner.webContents.send("drafts:flush", token)
                    const error = await flushed
                    if (error) throw new Error(error)
                    await drafts.flush()
                } finally {
                    clearTimeout(timer)
                    closeRequests.delete(id)
                }
            },
            close: () => owner.close(),
            onerror: async (error) => {
                if (!owner.isDestroyed())
                    await dialog.showMessageBox(owner, {
                        type: "error",
                        message: "Could not save draft recovery",
                        detail: String(error),
                    })
            },
        })
        owner.on("close", (event) => {
            void guard(event)
        })
    }
    const assemblyContext = async (event: Electron.IpcMainInvokeEvent) => {
        const { files, project } = session(event)
        return project.context(files.currentFilePath)
    }
    return { assemblyContext, watchClose }
}
