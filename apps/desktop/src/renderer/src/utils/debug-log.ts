import type { CpuState } from "@z80/cpu"
import { flagsByte } from "./register-changes.ts"
import { hex } from "./format.ts"

export function registerLog(cpu: CpuState | null): string {
    if (!cpu) return "Z80 Registers: unavailable"
    const entries: [string, number, number][] = []
    for (const [suffix, alternate] of [
        ["", false],
        ["′", true],
    ] as const) {
        const values = alternate
            ? [cpu.a_prime, flagsByte(cpu.flags_prime), cpu.b_prime, cpu.c_prime, cpu.d_prime, cpu.e_prime, cpu.h_prime, cpu.l_prime]
            : [cpu.a, flagsByte(cpu.flags), cpu.b, cpu.c, cpu.d, cpu.e, cpu.h, cpu.l]
        for (let i = 0; i < 8; i += 2) entries.push(["AFBCDEHL".slice(i, i + 2) + suffix, (values[i] << 8) | values[i + 1], 4])
    }
    for (const name of ["pc", "sp", "ix", "iy"] as const) entries.push([name.toUpperCase(), cpu[name], 4])
    return [
        "Z80 Registers",
        `Captured: ${new Date().toISOString()}`,
        "REGISTER HEX DEC BIN",
        ...entries.map(([name, value, width]) => `${name.padEnd(8)} ${hex(value, width)} ${value} ${value.toString(2).padStart(width * 4, "0")}`),
    ].join("\n")
}
export function memoryLog(start: number, rows: number, read: (at: number) => number | undefined): string {
    const lines = [
        "Z80 Memory",
        `Captured: ${new Date().toISOString()}`,
        `Range: ${hex(start, 4)}-${hex(start + rows * 16 - 1, 4)}`,
        "ADDR  " + Array.from({ length: 16 }, (_, i) => hex(i)).join(" ") + "  ASCII",
    ]
    for (let row = 0; row < rows; row++) {
        const values = Array.from({ length: 16 }, (_, col) => read(start + row * 16 + col))
        lines.push(
            `${hex(start + row * 16, 4)}  ${values.map((v) => (v === undefined ? "--" : hex(v))).join(" ")}  ${values.map((v) => (v === undefined ? "?" : v >= 32 && v <= 126 ? String.fromCharCode(v) : ".")).join("")}`,
        )
    }
    return lines.join("\n")
}
