import test from "node:test"
import assert from "node:assert/strict"
import { fileURLToPath } from "node:url"
import { assemble } from "../src/main/assembler/service.ts"
import { decodeZ80 } from "../src/renderer/src/utils/z80-disassembler.ts"
import { inspectionSourceIndex, inspectMemory } from "../src/renderer/src/utils/memory-inspection.ts"

const read =
    (bytes, base = 0x4000) =>
    (address) =>
        address >= base && address < base + bytes.length ? bytes[address - base] : undefined
const decode = (bytes, base = 0x4000) => decodeZ80(read(bytes, base), base)
for (const [bytes, mnemonic] of [
    [[0x3e, 0x42], "LD A,$42"],
    [[0x21, 0x34, 0x12], "LD HL,$1234"],
    [[0x18, 0xfe], "JR $4000"],
    [[0x10, 0xfc], "DJNZ $3FFE"],
    [[0xcb, 0x7e], "BIT 7,(HL)"],
    [[0xcb, 0x30], "SLL B"],
    [[0xed, 0xb0], "LDIR"],
    [[0xed, 0x4b, 0x34, 0x12], "LD BC,($1234)"],
    [[0xed, 0x71], "OUT (C),0"],
    [[0xed, 0x4d], "RETI"],
    [[0xdd, 0x21, 0x34, 0x12], "LD IX,$1234"],
    [[0xfd, 0x36, 0xfe, 0x42], "LD (IY-$02),$42"],
    [[0xdd, 0x66, 0x01], "LD H,(IX+$01)"],
    [[0xfd, 0x75, 0x80], "LD (IY-$80),L"],
    [[0xdd, 0x44], "LD B,IXH"],
    [[0xfd, 0x2e, 0x12], "LD IYL,$12"],
    [[0xdd, 0xcb, 0x80, 0x00], "RLC (IX-$80),B"],
    [[0xfd, 0xcb, 0x7f, 0xde], "SET 3,(IY+$7F)"],
    [[0xdd, 0xfd, 0xe9], "JP (IY)"],
    [[0xdd, 0xeb], "EX DE,HL"],
    [[0xdd, 0xed, 0x4a], "ADC HL,BC"],
    [[0xdd, 0x76], "HALT"],
])
    test(`decoder: ${mnemonic}`, () => {
        const result = decode(bytes)
        assert.equal(result.mnemonic, mnemonic)
        assert.equal(result.length, bytes.length)
        assert.equal(result.status, "instruction")
        assert.deepEqual(result.bytes, bytes)
    })

test("truncated immediate, index and CB forms are incomplete without inventing zero bytes", () => {
    for (const bytes of [[0x21], [0x21, 0x34], [0xdd], [0xdd, 0xcb], [0xdd, 0xcb, 0x01], [0xfd, 0x36, 0x05]]) {
        const result = decode(bytes)
        assert.equal(result.status, "incomplete")
        assert.deepEqual(result.bytes, bytes)
        assert.ok(result.length > bytes.length)
    }
    assert.equal(decode([0x21]).length, 3)
    assert.equal(decode([]).status, "unavailable")
    assert.equal(decode([0xed, 0x00]).status, "undefined")
})

test("prefix input is bounded and snapshot reading does not mutate RAM", () => {
    const memory = new Uint8Array(65536).fill(0xdd)
    let calls = 0
    const result = decodeZ80((address) => {
        calls++
        return memory[address]
    }, 0)
    assert.equal(result.status, "limit")
    assert.equal(calls, 16)
    assert.equal(result.bytes.length, 16)
    assert.ok(memory.every((byte) => byte === 0xdd))
})

test("relative targets and prefix decoding wrap at the 16-bit CPU address boundary when bytes are known", () => {
    const memory = new Uint8Array(65536)
    memory[0xffff] = 0x18
    memory[0] = 0xfe
    assert.equal(decodeZ80((at) => memory[at], 0xffff).mnemonic, "JR $FFFF")
    assert.equal(decode([0x18], 0xffff).status, "incomplete")
})

test("matching build resolves an operand click to its complete instruction", () => {
    const source = "    LD A,$42\n    DB $41\n"
    const mappings = [
        { address: 0x4000, bytes: [0x3e, 0x42], file: "main.asm", line: 1 },
        { address: 0x4002, bytes: [0x41], file: "main.asm", line: 2 },
    ]
    const index = inspectionSourceIndex(mappings, source)
    const inspect = inspectMemory(read([0x3e, 0x42, 0x41]), 0x4001, index)
    assert.equal(inspect.kind, "instruction")
    assert.equal(inspect.address, 0x4000)
    assert.equal(inspect.length, 2)
    assert.equal(inspect.decoded.mnemonic, "LD A,$42")
    assert.equal(inspect.source.line, 1)
    const data = inspectMemory(read([0x3e, 0x42, 0x41]), 0x4002, index)
    assert.equal(data.kind, "data")
    assert.equal(data.directive, "DB")
    assert.equal(data.decoded, undefined)
})

test("stale build bytes never claim a confirmed instruction or source line", () => {
    const index = inspectionSourceIndex([{ address: 0x4000, bytes: [0x3e, 0x42], file: "main.asm", line: 1 }], " LD A,$42")
    const result = inspectMemory(read([0x3e, 0x43]), 0x4001, index)
    assert.equal(result.kind, "possible")
    assert.equal(result.source, undefined)
    assert.equal(result.address, 0x4001)
    assert.equal(result.decoded.mnemonic, "LD B,E")
})

test("continuation rows and multiple emitted instructions keep operand boundaries", () => {
    const index = inspectionSourceIndex(
        [
            { address: 0x4000, bytes: [0xdd, 0x21, 0x34], file: "main.asm", line: 1 },
            { address: 0x4003, bytes: [0x12, 0x3e, 0x42], file: "main.asm", line: 1 },
        ],
        "    LD IX,$1234 : LD A,$42",
    )
    const result = inspectMemory(read([0xdd, 0x21, 0x34, 0x12, 0x3e, 0x42]), 0x4005, index)
    assert.equal(result.kind, "instruction")
    assert.equal(result.address, 0x4004)
    assert.equal(result.decoded.mnemonic, "LD A,$42")
})

test("data directives, bare labels and huge declarations use bounded local matching", () => {
    const bytes = new Array(65536).fill(0x41)
    const index = inspectionSourceIndex([{ address: 0, bytes, file: "main.asm", line: 1 }], 'array: DB "AAAA"')
    let calls = 0
    const result = inspectMemory(
        (at) => {
            calls++
            return bytes[at]
        },
        0x8000,
        index,
    )
    assert.equal(result.kind, "data")
    assert.ok(calls <= 16)
    const bare = inspectionSourceIndex([{ address: 0x4000, bytes: [0x34, 0x12], file: "main.asm", line: 1 }], "value DW $1234", { value: 0x4000 })
    assert.equal(inspectMemory(read([0x34, 0x12]), 0x4001, bare).directive, "DW")
    const macro = inspectionSourceIndex([{ address: 0x4000, bytes: [0x41], file: "main.asm", line: 1 }], "Emit DB")
    assert.equal(inspectMemory(read([0x41]), 0x4000, macro).kind, "possible")
})

test("base/CB/ED/IX/IY instruction families round-trip through real SjASMPlus", async (t) => {
    const executable = fileURLToPath(new URL(`../resources/assemblers/sjasmplus/${process.platform}-${process.arch}/sjasmplus`, import.meta.url))
    const cases = []
    for (const family of [[], [0xcb], [0xed], [0xdd], [0xfd], [0xdd, 0xcb, 5], [0xfd, 0xcb, 5]]) {
        for (let opcode = 0; opcode < 256; opcode++) {
            const address = 0x1000 + cases.length * 8
            const decoded = decode([...family, opcode, 0x12, 0x34, 0x56, 0x78], address)
            const indexedCB = family.length === 3 && opcode >>> 6 !== 1
            const indexedByte = family.length === 1 && [0xdd, 0xfd].includes(family[0]) && /I[XY][HL]/.test(decoded.mnemonic)
            const shift = family[0] === 0xcb && opcode >>> 3 === 6
            if (decoded.status === "instruction" && (!decoded.undocumented || indexedCB || indexedByte || shift)) cases.push(decoded)
        }
    }
    assert.ok(cases.length > 650)
    t.diagnostic(`Assembler round-trip: ${cases.length} opcode cases`)
    const source = cases.map((item) => `    ORG $${item.address.toString(16)}\n    ${item.mnemonic}`).join("\n")
    const result = await assemble({ source, revision: 1 }, executable)
    assert.equal(result.success, true, result.output)
    const image = new Map(result.segments.flatMap((segment) => segment.bytes.map((value, offset) => [segment.address + offset, value])))
    for (const item of cases) {
        assert.deepEqual(
            item.bytes,
            item.bytes.map((_, offset) => image.get(item.address + offset)),
            `${item.mnemonic}: ${item.bytes.map((value) => value.toString(16)).join(" ")}`,
        )
    }
})
