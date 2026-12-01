import type { CpuState, Flags } from "@z80/cpu"
import type { FlagChanges, FlagEvidence } from "../../../shared/emulation"
import { decodeZ80 } from "./z80-disassembler.ts"

type Change = NonNullable<FlagChanges[keyof FlagChanges]>
type Key = keyof Flags
export const unknownFlagReason = "Flag o‘zgarishi kuzatildi, ammo aniq sababni aniqlash imkoni bo‘lmadi."
const hex = (n: number, width = 2) => (n < 0 ? "−" : "") + "0x" + Math.abs(n).toString(16).toUpperCase().padStart(width, "0")
const parity = (n: number) => (n & 255).toString(2).replace(/0/g, "").length
const pair = (s: CpuState, n: number, index = "") =>
    n === 0 ? s.b * 256 + s.c : n === 1 ? s.d * 256 + s.e : n === 3 ? s.sp : index === "IX" ? s.ix : index === "IY" ? s.iy : s.h * 256 + s.l

/** Decode only bytes actually observed on the bus, in instruction-stream order. */
export function observedInstruction(e: FlagEvidence, address: number) {
    let next = address
    const bytes: number[] = []
    for (const r of e.reads) {
        if (r.kind !== "io-read" && r.address === next) {
            bytes.push(r.value)
            next = (next + 1) & 65535
        }
    }
    return { bytes, decoded: decodeZ80((a) => bytes[(a - address) & 65535], address) }
}

export function explainFlag(name: string, change: Change): string[] {
    const e = change.evidence
    if (!e) return [unknownFlagReason]
    const key = (name === "PV" ? "P" : name) as Key
    if (!["S", "Z", "Y", "H", "X", "P", "N", "C"].includes(key)) return [unknownFlagReason]
    const s = e.start
    const stream = observedInstruction(e, change.address)
    if (stream.decoded.status !== "instruction") return [unknownFlagReason]
    let pos = 0,
        index = ""
    while (stream.bytes[pos] === 0xdd || stream.bytes[pos] === 0xfd) index = stream.bytes[pos++] === 0xdd ? "IX" : "IY"
    const code = stream.bytes[pos++]
    const memory = e.reads.filter((r) => r.kind === "memory-read")
    const last = memory.at(-1)
    const data = (r: number, indexed = true): number | undefined => {
        if (r === 6) return last?.value
        if (r === 4 && index && indexed) return pair(s, 2, index) >>> 8
        if (r === 5 && index && indexed) return pair(s, 2, index) & 255
        return [s.b, s.c, s.d, s.e, s.h, s.l, undefined, s.a][r]
    }
    const reasons: Partial<Record<Key, { value: number; text: string }>> = {}
    let lines: string[] = []
    const set = (k: Key, value: number, text: string) => {
        reasons[k] = { value: value ? 1 : 0, text }
    }
    const fixed = (k: Key, value: number) => set(k, value, `Instruction ${k === "P" ? "P/V" : k} flagini majburiy ${value} qiladi.`)
    const xy = (value: number, source = "Natija", shift = 0) => {
        for (const [k, bit] of [
            ["X", 3],
            ["Y", 5],
        ] as const)
            set(k, (value >> (bit + shift)) & 1, `${source}ning ${bit + shift}-biti ${(value >> (bit + shift)) & 1} (${hex(value, shift ? 4 : 2)}).`)
    }
    const sz = (value: number, width = 8) => {
        set("S", (value >>> (width - 1)) & 1, `Natijaning ${width - 1}-biti ${(value >>> (width - 1)) & 1}.`)
        set("Z", value === 0 ? 1 : 0, `Natija ${value === 0 ? "nol" : "nol emas"}: ${hex(value, width / 4)}.`)
    }
    const pv = (value: number) =>
        set("P", parity(value) % 2 === 0 ? 1 : 0, `Natijada ${parity(value)} ta 1 bit; parity ${parity(value) % 2 ? "toq" : "juft"}.`)
    const arithmetic = (a: number, b: number, sub: boolean, carry = 0, width = 8, core16 = false) => {
        const mask = width === 8 ? 255 : 65535,
            sign = 1 << (width - 1)
        const wide = sub ? a - b - carry : a + b + carry,
            result = wide & mask
        lines = [
            `${hex(a, width / 4)} ${sub ? "−" : "+"} ${hex(b, width / 4)}${carry ? (sub ? " − 1 (carry-in)" : " + 1 (carry-in)") : ""} = ${hex(wide, width / 4)}`,
            `${width}-bit result: ${hex(result, width / 4)}`,
        ]
        sz(result, width)
        xy(result, "Natija", width === 16 ? 8 : 0)
        fixed("N", sub ? 1 : 0)
        const adjusted = core16 ? b + carry : b
        const halfMask = width === 8 ? 15 : 4095
        const half = sub
            ? (a & halfMask) - (adjusted & halfMask) - (core16 ? 0 : carry) < 0
            : (a & halfMask) + (adjusted & halfMask) + (core16 ? 0 : carry) > halfMask
        set(
            "H",
            +half,
            `${width === 8 ? "3-bitdan 4-bitga" : "11-bitdan 12-bitga"} ${sub ? "borrow" : "carry"} ${half ? "yuz berdi" : "yuz bermadi"}${core16 ? "; core operandga carry-in qo‘shilgandan keyingi pastki bitlarni ishlatadi" : ""}.`,
        )
        const overflow = sub ? !!((a ^ adjusted) & (a ^ result) & sign) : !!(~(a ^ adjusted) & (a ^ result) & sign)
        set(
            "P",
            +overflow,
            `Signed overflow ${overflow ? "yuz berdi" : "yuz bermadi"}: operand/result ishora bitlari ${+!!(a & sign)}/${+!!(adjusted & sign)}/${+!!(result & sign)}${core16 ? " (core carry-in bilan tuzatilgan operandni tekshiradi)" : ""}.`,
        )
        set(
            "C",
            +(wide < 0 || wide > mask),
            `Unsigned ${sub ? "borrow" : "carry"} ${wide < 0 || wide > mask ? "yuz berdi" : "yuz bermadi"}; to‘liq natija ${hex(wide)}.`,
        )
        return result
    }
    const incdec = (value: number, dec: boolean) => {
        const result = arithmetic(value, 1, dec)
        set(
            "P",
            +(value === (dec ? 128 : 127)),
            `${hex(value)} ${dec ? "−" : "+"} 1 signed chegaradan ${value === (dec ? 128 : 127) ? "o‘tdi" : "o‘tmadi"}.`,
        )
        delete reasons.C
        return result
    }
    const bit = (number: number, value: number, indexed: boolean) => {
        const tested = (value >>> number) & 1
        lines = [`Operand: ${hex(value)}; ${number}-bit = ${tested}${indexed && last ? "; effective address: " + hex(last.address, 4) : ""}.`]
        fixed("H", 1)
        fixed("N", 0)
        for (const k of ["Z", "P"] as const)
            set(k, 1 - tested, `Tekshirilgan ${number}-bit ${tested}; ${k === "P" ? "P/V = Z" : "Z bit nol ekanini bildiradi"}.`)
        set("S", +(number === 7 && tested === 1), `BIT faqat 7-bit tekshirilganda va u 1 bo‘lganda S o‘rnatadi.`)
        if (!indexed) {
            set("X", +(number === 3 && tested === 1), "Core BIT uchun X = (tekshirilgan bit 3 va qiymati 1) qoidasini ishlatadi.")
            set("Y", +(number === 5 && tested === 1), "Core BIT uchun Y = (tekshirilgan bit 5 va qiymati 1) qoidasini ishlatadi.")
        }
    }
    const rotate = (operation: number, value: number, accumulator = false) => {
        const out = operation === 1 || operation === 3 || operation === 5 || operation === 7 ? value & 1 : value >>> 7
        const result = [
            ((value << 1) | out) & 255,
            (value >>> 1) | (out << 7),
            ((value << 1) | s.flags.C) & 255,
            (value >>> 1) | (s.flags.C << 7),
            (value << 1) & 255,
            (value >>> 1) | (value & 128),
            ((value << 1) | 1) & 255,
            value >>> 1,
        ][operation]
        lines = [`Operand ${hex(value)} → ${hex(result)}; carry-in = ${s.flags.C}.`]
        fixed("H", 0)
        fixed("N", 0)
        xy(result)
        set("C", out, `Operandning chiqib ketgan ${[1, 3, 5, 7].includes(operation) ? 0 : 7}-biti ${out}; Carry shu bitdan olindi.`)
        if (!accumulator) {
            sz(result)
            pv(result)
        }
    }
    if (code === 0xcb) {
        const indexed = !!index
        const cb = stream.bytes[pos + (indexed ? 1 : 0)]
        if (cb === undefined) return [unknownFlagReason]
        const value = data(indexed ? 6 : cb & 7, false)
        if (value === undefined) return [unknownFlagReason]
        if (cb < 64) rotate((cb >>> 3) & 7, value)
        else if (cb < 128) bit((cb >>> 3) & 7, value, indexed)
    } else if (code === 0xed) {
        const ed = stream.bytes[pos]
        if ((ed & 0xc7) === 0x40) {
            const input = e.reads.find((r) => r.kind === "io-read")
            if (!input) return [unknownFlagReason]
            lines = [`Port ${hex(input.address, 4)} → ${hex(input.value)}.`]
            sz(input.value)
            pv(input.value)
            xy(input.value)
            fixed("H", 0)
            fixed("N", 0)
        } else if ((ed & 0xc7) === 0x42) {
            arithmetic(pair(s, 2), pair(s, (ed >>> 4) & 3), !(ed & 8), s.flags.C, 16, true)
        } else if ((ed & 0xc7) === 0x44) {
            arithmetic(0, s.a, true)
        } else if (ed === 0x57 || ed === 0x5f) {
            const result = e.end.a
            lines = [`A ← ${ed === 0x57 ? "I" : "R"} = ${hex(result)}.`]
            sz(result)
            xy(result)
            fixed("H", 0)
            fixed("N", 0)
            set("P", s.iff2, `IFF2 = ${s.iff2}; P/V IFF2 qiymatidan olindi.`)
        } else if (ed === 0x67 || ed === 0x6f) {
            const value = last?.value
            if (value === undefined) return [unknownFlagReason]
            const result = (s.a & 240) | (ed === 0x67 ? value & 15 : value >>> 4)
            lines = [`A=${hex(s.a)}, (HL)=${hex(value)}; nibble aylanishidan A=${hex(result)}.`]
            sz(result)
            pv(result)
            xy(result)
            fixed("H", 0)
            fixed("N", 0)
        } else if ((ed & 0xe4) === 0xa0) {
            const family = ed & 3,
                decrement = !!(ed & 8)
            const value = family === 2 ? e.reads.find((r) => r.kind === "io-read")?.value : memory.find((r) => r.address === pair(s, 2))?.value
            if (family < 2) {
                const bc = (pair(s, 0) - 1) & 65535
                set("P", +(bc !== 0), `BC − 1 = ${hex(bc, 4)}; P/V counter nol emasligini bildiradi.`)
                if (family === 0) {
                    fixed("H", 0)
                    fixed("N", 0)
                    if (value !== undefined) {
                        const sum = s.a + value
                        lines = [`A + o‘qilgan byte: ${hex(s.a)} + ${hex(value)} = ${hex(sum)}; BC → ${hex(bc, 4)}.`]
                        set("X", (sum >>> 3) & 1, "Core X uchun (A + byte) 3-bitini oladi.")
                        set("Y", (sum >>> 1) & 1, "Core Y uchun (A + byte) 1-bitini oladi.")
                    }
                } else if (value !== undefined) {
                    arithmetic(s.a, value, true)
                    delete reasons.C
                    set("P", +(bc !== 0), `BC − 1 = ${hex(bc, 4)}; P/V counter nol emasligini bildiradi.`)
                    const half = (s.a & 15) < (value & 15) ? 1 : 0,
                        adjusted = s.a - value - half
                    set("X", (adjusted >>> 3) & 1, `Core X = (A − byte − H) 3-biti; tuzatilgan natija ${hex(adjusted)}.`)
                    set("Y", (adjusted >>> 1) & 1, `Core Y = (A − byte − H) 1-biti; tuzatilgan natija ${hex(adjusted)}.`)
                }
            } else {
                incdec(s.b, true)
                lines.unshift(
                    `Core block I/O flaglari DEC B orqali: B=${hex(s.b)} → ${hex((s.b - 1) & 255)}; HL ${decrement ? "kamayadi" : "oshadi"}.`,
                )
                if (value !== undefined) lines.unshift(`Transfer byte: ${hex(value)}.`)
                fixed("N", 1)
                if (key === "P") reasons.P!.text += " Core block I/O’da parity formulasi o‘rniga DEC B overflow qoidasini ishlatadi."
            }
        }
    } else if ((code & 0xc0) === 0x80 || (code & 0xc7) === 0xc6) {
        const group = (code >>> 3) & 7
        const immediate = (code & 0xc7) === 0xc6
        const rhs = immediate ? stream.bytes[pos] : data(code & 7)
        if (rhs === undefined) return [unknownFlagReason]
        if ([0, 1, 2, 3, 7].includes(group)) {
            arithmetic(s.a, rhs, group === 2 || group === 3 || group === 7, group === 1 || group === 3 ? s.flags.C : 0)
            if (group === 7) {
                xy(rhs, "Taqqoslanayotgan operand")
                set("Z", +(s.a === rhs), `A=${hex(s.a)} va operand=${hex(rhs)} ${s.a === rhs ? "teng" : "teng emas"}.`)
            }
        } else {
            const result = group === 4 ? s.a & rhs : group === 5 ? s.a ^ rhs : s.a | rhs
            lines = [`${hex(s.a)} ${group === 4 ? "AND" : group === 5 ? "XOR" : "OR"} ${hex(rhs)} = ${hex(result)}.`]
            sz(result)
            xy(result)
            pv(result)
            fixed("H", group === 4 ? 1 : 0)
            fixed("N", 0)
            fixed("C", 0)
        }
    } else if ((code & 0xc6) === 0x04) {
        const value = data((code >>> 3) & 7)
        if (value !== undefined) incdec(value, !!(code & 1))
    } else if ((code & 0xcf) === 0x09) {
        arithmetic(pair(s, 2, index), pair(s, (code >>> 4) & 3, index), false, 0, 16)
        delete reasons.S
        delete reasons.Z
        delete reasons.P
    } else if ([7, 15, 23, 31].includes(code)) {
        rotate([7, 15, 23, 31].indexOf(code), s.a, true)
    } else if (code === 0xf1 || code === 0x08) {
        const restored =
            code === 0x08
                ? s.flags_prime[key]
                : memory.length >= 2
                  ? (memory[0].value >>> { S: 7, Z: 6, Y: 5, H: 4, X: 3, P: 2, N: 1, C: 0 }[key]) & 1
                  : undefined
        if (restored !== undefined)
            set(
                key,
                restored,
                code === 0x08 ? "Flag qiymati alternativ F registridan olindi." : `Flag qiymati stackdagi F=${hex(memory[0].value)} dan tiklandi.`,
            )
    } else if ([0x2f, 0x37, 0x3f].includes(code)) {
        xy(code === 0x2f ? s.a ^ 255 : s.a, code === 0x2f ? "Inversiya qilingan A" : "A")
        fixed("N", code === 0x2f ? 1 : 0)
        if (code === 0x2f) fixed("H", 1)
        else if (code === 0x37) {
            fixed("H", 0)
            fixed("C", 1)
        } else {
            set("H", s.flags.C, `CCF H flagiga oldingi Carry (${s.flags.C}) qiymatini ko‘chirdi.`)
            set("C", 1 - s.flags.C, `CCF oldingi Carry (${s.flags.C}) qiymatini inversiya qildi.`)
        }
    } else if (code === 0x27) {
        const correction = (s.flags.H || (s.a & 15) > 9 ? 6 : 0) + (s.flags.C || s.a > 0x99 ? 0x60 : 0)
        const result = (s.a + (s.flags.N ? -correction : correction)) & 255
        lines = [
            `BCD correction: N=${s.flags.N}, H=${s.flags.H}, C=${s.flags.C}; correction=${hex(correction)}.`,
            `${hex(s.a)} ${s.flags.N ? "−" : "+"} ${hex(correction)} = ${hex(result)}.`,
        ]
        sz(result)
        pv(result)
        xy(result)
        set("H", +!!((s.a ^ result) & 16), "DAA H flagini correction oldidan/keyin A 4-biti farqidan oladi.")
        set("C", +(s.flags.C || s.a > 0x99 ? 1 : 0), `DAA oldingi C=${s.flags.C} yoki A > 0x99 (${s.a > 0x99}) shartini ishlatadi.`)
    }
    const resolved = reasons[key]
    if (!resolved || resolved.value !== change.after || e.end.flags[key] !== change.after) return [unknownFlagReason]
    return [...lines, resolved.text]
}
