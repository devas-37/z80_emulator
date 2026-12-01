/** Pure Z80 decoder: reads snapshot bytes only; never constructs or executes a CPU. */
export type ByteReader = (address: number) => number | undefined
export interface DecodedInstruction {
    address: number
    bytes: number[]
    length: number
    mnemonic: string
    status: "instruction" | "incomplete" | "undefined" | "unavailable" | "limit"
    undocumented: boolean
}
const registers = ["B", "C", "D", "E", "H", "L", "(HL)", "A"]
const conditions = ["NZ", "Z", "NC", "C", "PO", "PE", "P", "M"]
const rotates = ["RLC", "RRC", "RL", "RR", "SLA", "SRA", "SLL", "SRL"]
const alu = ["ADD A,", "ADC A,", "SUB ", "SBC A,", "AND ", "XOR ", "OR ", "CP "]
const hex = (value: number, width = 2) => `$${value.toString(16).toUpperCase().padStart(width, "0")}`
class MissingByte extends Error {}
class DecodeLimit extends Error {}

export function decodeZ80(read: ByteReader, address: number): DecodedInstruction {
    const bytes: number[] = []
    let required = 0,
        undocumented = false,
        index = "",
        usedIndex = false,
        prefixes = 0
    let displacement: number | undefined
    const reserve = (count: number) => {
        required = Math.max(required, bytes.length + count)
    }
    const next = (): number => {
        reserve(1)
        if (bytes.length >= 16) throw new DecodeLimit()
        const value = read((address + bytes.length) & 0xffff)
        if (value === undefined) throw new MissingByte()
        bytes.push(value)
        return value
    }
    const word = (): number => {
        reserve(2)
        const low = next()
        return low | (next() << 8)
    }
    const pair = (p: number, af = false): string => {
        if (p === 2 && index) {
            usedIndex = true
            return index
        }
        return (af ? ["BC", "DE", "HL", "AF"] : ["BC", "DE", "HL", "SP"])[p]!
    }
    const indexedMemory = (): string => {
        usedIndex = true
        displacement ??= next()
        const signed = displacement < 128 ? displacement : displacement - 256
        return `(${index}${signed < 0 ? "-" : "+"}${hex(Math.abs(signed))})`
    }
    const reg = (code: number, plainHL = false): string => {
        if (!index) return registers[code]!
        if (code === 6) return indexedMemory()
        if (!plainHL && (code === 4 || code === 5)) {
            usedIndex = true
            undocumented = true
            return index + (code === 4 ? "H" : "L")
        }
        return registers[code]!
    }
    const relative = (): string => {
        const value = next(),
            signed = value < 128 ? value : value - 256
        return hex((address + bytes.length + signed) & 0xffff, 4)
    }
    const result = (mnemonic: string, status: DecodedInstruction["status"] = "instruction"): DecodedInstruction => ({
        address,
        bytes,
        length: status === "incomplete" ? required : bytes.length,
        mnemonic,
        status,
        undocumented: undocumented || prefixes > 1 || Boolean(status === "instruction" && index && !usedIndex),
    })
    const undefinedOpcode = () => result(`DB ${bytes.map((value) => hex(value)).join(",")}`, "undefined")
    try {
        let op = next()
        while (op === 0xdd || op === 0xfd) {
            index = op === 0xdd ? "IX" : "IY"
            prefixes++
            op = next()
        }
        if (op === 0xcb) {
            if (index) {
                reserve(2)
                displacement = next()
            }
            op = next()
            const x = op >>> 6,
                y = (op >>> 3) & 7,
                z = op & 7
            const operand = index ? indexedMemory() : registers[z]!
            if (x === 0) {
                if (y === 6) undocumented = true
                if (index && z !== 6) undocumented = true
                return result(`${rotates[y]} ${operand}${index && z !== 6 ? `,${registers[z]}` : ""}`)
            }
            if (index && z !== 6) undocumented = true
            return result(`${["", "BIT", "RES", "SET"][x]} ${y},${operand}${index && x !== 1 && z !== 6 ? `,${registers[z]}` : ""}`)
        }
        if (op === 0xed) {
            if (index) undocumented = true
            op = next()
            const x = op >>> 6,
                y = (op >>> 3) & 7,
                z = op & 7,
                p = y >>> 1,
                q = y & 1
            const rr = ["BC", "DE", "HL", "SP"][p]
            if (x === 1) {
                switch (z) {
                    case 0:
                        if (y === 6) undocumented = true
                        return result(y === 6 ? "IN (C)" : `IN ${registers[y]},(C)`)
                    case 1:
                        if (y === 6) undocumented = true
                        return result(`OUT (C),${y === 6 ? "0" : registers[y]}`)
                    case 2:
                        return result(`${q ? "ADC" : "SBC"} HL,${rr}`)
                    case 3: {
                        if (p === 2) undocumented = true
                        const at = hex(word(), 4)
                        return result(q ? `LD ${rr},(${at})` : `LD (${at}),${rr}`)
                    }
                    case 4:
                        if (op !== 0x44) undocumented = true
                        return result("NEG")
                    case 5:
                        if (op !== 0x45 && op !== 0x4d) undocumented = true
                        return result(op === 0x4d ? "RETI" : "RETN")
                    case 6:
                        if (![0x46, 0x56, 0x5e].includes(op)) undocumented = true
                        return result(`IM ${[0, 0, 1, 2, 0, 0, 1, 2][y]}`)
                    case 7: {
                        const name = ["LD I,A", "LD R,A", "LD A,I", "LD A,R", "RRD", "RLD"][y]
                        return name ? result(name) : undefinedOpcode()
                    }
                }
            }
            if (x === 2 && y >= 4 && z <= 3)
                return result(
                    [
                        ["LDI", "CPI", "INI", "OUTI"],
                        ["LDD", "CPD", "IND", "OUTD"],
                        ["LDIR", "CPIR", "INIR", "OTIR"],
                        ["LDDR", "CPDR", "INDR", "OTDR"],
                    ][y - 4]![z]!,
                )
            return undefinedOpcode()
        }
        const x = op >>> 6,
            y = (op >>> 3) & 7,
            z = op & 7,
            p = y >>> 1,
            q = y & 1
        if (x === 0) {
            switch (z) {
                case 0:
                    if (y < 2) return result(y === 0 ? "NOP" : "EX AF,AF'")
                    if (y === 2) return result(`DJNZ ${relative()}`)
                    if (y === 3) return result(`JR ${relative()}`)
                    return result(`JR ${conditions[y - 4]},${relative()}`)
                case 1:
                    return result(q ? `ADD ${pair(2)},${pair(p)}` : `LD ${pair(p)},${hex(word(), 4)}`)
                case 2:
                    if (p < 2) return result(q ? `LD A,(${p === 0 ? "BC" : "DE"})` : `LD (${p === 0 ? "BC" : "DE"}),A`)
                    {
                        const at = hex(word(), 4),
                            value = p === 2 ? pair(2) : "A"
                        return result(q ? `LD ${value},(${at})` : `LD (${at}),${value}`)
                    }
                case 3:
                    return result(`${q ? "DEC" : "INC"} ${pair(p)}`)
                case 4:
                    return result(`INC ${reg(y)}`)
                case 5:
                    return result(`DEC ${reg(y)}`)
                case 6: {
                    if (index && y === 6) reserve(2)
                    const target = reg(y)
                    return result(`LD ${target},${hex(next())}`)
                }
                case 7:
                    return result(["RLCA", "RRCA", "RLA", "RRA", "DAA", "CPL", "SCF", "CCF"][y]!)
            }
        }
        if (x === 1) {
            if (op === 0x76) return result("HALT")
            const memoryOperand = y === 6 || z === 6
            return result(`LD ${reg(y, memoryOperand)},${reg(z, memoryOperand)}`)
        }
        if (x === 2) return result(`${alu[y]}${reg(z)}`)
        switch (z) {
            case 0:
                return result(`RET ${conditions[y]}`)
            case 1:
                if (!q) return result(`POP ${pair(p, true)}`)
                if (p === 0) return result("RET")
                if (p === 1) return result("EXX")
                if (p === 2) return result(`JP (${pair(2)})`)
                return result(`LD SP,${pair(2)}`)
            case 2:
                return result(`JP ${conditions[y]},${hex(word(), 4)}`)
            case 3:
                if (y === 0) return result(`JP ${hex(word(), 4)}`)
                if (y === 2) return result(`OUT (${hex(next())}),A`)
                if (y === 3) return result(`IN A,(${hex(next())})`)
                if (y === 4) return result(`EX (SP),${pair(2)}`)
                if (y === 5) return result("EX DE,HL")
                if (y === 6) return result("DI")
                if (y === 7) return result("EI")
                break
            case 4:
                return result(`CALL ${conditions[y]},${hex(word(), 4)}`)
            case 5:
                if (!q) return result(`PUSH ${pair(p, true)}`)
                if (p === 0) return result(`CALL ${hex(word(), 4)}`)
                break
            case 6:
                return result(`${alu[y]}${hex(next())}`)
            case 7:
                return result(`RST ${hex(y * 8)}`)
        }
        return undefinedOpcode()
    } catch (error) {
        if (error instanceof MissingByte)
            return result(bytes.length ? "Incomplete instruction" : "No memory data", bytes.length ? "incomplete" : "unavailable")
        if (error instanceof DecodeLimit) return result("Prefix limit reached", "limit")
        throw error
    }
}
