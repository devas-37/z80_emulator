import type { SourceMapping } from "../../../shared/assembly"

/** Includes operand bytes, so a suspended T-state still maps to its source line. */
export function sourceLineIndex(mappings: SourceMapping[]): ReadonlyMap<number, number> {
    const lines = new Map<number, number>()
    for (const mapping of mappings) {
        if (mapping.file !== "main.asm" || !Number.isInteger(mapping.line) || mapping.line < 1) continue
        for (let offset = 0; offset < mapping.bytes.length; offset++) {
            const address = mapping.address + offset
            if (address >= 0 && address <= 0xffff) lines.set(address, mapping.line)
        }
    }
    return lines
}
