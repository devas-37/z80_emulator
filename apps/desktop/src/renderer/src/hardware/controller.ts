import type { MemorySegment } from "../../../shared/assembly"
import type { HardwareMemory, HardwareStatus, SerialAccess, UploadOptions } from "../../../shared/hardware"
import { SimpleProtocol, ProtocolError, FirmwareError, VerificationError } from "./protocol.ts"
import { RamProgrammer, CancelledError, planUpload, validateRange } from "./programmer.ts"
import { WebSerialTransport } from "./serial.ts"

/** One UART owner across modal openings. UI receives replacement values, never the port/protocol. */
export class HardwareController {
    private protocol: SimpleProtocol | undefined
    private disconnectCleanup: (() => void) | undefined
    private programmer: RamProgrammer | undefined
    private listeners = new Set<(status: HardwareStatus) => void>()
    private status: HardwareStatus = {
        connected: false,
        busy: false,
        bus: "unknown",
        phase: "Disconnected",
        completed: 0,
        total: 0,
        attempt: 0,
        canResume: false,
        canStart: false,
    }
    subscribe(listener: (status: HardwareStatus) => void): () => void {
        this.listeners.add(listener)
        listener(this.status)
        return () => this.listeners.delete(listener)
    }
    private update(patch: Partial<HardwareStatus>): void {
        this.status = Object.freeze({ ...this.status, ...patch })
        for (const listener of this.listeners) listener(this.status)
    }
    async connect(portName: () => string = () => "Serial programmer"): Promise<void> {
        if (this.status.busy || this.status.connected) throw new Error("Hardware connection is already active")
        const serial = (navigator as Navigator & { serial?: SerialAccess }).serial
        if (!serial) throw new Error("Web Serial is unavailable in this Electron renderer")
        this.update({ busy: true, phase: "Choose a serial port", completed: 0, total: 0, attempt: 0 })
        let opened: import("../../../shared/hardware").SerialDevice | undefined
        try {
            const port = await serial.requestPort()
            this.update({ portName: portName() })
            this.update({ phase: "Opening 115200 baud · waiting for programmer boot" })
            await port.open({ baudRate: 115200, dataBits: 8, stopBits: 1, parity: "none", flowControl: "none" })
            opened = port
            // Firmware's bootloader allowance; do not toggle DTR/RTS or send execution bytes.
            await new Promise((resolve) => setTimeout(resolve, 1500))
            this.protocol = new SimpleProtocol(new WebSerialTransport(port))
            this.programmer = new RamProgrammer(this.protocol, (patch) => this.update(patch))
            await this.programmer.initialize()
            const disconnected = (event: Event) => {
                if (event.target !== port && (event as Event & { port?: unknown }).port !== port) return
                this.programmer?.cancel()
                void this.protocol?.close().catch(() => {})
                this.disconnectCleanup?.()
                this.disconnectCleanup = undefined
                this.update({
                    connected: false,
                    bus: "unknown",
                    canResume: false,
                    canStart: false,
                    phase: "Serial device disconnected · CPU state unconfirmed",
                })
            }
            serial.addEventListener("disconnect", disconnected)
            this.disconnectCleanup = () => serial.removeEventListener("disconnect", disconnected)
            this.update({ connected: true, phase: "Simple v2 connected · 115200 8N1" })
        } catch (error) {
            if (this.protocol) await this.protocol.close().catch(() => {})
            else if (opened) await opened.close().catch(() => {})
            this.programmer = undefined
            this.protocol = undefined
            this.update({ connected: false, phase: error instanceof Error ? error.message : String(error) })
            throw error
        } finally {
            this.update({ busy: false })
        }
    }
    cancel(): void {
        this.programmer?.cancel()
    }
    async disconnect(): Promise<void> {
        if (this.status.busy) throw new Error("Cancel and wait for the active operation before disconnecting")
        this.disconnectCleanup?.()
        this.disconnectCleanup = undefined
        await this.protocol?.close().catch(() => {})
        this.protocol = undefined
        this.programmer = undefined
        this.update({ connected: false, canResume: false, canStart: false, phase: "Disconnected · no reset/release sent" })
    }
    async read(address: number, length: number, release: boolean): Promise<HardwareMemory> {
        validateRange(address, length)
        return this.perform(async (programmer) => {
            const memory = await programmer.read(address, length, release)
            this.update({ phase: `Read ${length} bytes · CPU ${programmer.bus}` })
            return memory
        })
    }
    async upload(segments: MemorySegment[], options: UploadOptions): Promise<HardwareMemory[]> {
        const plan = planUpload(segments, options)
        return this.perform(async (programmer) => {
            await programmer.upload(plan, options)
            if (!options.readAfterUpload) {
                this.update({ phase: `Upload verified · CPU ${programmer.bus}` })
                return []
            }
            const snapshots: HardwareMemory[] = []
            const release = programmer.bus === "released"
            try {
                for (const segment of plan.segments) snapshots.push(await programmer.read(segment.address, segment.bytes.length, release))
                this.update({ phase: `Upload verified · program segments read · CPU ${programmer.bus}` })
                return snapshots
            } catch (error) {
                throw new Error(`Upload verified; subsequent RAM read failed: ${error instanceof Error ? error.message : String(error)}`, {
                    cause: error,
                })
            }
        })
    }
    async resume(reset: boolean): Promise<void> {
        await this.perform(async (programmer) => {
            await programmer.handover(reset)
            this.update({ phase: reset ? "CPU reset and started at $0000" : "CPU resumed" })
        })
    }
    private async perform<T>(operation: (programmer: RamProgrammer) => Promise<T>): Promise<T> {
        if (!this.programmer || !this.status.connected || this.status.busy)
            throw new Error("Connect the programmer and wait for the current operation")
        this.programmer.beginOperation()
        this.update({ busy: true, completed: 0, total: 0, attempt: 0 })
        try {
            return await operation(this.programmer)
        } catch (error) {
            const source = error instanceof Error && error.cause ? error.cause : error
            // A cancelled operation or exhausted verified mismatch keeps the existing hold/session.
            if (
                !(source instanceof CancelledError) &&
                (source instanceof ProtocolError ||
                    source instanceof FirmwareError ||
                    !(source instanceof Error) ||
                    !(source instanceof VerificationError))
            ) {
                this.disconnectCleanup?.()
                this.disconnectCleanup = undefined
                await this.protocol?.close().catch(() => {})
                this.protocol = undefined
                this.programmer = undefined
                this.update({ connected: false, bus: "unknown", canResume: false, canStart: false })
            }
            this.update({ phase: error instanceof Error ? error.message : String(error) })
            throw error
        } finally {
            this.update({ busy: false })
        }
    }
}
export const hardware = new HardwareController()
