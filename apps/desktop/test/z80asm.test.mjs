import test from "node:test"
import assert from "node:assert/strict"
import { fileURLToPath } from "node:url"
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { assemble } from "../src/main/assembler/service.ts"
import { parseZ80asmProgram, parseZ80asmDiagnostics, parseZ80asmSymbols } from "../src/main/assembler/z80asm.ts"
import { ExecutionEngine } from "../src/renderer/src/emulation/engine.ts"
const executable =
    process.env.Z80ASM_PATH ||
    fileURLToPath(
        new URL(
            `../resources/assemblers/z80asm/${process.platform}-${process.arch}/${process.platform === "win32" ? "z80asm.exe" : "z80asm"}`,
            import.meta.url,
        ),
    )
const build = (source) => assemble({ source, revision: 1, assembler: "z80asm" }, executable)

const maximum = `org 0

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

test("real z80asm: unindented HALT, multiple ORG, symbols and every source line execute correctly", async () => {
    const result = await build(maximum)
    assert.equal(result.success, true, JSON.stringify(result.diagnostics))
    assert.deepEqual(result.segments, [
        { address: 0, bytes: [0x21, 0, 0x40, 0x7e, 6, 7, 0x23, 0x4e, 0xb9, 0x30, 1, 0x79, 0x10, 0xf8, 0x76] },
        { address: 0x4000, bytes: [23, 17, 91, 45, 12, 87, 3, 56] },
    ])
    assert.deepEqual(result.symbols, { array: 0x4000, loop: 6, next: 12 })
    assert.deepEqual(
        result.mappings.filter((m) => m.address < 0x4000).map((m) => m.line),
        [3, 4, 5, 8, 9, 10, 11, 12, 15, 17],
    )
    const engine = new ExecutionEngine()
    engine.load(result.segments, result.entryPoint)
    for (let i = 0; i < 100 && !engine.halted; i++) engine.step("instruction")
    assert.equal(engine.halted, true)
    assert.equal(engine.snapshot().cpu.a, 91)
})

test("z80asm native DB/DW/DS/EQU and tab-indented source preserve addressed bytes", async () => {
    const result = await build("value: equ $1234\norg $8000\n\tDB 1,2,3,4,5,6,7,8,9,10\n\tDW value\n\tDS 5,$AA\n\tHALT\n")
    assert.equal(result.success, true, JSON.stringify(result.diagnostics))
    assert.equal(result.entryPoint, 0x8000)
    assert.deepEqual(result.segments, [{ address: 0x8000, bytes: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 0x34, 0x12, 0xaa, 0xaa, 0xaa, 0xaa, 0xaa, 0x76] }])
    assert.equal(result.symbols.value, 0x1234)
    assert.deepEqual(
        result.mappings.map((m) => m.line),
        [3, 4, 5, 6],
    )
})

test("z80asm macros map expansions to invocation and preserve following source lines", async () => {
    const result = await build("org 0\ncopy: macro val\n LD A,val\n INC A\nendm\n copy 2\n copy 3\n HALT\n")
    assert.equal(result.success, true, JSON.stringify(result.diagnostics))
    assert.deepEqual(
        result.mappings.map((m) => m.line),
        [6, 6, 7, 7, 8],
    )
})

test("z80asm include listing retains file and source line without shifting main.asm", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "z80asm-include-"))
    t.after(() => rm(directory, { recursive: true, force: true }))
    const path = join(directory, "included.asm")
    await writeFile(path, " DB $aa\n; comment\n DB $bb\n")
    const result = await build(`org 0\n DB 1\n include "${path}"\n HALT\n`)
    assert.equal(result.success, true, JSON.stringify(result.diagnostics))
    assert.deepEqual(
        result.mappings.map((m) => [m.file, m.line]),
        [
            ["main.asm", 2],
            [path, 1],
            [path, 3],
            ["main.asm", 4],
        ],
    )
})

for (const [name, source] of [
    ["invalid operand", " LD BC,DE\n"],
    ["undefined label", " JP missing\n"],
    ["memory overflow", "org $ffff\n DW 1\n"],
    ["overlapping segments", "org 0\n DB 1\norg 0\n DB 2\n"],
    ["empty program", "; empty\n"],
])
    test(`z80asm ${name} returns no loadable program`, async () => {
        const engine = new ExecutionEngine()
        engine.load([{ address: 0x100, bytes: [0x76] }], 0x100)
        const before = engine.snapshot()
        const result = await build(source)
        assert.equal(result.success, false)
        assert.ok(result.diagnostics.some((d) => d.severity === "error"))
        assert.deepEqual(result.segments, [])
        assert.deepEqual(engine.snapshot(), before)
    })

test("z80asm warnings retain native severity and source location", async () => {
    const result = await build("org 0\n DB 256\n HALT\n")
    assert.equal(result.success, true, JSON.stringify(result.diagnostics))
    assert.ok(result.diagnostics.some((d) => d.severity === "warning" && d.file === "main.asm" && d.line === 2))
})

test("z80asm missing executable, cancellation and timeout fail safely", async () => {
    const request = { source: " HALT\n", revision: 1, assembler: "z80asm" }
    const missing = await assemble(request, "/missing/z80asm")
    assert.equal(missing.success, false)
    assert.match(missing.diagnostics[0].message, /z80asm/)
    const controller = new AbortController()
    controller.abort()
    assert.equal((await assemble(request, executable, controller.signal)).success, false)
    assert.equal((await assemble(request, executable, undefined, 0)).success, false)
})

test("z80asm parsers reject unverified bytes and preserve native symbol scopes", async () => {
    const source = "org $8000\n HALT\n"
    const result = await build(source)
    assert.equal(result.success, true)
    assert.throws(() => parseZ80asmProgram(result.listing, Uint8Array.of(0), source), /disagrees/)
    assert.throws(() => parseZ80asmProgram(result.listing, Uint8Array.of(0x76, 0), source), /all binary/)
    assert.deepEqual(parseZ80asmSymbols("scope.name:\tequ $1234\n"), { "scope.name": 0x1234 })
    assert.equal(parseZ80asmDiagnostics("main.asm:2: warning: byte truncated\n")[0].severity, "warning")
})

test("real z80asm output fixtures parse addressed segments, DS, source maps, symbols and warnings", async () => {
    const fixture = (name) => new URL(`./fixtures/z80asm/${name}`, import.meta.url)
    const [listing, binary, source, symbols, warnings] = await Promise.all([
        readFile(fixture("main.lst"), "utf8"),
        readFile(fixture("main.bin")),
        readFile(fixture("main.asm"), "utf8"),
        readFile(fixture("main.sym"), "utf8"),
        readFile(fixture("warning.txt"), "utf8"),
    ])
    const result = parseZ80asmProgram(listing, binary, source)
    assert.equal(result.entryPoint, 0x8000)
    assert.deepEqual(result.segments, [
        { address: 0x8000, bytes: [0x21, 0x00, 0x40, 0x76] },
        { address: 0x4000, bytes: [1, 2, 3, 4, 5, 0x34, 0x12, 0xaa, 0xaa, 0xaa, 0xaa, 0xaa] },
    ])
    assert.deepEqual(
        result.mappings.map((m) => m.line),
        [5, 6, 9, 10, 11],
    )
    assert.equal(parseZ80asmSymbols(symbols).array, 0x4000)
    assert.equal(parseZ80asmDiagnostics(warnings)[0].severity, "warning")
})

test("z80asm native zero-filled DS, empty DS and fills ending at 64 KiB", async () => {
    for (const [source, address, length] of [
        ["org 0\n DS 0\n HALT\n", 0, 1],
        ["org $fffe\n DS 2\n", 0xfffe, 2],
        ["org 0\n DS 65536\n", 0, 65536],
    ]) {
        const result = await build(source)
        assert.equal(result.success, true, JSON.stringify(result.diagnostics))
        assert.equal(result.segments[0].address, address)
        assert.equal(result.segments[0].bytes.length, length)
    }
})

test("macro instructions identical to the next source line keep the invocation mapping", async () => {
    const result = await build("org 0\ncopy: macro\n HALT\nendm\n copy\n HALT\n")
    assert.equal(result.success, true, JSON.stringify(result.diagnostics))
    assert.deepEqual(
        result.mappings.map((m) => m.line),
        [5, 6],
    )
})

test("native abbreviated DB string listings retain numeric bytes and source mappings across ORG", async () => {
    const source = 'org $100\nmsg: db 42,"HELLO",0\norg $4000\nlast: db "Z80!",0\n'
    const result = await build(source)
    assert.equal(result.success, true, JSON.stringify(result.diagnostics))
    assert.deepEqual(result.segments, [
        { address: 0x100, bytes: [42, 72, 69, 76, 76, 79, 0] },
        { address: 0x4000, bytes: [90, 56, 48, 33, 0] },
    ])
    assert.deepEqual(
        result.mappings.map((row) => row.line),
        [2, 4],
    )
})

test("abbreviated strings reject truncated/mismatched binary and unterminated records", () => {
    const source = 'db 42,"HI",0\n'
    const listing = '0000 2a .. 00\t\tdb 42,"HI",0\n0004\n'
    assert.throws(() => parseZ80asmProgram(listing, Uint8Array.from([42, 72, 73]), source), /disagrees with binary/)
    assert.throws(() => parseZ80asmProgram(listing, Uint8Array.from([41, 72, 73, 0]), source), /disagrees with binary/)
    assert.throws(() => parseZ80asmProgram(listing, Uint8Array.from([42, 72, 73, 1]), source), /disagrees with binary/)
    assert.throws(() => parseZ80asmProgram(listing.replace("0004\n", ""), Uint8Array.from([42, 72, 73, 0]), source), /Unterminated/)
})
