export interface HardwarePort {
    id: string
    label: string
}
export interface SerialChooserAPI {
    onPorts(listener: (ports: HardwarePort[]) => void): () => void
    choose(id: string): Promise<boolean>
}
export interface SerialDevice extends EventTarget {
    readable: ReadableStream<Uint8Array> | null
    writable: WritableStream<Uint8Array> | null
    open(options: { baudRate: number; dataBits: 8; stopBits: 1; parity: "none"; flowControl: "none" }): Promise<void>
    close(): Promise<void>
}
export interface SerialAccess extends EventTarget {
    requestPort(): Promise<SerialDevice>
}
export type HardwareBus = "released" | "held" | "requesting" | "fault" | "unknown"
export interface HardwareStatus {
    portName?: string
    connected: boolean
    busy: boolean
    bus: HardwareBus
    phase: string
    completed: number
    total: number
    attempt: number
    canResume: boolean
    canStart: boolean
}
export interface HardwareMemory {
    address: number
    bytes: Uint8Array
}
export interface UploadOptions {
    reset: boolean
    release: boolean
    readAfterUpload?: boolean
}
