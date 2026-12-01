import { SET2 } from "./scancodes.ts"
import type { Peripheral } from "../registry.ts"
export const KEY_MATRIX = [
    ["CapsShift", "Z", "X", "C", "V"],
    ["A", "S", "D", "F", "G"],
    ["Q", "W", "E", "R", "T"],
    ["1", "2", "3", "4", "5"],
    ["0", "9", "8", "7", "6"],
    ["P", "O", "I", "U", "Y"],
    ["Enter", "L", "K", "J", "H"],
    ["Space", "SymbolShift", "M", "N", "B"],
] as const
export type KeyboardMode = "matrix" | "ps2"
export interface KeyboardSnapshot {
    pressed: readonly string[]
    mode: KeyboardMode
    queued: number
    overflow: boolean
}
interface KeyboardSave {
    pressed: readonly string[]
    mode: KeyboardMode
    fifo: number[]
    overflow: boolean
}
export class MatrixKeyboard implements Peripheral<KeyboardSnapshot, { port: number }> {
    readonly type = "spectrum-keyboard"
    readonly id: string
    readonly configuration: { port: number }
    readonly ports: readonly number[]
    revision = 0
    private mode: KeyboardMode = "matrix"
    private fifo = new Uint8Array(256)
    private head = 0
    private count = 0
    private overflow = false
    private pressed = new Set<string>()
    private rows = new Uint8Array(8).fill(31)
    constructor(id: string, configuration: unknown) {
        const config = configuration as { port: number }
        if (!config || !Number.isInteger(config.port) || config.port < 0 || config.port > 255 || config.port === 0x60 || config.port === 0x64)
            throw new Error("Invalid keyboard port")
        this.id = id
        this.configuration = Object.freeze({ port: config.port })
        this.ports = [config.port, 0x60, 0x64]
    }
    read(port: number): number {
        const low = port & 255
        if (this.mode === "ps2") {
            if (low === 0x64) return (this.count ? 1 : 0) | (this.overflow ? 128 : 0)
            if (low !== 0x60 || !this.count) return 255
            const value = this.fifo[this.head]
            this.head = (this.head + 1) & 255
            this.count--
            this.revision++
            return value
        }
        if ((port & 255) !== this.configuration.port) return 255
        let value = 255
        for (let row = 0; row < 8; row++) if (!(port & (1 << (row + 8)))) value &= this.rows[row] | 224
        return value
    }
    write(_port: number, _value: number): void {}
    advance(_us: number): void {}
    reset(): void {
        if (!this.pressed.size && !this.count && !this.overflow) return
        this.pressed.clear()
        this.head = this.count = 0
        this.overflow = false
        this.rebuild()
    }
    input(event: unknown): void {
        const e = event as { type?: string; key?: string; down?: boolean; mode?: KeyboardMode }
        if (e?.type === "mode") {
            if (e.mode !== "matrix" && e.mode !== "ps2") throw new Error("Invalid keyboard mode")
            if (this.mode === e.mode) return
            this.mode = e.mode
            this.pressed.clear()
            this.head = this.count = 0
            this.overflow = false
            this.rebuild()
            return
        }
        if (e?.type === "release-all") {
            if (!this.pressed.size) return
            if (this.mode === "ps2") for (const key of this.pressed) this.enqueue(key, false)
            this.pressed.clear()
            this.rebuild()
            return
        }
        if (
            !e ||
            e.type !== "key" ||
            typeof e.key !== "string" ||
            typeof e.down !== "boolean" ||
            !KEY_MATRIX.some((row) => row.some((key) => key === e.key))
        )
            throw new Error("Invalid keyboard event")
        if (this.pressed.has(e.key) === e.down) return
        if (e.down) this.pressed.add(e.key)
        else this.pressed.delete(e.key)
        if (this.mode === "ps2") this.enqueue(e.key, e.down)
        this.rebuild()
    }
    private enqueue(key: string, down: boolean): void {
        const length = down ? 1 : 2
        if (this.count + length > 256) {
            this.overflow = true
            return
        }
        if (!down) {
            this.fifo[(this.head + this.count) & 255] = 0xf0
            this.count++
        }
        this.fifo[(this.head + this.count) & 255] = SET2[key]
        this.count++
    }
    snapshot(): KeyboardSnapshot {
        return { pressed: [...this.pressed].sort(), mode: this.mode, queued: this.count, overflow: this.overflow }
    }
    capture(): KeyboardSave {
        return {
            pressed: [...this.pressed],
            mode: this.mode,
            fifo: Array.from({ length: this.count }, (_, i) => this.fifo[(this.head + i) & 255]),
            overflow: this.overflow,
        }
    }
    restore(state: unknown): void {
        const saved = state as KeyboardSave
        if (!saved || !Array.isArray(saved.pressed) || saved.pressed.some((key) => !KEY_MATRIX.some((row) => row.some((k) => k === key))))
            throw new Error("Invalid keyboard state")
        if (
            (saved.mode !== "matrix" && saved.mode !== "ps2") ||
            !Array.isArray(saved.fifo) ||
            saved.fifo.length > 256 ||
            saved.fifo.some((v) => !Number.isInteger(v) || v < 0 || v > 255) ||
            typeof saved.overflow !== "boolean"
        )
            throw new Error("Invalid PS/2 state")
        this.mode = saved.mode
        this.head = 0
        this.count = saved.fifo.length
        this.fifo.fill(0)
        this.fifo.set(saved.fifo)
        this.overflow = saved.overflow
        this.pressed = new Set(saved.pressed)
        this.rebuild()
    }
    private rebuild(): void {
        this.rows.fill(31)
        for (let r = 0; r < 8; r++) for (let c = 0; c < 5; c++) if (this.pressed.has(KEY_MATRIX[r][c])) this.rows[r] &= ~(1 << c)
        this.revision++
    }
}
