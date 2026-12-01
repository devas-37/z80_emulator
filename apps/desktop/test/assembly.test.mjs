import test from "node:test"
import assert from "node:assert/strict"
import { readFile, mkdtemp, writeFile, chmod, rm } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { assemble } from "../src/main/assembler/service.ts"
import { parseHex, parseDiagnostics, parseListing, parseSymbols } from "../src/main/assembler/parsers.ts"
import { Machine } from "@z80/cpu"
const executable =
    process.env.SJASMPLUS_PATH ||
    fileURLToPath(
        new URL(
            `../resources/assemblers/sjasmplus/${process.platform}-${process.arch}/${process.platform === "win32" ? "sjasmplus.exe" : "sjasmplus"}`,
            import.meta.url,
        ),
    )
const source = await readFile(new URL("./fixtures/segments.asm", import.meta.url), "utf8")
const build = (source, revision = 1) => assemble({ source, revision }, executable)

test("real SjASMPlus: multiple ORG, forward label, listing and symbols", async () => {
    const result = await build(source, 7)
    assert.equal(result.success, true, JSON.stringify(result.diagnostics))
    assert.equal(result.revision, 7)
    assert.deepEqual(result.segments, [
        { address: 0, bytes: [0x21, 0x00, 0x40, 0x76] },
        { address: 0x4000, bytes: [1, 2, 3, 4, 5] },
    ])
    assert.equal(result.symbols.array, 0x4000)
    assert.ok(result.mappings.some((item) => item.line === 2 && item.address === 0 && item.bytes[0] === 0x21))
    const machine = new Machine()
    machine.ram.write(0x2000, 0xa5)
    const snapshot = machine.load(result.segments, result.entryPoint)
    assert.equal(snapshot.memory[0x4000], 1)
    assert.equal(snapshot.memory[0x2000], 0xa5)
    assert.equal(snapshot.cpu.pc, 0)
    assert.equal(machine.cpu.run_instruction(), 10)
    assert.equal(machine.cpu.getState().h, 0x40)
})

test("real diagnostic, listing and symbol fixtures", async () => {
    const [log, listing, symbols] = await Promise.all(
        ["errors.txt", "segments.lst", "segments.sym"].map((name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), "utf8")),
    )
    assert.ok(parseDiagnostics(log).some((item) => item.line === 2 && item.severity === "error"))
    assert.ok(parseListing(listing).some((item) => item.address === 0x4004 && item.bytes[0] === 5))
    assert.equal(parseSymbols(symbols).array, 0x4000)
})

for (const [name, invalid] of [
    ["invalid operands", "        LD BC,DE\n"],
    ["undefined label", "        JP missing_label\n"],
    ["out of range value", "        DB 999\n"],
    ["memory overflow", "        ORG $FFFF\n        DW $1234\n"],
])
    test(name + " returns no loadable bytes and preserves a loaded machine", async () => {
        const machine = new Machine()
        machine.load([{ address: 0x100, bytes: [0x76] }], 0x100)
        const before = machine.snapshot()
        const result = await build(invalid)
        assert.equal(result.success, false, result.output)
        assert.deepEqual(result.segments, [])
        assert.ok(result.diagnostics.some((item) => item.severity === "error"))
        assert.deepEqual(machine.snapshot(), before)
    })

test("DB DW DS EQU and high entry point", async () => {
    const result = await build("value EQU $1234\n        ORG $8000\n        DB 1\n        DW value\n        DS 3, $AA\n")
    assert.equal(result.success, true, result.output)
    assert.equal(result.entryPoint, 0x8000)
    assert.deepEqual(result.segments, [{ address: 0x8000, bytes: [1, 0x34, 0x12, 0xaa, 0xaa, 0xaa] }])
})

test("missing assembler, empty program and cancellation are failures", async () => {
    assert.equal((await assemble({ source, revision: 1 }, "/missing/sjasmplus")).success, false)
    assert.equal((await build("; empty\n")).success, false)
    const controller = new AbortController()
    controller.abort()
    const result = await assemble({ source, revision: 1 }, executable, controller.signal)
    assert.equal(result.success, false)
    assert.deepEqual(result.segments, [])
})

test("timeout and cancellation terminate an active child", async () => {
    const directory = await mkdtemp(join(tmpdir(), "z80-assembler-test-"))
    try {
        const fake = join(directory, "assembler")
        await writeFile(fake, "#!/usr/bin/env node\nsetTimeout(() => {}, 30000);\n")
        await chmod(fake, 0o755)
        const timeout = await assemble({ source, revision: 1 }, fake, undefined, 50)
        assert.match(timeout.diagnostics[0].message, /timed out/)
        const controller = new AbortController()
        const pending = assemble({ source, revision: 1 }, fake, controller.signal)
        setTimeout(() => controller.abort(), 50)
        const cancelled = await pending
        assert.equal(cancelled.success, false)
        assert.match(cancelled.diagnostics[0].message, /cancelled/)
    } finally {
        await rm(directory, { recursive: true, force: true })
    }
})

test("HEX rejects corruption, truncation and addresses outside RAM", () => {
    assert.throws(() => parseHex(":010000007688\n:00000001FF"))
    assert.throws(() => parseHex(":010000007689"))
    assert.throws(() => parseHex(":020000040001F9\n:010000007689\n:00000001FF"))
})

test("listing maps every emitted instruction, including padded single-digit source line numbers", async () => {
    const source = `org 0

  LD HL, array
  LD A, (HL)
  LD B, 7

loop:
  INC HL
  LD C, (HL)
  CP C
  JR NC, next
  LD A, C

next:
  DJNZ loop

  HALT

org $4000
array:
  DB 23, 17, 91, 45, 12, 87, 3, 56
`
    const result = await build(source)
    assert.equal(result.success, true, result.output)
    const instructions = result.mappings.filter((mapping) => mapping.address < 0x4000)
    assert.deepEqual(
        instructions.map((mapping) => mapping.line),
        [3, 4, 5, 8, 9, 10, 11, 12, 15, 17],
    )
    assert.deepEqual(
        instructions.map((mapping) => mapping.address),
        [0, 3, 4, 6, 7, 8, 9, 11, 12, 14],
    )
})
