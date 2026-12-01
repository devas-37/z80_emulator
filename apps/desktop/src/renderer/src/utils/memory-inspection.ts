import type { SourceMapping } from "../../../shared/assembly"
import { decodeZ80, type ByteReader, type DecodedInstruction } from "./z80-disassembler.ts"

export interface SourceLocation {
    file: string
    line: number
}

interface SourceRegion {
    address: number
    bytes: number[]
    file: string
    line: number
    text: string
    kind: "code" | "data" | "unknown"
    directive?: string
}
export type InspectionIndex = ReadonlyMap<number, SourceRegion>
export interface MemoryInspection {
    kind: "instruction" | "data" | "possible"
    decoded?: DecodedInstruction
    source?: { file: string; line: number; text: string }
    directive?: string
    address: number
    length: number
}
const code = new Set(
    "NOP EX EXX DJNZ JR LD ADD ADC SUB SBC AND XOR OR CP INC DEC RLCA RRCA RLA RRA DAA CPL SCF CCF HALT RET JP OUT IN DI EI CALL PUSH POP RST RLC RRC RL RR SLA SRA SLL SLI SRL BIT RES SET NEG RETN RETI IM RRD RLD LDI LDD LDIR LDDR CPI CPD CPIR CPDR INI IND INIR INDR OUTI OUTD OTIR OTDR".split(
        " ",
    ),
)
const data = new Set(
    "DB DEFB BYTE DM DEFM TEXT DZ DEFZ DC ABYTE ABYTEC ABYTEZ DW DEFW WORD DD DEFD DWORD DL DEFL D24 DS DEFS BLOCK INCBIN".split(" "),
)
function sourceKind(text: string, address: number, symbols: Readonly<Record<string, number>>): Pick<SourceRegion, "kind" | "directive"> {
    const stripped = text.trim().replace(/^(?:[\w.$@?]+:\s*)+/, "")
    const tokens = stripped.match(/^\.?([\w]+)(?:\s+\.?([\w]+))?/)
    let operation = tokens?.[1]?.toUpperCase() ?? ""
    // Assemblers also accept unindented labels without a colon.
    if (!code.has(operation) && !data.has(operation) && /^\S/.test(text) && tokens?.[1] && symbols[tokens[1]] === address)
        operation = tokens?.[2]?.toUpperCase() ?? operation
    return data.has(operation) ? { kind: "data", directive: operation } : { kind: code.has(operation) ? "code" : "unknown" }
}

/** Built once for the loaded source. Continuation listing rows are merged before decoding boundaries. */
export function inspectionSourceIndex(mappings: SourceMapping[], source: string, symbols: Readonly<Record<string, number>> = {}): InspectionIndex {
    const lines = source.split(/\r?\n/)
    const regions: SourceRegion[] = []
    for (const mapping of mappings) {
        if (!mapping.bytes.length || mapping.address < 0 || mapping.address + mapping.bytes.length > 65536) continue
        const text = mapping.file === "main.asm" ? (lines[mapping.line - 1] ?? "") : ""
        const last = regions.at(-1)
        if (last && last.file === mapping.file && last.line === mapping.line && last.address + last.bytes.length === mapping.address) {
            last.bytes.push(...mapping.bytes)
        } else
            regions.push({
                address: mapping.address,
                bytes: [...mapping.bytes],
                file: mapping.file,
                line: mapping.line,
                text,
                ...sourceKind(text, mapping.address, symbols),
            })
    }
    const index = new Map<number, SourceRegion>()
    for (const region of regions) {
        // A huge data declaration must not cause a whole-RAM scan on each click.
        // Data confidence is local to the 16-byte listing window, never the whole image.
        const size = region.kind === "code" && region.bytes.length <= 256 ? region.bytes.length : 16
        for (let offset = 0; offset < region.bytes.length; offset += size) {
            const part = {
                ...region,
                address: region.address + offset,
                bytes: region.bytes.slice(offset, offset + size),
                kind: region.kind === "code" && region.bytes.length > 256 ? ("unknown" as const) : region.kind,
            }
            for (let i = 0; i < part.bytes.length; i++) index.set(part.address + i, part)
        }
    }
    return index
}

export function inspectMemory(read: ByteReader, address: number, index?: InspectionIndex): MemoryInspection {
    const region = index?.get(address)
    if (region && region.bytes.every((byte, i) => read(region.address + i) === byte)) {
        const source = { file: region.file, line: region.line, text: region.text.trim() }
        if (region.kind === "data") return { kind: "data", directive: region.directive, source, address, length: 1 }
        if (region.kind === "code") {
            const end = region.address + region.bytes.length
            const boundedRead: ByteReader = (at) => (at >= region.address && at < end ? read(at) : undefined)
            for (let start = region.address; start <= address;) {
                const decoded = decodeZ80(boundedRead, start)
                if (decoded.status !== "instruction" || !decoded.length) break
                if (start + decoded.length > address) return { kind: "instruction", decoded, source, address: start, length: decoded.bytes.length }
                start += decoded.length
            }
        }
        const decoded = decodeZ80(read, address)
        return { kind: "possible", decoded, source, address, length: decoded.bytes.length }
    }
    const decoded = decodeZ80(read, address)
    return { kind: "possible", decoded, address, length: decoded.bytes.length }
}
