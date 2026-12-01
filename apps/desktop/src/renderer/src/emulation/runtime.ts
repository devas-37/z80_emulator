import type { Delivery, EmulationRequest, EmulationResponse, ExecutionMode, ExecutionSettings, MemoryDelta } from "../../../shared/emulation"
import { defaultExecutionSettings } from "../../../shared/emulation.ts"
import { ExecutionEngine, validateMode } from "./engine.ts"
import { sameCpu, sameBus } from "./ui-state.ts"

export interface ExecutionClock {
    now(): number
    schedule(callback: () => void, delay: number): unknown
    cancel(handle: unknown): void
}
const clock: ExecutionClock = {
    now: () => performance.now(),
    schedule: (callback, delay) => setTimeout(callback, delay),
    cancel: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}
export function validateSettings(settings: ExecutionSettings): void {
    if (
        !["main", "worker"].includes(settings.environment) ||
        !Number.isFinite(settings.frequency) ||
        settings.frequency < 1 ||
        settings.frequency > 1000000 ||
        !Number.isFinite(settings.refreshRate) ||
        settings.refreshRate < 1 ||
        settings.refreshRate > 1000 ||
        !Number.isInteger(settings.historyCapacity) ||
        settings.historyCapacity < 16 ||
        settings.historyCapacity > 8192 ||
        typeof settings.historyEnabled !== "boolean"
    )
        throw new Error("Invalid execution settings")
}

/** Shared scheduler. Direct mode keeps RAM local; transport mode sends dirty pages with one delivery in flight. */
export class EmulationRuntime {
    private readonly engine = new ExecutionEngine()
    private timer: unknown
    private running = false
    private mode: ExecutionMode = "instruction"
    private period = 1000
    private deadline = 0
    private lastPublish = 0
    private settings = { ...defaultExecutionSettings }
    private cpuRevision = 0
    private busRevision = 0
    private previousCpu: import("@z80/cpu").CpuState | undefined
    private previousBus: import("../../../shared/emulation").BusSnapshot | undefined
    private sequence = 0
    private awaitingAck = 0
    private fullMemory = true
    private fullDevices = true
    private breakpoints = new Set<number>()
    private skipBreakpoint: number | undefined
    private metricAt = 0
    private metricT = 0
    private actualFrequency = 0
    private batchMs = 0

    private readonly emit: (response: EmulationResponse) => void
    private readonly clock: ExecutionClock
    private readonly transport: boolean
    constructor(emit: (response: EmulationResponse) => void, executionClock: ExecutionClock = clock, transport = false) {
        this.emit = emit
        this.clock = executionClock
        this.transport = transport
    }

    dispose(): void {
        this.pause()
        this.engine.devices.dispose()
    }

    handle(request: EmulationRequest): void {
        try {
            let checkpoint
            switch (request.command) {
                case "device-register":
                    this.engine.devices.create(request.deviceId, request.type, request.configuration)
                    break
                case "device-remove":
                    this.engine.devices.remove(request.deviceId)
                    break
                case "device-input":
                    this.engine.devices.input(request.deviceId, request.event)
                    break
                case "ack":
                    if (this.awaitingAck && request.sequence >= this.awaitingAck) this.awaitingAck = 0
                    return
                case "configure":
                    validateSettings(request.settings)
                    this.settings = { ...request.settings }
                    this.engine.configureHistory(this.settings.historyEnabled, this.settings.historyCapacity)
                    if (!request.id) return
                    break
                case "breakpoints":
                    if (!request.addresses.every((at) => Number.isInteger(at) && at >= 0 && at <= 65535)) throw new Error("Invalid breakpoint")
                    this.breakpoints = new Set(request.addresses)
                    break
                case "interrupt":
                    this.engine.interrupt(request.nonMaskable, request.data)
                    break
                case "capture":
                    this.pause()
                    checkpoint = this.engine.capture()
                    checkpoint.runtime = {
                        settings: { ...this.settings },
                        breakpoints: [...this.breakpoints],
                        mode: this.mode,
                        speed: 1000 / this.period / (this.mode === "t-state" || this.mode === "clk" ? 2 : 1),
                    }
                    break
                case "restore":
                    this.pause()
                    this.engine.restore(request.checkpoint)
                    if (request.checkpoint.runtime) {
                        this.breakpoints = new Set(request.checkpoint.runtime.breakpoints)
                        this.mode = request.checkpoint.runtime.mode
                        this.period = 1000 / request.checkpoint.runtime.speed / (this.mode === "t-state" || this.mode === "clk" ? 2 : 1)
                    }
                    this.fullMemory = true
                    break
                case "load":
                    this.engine.load(request.segments, request.entryPoint)
                    this.fullDevices = true
                    this.pause()
                    break
                case "reset":
                    this.engine.reset()
                    this.fullDevices = true
                    this.pause()
                    break
                case "pause":
                    this.pause()
                    break
                case "clock":
                    if (this.running) throw new Error("Pause before clock stepping")
                    this.engine.trackFlags = true
                    this.engine.clockEdge()
                    break
                case "step":
                    if (this.running) throw new Error("Pause before stepping")
                    this.engine.trackFlags = true
                    this.engine.step(request.mode)
                    break
                case "run":
                    this.run(request.mode, request.speed)
                    break
                case "snapshot":
                    this.fullMemory = true
                    break
                default:
                    throw new Error("Unknown emulation command")
            }
            this.publish(request.id, checkpoint)
        } catch (error) {
            this.fail(request.id, error)
        }
    }

    private run(mode: ExecutionMode, speed: number): void {
        validateMode(mode)
        if (!Number.isFinite(speed) || speed < 1 || speed > 1000000) throw new Error("Invalid execution speed")
        if (!this.engine.machine.loaded) throw new Error("No program loaded")
        this.pause()
        this.mode = mode
        this.engine.trackFlags = speed <= 100
        if (!this.engine.trackFlags) this.engine.flagChanges = {}
        this.period = 1000 / (mode === "clk" || mode === "t-state" ? speed * 2 : speed)
        this.running = true
        this.batchMs = 0
        this.deadline = this.clock.now() + this.period
        this.metricAt = this.clock.now()
        this.metricT = this.engine.snapshot(false).totalTStates
        this.skipBreakpoint = this.engine.machine.cpu.getState().pc
        this.schedule()
    }

    private schedule(): void {
        // Batch high frequencies at 4 ms; retain individual 500 ms edges at 1 T/s.
        const delay = Math.max(0, this.deadline - this.clock.now())
        this.timer = this.clock.schedule(() => this.advance(), delay === 0 ? 0 : Math.max(4, delay))
    }

    private advance(): void {
        if (!this.running) return
        const start = this.clock.now()
        try {
            let units = 0
            do {
                if (this.breakpoints.size && this.engine.atInstructionBoundary) {
                    const pc = this.engine.machine.cpu.getState().pc
                    if (this.breakpoints.has(pc) && pc !== this.skipBreakpoint) {
                        this.pause()
                        break
                    }
                }
                if (this.mode === "t-state" || this.mode === "clk") this.engine.clockEdge()
                else this.engine.step(this.mode)
                this.skipBreakpoint = undefined
                this.deadline += this.period
            } while (this.running && this.deadline <= this.clock.now() && ++units < 32768 && this.clock.now() - start < 4)
            this.batchMs = Math.max(this.batchMs, this.clock.now() - start)
            // Bound lag after a suspended tab, without blocking input to catch up indefinitely.
            if (this.clock.now() - this.deadline > 100) this.deadline = this.clock.now() + this.period
            if (!this.running || this.clock.now() - this.lastPublish >= 1000 / this.settings.refreshRate) this.publish(0)
            if (this.running) this.schedule()
        } catch (error) {
            this.pause()
            this.fail(0, error)
        }
    }

    private pause(): void {
        this.clock.cancel(this.timer)
        this.timer = undefined
        this.running = false
    }

    private publish(id: number, checkpoint?: import("../../../shared/emulation").EngineCheckpoint): void {
        // Control responses bypass throttling. Dirty pages remain pending until a delivery is actually sent.
        if (!id && this.running && this.transport && this.awaitingAck) return
        const snapshot = this.engine.snapshot(false)
        snapshot.flagTracking = this.running ? (this.engine.trackFlags ? "on" : "off") : "manual"
        const devices = this.engine.devices.collect(this.fullMemory || this.fullDevices)
        if (!this.previousCpu || !sameCpu(this.previousCpu, snapshot.cpu)) {
            this.cpuRevision++
            this.previousCpu = snapshot.cpu
        }
        if (!this.previousBus || !sameBus(this.previousBus, snapshot.bus)) {
            this.busRevision++
            this.previousBus = snapshot.bus
        }
        const now = this.clock.now()
        if (now - this.metricAt >= 200) {
            this.actualFrequency = ((snapshot.totalTStates - this.metricT) * 1000) / (now - this.metricAt)
            this.metricAt = now
            this.metricT = snapshot.totalTStates
        }
        const memoryChanges: MemoryDelta[] = []
        if (this.transport && !this.fullMemory) {
            for (let page = 0; page < 256; page++)
                if (this.engine.dirtyPages[page]) {
                    memoryChanges.push({ address: page * 256, bytes: snapshot.memory.slice(page * 256, (page + 1) * 256) })
                }
        }
        const { memory, ...state } = snapshot
        if (this.transport) state.devices = devices.entries
        const delivery: Delivery = {
            devices,
            sequence: ++this.sequence,
            cpuRevision: this.cpuRevision,
            busRevision: this.busRevision,
            state,
            fullMemory: this.transport && this.fullMemory ? memory.slice() : undefined,
            memoryChanges,
            activity: this.engine.activity(),
            memoryRevision: this.engine.memoryRevision,
            pageRevisions: this.engine.pageRevisions.slice(),
            metrics: { actualFrequency: this.actualFrequency, batchMs: this.batchMs, deliveries: this.sequence },
        }
        this.engine.acknowledgeActivity()
        this.engine.dirtyPages.fill(0)
        this.fullMemory = false
        this.fullDevices = false
        this.lastPublish = now
        if (this.transport && !id) this.awaitingAck = delivery.sequence
        // RAM is never serialized for ordinary worker deliveries. Direct consumers use the stable buffer.
        this.emit({
            id,
            success: true,
            snapshot: this.transport ? { ...state, memory: new Uint8Array(0) } : snapshot,
            running: this.running,
            delivery,
            checkpoint,
        })
    }

    private fail(id: number, error: unknown): void {
        this.emit({ id, success: false, error: error instanceof Error ? error.message : String(error) })
    }
}
