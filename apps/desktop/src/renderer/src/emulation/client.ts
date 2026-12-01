import { DeviceMirror } from "@z80/devices"
import type {
    ReadonlyExecutionSnapshot,
    Delivery,
    EmulationCommand,
    EmulationResponse,
    ExecutionEnvironment,
    ExecutionMode,
    ExecutionSettings,
    ExecutionSnapshot,
} from "../../../shared/emulation"
import { defaultExecutionSettings } from "../../../shared/emulation.ts"
import type { MemorySegment } from "../../../shared/assembly"
import { EmulationRuntime, validateSettings } from "./runtime.ts"
import { sameCpu, sameBus } from "./ui-state.ts"

interface PendingRequest {
    resolve(result: Extract<EmulationResponse, { success: true }>): void
    reject(error: Error): void
}
/** CPU, bus and RAM stay outside Svelte proxies. All mutations enter through this controller. */
export class EmulationClient {
    private deviceMirror = new DeviceMirror()
    private worker: Worker | undefined
    private local: EmulationRuntime | undefined
    private settings: ExecutionSettings
    private sequence = 0
    private lastDelivery = 0
    private pending = new Map<number, PendingRequest>()
    private stopped = false
    private mirror: Uint8Array | undefined
    private directResponse: EmulationResponse | undefined
    private frame: number | undefined
    private queued: Extract<EmulationResponse, { success: true }> | undefined
    private lastCpu: ExecutionSnapshot["cpu"] | undefined
    private lastBus: ExecutionSnapshot["bus"] | undefined
    private breakpoints: number[] = []
    private switching = false

    private readonly onSnapshot: (snapshot: ReadonlyExecutionSnapshot, running: boolean, delivery?: Delivery) => void
    private readonly onError: (error: Error) => void
    constructor(
        onSnapshot: (snapshot: ReadonlyExecutionSnapshot, running: boolean, delivery?: Delivery) => void,
        onError: (error: Error) => void,
        settings = defaultExecutionSettings,
    ) {
        this.onSnapshot = onSnapshot
        this.onError = onError
        validateSettings(settings)
        this.settings = { ...settings }
        this.initialize()
    }

    get environment(): ExecutionEnvironment {
        return this.settings.environment
    }
    snapshot(): Promise<ReadonlyExecutionSnapshot> {
        return this.request({ command: "snapshot" })
    }
    clock(): Promise<ReadonlyExecutionSnapshot> {
        return this.request({ command: "clock" })
    }
    step(mode: ExecutionMode): Promise<ReadonlyExecutionSnapshot> {
        return this.request({ command: "step", mode })
    }
    // Run frequency is always T/s; the toolbar mode selects manual stepping granularity only.
    run(_mode: ExecutionMode, speed: number): Promise<ReadonlyExecutionSnapshot> {
        return this.request({ command: "run", mode: "t-state", speed })
    }
    pause(): Promise<ReadonlyExecutionSnapshot> {
        return this.request({ command: "pause" })
    }
    reset(): Promise<ReadonlyExecutionSnapshot> {
        return this.request({ command: "reset" })
    }
    load(segments: MemorySegment[], entryPoint: number): Promise<ReadonlyExecutionSnapshot> {
        return this.request({ command: "load", segments, entryPoint })
    }
    deviceInput(deviceId: string, event: unknown) {
        return this.request({ command: "device-input", deviceId, event })
    }
    registerDevice(deviceId: string, type: string, configuration: unknown) {
        return this.request({ command: "device-register", deviceId, type, configuration })
    }
    removeDevice(deviceId: string) {
        return this.request({ command: "device-remove", deviceId })
    }
    interrupt(nonMaskable = true, data = 255): Promise<ReadonlyExecutionSnapshot> {
        return this.request({ command: "interrupt", nonMaskable, data })
    }
    async setBreakpoints(addresses: number[]): Promise<void> {
        await this.request({ command: "breakpoints", addresses })
        this.breakpoints = [...addresses]
    }

    async configure(settings: ExecutionSettings): Promise<void> {
        validateSettings(settings)
        if (this.switching) throw new Error("Execution mode switch already in progress")
        if (settings.environment === this.settings.environment) {
            await this.request({ command: "configure", settings })
            this.settings = { ...settings }
            return
        }
        this.switching = true
        try {
            // Capture pauses first and refuses an unserializable suspended instruction.
            await this.dispatch({ command: "pause" })
            const saved = await this.dispatch({ command: "capture" })
            if (!saved.checkpoint) throw new Error("Missing execution checkpoint")
            const oldSettings = this.settings
            this.disposeEnvironment()
            this.settings = { ...settings }
            this.lastDelivery = 0
            this.deviceMirror.clear()
            try {
                this.initialize()
                await this.dispatch({ command: "configure", settings })
                await this.dispatch({ command: "restore", checkpoint: saved.checkpoint })
                await this.dispatch({ command: "breakpoints", addresses: this.breakpoints })
            } catch (error) {
                this.disposeEnvironment()
                this.settings = oldSettings
                this.lastDelivery = 0
                this.deviceMirror.clear()
                this.initialize()
                await this.dispatch({ command: "configure", settings: oldSettings })
                await this.dispatch({ command: "restore", checkpoint: saved.checkpoint })
                await this.dispatch({ command: "breakpoints", addresses: this.breakpoints })
                throw error
            }
        } finally {
            this.switching = false
        }
    }

    destroy(): void {
        this.stopped = true
        this.disposeEnvironment()
        this.rejectPending(new Error("Emulation controller stopped"))
    }

    private initialize(): void {
        if (this.settings.environment === "main") {
            this.mirror = undefined
            this.local = new EmulationRuntime((result) => this.receive(result))
            this.local.handle({ command: "configure", settings: this.settings, id: 0 })
        } else {
            this.mirror ??= new Uint8Array(65536)
            this.worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" })
            this.worker.onmessage = (event: MessageEvent<EmulationResponse>) => this.receive(event.data)
            this.worker.onerror = () => this.fail(new Error("Emulation worker failed"))
            this.worker.onmessageerror = () => this.fail(new Error("Invalid emulation worker response"))
            this.worker.postMessage({ command: "configure", settings: this.settings, id: 0 })
        }
    }

    private disposeEnvironment(): void {
        this.local?.dispose()
        this.local = undefined
        if (this.worker) {
            this.worker.onmessage = null
            this.worker.terminate()
            this.worker = undefined
        }
        if (this.frame !== undefined) cancelAnimationFrame(this.frame)
        this.frame = undefined
        this.queued = undefined
    }

    private async request(command: EmulationCommand): Promise<ReadonlyExecutionSnapshot> {
        if (this.switching) throw new Error("Execution mode switch in progress")
        return (await this.dispatch(command)).snapshot
    }

    private dispatch(command: EmulationCommand): Promise<Extract<EmulationResponse, { success: true }>> {
        if (this.stopped) return Promise.reject(new Error("Emulation controller stopped"))
        const id = ++this.sequence
        if (this.local) {
            // Synchronous direct call: no messages, serialization, RAM mirror or pending request queue.
            this.directResponse = undefined
            this.local.handle({ ...command, id })
            const result = this.directResponse as EmulationResponse | undefined
            if (!result) return Promise.reject(new Error("Missing controller response"))
            return result.success ? Promise.resolve(result) : Promise.reject(new Error(result.error))
        }
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject })
            try {
                this.worker!.postMessage({ ...command, id })
            } catch (error) {
                this.pending.delete(id)
                reject(error)
            }
        })
    }

    private receive(result: EmulationResponse): void {
        if (this.stopped) return
        this.directResponse = result
        const pending = this.pending.get(result.id)
        this.pending.delete(result.id)
        if (!result.success) {
            const error = new Error(result.error)
            if (pending) pending.reject(error)
            else if (!result.id) this.onError(error)
            return
        }
        const delivery = result.delivery
        if (delivery) {
            if (delivery.sequence <= this.lastDelivery) {
                pending?.reject(new Error("Stale emulator delivery"))
                return
            }
            this.lastDelivery = delivery.sequence
            if (this.worker) {
                if (delivery.fullMemory) this.mirror!.set(delivery.fullMemory)
                for (const delta of delivery.memoryChanges) this.mirror!.set(delta.bytes, delta.address)
                this.deviceMirror.apply(delivery.devices, delivery.sequence)
                result.snapshot = { ...delivery.state, devices: this.deviceMirror.snapshot(), memory: this.mirror! }
            }
        }
        if (this.queued?.delivery && delivery) {
            // Coalesce activity summaries; memory deltas were already applied in receive order.
            const previous = this.queued.delivery.activity.sinceLast
            const current = delivery.activity.sinceLast
            current.edges += previous.edges
            current.drivenEdges += previous.drivenEdges
            current.signals |= previous.signals
        }
        if (result.id || !result.running) {
            // Manual operations update immediately and supersede a pending visual frame.
            if (this.frame !== undefined) cancelAnimationFrame(this.frame)
            this.frame = undefined
            this.queued = undefined
            this.present(result)
            pending?.resolve(result)
        } else {
            this.queued = result
            if (this.frame === undefined)
                this.frame = requestAnimationFrame(() => {
                    this.frame = undefined
                    const latest = this.queued
                    this.queued = undefined
                    if (latest) this.present(latest)
                })
        }
    }

    private present(result: Extract<EmulationResponse, { success: true }>): void {
        // Keep unchanged subsystem references stable, avoiding broad reactive invalidations.
        if (this.lastCpu && sameCpu(this.lastCpu, result.snapshot.cpu)) result.snapshot.cpu = this.lastCpu
        else this.lastCpu = result.snapshot.cpu
        if (this.lastBus && sameBus(this.lastBus, result.snapshot.bus)) result.snapshot.bus = this.lastBus
        else this.lastBus = result.snapshot.bus
        Object.freeze(result.snapshot.cpu.flags)
        Object.freeze(result.snapshot.cpu.flags_prime)
        Object.freeze(result.snapshot.cpu)
        Object.freeze(result.snapshot.bus.signals)
        Object.freeze(result.snapshot.bus)
        this.onSnapshot(result.snapshot, result.running, result.delivery)
        // Acknowledgement follows consumption; at most one automatic worker snapshot is in flight.
        if (this.worker && result.delivery) this.worker.postMessage({ command: "ack", sequence: result.delivery.sequence, id: 0 })
    }

    private fail(error: Error): void {
        this.disposeEnvironment()
        this.rejectPending(error)
        if (this.switching) return
        this.stopped = true
        this.onError(error)
    }
    private rejectPending(error: Error): void {
        for (const pending of this.pending.values()) pending.reject(error)
        this.pending.clear()
    }
}
