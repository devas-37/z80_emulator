import test from "node:test"
import assert from "node:assert/strict"
import { containsMemoryAddress, memoryPage } from "../src/renderer/src/utils/memory-range.ts"

test("debugger full RAM retains zero-based pages and wraparound word access", () => {
    const ram = Uint8Array.from({ length: 65536 }, (_, i) => i & 255)
    assert.deepEqual(memoryPage(ram, 0, 0).bytes, ram.slice(0, 256))
    assert.deepEqual(memoryPage(ram, 0, 0xff00).bytes, ram.slice(0xff00))
    assert.equal(containsMemoryAddress(ram, 0, 0xffff + 1), true)
})

test("hardware partial page maps real addresses and keeps unread bytes unknown", () => {
    const bytes = new Uint8Array([0x41, 0x80, 0xff])
    const view = memoryPage(bytes, 0x4005, 0x4000)
    assert.equal(view.start, 0x4005)
    assert.deepEqual(view.bytes, bytes)
    assert.equal(containsMemoryAddress(bytes, 0x4005, 0x4004), false)
    assert.equal(containsMemoryAddress(bytes, 0x4005, 0x4005), true)
    assert.equal(containsMemoryAddress(bytes, 0x4005, 0x4007), true)
    assert.equal(containsMemoryAddress(bytes, 0x4005, 0x4008), false)
    assert.equal(memoryPage(bytes, 0x4005, 0x4100).bytes.length, 0)
})

test("unaligned hardware range spans pages without shifting or duplicating bytes", () => {
    const bytes = Uint8Array.from({ length: 300 }, (_, i) => i & 255)
    const first = memoryPage(bytes, 0x40f0, 0x4000)
    const second = memoryPage(bytes, 0x40f0, 0x4100)
    const third = memoryPage(bytes, 0x40f0, 0x4200)
    assert.deepEqual([first.start, second.start, third.start], [0x40f0, 0x4100, 0x4200])
    assert.deepEqual([first.bytes.length, second.bytes.length, third.bytes.length], [16, 256, 28])
    assert.deepEqual(new Uint8Array([...first.bytes, ...second.bytes, ...third.bytes]), bytes)
})

test("FFFF hardware byte does not invent a byte at 0000 for UInt16 inspector", () => {
    const bytes = new Uint8Array([0xab])
    assert.equal(memoryPage(bytes, 0xffff, 0xff00).start, 0xffff)
    assert.equal(containsMemoryAddress(bytes, 0xffff, 0xffff), true)
    assert.equal(containsMemoryAddress(bytes, 0xffff, 0x10000), false)
})
