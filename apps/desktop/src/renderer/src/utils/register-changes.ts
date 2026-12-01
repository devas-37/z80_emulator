import type { CpuState, Flags } from "@z80/cpu"

export function flagsByte(flags?: Flags): number {
    return flags ? flags.S * 128 + flags.Z * 64 + flags.Y * 32 + flags.H * 16 + flags.X * 8 + flags.P * 4 + flags.N * 2 + flags.C : 0
}

function registerValues(cpu: CpuState): Record<string, number> {
    const values: Record<string, number> = {
        F: flagsByte(cpu.flags),
        "F′": flagsByte(cpu.flags_prime),
        PC: cpu.pc,
        SP: cpu.sp,
        IX: cpu.ix,
        IY: cpu.iy,
        I: cpu.i,
        R: cpu.r,
        IFF1: cpu.iff1,
        IFF2: cpu.iff2,
        IM: cpu.imode,
        HALT: Number(cpu.halted),
    }
    for (const name of ["a", "b", "c", "d", "e", "h", "l"] as const) {
        values[name.toUpperCase()] = cpu[name]
        values[`${name.toUpperCase()}′`] = cpu[`${name}_prime`]
    }
    for (const name of ["S", "Z", "Y", "H", "X", "P", "N", "C"] as const) {
        values[`F.${name === "P" ? "PV" : name}`] = cpu.flags[name]
    }
    return values
}

/** Unchanged snapshots (including Pause) preserve the last visible changes. */
export class RegisterChanges {
    private previous: Record<string, number> | null = null
    private changed: ReadonlySet<string> = new Set()

    update(cpu: CpuState | null): ReadonlySet<string> {
        if (!cpu) {
            this.previous = null
            this.changed = new Set()
            return this.changed
        }
        const values = registerValues(cpu)
        if (this.previous) {
            const changed = new Set(Object.keys(values).filter((name) => values[name] !== this.previous![name]))
            if (changed.size) this.changed = changed
        }
        this.previous = values
        return this.changed
    }
}
