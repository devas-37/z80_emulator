import { BrowserWindow, ipcMain, screen } from "electron"
import { displayRefreshRate } from "../shared/display"
import type { DisplayInfo } from "../shared/display"

function getDisplay(window: BrowserWindow): DisplayInfo {
    const display = screen.getDisplayMatching(window.getBounds())
    return { id: display.id, label: display.label || `Display ${display.id}`, refreshRate: displayRefreshRate(display.displayFrequency) }
}
export function registerDisplayHandlers(): void {
    ipcMain.handle("desktop:display", (event) => {
        const window = BrowserWindow.fromWebContents(event.sender)
        if (!window || event.senderFrame !== event.sender.mainFrame) throw new Error("Invalid display request")
        return getDisplay(window)
    })
}
export function watchWindowDisplay(window: BrowserWindow): void {
    let previous: DisplayInfo | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    function update() {
        if (window.isDestroyed() || window.webContents.isDestroyed()) return
        const current = getDisplay(window)
        if (previous?.id === current.id && previous.refreshRate === current.refreshRate && previous.label === current.label) return
        previous = current
        window.webContents.send("desktop:display-changed", current)
    }
    function schedule() {
        clearTimeout(timer)
        timer = setTimeout(update, 80)
    }
    function loaded() {
        previous = undefined
        update()
    }
    window.on("move", schedule)
    window.on("resize", schedule)
    window.on("focus", update)
    window.webContents.on("did-finish-load", loaded)
    screen.on("display-metrics-changed", schedule)
    screen.on("display-added", schedule)
    screen.on("display-removed", schedule)
    // OS refresh-rate changes are not guaranteed to emit display-metrics-changed.
    const poll = setInterval(() => {
        if (!window.isDestroyed() && window.isVisible()) update()
    }, 2000)
    window.once("closed", () => {
        clearTimeout(timer)
        clearInterval(poll)
        screen.removeListener("display-metrics-changed", schedule)
        screen.removeListener("display-added", schedule)
        screen.removeListener("display-removed", schedule)
    })
}
