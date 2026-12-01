import type { AssemblyDiagnostic, MemorySegment, SourceMapping } from "../../shared/assembly"

/** Intel HEX checksum and address validation; gaps stay gaps rather than becoming zero RAM. */
export function parseHex(text: string): { segments: MemorySegment[]; entryPoint: number } {
    const bytes = new Map<number, number>()
    let base = 0
    let entryPoint: number | undefined
    let ended = false
    for (const line of text.trim().split(/\r?\n/)) {
        if (!/^:(?:[0-9a-f]{2})+$/i.test(line) || ended) throw new Error("Invalid Intel HEX record")
        const record = Array.from(Buffer.from(line.slice(1), "hex"))
        if (record.length < 5 || record.length !== record[0] + 5 || record.reduce((sum, value) => sum + value, 0) & 255)
            throw new Error("Invalid Intel HEX checksum or length")
        const count = record[0],
            offset = record[1] * 256 + record[2],
            type = record[3]
        if (type === 0) {
            const address = base + offset
            if (address + count > 65536) throw new Error("Program exceeds the Z80 64 KiB memory boundary")
            if (count && entryPoint === undefined) entryPoint = address
            for (let i = 0; i < count; i++) {
                if (bytes.has(address + i) && bytes.get(address + i) !== record[4 + i]) throw new Error("Conflicting memory segments")
                bytes.set(address + i, record[4 + i])
            }
        } else if (type === 1 && count === 0 && offset === 0) ended = true
        else if ((type === 2 || type === 4) && count === 2 && offset === 0) base = (record[4] * 256 + record[5]) * (type === 2 ? 16 : 65536)
        else if ((type === 3 || type === 5) && count === 4 && offset === 0) {
            const start =
                type === 3
                    ? (record[4] * 256 + record[5]) * 16 + record[6] * 256 + record[7]
                    : record.slice(4, 8).reduce((sum, value) => sum * 256 + value, 0)
            if (start > 65535) throw new Error("Entry point exceeds Z80 memory")
            entryPoint = start
        } else throw new Error(`Unsupported Intel HEX record ${type}`)
    }
    if (!ended || !bytes.size) throw new Error("Assembler produced no complete machine code")
    const segments: MemorySegment[] = []
    for (const [address, value] of [...bytes].sort(([a], [b]) => a - b)) {
        const last = segments.at(-1)
        if (last && last.address + last.bytes.length === address) last.bytes.push(value)
        else segments.push({ address, bytes: [value] })
    }
    return { segments, entryPoint: entryPoint ?? segments[0].address }
}

export function parseDiagnostics(output: string): AssemblyDiagnostic[] {
    return output.split(/\r?\n/).flatMap((line) => {
        const match = line.match(/^(.+?)\((\d+)\):\s*(error|warning)(?:\[[^\]]*\])?:\s*(.*)$/i)
        return match ? [{ file: match[1], line: Number(match[2]), severity: match[3].toLowerCase() as "error" | "warning", message: match[4] }] : []
    })
}
export function parseSymbols(text: string): Record<string, number> {
    return Object.fromEntries(
        text.split(/\r?\n/).flatMap((line) => {
            const match = line.match(/^(.+?):\s+EQU\s+0x([\da-f]+)\s*$/i)
            return match ? [[match[1], parseInt(match[2], 16)]] : []
        }),
    )
}
/** SjASMPlus 1.24.1 listing format, including continuation lines for DB/DS. */
export function parseListing(text: string): SourceMapping[] {
    const mappings: SourceMapping[] = []
    const files: string[] = []
    for (const line of text.split(/\r?\n/)) {
        if (line.startsWith("# file opened: ")) {
            files.push(line.slice(15))
            continue
        }
        if (line.startsWith("# file closed: ")) {
            files.pop()
            continue
        }
        const match = line.match(/^\s*(\d+)\+*\s+([\da-f]{4,}) /i)
        if (!match) continue
        const address = parseInt(match[2], 16)
        const field = line.slice(match[0].length, match[0].length + 11).trim()
        if (!/^[\da-f]{2}(?: [\da-f]{2}){0,3}$/i.test(field)) continue
        const bytes = field.split(" ").map((value) => parseInt(value, 16))
        if (address + bytes.length > 65536) throw new Error("Listing address exceeds Z80 memory")
        mappings.push({ file: files.at(-1) ?? "main.asm", line: Number(match[1]), address, bytes })
    }
    return mappings
}
