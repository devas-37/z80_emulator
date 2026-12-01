import type { MemorySegment } from "../../../shared/assembly"
import type { HardwareBus, HardwareMemory, HardwareStatus, UploadOptions } from "../../../shared/hardware"
import { FirmwareError, ProtocolError, SimpleProtocol, VerificationError } from "./protocol.ts"

export class CancelledError extends Error {
    constructor() {
        super("Operation cancelled; no further reset/release will be sent")
    }
}
export interface UploadPlan {
    address: number
    segments: { address: number; bytes: Uint8Array }[]
    programBytes: number
}
export function planUpload(segments: MemorySegment[], options: UploadOptions): UploadPlan {
    if (
        !options ||
        typeof options.reset !== "boolean" ||
        typeof options.release !== "boolean" ||
        (options.readAfterUpload !== undefined && typeof options.readAfterUpload !== "boolean")
    )
        throw new Error("Invalid upload options")
    if (!Array.isArray(segments) || !segments.length) throw new Error("Build a program before uploading")
    const sorted = segments
        .map((segment) => {
            if (
                !segment ||
                !Number.isInteger(segment.address) ||
                segment.address < 0 ||
                !Array.isArray(segment.bytes) ||
                !segment.bytes.length ||
                segment.address + segment.bytes.length > 65536 ||
                !segment.bytes.every((value) => Number.isInteger(value) && value >= 0 && value <= 255)
            )
                throw new Error("Invalid program memory segment")
            return { address: segment.address, bytes: Uint8Array.from(segment.bytes) }
        })
        .sort((a, b) => a.address - b.address)
    const address = sorted[0]!.address
    if (options.reset && address !== 0) throw new Error("Reset/start begins at $0000. Build an image at ORG $0000 or turn off Reset CPU.")
    let end = address,
        programBytes = 0
    for (const segment of sorted) {
        if (segment.address < end) throw new Error("Overlapping program memory segments")
        end = segment.address + segment.bytes.length
        programBytes += segment.bytes.length
    }
    return { address, segments: sorted, programBytes }
}
export function validateRange(address: number, length: number): void {
    if (!Number.isInteger(address) || address < 0 || address > 65535 || !Number.isInteger(length) || length < 1 || address + length > 65536)
        throw new Error("Memory range must fit $0000–$FFFF")
}
function location(address: number): string {
    return `$${address.toString(16).padStart(4, "0")}`
}

/** Firmware semantics, independent of Svelte and the serial transport. No execution commands in cleanup. */
export class RamProgrammer {
    private readonly protocol: SimpleProtocol
    private readonly update: (status: Partial<HardwareStatus>) => void
    private cancelled = false
    bus: HardwareBus = "unknown"
    canResume = false
    canStart = false
    constructor(protocol: SimpleProtocol, update: (status: Partial<HardwareStatus>) => void = () => {}) {
        this.protocol = protocol
        this.update = update
    }
    async initialize(): Promise<void> {
        this.bus = (["released", "requesting", "held", "fault"] as const)[await this.protocol.hello()]!
        this.update({ bus: this.bus })
        if (this.bus === "fault") throw new Error("Firmware reports a latched bus fault. Inspect hardware before reconnecting.")
    }
    cancel(): void {
        this.cancelled = true
    }
    beginOperation(): void {
        this.cancelled = false
    }
    private check(): void {
        if (this.cancelled) throw new CancelledError()
    }
    private held(trustedRead = false): void {
        if (trustedRead && this.bus === "released") {
            this.canResume = true
            this.canStart = false
        }
        this.bus = "held"
        this.update({ bus: this.bus, canResume: this.canResume, canStart: this.canStart })
    }
    async read(address: number, length: number, release: boolean): Promise<HardwareMemory> {
        validateRange(address, length)
        const wasReleased = this.bus === "released"
        this.update({ phase: "Reading RAM", completed: 0, total: length })
        const bytes = await this.readRaw(address, length, (completed) => this.update({ completed }))
        if (wasReleased) {
            this.canResume = true
            this.canStart = false
        }
        // A read never clears a pre-existing dirty/unknown hold, even after reconnect.
        if (release && wasReleased) {
            this.check()
            await this.handover(false)
        }
        this.update({ canResume: this.canResume, canStart: this.canStart })
        return { address, bytes }
    }
    private async readRaw(address: number, length: number, progress: (completed: number) => void): Promise<Uint8Array> {
        const bytes = new Uint8Array(length)
        for (let offset = 0; offset < length; offset += 16) {
            this.check()
            const at = address + offset,
                count = Math.min(16, length - offset)
            const result = await this.protocol.exchange("D", new Uint8Array([at & 255, at >>> 8, count]))
            if (result.length !== count) throw new ProtocolError("Memory read response has the wrong length")
            this.held(true)
            bytes.set(result, offset)
            progress(offset + count)
        }
        return bytes
    }
    async upload(plan: UploadPlan, options: UploadOptions): Promise<void> {
        // Each BEGIN targets only emitted bytes. The bus remains held across segments.
        // Firmware R checks the latest BEGIN origin, so write the $0000 segment last.
        const zero = plan.segments.find((segment) => segment.address === 0)
        const segments = zero ? [...plan.segments.filter((segment) => segment !== zero), zero] : plan.segments
        for (let attempt = 1; attempt <= 10; attempt++) {
            this.check()
            this.canResume = this.canStart = false
            this.update({ phase: "Uploading and verifying RAM", attempt, completed: 0, total: plan.programBytes, canResume: false, canStart: false })
            let completed = 0
            try {
                for (const segment of segments) {
                    this.check()
                    const begin = new Uint8Array(6)
                    const view = new DataView(begin.buffer)
                    view.setUint16(0, segment.address, true)
                    view.setUint32(2, segment.bytes.length, true)
                    if ((await this.protocol.exchange("B", begin)).length) throw new ProtocolError("Unexpected BEGIN payload")
                    this.held()
                    for (let offset = 0; offset < segment.bytes.length; offset += 16) {
                        this.check()
                        const at = segment.address + offset,
                            block = segment.bytes.subarray(offset, offset + 16)
                        const payload = new Uint8Array(block.length + 2)
                        payload.set([at & 255, at >>> 8])
                        payload.set(block, 2)
                        let actual: Uint8Array
                        try {
                            actual = await this.protocol.exchange("W", payload)
                        } catch (error) {
                            if (error instanceof FirmwareError && error.status === 3) {
                                const data = error.data,
                                    mismatch = (data[0] ?? 0) | ((data[1] ?? 0) << 8)
                                if (
                                    data.length !== 4 ||
                                    mismatch < at ||
                                    mismatch >= at + block.length ||
                                    data[2] !== block[mismatch - at] ||
                                    data[2] === data[3]
                                )
                                    throw new ProtocolError("Malformed verification mismatch response")
                                throw new VerificationError(`RAM mismatch at ${location(mismatch)}: expected ${data[2]}, read ${data[3]}`)
                            }
                            throw error
                        }
                        if (actual.length !== block.length) throw new ProtocolError("Write readback has the wrong length")
                        const mismatch = block.findIndex((value, i) => actual[i] !== value)
                        if (mismatch >= 0) throw new VerificationError(`RAM mismatch at ${location(at + mismatch)}`)
                        completed += block.length
                        this.update({ completed })
                    }
                }
                this.check()
                if ((await this.protocol.exchange("F")).length) throw new ProtocolError("Unexpected FINISH payload")
                this.canResume = true
                this.canStart = plan.address === 0
                this.update({ canResume: true, canStart: this.canStart })
                break
            } catch (error) {
                if (!(error instanceof VerificationError) || attempt === 10) throw error
                // Identified mismatch only: retry every program segment on the retained bus grant.
            }
        }
        this.check()
        if (options.reset || options.release) await this.handover(options.reset)
    }
    async handover(reset: boolean): Promise<void> {
        if (!this.canResume || (reset && !this.canStart)) throw new Error("No verified upload is authorized for this execution action")
        this.update({ phase: reset ? "Reset/start at $0000" : "Releasing CPU" })
        let result: Uint8Array
        try {
            result = await this.protocol.exchange(reset ? "R" : "E")
        } catch (error) {
            if (error instanceof FirmwareError) throw error
            throw new Error(
                `${reset ? "Reset/start" : "Release"} acknowledgement missing; CPU execution state is unconfirmed. Do not retry automatically.`,
                { cause: error },
            )
        }
        if (result.length) throw new ProtocolError("Unexpected handover payload; CPU execution state is unconfirmed")
        this.bus = "released"
        this.canResume = this.canStart = false
        this.update({ bus: this.bus, canResume: false, canStart: false })
    }
}
