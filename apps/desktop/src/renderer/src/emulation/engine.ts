import { observedInstruction } from "../utils/flag-reasons.ts"
import type { FlagChanges } from "../../../shared/emulation"
import { Machine } from "@z80/cpu"
import { createDeviceRegistry } from "@z80/devices"
import type { BusOperation } from "@z80/cpu"
import type { MemorySegment } from "../../../shared/assembly"
import type { BusActivity, EngineCheckpoint, BusSnapshot, ExecutionMode, ExecutionSnapshot } from "../../../shared/emulation"

const signalNames = ["MREQ", "IORQ", "RD", "WR", "M1", "RFSH", "HALT", "CLK", "WAIT"] as const

const durations: Record<BusOperation["kind"], number> = {
    fetch: 4,
    "memory-read": 3,
    "memory-write": 3,
    "io-read": 4,
    "io-write": 4,
    internal: 1,
    "nmi-ack": 5,
    "interrupt-ack": 7,
}

export function validateMode(mode: ExecutionMode): void {
    if (!["instruction", "machine-cycle", "t-state", "clk"].includes(mode)) {
        throw new Error("Invalid execution mode")
    }
}

/** Drives one suspended CPU generator. Changing granularity never restarts an instruction. */
export class ExecutionEngine {
    readonly machine = new Machine()
    readonly devices = createDeviceRegistry()
    private iterator: ReturnType<Machine["cpu"]["instruction_steps"]> | undefined
    private operation: BusOperation | undefined
    private elapsed = 0
    private clockHigh = false
    private haltAsserted = false
    private cycle = 0
    private cycleTState = 0
    private sampled: number | undefined
    private totalTStates = 0
    private instructions = 0
    private instructionAddress = 0
    private executingInstruction = false
    private pendingInterrupt: EngineCheckpoint["pendingInterrupt"]
    private bus: BusSnapshot = this.idleBus()

    readonly dirtyPages = new Uint8Array(256)
    readonly pageRevisions = new Uint32Array(256)
    memoryRevision = 0
    private history = new Float64Array(512 * 5)
    private historyHead = 0
    private historySize = 0
    private historyEnabled = true
    private halfCycles = 0
    private lastData: number | null = null
    private lastAddress: number | null = null
    private dropped = 0
    private activityEdges = 0
    private drivenEdges = 0
    private activeSignals = 0

    constructor() {
        this.machine.bus.io_write = (port, value) => this.devices.write(port, value)
        this.machine.bus.io_read = (port) => this.devices.read(port)
        this.machine.bus.mem_write = (address, value) => {
            const at = address & 0xffff
            if (this.machine.ram.read(at) === (value & 255)) return
            this.machine.ram.write(at, value)
            this.dirtyPages[at >>> 8] = 1
            this.pageRevisions[at >>> 8]++
            this.memoryRevision++
        }
    }

    configureHistory(enabled: boolean, capacity: number): void {
        if (this.history.length !== capacity * 5) {
            const prior = this.activity().transitions
            this.history = new Float64Array(capacity * 5)
            const keep = prior.subarray(Math.max(0, prior.length - this.history.length))
            this.dropped += (prior.length - keep.length) / 5
            this.history.set(keep)
            this.historySize = keep.length / 5
            this.historyHead = this.historySize % capacity
        }
        this.historyEnabled = enabled
        if (!enabled) {
            this.dropped += this.historySize
            this.historySize = this.historyHead = 0
        }
    }

    activity(): BusActivity {
        const transitions = new Float64Array(this.historySize * 5)
        const capacity = this.history.length / 5
        const start = ((this.historyHead - this.historySize + capacity) % capacity) * 5
        const firstLength = Math.min(transitions.length, this.history.length - start)
        transitions.set(this.history.subarray(start, start + firstLength))
        if (firstLength < transitions.length) transitions.set(this.history.subarray(0, transitions.length - firstLength), firstLength)
        return {
            transitions,
            lastData: this.lastData,
            lastAddress: this.lastAddress,
            edges: this.halfCycles,
            dropped: this.dropped,
            sinceLast: { edges: this.activityEdges, drivenEdges: this.drivenEdges, signals: this.activeSignals },
        }
    }

    acknowledgeActivity(): void {
        this.activityEdges = this.drivenEdges = this.activeSignals = 0
    }

    private recordBus(): void {
        this.halfCycles++
        this.activityEdges++
        if (this.bus.dataDriven) {
            this.drivenEdges++
            this.lastData = this.bus.data
            this.lastAddress = this.bus.address
        }
        let mask = 0
        for (let i = 0; i < signalNames.length; i++) if (this.bus.signals[signalNames[i]]) mask |= 1 << i
        this.activeSignals |= mask
        if (!this.historyEnabled) return
        const at = this.historyHead * 5
        this.history[at] = this.halfCycles
        this.history[at + 1] = this.bus.address
        this.history[at + 2] = this.bus.data
        this.history[at + 3] = mask
        this.history[at + 4] = Number(this.bus.dataDriven)
        this.historyHead = (this.historyHead + 1) % (this.history.length / 5)
        if (this.historySize < this.history.length / 5) this.historySize++
        else this.dropped++
    }

    interrupt(nonMaskable: boolean, data: number): void {
        if (typeof nonMaskable !== "boolean" || !Number.isInteger(data) || data < 0 || data > 255) throw new Error("Invalid interrupt")
        this.pendingInterrupt = { nonMaskable, data }
    }

    capture(): EngineCheckpoint {
        if (this.iterator || this.clockHigh)
            throw new Error(
                "Pause at an instruction boundary before switching execution mode. Use CLK or T-State stepping to finish the current instruction.",
            )
        return {
            devices: this.devices.capture(),
            cpu: this.machine.cpu.getState(),
            memory: this.machine.ram.sram.slice(),
            loaded: this.machine.loaded,
            entryPoint: this.machine.entryPoint ?? 0,
            bus: { ...this.bus, signals: { ...this.bus.signals } },
            totalTStates: this.totalTStates,
            flagChanges: this.flagChanges,
            instructions: this.instructions,
            activity: this.activity(),
            pendingInterrupt: this.pendingInterrupt ? { ...this.pendingInterrupt } : undefined,
        }
    }

    restore(saved: EngineCheckpoint): void {
        this.clearExecution()
        this.flagChanges = saved.flagChanges ?? {}
        this.devices.restore(saved.devices)
        this.machine.ram.sram.set(saved.memory)
        this.machine.cpu.setState(saved.cpu)
        this.haltAsserted = saved.cpu.halted
        this.machine.loaded = saved.loaded
        this.machine.entryPoint = saved.entryPoint
        this.bus = { ...saved.bus, signals: { ...saved.bus.signals } }
        this.pendingInterrupt = saved.pendingInterrupt ? { ...saved.pendingInterrupt } : undefined
        this.totalTStates = saved.totalTStates
        this.instructions = saved.instructions
        this.cycle = saved.bus.machineCycle
        this.cycleTState = saved.bus.tState
        this.halfCycles = saved.activity.edges
        this.lastData = saved.activity.lastData
        this.lastAddress = saved.activity.lastAddress
        this.dropped = saved.activity.dropped + Math.max(0, (saved.activity.transitions.length - this.history.length) / 5)
        this.activityEdges = saved.activity.sinceLast.edges
        this.drivenEdges = saved.activity.sinceLast.drivenEdges
        this.activeSignals = saved.activity.sinceLast.signals
        const keep = saved.activity.transitions.subarray(Math.max(0, saved.activity.transitions.length - this.history.length))
        this.history.set(keep)
        this.historySize = keep.length / 5
        this.historyHead = this.historySize % (this.history.length / 5)
        this.markMemory()
    }

    private markMemory(): void {
        this.dirtyPages.fill(1)
        for (let i = 0; i < 256; i++) this.pageRevisions[i]++
        this.memoryRevision++
    }

    get atInstructionBoundary(): boolean {
        return !this.iterator && !this.clockHigh
    }

    get halted(): boolean {
        return !this.iterator && this.haltAsserted
    }

    load(segments: MemorySegment[], entryPoint: number): void {
        // Machine.load validates before committing. A rejected load preserves the suspended generator.
        const previousMemory = this.machine.ram.sram.slice()
        this.machine.load(segments, entryPoint, false)
        const changedPages = new Set<number>()
        for (let address = 0; address < previousMemory.length; address++) {
            if (previousMemory[address] !== this.machine.ram.read(address)) changedPages.add(address >>> 8)
        }
        this.devices.reset()
        this.clearExecution()
        for (const page of changedPages) {
            this.dirtyPages[page] = 1
            this.pageRevisions[page]++
        }
        if (changedPages.size) this.memoryRevision++
    }

    reset(): void {
        this.machine.reset(false)
        this.devices.reset()
        this.clearExecution()
    }

    flagChanges: FlagChanges = {}
    private tracking = true
    get trackFlags() {
        return this.tracking
    }
    set trackFlags(value: boolean) {
        this.tracking = value
        if (!value) {
            this.flagChanges = {}
            this.flagStart = undefined
            this.flagInstruction = ""
            this.flagReads = []
        }
    }
    private flagStart?: import("@z80/cpu").CpuState
    private flagReads: { kind: string; address: number; value: number }[] = []
    private flagInstruction = ""
    private resumeCpu(value?: number) {
        if (!this.trackFlags) return this.iterator!.next(value)
        const before = this.machine.cpu.getState().flags
        const result = this.iterator!.next(value)
        const end = this.machine.cpu.getState()
        const after = end.flags
        let evidence: import("../../../shared/emulation").FlagEvidence | undefined
        for (const key of Object.keys(before) as (keyof typeof before)[]) {
            if (before[key] !== after[key]) {
                if (!evidence && this.flagStart) {
                    evidence = { start: this.flagStart, end, reads: this.flagReads.slice() }
                    this.flagInstruction = observedInstruction(evidence, this.instructionAddress).decoded.mnemonic
                }
                this.flagChanges = {
                    ...this.flagChanges,
                    [key]: { before: before[key], after: after[key], address: this.instructionAddress, instruction: this.flagInstruction, evidence },
                }
            }
        }
        return result
    }

    snapshot(copyMemory = true): ExecutionSnapshot {
        const machine = {
            cpu: this.machine.cpu.getState(),
            loaded: this.machine.loaded,
            memory: copyMemory ? this.machine.ram.sram.slice() : this.machine.ram.sram,
        }
        return {
            ...machine,
            devices: this.devices.snapshot(),
            bus: { ...this.bus, signals: { ...this.bus.signals } },
            totalTStates: this.totalTStates,
            flagChanges: this.flagChanges,
            instructions: this.instructions,
            instructionBoundary: !this.iterator,
            instructionAddress: this.iterator ? this.instructionAddress : machine.cpu.halted ? (machine.cpu.pc - 1) & 0xffff : machine.cpu.pc,
        }
    }

    step(mode: ExecutionMode): void {
        validateMode(mode)
        if (!this.machine.loaded) throw new Error("No program loaded")
        if (mode === "clk") {
            this.clockEdge()
            return
        }
        this.prepareInstruction()
        if (mode === "t-state") {
            // A full clock period preserves the starting clock phase.
            this.clockEdge()
            this.clockEdge()
            return
        }
        const cycle = this.cycle
        do {
            this.clockEdge()
        } while (this.iterator && (mode === "instruction" || this.cycle === cycle))
    }

    /** Advance one half-period; opcode fetch samples on rising T3. */
    clockEdge(): void {
        if (!this.machine.loaded) throw new Error("No program loaded")
        this.devices.advance(0.5)
        if (!this.clockHigh) {
            this.prepareInstruction()
            this.clockHigh = true
            this.elapsed++
            this.cycleTState++
            if (this.operation!.kind === "fetch" && this.elapsed === 3) this.sample(this.operation!)
            if ((this.operation!.kind === "nmi-ack" && this.elapsed === 3) || (this.operation!.kind === "interrupt-ack" && this.elapsed === 5))
                this.operation!.onSample?.()
            this.bus = this.describe(this.operation!)
            this.recordBus()
            return
        }
        this.clockHigh = false
        this.totalTStates++
        const operation = this.operation!
        const duration = operation.tstates ?? durations[operation.kind]
        if (!["fetch", "nmi-ack", "interrupt-ack"].includes(operation.kind) && this.elapsed === duration) this.sample(operation)
        this.bus = this.describe(operation)
        if (this.elapsed === duration) {
            this.accept(this.resumeCpu(this.sampled))
            this.bus.signals.HALT = this.haltAsserted
        }
        this.recordBus()
    }

    private prepareInstruction(): void {
        if (this.iterator) return
        const state = this.machine.cpu.getState()
        this.haltAsserted = state.halted
        this.executingInstruction = !state.halted
        this.instructionAddress = state.halted ? (state.pc - 1) & 0xffff : state.pc
        const interrupt = this.pendingInterrupt
        if (interrupt && (interrupt.nonMaskable || (state.iff1 && !state.do_delayed_ei))) {
            this.pendingInterrupt = undefined
            this.executingInstruction = false
            this.haltAsserted = false
            this.instructionAddress = state.pc
            this.iterator = this.machine.cpu.interrupt_steps(interrupt.nonMaskable, interrupt.data)
        } else this.iterator = this.machine.cpu.instruction_steps()
        this.cycle = 0
        this.flagStart = this.trackFlags && !interrupt && !state.halted ? state : undefined
        if (this.trackFlags) this.flagReads = []
        if (this.trackFlags) this.flagInstruction = interrupt ? "Interrupt" : ""
        this.accept(this.resumeCpu())
    }

    private accept(result: IteratorResult<BusOperation, number>): void {
        if (result.done) {
            this.iterator = undefined
            this.operation = undefined
            this.haltAsserted = this.machine.cpu.getState().halted
            if (this.executingInstruction) this.instructions++
            return
        }
        this.operation = result.value
        this.elapsed = 0
        this.sampled = undefined
        // Internal extensions belong to the preceding M-cycle unless the core marks a new one.
        if (result.value.kind !== "internal" || result.value.newCycle || this.cycle === 0) {
            this.cycle++
            this.cycleTState = 0
        }
    }

    private sample(operation: BusOperation): void {
        const { kind, address = 0, data = 0 } = operation
        const bus = this.machine.bus
        switch (kind) {
            case "fetch":
                this.sampled = bus.opcode_read?.(address) ?? bus.mem_read(address)
                break
            case "memory-read":
                this.sampled = bus.mem_read(address)
                break
            case "memory-write":
                bus.mem_write(address, data)
                break
            case "io-read":
                this.sampled = bus.io_read(address)
                break
            case "io-write":
                bus.io_write(address, data)
                break
        }
        if (this.trackFlags && this.sampled !== undefined && ["fetch", "memory-read", "io-read"].includes(kind))
            this.flagReads.push({ kind, address, value: this.sampled })
        operation.onSample?.()
    }

    private describe(operation: BusOperation): BusSnapshot {
        const { kind } = operation
        const fetch = kind === "fetch"
        const refresh = fetch && this.elapsed >= 3
        const afterT1 = this.elapsed > 1 || (this.elapsed === 1 && !this.clockHigh)
        const active = afterT1 && (!fetch || this.elapsed < 3)
        const refreshRequest = refresh && (this.elapsed > 3 || !this.clockHigh) && !(this.elapsed === 4 && !this.clockHigh)
        const memoryRead = kind === "memory-read" || fetch
        const fetchSample = fetch && this.elapsed === 3 && this.clockHigh
        // SRAM drives the read bus before the CPU latches it. Preview RAM directly:
        // invoking bus callbacks here would repeat transfers and device side effects.
        const memoryDriving =
            memoryRead && (active || fetchSample) && !(kind === "memory-read" && this.elapsed === durations["memory-read"] && !this.clockHigh)
        const writing = kind === "memory-write" || kind === "io-write"
        const ioSample = kind === "io-read" && this.sampled !== undefined
        const dataDriven = memoryDriving || writing || ioSample
        const data = memoryDriving
            ? (this.sampled ?? this.machine.ram.read(operation.address ?? 0))
            : writing
              ? (operation.data ?? 0)
              : ioSample
                ? this.sampled!
                : 0
        const bus = this.bus
        bus.address = (refresh ? operation.refresh : operation.address) ?? bus.address
        bus.data = data
        bus.dataDriven = dataDriven
        bus.machineCycle = this.cycle
        bus.tState = this.cycleTState
        bus.operation = refresh ? "refresh" : kind
        const pins = bus.signals
        pins.M1 = fetch && !refresh
        pins.MREQ = refreshRequest || (active && !refresh && (fetch || kind === "memory-read" || kind === "memory-write"))
        pins.IORQ = active && (kind === "io-read" || kind === "io-write")
        pins.RD = active && !refresh && (kind === "fetch" || kind === "memory-read" || kind === "io-read")
        pins.WR = active && (kind === "memory-write" || kind === "io-write")
        pins.RFSH = refresh
        pins.HALT = this.haltAsserted
        pins.CLK = this.clockHigh
        pins.WAIT = false
        return this.bus
    }

    private clearExecution(): void {
        this.flagStart = undefined
        this.flagReads = []
        this.flagChanges = {}
        this.iterator = undefined
        this.operation = undefined
        this.clockHigh = false
        this.haltAsserted = false
        this.elapsed = this.cycle = this.cycleTState = this.totalTStates = this.instructions = 0
        this.sampled = undefined
        this.pendingInterrupt = undefined
        this.bus = this.idleBus()
        this.halfCycles = this.historyHead = this.historySize = this.dropped = 0
        this.acknowledgeActivity()
        this.lastData = this.lastAddress = null
    }

    private idleBus(): BusSnapshot {
        return { address: 0, data: 0, dataDriven: false, machineCycle: 0, tState: 0, operation: "Ready", signals: { CLK: false } }
    }
}
