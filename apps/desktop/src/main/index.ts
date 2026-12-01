import { registerDisplayHandlers, watchWindowDisplay } from "./display"
import { registerSerialChooser } from "./serial-chooser"
import { registerFileHandlers } from "./file-ipc"
import { assemble } from "./assembler/service"
import { existsSync } from "node:fs"
import { join } from "node:path"
import type { AssemblyRequest } from "../shared/assembly"
import { readExamples } from "./examples"
import { app, BrowserWindow, ipcMain } from "electron"
import { fileURLToPath } from "node:url"

const appIcon = fileURLToPath(new URL("../resources/icon.png", import.meta.url))

let quitting = false
app.on("before-quit", () => {
    quitting = true
})

function createWindow(watchClose: (window: BrowserWindow) => void) {
    const window = new BrowserWindow({
        width: 1200,
        height: 800,
        icon: appIcon,
        ...(process.platform === "darwin"
            ? {
                  titleBarStyle: "hidden" as const,
                  trafficLightPosition: { x: 14, y: 12 },
              }
            : {}),
        webPreferences: {
            preload: fileURLToPath(new URL("../preload/index.js", import.meta.url)),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
        },
    })

    window.once("closed", () => {
        if (quitting) app.quit()
    })
    watchClose(window)
    watchWindowDisplay(window)
    registerSerialChooser(window)
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }))

    if (process.env.ELECTRON_RENDERER_URL) {
        window.loadURL(process.env.ELECTRON_RENDERER_URL)
    } else {
        window.loadFile(fileURLToPath(new URL("../renderer/index.html", import.meta.url)))
    }
}

app.whenReady().then(() => {
    registerDisplayHandlers()
    if (process.platform === "darwin") app.dock?.setIcon(appIcon)
    const { assemblyContext, watchClose } = registerFileHandlers(join(app.getPath("userData"), "source-file.json"))
    ipcMain.handle("examples:list", (event) => {
        const owner = BrowserWindow.fromWebContents(event.sender)
        if (!owner || event.senderFrame !== event.sender.mainFrame) throw new Error("Invalid examples request")
        return readExamples(fileURLToPath(new URL("../examples/", import.meta.url)))
    })
    const builds = new Map<number, AbortController>()
    const checkSender = (event: Electron.IpcMainInvokeEvent) => {
        if (!BrowserWindow.fromWebContents(event.sender) || event.senderFrame !== event.sender.mainFrame) throw new Error("Invalid assembler request")
    }
    ipcMain.handle("assembler:assemble", async (event, request: AssemblyRequest) => {
        checkSender(event)
        if (!request || typeof request.source !== "string" || request.source.length > 1024 * 1024 || !Number.isSafeInteger(request.revision))
            throw new Error("Invalid assembly request")
        const backend = request.assembler ?? "sjasmplus"
        if (backend !== "sjasmplus" && backend !== "z80asm") throw new Error("Invalid assembler selection")
        const id = event.sender.id
        builds.get(id)?.abort()
        const controller = new AbortController()
        builds.set(id, controller)
        const cancel = () => controller.abort()
        event.sender.once("destroyed", cancel)
        const folder = `${process.platform}-${process.arch}`
        const binary = process.platform === "win32" ? `${backend}.exe` : backend
        const packaged = join(process.resourcesPath, "assemblers", backend, folder, binary)
        const override = backend === "z80asm" ? process.env.Z80ASM_PATH : process.env.SJASMPLUS_PATH
        const executable =
            override ||
            (existsSync(packaged) ? packaged : fileURLToPath(new URL(`../resources/assemblers/${backend}/${folder}/${binary}`, import.meta.url)))
        try {
            return await assemble(request, executable, controller.signal, 15000, await assemblyContext(event))
        } finally {
            event.sender.removeListener("destroyed", cancel)
            if (builds.get(id) === controller) builds.delete(id)
        }
    })
    ipcMain.handle("assembler:cancel", (event) => {
        checkSender(event)
        builds.get(event.sender.id)?.abort()
    })
    createWindow(watchClose)
    app.on("activate", () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow(watchClose)
    })
})

app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit()
})
