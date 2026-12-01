import test from "node:test"
import assert from "node:assert/strict"
import { registerHooks } from "node:module"
import { EventEmitter } from "node:events"
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"

const handlers = new Map()
let openPath,
    savePath,
    confirmations = 0
const owner = new EventEmitter()
owner.isDestroyed = () => false
const sender = new EventEmitter()
sender.id = 1
sender.mainFrame = {}
owner.webContents = sender
const event = { sender, senderFrame: sender.mainFrame }
globalThis.__draftElectron = {
    BrowserWindow: { fromWebContents: (value) => (value === sender ? owner : null) },
    ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
    dialog: {
        showOpenDialog: async () => ({ canceled: !openPath, filePaths: openPath ? [openPath] : [] }),
        showSaveDialog: async () => ({ canceled: !savePath, filePath: savePath }),
        showMessageBox: async () => {
            confirmations++
            return { response: 1 }
        },
    },
    shell: {},
    clipboard: {},
}
const hooks = registerHooks({
    resolve(specifier, context, next) {
        if (specifier === "electron") return { url: "mock:electron", shortCircuit: true }
        if (specifier.startsWith(".") && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
            const url = new URL(specifier + ".ts", context.parentURL)
            if (existsSync(url)) return next(url.href, context)
        }
        return next(specifier, context)
    },
    load(url, context, next) {
        if (url === "mock:electron")
            return {
                format: "module",
                shortCircuit: true,
                source: "export const {BrowserWindow,ipcMain,dialog,shell,clipboard}=globalThis.__draftElectron",
            }
        return next(url, context)
    },
})
const { registerFileHandlers } = await import("../src/main/file-ipc.ts")
test("typed file IPC preserves drafts through Open/New/restart, save cancellation and conflicts", async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "z80-draft-ipc-"))
    t.after(async () => {
        hooks.deregister()
        delete globalThis.__draftElectron
        await rm(dir, { recursive: true, force: true })
    })
    const settings = join(dir, "source.json")
    const call = (name, ...args) => handlers.get(name)(event, ...args)
    const a = join(dir, "a.asm"),
        b = join(dir, "b.asm")
    await writeFile(a, "A disk")
    await writeFile(b, "B disk")
    registerFileHandlers(settings)
    await call("drafts:restore", null)
    openPath = a
    await call("files:open")
    let workspace = await call("drafts:get")
    const aId = workspace.activeId
    await call("drafts:update", aId, "A draft")
    openPath = b
    await call("files:open")
    workspace = await call("drafts:get")
    const bId = workspace.activeId
    await call("drafts:update", bId, "B draft")
    workspace = await call("drafts:activate", aId)
    assert.equal(workspace.documents.find((d) => d.id === aId).source, "A draft")
    assert.equal(confirmations, 0)
    // Canceled Open/Save As do not change active association or draft.
    openPath = undefined
    assert.equal(await call("files:open"), null)
    savePath = undefined
    assert.equal(await call("files:save", "A draft", true), null)
    assert.equal((await call("drafts:get")).activeId, aId)
    assert.equal(await readFile(a, "utf8"), "A disk")
    // Dirty disk conflict forces a chooser; canceled chooser cannot overwrite disk.
    await call("drafts:activate", bId)
    await writeFile(a, "external")
    workspace = await call("drafts:activate", aId)
    assert.match(workspace.documents.find((d) => d.id === aId).conflict, /changed on disk/)
    assert.equal(await call("files:save", "A draft"), null)
    assert.equal(await readFile(a, "utf8"), "external")
    savePath = join(dir, "copy.asm")
    await call("files:save", "A draft")
    assert.equal(await readFile(savePath, "utf8"), "A draft")
    await call("files:new")
    workspace = await call("drafts:get")
    const untitled = workspace.activeId
    await call("drafts:update", untitled, "untitled text")
    assert.equal(confirmations, 0)
    // A new main-process instance restores the active Untitled rather than the last disk path.
    const { watchClose } = registerFileHandlers(settings)
    workspace = await call("drafts:restore", null)
    assert.equal(workspace.activeId, untitled)
    assert.equal(workspace.documents.find((d) => d.id === untitled).source, "untitled text")
    assert.equal(workspace.documents.find((d) => d.id === bId).source, "B draft")
    // An arbitrary renderer-supplied ID does not grant access or change the workspace.
    await assert.rejects(call("drafts:activate", "/etc/passwd"), /not found/)
    assert.equal((await call("drafts:get")).activeId, untitled)
    // The real close IPC waits for the renderer's latest edit without a save prompt.
    let completed
    const closed = new Promise((resolve) => {
        completed = resolve
    })
    owner.close = () => {
        let prevented = false
        owner.emit("close", {
            preventDefault() {
                prevented = true
            },
        })
        if (!prevented) completed()
    }
    sender.send = (channel, token) => {
        assert.equal(channel, "drafts:flush")
        void call("drafts:update", untitled, "last edit before closing").then(() => call("drafts:flushed", token, null))
    }
    watchClose(owner)
    owner.close()
    owner.close()
    await closed
    const recovery = JSON.parse(await readFile(settings + ".drafts.json", "utf8"))
    assert.equal(recovery.documents.find((d) => d.id === untitled).source, "last edit before closing")
    assert.equal(confirmations, 0)
})
