import test from "node:test"
import assert from "node:assert/strict"
import { ExecutionEngine } from "../src/renderer/src/emulation/engine.ts"
import { explainFlag, unknownFlagReason } from "../src/renderer/src/utils/flag-reasons.ts"

function execute(bytes, seed = 0, mode = "instruction") {
    const engine = new ExecutionEngine()
    engine.load([{ address: 0, bytes: Array.from(bytes) }], 0)
    const cpu = engine.machine.cpu.getState()
    for (const r of ["a", "b", "c", "d", "e", "h", "l"]) cpu[r] = seed
    cpu.h = 0x40
    cpu.l = 0
    cpu.ix = 0x4100
    cpu.iy = 0x4200
    cpu.sp = 0x4300
    cpu.iff2 = seed & 1
    for (const k of Object.keys(cpu.flags)) cpu.flags[k] = seed & 1
    for (const k of Object.keys(cpu.flags_prime)) cpu.flags_prime[k] = 1 - (seed & 1)
    engine.machine.cpu.setState(cpu)
    engine.machine.ram.sram.fill(seed, 0x4000, 0x4400)
    do {
        engine.step(mode)
    } while (!engine.atInstructionBoundary)
    return engine
}

test("all flag-writing opcode families have verified reasons", () => {
    const coverage = new Set()
    const families = []
    for (let op = 0; op < 256; op++) {
        if (![0xcb, 0xed, 0xdd, 0xfd].includes(op)) families.push([op, 0x20, 0x40, 0])
        families.push([0xcb, op], [0xed, op, 0x20, 0x40])
        if (![0xcb, 0xed, 0xdd, 0xfd].includes(op)) families.push([0xdd, op, 0x20, 0x40])
        families.push([0xdd, 0xcb, 0, op])
    }
    for (const bytes of families)
        for (const seed of [0, 1, 8, 15, 32, 127, 128, 153, 232, 255]) {
            const engine = execute(bytes, seed)
            for (const [key, change] of Object.entries(engine.flagChanges)) {
                coverage.add(key + change.before + change.after)
                const reason = explainFlag(key, change)
                assert.notEqual(reason.at(-1), unknownFlagReason, `${bytes.map((n) => n.toString(16))} seed=${seed} ${key}: ${change.instruction}`)
            }
        }
    for (const k of ["S", "Z", "Y", "H", "X", "P", "N", "C"]) {
        assert(coverage.has(k + "01"), k + " rising")
        assert(coverage.has(k + "10"), k + " falling")
    }
})

test("saved evidence survives CPU/RAM changes and checkpoint", () => {
    const engine = execute([0xc6, 0x20], 232)
    const saved = structuredClone(engine.flagChanges)
    assert.match(explainFlag("X", saved.X).join("\n"), /0x108/)
    engine.machine.ram.sram.fill(0)
    engine.machine.cpu.reset()
    assert.deepEqual(engine.flagChanges, saved)
    const restored = new ExecutionEngine()
    restored.restore(engine.capture())
    assert.deepEqual(restored.flagChanges, saved)
    engine.reset()
    assert.deepEqual(engine.flagChanges, {})
})

test("stepping granularity preserves instruction evidence", () => {
    const expected = execute([0xdd, 0xcb, 0, 0x06], 128).flagChanges
    for (const mode of ["machine-cycle", "t-state", "clk"]) assert.deepEqual(execute([0xdd, 0xcb, 0, 0x06], 128, mode).flagChanges, expected)
})
test("disabled tracking does not gather evidence and partial resumption falls back", () => {
    const engine = execute([0x00], 0)
    engine.machine.ram.sram.set([0xc6, 1], 1)
    engine.trackFlags = false
    engine.step("t-state")
    assert.equal(engine.flagStart, undefined)
    assert.deepEqual(engine.flagReads, [])
    engine.trackFlags = true
    while (!engine.atInstructionBoundary) engine.step("clk")
    for (const change of Object.values(engine.flagChanges)) assert.deepEqual(explainFlag("C", change), [unknownFlagReason])
})
test("missing metadata uses explicit fallback", () => {
    assert.deepEqual(explainFlag("C", { before: 0, after: 1, address: 0, instruction: "UNKNOWN" }), [unknownFlagReason])
})

test("multiple prefixes and wrapping instruction addresses use sampled opcode bytes", () => {
    for (const [address, bytes] of [
        [0, [0xdd, 0xfd, 0x84]],
        [65534, [0xfd, 0xcb, 0, 0x06]],
    ]) {
        const engine = new ExecutionEngine()
        const segments =
            address === 0
                ? [{ address, bytes }]
                : [
                      { address, bytes: bytes.slice(0, 2) },
                      { address: 0, bytes: bytes.slice(2) },
                  ]
        engine.load(segments, address)
        const s = engine.machine.cpu.getState()
        s.a = 0xff
        s.iy = 0x4000
        engine.machine.cpu.setState(s)
        engine.machine.ram.sram[0x4000] = 0x81
        engine.step("instruction")
        for (const [key, change] of Object.entries(engine.flagChanges)) {
            assert.equal(change.address, address)
            assert.notEqual(explainFlag(key, change).at(-1), unknownFlagReason)
        }
    }
})

test("failed load retains reasons; unchanged instructions preserve each flag's last change", () => {
    const engine = execute([0xc6, 0x20, 0x00], 232)
    const before = structuredClone(engine.flagChanges)
    assert.throws(() => engine.load([{ address: 65535, bytes: [1, 2] }], 0))
    assert.deepEqual(engine.flagChanges, before)
    engine.step("instruction")
    assert.deepEqual(engine.flagChanges, before)
    engine.load([{ address: 0, bytes: [0] }], 0)
    assert.deepEqual(engine.flagChanges, {})
})

test("resolver rejects inconsistent evidence instead of inventing a cause", () => {
    const engine = execute([0xc6, 0x20], 232)
    const change = structuredClone(engine.flagChanges.X)
    change.after = 1 - change.after
    assert.deepEqual(explainFlag("X", change), [unknownFlagReason])
})
