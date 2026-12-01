export interface Flags {
    S: number
    Z: number
    Y: number
    H: number
    X: number
    P: number
    N: number
    C: number
}
export interface CpuState {
    a: number
    b: number
    c: number
    d: number
    e: number
    h: number
    l: number
    a_prime: number
    b_prime: number
    c_prime: number
    d_prime: number
    e_prime: number
    h_prime: number
    l_prime: number
    ix: number
    iy: number
    i: number
    r: number
    sp: number
    pc: number
    flags: Flags
    flags_prime: Flags
    imode: number
    iff1: number
    iff2: number
    halted: boolean
    do_delayed_di: boolean
    do_delayed_ei: boolean
    cycle_counter: number
}
export interface Bus {
    mem_read(address: number): number
    mem_write(address: number, value: number): void
    io_read(port: number): number
    io_write(port: number, value: number): void
    opcode_read?(address: number): number
}
export interface BusOperation {
    kind: "fetch" | "memory-read" | "memory-write" | "io-read" | "io-write" | "internal" | "nmi-ack" | "interrupt-ack"
    address?: number
    data?: number
    refresh?: number
    tstates?: number
    newCycle?: boolean
    halt?: boolean
    onSample?: () => void
}
export class Z80 {
    constructor(bus: Bus)
    getState(): CpuState
    setState(state: CpuState): void
    reset(): void
    run_instruction(): number
    interrupt(nonMaskable: boolean, data: number): number
    instruction_steps(): Generator<BusOperation, number, number | undefined>
    interrupt_steps(nonMaskable: boolean, data: number): Generator<BusOperation, number, number | undefined>
}
export default Z80
export class SRAM {
    constructor(size?: number)
    sram: Uint8Array
    init(data: ArrayLike<number>): void
    read(address: number): number
    write(address: number, value: number): void
}
export interface ProgramSegment {
    address: number
    bytes: number[]
}
export interface MachineSnapshot {
    memory: Uint8Array
    cpu: CpuState
    loaded: boolean
}
export class Machine {
    ram: SRAM
    cpu: Z80
    bus: Bus
    loaded: boolean
    entryPoint?: number
    load(segments: ProgramSegment[], entryPoint: number): MachineSnapshot
    load(segments: ProgramSegment[], entryPoint: number, captureSnapshot: false): void
    step(): MachineSnapshot
    reset(): MachineSnapshot
    reset(captureSnapshot: false): void
    snapshot(): MachineSnapshot
}
