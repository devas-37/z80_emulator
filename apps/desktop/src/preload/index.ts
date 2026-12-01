import { contextBridge, ipcRenderer } from "electron"
contextBridge.exposeInMainWorld("desktop", {
    platform: process.platform,
    getDisplay: () => ipcRenderer.invoke("desktop:display"),
    onDisplay: (listener: (display: import("../shared/display").DisplayInfo) => void) => {
        const receive = (_event: Electron.IpcRendererEvent, display: import("../shared/display").DisplayInfo) => listener(display)
        ipcRenderer.on("desktop:display-changed", receive)
        return () => ipcRenderer.removeListener("desktop:display-changed", receive)
    },
})
import type { ExamplesAPI } from "../shared/examples"
const examples: ExamplesAPI = { list: () => ipcRenderer.invoke("examples:list") }
contextBridge.exposeInMainWorld("examples", examples)

import type { AssemblerAPI } from "../shared/assembly"
const assembler: AssemblerAPI = {
    assemble: (request) => ipcRenderer.invoke("assembler:assemble", request),
    cancel: () => ipcRenderer.invoke("assembler:cancel"),
}
contextBridge.exposeInMainWorld("assembler", assembler)

import type { FilesAPI } from "../shared/files"
const files: FilesAPI = {
    restoreDrafts: (legacy) => ipcRenderer.invoke("drafts:restore", legacy),
    getDrafts: () => ipcRenderer.invoke("drafts:get"),
    updateDraft: (id, source) => ipcRenderer.invoke("drafts:update", id, source),
    activateDraft: (id) => ipcRenderer.invoke("drafts:activate", id),
    removeDraft: (id) => ipcRenderer.invoke("drafts:remove", id),
    onDraftFlush: (listener) => {
        const receive = async (_event: Electron.IpcRendererEvent, token: string) => {
            try {
                await listener()
                await ipcRenderer.invoke("drafts:flushed", token, null)
            } catch (error) {
                await ipcRenderer.invoke("drafts:flushed", token, error instanceof Error ? error.message : String(error))
            }
        }
        ipcRenderer.on("drafts:flush", receive)
        return () => ipcRenderer.removeListener("drafts:flush", receive)
    },

    openFolder: () => ipcRenderer.invoke("files:folder"),
    restoreProject: () => ipcRenderer.invoke("files:project-restore"),
    refreshProject: () => ipcRenderer.invoke("files:project-refresh"),
    openProjectFile: (path) => ipcRenderer.invoke("files:project-open", path),
    newProject: () => ipcRenderer.invoke("files:new-project"),
    projectAction: (action, path, name) => ipcRenderer.invoke("files:project-action", action, path, name),
    restore: () => ipcRenderer.invoke("files:restore"),
    newFile: () => ipcRenderer.invoke("files:new"),
    open: () => ipcRenderer.invoke("files:open"),
    save: (source, saveAs) => ipcRenderer.invoke("files:save", source, saveAs),
}
contextBridge.exposeInMainWorld("files", files)

import type { HardwarePort, SerialChooserAPI } from "../shared/hardware"
const serialChooser: SerialChooserAPI = {
    onPorts: (listener) => {
        const receive = (_event: Electron.IpcRendererEvent, ports: HardwarePort[]) => listener(ports)
        ipcRenderer.on("serial:ports", receive)
        return () => {
            ipcRenderer.removeListener("serial:ports", receive)
        }
    },
    choose: (id) => ipcRenderer.invoke("serial:choose", id),
}
contextBridge.exposeInMainWorld("serialChooser", serialChooser)
