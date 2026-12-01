export interface DeviceEntry<T = unknown> {
    id: string
    type: string
    revision: number
    data: T
}
export interface DeviceSave {
    revision: number
    id: string
    type: string
    configuration: unknown
    state: unknown
}
export interface DeviceUpdate {
    full: boolean
    entries: DeviceEntry[]
    removed: string[]
}
export interface Peripheral<S = unknown, C = unknown> {
    readonly id: string
    readonly type: string
    readonly configuration: C
    revision: number
    readonly ports: readonly number[]
    read(port: number): number
    write(port: number, value: number): void
    advance(us: number): void
    reset(): void
    snapshot(): S
    capture(): unknown
    restore(state: unknown): void
    input?(event: unknown): void
    dispose?(): void
}
export type DeviceFactory = (id: string, configuration: unknown) => Peripheral
/** Cached immutable UI views are independent from complete device save states. */
export class DeviceRegistry {
    private devices = new Map<string, Peripheral>()
    private routes = new Map<number, Peripheral>()
    private cache = new Map<string, DeviceEntry>()
    private published = new Map<string, DeviceEntry>()
    private factories: ReadonlyMap<string, DeviceFactory>
    private clocked: Peripheral[] = []
    constructor(factories: ReadonlyMap<string, DeviceFactory>) {
        this.factories = factories
    }
    get(id: string): Peripheral | undefined {
        return this.devices.get(id)
    }
    enumerate(): readonly Peripheral[] {
        return [...this.devices.values()]
    }
    register(device: Peripheral): void {
        if (this.devices.has(device.id)) throw new Error(`Duplicate device ID: ${device.id}`)
        for (const port of device.ports) if (this.routes.has(port & 255)) throw new Error(`Device port conflict: ${port}`)
        this.devices.set(device.id, device)
        this.clocked = [...this.devices.values()]
        for (const port of device.ports) this.routes.set(port & 255, device)
    }
    create(id: string, type: string, configuration: unknown): void {
        const factory = this.factories.get(type)
        if (!factory) throw new Error(`Unknown device type: ${type}`)
        const device = factory(id, configuration)
        try {
            this.register(device)
        } catch (error) {
            device.dispose?.()
            throw error
        }
    }
    remove(id: string): void {
        const device = this.devices.get(id)
        if (!device) return
        for (const port of device.ports) this.routes.delete(port & 255)
        device.dispose?.()
        this.devices.delete(id)
        this.cache.delete(id)
        this.clocked = [...this.devices.values()]
    }
    dispose(): void {
        for (const id of this.devices.keys()) this.remove(id)
    }
    read(port: number): number {
        return this.routes.get(port & 255)?.read(port) ?? 255
    }
    write(port: number, value: number): void {
        this.routes.get(port & 255)?.write(port, value)
    }
    advance(us: number): void {
        for (let i = 0; i < this.clocked.length; i++) this.clocked[i].advance(us)
    }
    reset(): void {
        for (const device of this.devices.values()) device.reset()
        this.cache.clear()
    }
    private entry(device: Peripheral): DeviceEntry {
        let entry = this.cache.get(device.id)
        if (!entry || entry.revision !== device.revision) {
            entry = Object.freeze({ id: device.id, type: device.type, revision: device.revision, data: immutable(device.snapshot()) })
            this.cache.set(device.id, entry)
        }
        return entry
    }
    snapshot(): readonly DeviceEntry[] {
        return [...this.devices.values()].map((device) => this.entry(device))
    }
    collect(full = false): DeviceUpdate {
        const entries: DeviceEntry[] = [],
            removed: string[] = []
        for (const device of this.devices.values()) {
            const entry = this.entry(device)
            if (full || this.published.get(device.id) !== entry) entries.push(entry)
            this.published.set(device.id, entry)
        }
        for (const id of this.published.keys())
            if (!this.devices.has(id)) {
                removed.push(id)
                this.published.delete(id)
            }
        return { full, entries, removed }
    }
    capture(): DeviceSave[] {
        return this.enumerate().map((device) => ({
            revision: device.revision,
            id: device.id,
            type: device.type,
            configuration: device.configuration,
            state: device.capture(),
        }))
    }
    restore(states: readonly DeviceSave[]): void {
        const next = new DeviceRegistry(this.factories)
        try {
            for (const saved of states) {
                next.create(saved.id, saved.type, saved.configuration)
                next.get(saved.id)!.restore(saved.state)
                next.get(saved.id)!.revision = saved.revision
            }
        } catch (error) {
            next.dispose()
            throw error
        }
        for (const id of this.devices.keys()) this.remove(id)
        this.devices = next.devices
        this.routes = next.routes
        this.clocked = next.clocked
        this.cache.clear()
        this.published.clear()
    }
    input(id: string, event: unknown): void {
        const device = this.get(id)
        if (!device?.input) throw new Error(`Device does not accept input: ${id}`)
        device.input(event)
    }
}
function immutable<T>(value: T): T {
    if (value && typeof value === "object") {
        if (ArrayBuffer.isView(value)) return value
        for (const item of Object.values(value)) immutable(item)
        Object.freeze(value)
    }
    return value
}
/** Applied before visual coalescing, so an omitted entry never erases earlier updates. */
export class DeviceMirror {
    private entries = new Map<string, DeviceEntry>()
    private sequence = 0
    apply(update: DeviceUpdate, sequence: number): boolean {
        if (sequence <= this.sequence) return false
        this.sequence = sequence
        if (update.full) {
            const ids = new Set(update.entries.map((entry) => entry.id))
            for (const id of this.entries.keys()) if (!ids.has(id)) this.entries.delete(id)
        }
        for (const id of update.removed) this.entries.delete(id)
        for (const entry of update.entries) this.entries.set(entry.id, immutable(entry))
        return true
    }
    snapshot(): readonly DeviceEntry[] {
        return [...this.entries.values()]
    }
    clear(): void {
        this.entries.clear()
        this.sequence = 0
    }
}
