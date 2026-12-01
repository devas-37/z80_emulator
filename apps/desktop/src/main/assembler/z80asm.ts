import type { AssemblyDiagnostic, MemorySegment, SourceMapping } from "../../shared/assembly"

export function parseZ80asmDiagnostics(output: string): AssemblyDiagnostic[] {
    return output.split(/\r?\n/).flatMap((line) => {
        const match = line.match(/^(.+?):(\d+):\s*(error|warning):\s*(.*)$/i)
        return match
            ? [{ file: match[1], line: Number(match[2]), severity: match[3].toLowerCase() as "error" | "warning", message: match[4].trim() }]
            : []
    })
}

export function parseZ80asmSymbols(text: string): Record<string, number> {
    return Object.fromEntries(
        text.split(/\r?\n/).flatMap((line) => {
            const match = line.match(/^(.+?):\s+equ\s+\$([\da-f]+)\s*$/i)
            return match ? [[match[1], parseInt(match[2], 16)]] : []
        }),
    )
}

interface ListingRow {
    address: number
    field: string
    source: string | null
}

/** z80asm 1.8 lists the address BEFORE each source line, including ORG. */
export function parseZ80asmProgram(
    listing: string,
    binary: Uint8Array,
    source: string,
    entryFile = "main.asm",
): {
    segments: MemorySegment[]
    entryPoint: number
    mappings: SourceMapping[]
} {
    const records = listing.split(/\r?\n/).map((text) => {
        const match = text.match(/^([\da-f]{4})([^\t]*)\t+(.*)$/i)
        if (match) return { address: parseInt(match[1], 16), field: match[2].trim(), source: match[3].trim() }
        // The final address also terminates a compressed DS record.
        if (/^[\da-f]{4}$/i.test(text)) return { address: parseInt(text, 16), field: "", source: null }
        return text
    })
    const sourceLines = source.split(/\r?\n/).map((line) => line.trim())
    if (source.endsWith("\n")) sourceLines.pop()
    // Identify the original main.asm rows before assigning expansion rows. Reverse
    // alignment avoids consuming a following source instruction as a macro expansion.
    const mainRows: number[] = []
    const fileNames = [entryFile]
    for (let index = 0; index < records.length; index++) {
        const row = records[index]
        if (typeof row === "string") {
            if (row.startsWith("# End of file ") && fileNames.length > 1) fileNames.pop()
            continue
        }
        if (row.source === null) continue
        if (fileNames.at(-1) === entryFile) mainRows.push(index)
        const include = includedFile(row.source)
        if (include) fileNames.push(include)
    }
    const originalLines = new Map<number, number>()
    let candidate = mainRows.length - 1
    for (let line = sourceLines.length - 1; line >= 0; line--) {
        while (candidate >= 0 && (records[mainRows[candidate]] as ListingRow).source !== sourceLines[line]) candidate--
        if (candidate < 0) throw new Error(`z80asm listing is missing source line ${line + 1}`)
        originalLines.set(mainRows[candidate--], line + 1)
    }
    const segments: MemorySegment[] = []
    const mappings: SourceMapping[] = []
    const written = new Set<number>()
    let offset = 0
    const files = [{ name: entryFile, line: 0 }]
    let invocationLine: number | undefined
    let entryPoint: number | undefined

    for (let index = 0; index < records.length; index++) {
        const row = records[index]
        if (typeof row === "string") {
            if (row.startsWith("# End of file ") && files.length > 1) files.pop()
            continue
        }
        if (row.source === null) continue
        let mappedLine: number | undefined
        const file = files.at(-1)!
        if (file.name === entryFile) {
            invocationLine = originalLines.get(index) ?? invocationLine
            mappedLine = invocationLine
        } else {
            mappedLine = ++file.line
        }
        const include = includedFile(row.source)
        let bytes: number[] = []
        if (row.field) {
            if (/^[\da-f]{2}(?: [\da-f]{2})*$/i.test(row.field)) {
                bytes = row.field.split(" ").map((value) => parseInt(value, 16))
            } else if (/^(?:[\da-f]{2} )*\.\.(?: [\da-f]{2})*$/i.test(row.field)) {
                // z80asm abbreviates a DB string as ".."; numeric bytes remain
                // explicit (e.g. '.. 00'). The following pre-line address gives
                // its size, even when the following source line is ORG.
                const next = records.slice(index + 1).find((record): record is ListingRow => typeof record !== "string")
                if (!next) throw new Error("Unterminated z80asm string listing")
                const length = (next.address - row.address + 65536) % 65536
                const moreBytes = records.slice(index + 1).some((record) => typeof record !== "string" && record.field)
                const count = length || (binary.length - offset === 65536 && !moreBytes ? 65536 : 0)
                const tokens = row.field.split(" ")
                const marker = tokens.indexOf("..")
                const prefix = tokens.slice(0, marker).map((value) => parseInt(value, 16))
                const suffix = tokens.slice(marker + 1).map((value) => parseInt(value, 16))
                bytes = Array.from(binary.subarray(offset, offset + count))
                if (
                    bytes.length !== count ||
                    count < prefix.length + suffix.length ||
                    prefix.some((byte, i) => bytes[i] !== byte) ||
                    suffix.some((byte, i) => bytes[count - suffix.length + i] !== byte)
                )
                    throw new Error("z80asm string listing disagrees with binary")
            } else if (/^(?:0x)?[\da-f]{2}\.\.\.$/i.test(row.field)) {
                const next = records.slice(index + 1).find((record): record is ListingRow => typeof record !== "string")
                if (!next) throw new Error("Unterminated z80asm DS listing")
                const length = (next.address - row.address + 65536) % 65536
                // Zero-length and full 64 KiB fills share the same start/end address.
                const moreBytes = records.slice(index + 1).some((record) => typeof record !== "string" && record.field)
                const count = length || (binary.length - offset === 65536 && !moreBytes ? 65536 : 0)
                bytes = Array.from(binary.subarray(offset, offset + count))
                if (bytes.length !== count || bytes.some((byte) => byte !== parseInt(row.field.replace(/^0x/i, "").slice(0, 2), 16)))
                    throw new Error("z80asm DS listing disagrees with binary")
            } else throw new Error(`Unsupported z80asm listing bytes: ${row.field}`)
        }
        if (!row.field && /^(?:[\w.]+:\s*)?incbin\b/i.test(row.source)) {
            // z80asm emits no byte field for INCBIN, only the next address.
            const next = records.slice(index + 1).find((record): record is ListingRow => typeof record !== "string")
            if (!next) throw new Error("Unterminated z80asm INCBIN listing")
            const length = (next.address - row.address + 65536) % 65536
            const moreBytes = records.slice(index + 1).some((record) => typeof record !== "string" && record.field)
            const count = length || (binary.length - offset === 65536 && !moreBytes ? 65536 : 0)
            bytes = Array.from(binary.subarray(offset, offset + count))
            if (bytes.length !== count) throw new Error("z80asm INCBIN listing disagrees with binary")
        }
        if (bytes.length) {
            if (row.address + bytes.length > 65536) throw new Error("Program exceeds the Z80 64 KiB memory boundary")
            for (let i = 0; i < bytes.length; i++) {
                if (binary[offset + i] !== bytes[i]) throw new Error("z80asm listing disagrees with binary")
                if (written.has(row.address + i)) throw new Error("Overlapping z80asm memory segments")
                written.add(row.address + i)
            }
            entryPoint ??= row.address
            const last = segments.at(-1)
            if (last && last.address + last.bytes.length === row.address) last.bytes.push(...bytes)
            else segments.push({ address: row.address, bytes })
            if (mappedLine !== undefined) mappings.push({ file: file.name, line: mappedLine, address: row.address, bytes: [...bytes] })
            offset += bytes.length
        }
        if (include) files.push({ name: include, line: 0 })
    }
    if (entryPoint === undefined || offset === 0) throw new Error("Assembler produced no complete machine code")
    if (offset !== binary.length) throw new Error("z80asm listing does not account for all binary bytes")
    return { segments, entryPoint, mappings }
}

function includedFile(source: string): string | undefined {
    return source.match(/^\s*(?:[\w.]+:\s*)?include\s+["']([^"']+)["']/i)?.[1]
}
