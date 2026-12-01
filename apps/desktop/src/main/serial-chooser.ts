import { BrowserWindow, ipcMain } from "electron"
import type { HardwarePort } from "../shared/hardware"

/** Electron Web Serial chooser. Only the owning top-level app renderer can choose a listed port. */
export function registerSerialChooser(window: BrowserWindow): void {
    const session = window.webContents.session
    let pending: ((id: string) => void) | undefined
    let ports = new Map<string, HardwarePort>()
    const trusted = (contents: Electron.WebContents | null): boolean => {
        if (contents !== window.webContents || contents.isDestroyed()) return false
        const current = contents.getURL()
        if (!current) return false
        return process.env.ELECTRON_RENDERER_URL
            ? new URL(current).origin === new URL(process.env.ELECTRON_RENDERER_URL).origin
            : current === new URL("../renderer/index.html", import.meta.url).href
    }
    session.setPermissionCheckHandler(
        (contents, permission, _origin, details) =>
            (permission === "serial" || permission === "clipboard-sanitized-write") && details.isMainFrame && trusted(contents),
    )
    const publish = () => {
        if (!window.webContents.isDestroyed()) window.webContents.send("serial:ports", [...ports.values()])
    }
    const item = (port: Electron.SerialPort): HardwarePort => ({
        id: port.portId,
        label: port.displayName ? `${port.portName} · ${port.displayName}` : port.portName,
    })
    const select = (event: Electron.Event, available: Electron.SerialPort[], contents: Electron.WebContents, callback: (id: string) => void) => {
        if (contents !== window.webContents) return
        event.preventDefault()
        if (!trusted(contents)) {
            callback("")
            return
        }
        pending?.("")
        pending = callback
        ports = new Map(available.map((port) => [port.portId, item(port)]))
        publish()
    }
    const added = (_event: Electron.Event, port: Electron.SerialPort, contents: Electron.WebContents) => {
        if (!pending || contents !== window.webContents) return
        ports.set(port.portId, item(port))
        publish()
    }
    const removed = (_event: Electron.Event, port: Electron.SerialPort, contents: Electron.WebContents) => {
        if (!pending || contents !== window.webContents) return
        ports.delete(port.portId)
        publish()
    }
    const channel = "serial:choose"
    ipcMain.removeHandler(channel)
    ipcMain.handle(channel, (event, id: unknown) => {
        if (!trusted(event.sender) || event.senderFrame !== event.sender.mainFrame || typeof id !== "string" || !pending || (id && !ports.has(id)))
            return false
        const callback = pending
        pending = undefined
        callback(id)
        return true
    })
    session.on("select-serial-port", select)
    session.on("serial-port-added", added)
    session.on("serial-port-removed", removed)
    window.webContents.once("destroyed", () => {
        pending?.("")
        pending = undefined
        ipcMain.removeHandler(channel)
        session.removeListener("select-serial-port", select)
        session.removeListener("serial-port-added", added)
        session.removeListener("serial-port-removed", removed)
    })
}
