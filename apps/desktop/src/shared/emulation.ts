import type { CpuState, MachineSnapshot } from "@z80/cpu"
import type { MemorySegment } from "./assembly"
import type { DeviceEntry, DeviceSave, DeviceUpdate } from "@z80/devices"

export type ExecutionMode = "instruction" | "machine-cycle" | "t-state" | "clk"
export type BusSignal = "MREQ" | "IORQ" | "RD" | "WR" | "M1" | "RFSH" | "HALT" | "CLK" | "WAIT"
export interface BusSnapshot {
    address: number
    data: number
    dataDriven: boolean
    machineCycle: number
    tState: number
    operation: string
    signals: Partial<Record<BusSignal, boolean>>
}
export interface FlagEvidence {
    start: CpuState
    end: CpuState
    reads: { kind: string; address: number; value: number }[]
}
export type FlagChanges = Partial<
    Record<keyof CpuState["flags"], { before: number; after: number; address: number; instruction: string; evidence?: FlagEvidence }>
>
export interface ExecutionSnapshot extends MachineSnapshot {
    flagTracking?: "on" | "off" | "manual"
    flagChanges?: FlagChanges
    devices: readonly DeviceEntry[]
    bus: BusSnapshot
    totalTStates: number
    instructions: number
    instructionBoundary: boolean
    instructionAddress: number
}
export type EmulationCommand =
    | { command: "device-input"; deviceId: string; event: unknown }
    | { command: "device-register"; deviceId: string; type: string; configuration: unknown }
    | { command: "device-remove"; deviceId: string }
    | { command: "snapshot" | "reset" | "pause" | "clock" | "capture" }
    | { command: "configure"; settings: ExecutionSettings }
    | { command: "restore"; checkpoint: EngineCheckpoint }
    | { command: "ack"; sequence: number }
    | { command: "breakpoints"; addresses: number[] }
    | { command: "interrupt"; nonMaskable: boolean; data: number }
    | { command: "step"; mode: ExecutionMode }
    | { command: "run"; mode: ExecutionMode; speed: number }
    | { command: "load"; segments: MemorySegment[]; entryPoint: number }
export type EmulationRequest = EmulationCommand & { id: number }
export type EmulationResponse =
    | { id: number; success: true; snapshot: ExecutionSnapshot; running: boolean; delivery?: Delivery; checkpoint?: EngineCheckpoint }
    | { id: number; success: false; error: string }

export type ExecutionEnvironment = "main" | "worker"
export interface ExecutionSettings {
    environment: ExecutionEnvironment
    frequency: number
    refreshRate: number
    historyEnabled: boolean
    historyCapacity: number
}
export const defaultExecutionSettings: ExecutionSettings = {
    environment: "worker",
    frequency: 100,
    refreshRate: 60,
    historyEnabled: true,
    historyCapacity: 512,
}
export interface MemoryDelta {
    address: number
    bytes: Uint8Array
}
/** Packed rows: half-cycle index, address, data, signal bitset, driven (0/1). */
export interface BusActivity {
    transitions: Float64Array
    lastData: number | null
    lastAddress: number | null
    edges: number
    dropped: number
    sinceLast: { edges: number; drivenEdges: number; signals: number }
}
export interface EngineCheckpoint {
    flagChanges?: FlagChanges
    devices: DeviceSave[]
    cpu: CpuState
    memory: Uint8Array
    loaded: boolean
    entryPoint: number
    bus: BusSnapshot
    totalTStates: number
    instructions: number
    activity: BusActivity
    pendingInterrupt?: { nonMaskable: boolean; data: number }
    runtime?: { settings: ExecutionSettings; breakpoints: number[]; mode: ExecutionMode; speed: number }
}
export interface Delivery {
    devices: DeviceUpdate
    sequence: number
    state: Omit<ExecutionSnapshot, "memory">
    fullMemory?: Uint8Array
    memoryChanges: MemoryDelta[]
    activity: BusActivity
    cpuRevision: number
    busRevision: number
    memoryRevision: number
    pageRevisions: Uint32Array
    metrics: { actualFrequency: number; batchMs: number; deliveries: number }
}

/** Read-only UI surface. slices are detached copies; live subarrays expose no mutation methods. */
export interface ReadonlyMemory {
    readonly length: number
    readonly [index: number]: number
    slice(start?: number, end?: number): Uint8Array
    subarray(start?: number, end?: number): ReadonlyMemory
    some(predicate: (value: number, index: number) => unknown): boolean
}
export type ReadonlyExecutionSnapshot = Readonly<Omit<ExecutionSnapshot, "memory" | "cpu" | "bus">> & {
    readonly memory: ReadonlyMemory
    readonly cpu: Readonly<Omit<CpuState, "flags" | "flags_prime">> & {
        readonly flags: Readonly<CpuState["flags"]>
        readonly flags_prime: Readonly<CpuState["flags_prime"]>
    }
    readonly bus: Readonly<BusSnapshot>
}
