import type { ReadonlyMemory } from "../../../shared/emulation"

export function containsMemoryAddress(memory: ReadonlyMemory, baseAddress: number, at: number): boolean {
    const address = at & 0xffff
    return address >= baseAddress && address < baseAddress + memory.length
}

/** Slice only the known bytes of one address-aligned page; never pad unread RAM with zero. */
export function memoryPage(memory: ReadonlyMemory, baseAddress: number, page: number): { start: number; bytes: Uint8Array } {
    const start = Math.max(page, baseAddress)
    const end = Math.min(page + 256, baseAddress + memory.length)
    return { start, bytes: end > start ? memory.slice(start - baseAddress, end - baseAddress) : new Uint8Array(0) }
}
