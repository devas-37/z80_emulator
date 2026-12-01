import Z80 from "./Z80.js"
import { SRAM } from "./sram.js"

/** Owns RAM and CPU independently of UI; suitable for a Web Worker. */
export class Machine {
    constructor() {
        this.ram = new SRAM()
        this.bus = {
            mem_read: (address) => this.ram.read(address),
            mem_write: (address, value) => this.ram.write(address, value),
            io_read: () => 0xff,
            io_write: () => {},
        }
        this.cpu = new Z80(this.bus)
        this.cpu.reset()
        this.initialState = this.cpu.getState()
        this.loaded = false
    }
    load(segments, entryPoint, captureSnapshot = true) {
        if (!Array.isArray(segments) || !segments.length || !Number.isInteger(entryPoint) || entryPoint < 0 || entryPoint > 0xffff)
            throw new RangeError("Invalid program")
        const image = new Uint8Array(this.ram.sram.length)
        const written = new Set()
        for (const segment of segments) {
            if (
                !Number.isInteger(segment.address) ||
                segment.address < 0 ||
                !Array.isArray(segment.bytes) ||
                !segment.bytes.length ||
                segment.address + segment.bytes.length > 65536
            )
                throw new RangeError("Segment exceeds RAM")
            for (let i = 0; i < segment.bytes.length; i++) {
                const value = segment.bytes[i],
                    at = segment.address + i
                if (!Number.isInteger(value) || value < 0 || value > 255 || written.has(at))
                    throw new RangeError("Invalid or overlapping program bytes")
                written.add(at)
                image[at] = value
            }
        }
        if (!written.has(entryPoint)) throw new RangeError("Entry point is outside loaded segments")
        // Commit only after all segments and entry point have been validated.
        this.ram.sram.set(image)
        this.cpu.setState({ ...this.initialState, pc: entryPoint })
        this.loaded = true
        this.entryPoint = entryPoint
        if (captureSnapshot) return this.snapshot()
    }
    step() {
        if (!this.loaded) throw new Error("No program loaded")
        this.cpu.run_instruction()
        return this.snapshot()
    }
    reset(captureSnapshot = true) {
        if (!this.loaded) throw new Error("No program loaded")
        // Desktop reset restores all registers to the same state as a fresh load.
        this.cpu.setState({ ...this.initialState, pc: this.entryPoint })
        if (captureSnapshot) return this.snapshot()
    }
    snapshot() {
        return { memory: this.ram.sram.slice(), cpu: this.cpu.getState(), loaded: this.loaded }
    }
}
