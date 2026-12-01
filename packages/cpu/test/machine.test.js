import test from "node:test"
import assert from "node:assert/strict"
import { Machine } from "@z80/cpu"

test("loading clears untouched RAM, snapshots are isolated, CPU starts at ORG", () => {
    const machine = new Machine()
    machine.ram.write(0x2000, 0xa5)
    const snapshot = machine.load([{ address: 0x8000, bytes: [0x3e, 0x42, 0x76] }], 0x8000)
    assert.equal(snapshot.memory[0x2000], 0)
    assert.equal(snapshot.cpu.pc, 0x8000)
    assert.equal(snapshot.cpu.halted, false)
    assert.equal(snapshot.loaded, true)
    snapshot.memory[0x8000] = 0
    assert.equal(machine.ram.read(0x8000), 0x3e)
    assert.equal(machine.cpu.run_instruction(), 7)
    assert.equal(machine.cpu.getState().a, 0x42)
})

test("invalid load is atomic for bytes and CPU state", () => {
    const machine = new Machine()
    machine.load([{ address: 0x1000, bytes: [0x3e, 7, 0x76] }], 0x1000)
    machine.cpu.run_instruction()
    const before = machine.snapshot()
    for (const [segments, entry] of [
        [
            [
                { address: 0, bytes: [1] },
                { address: 65535, bytes: [1, 2] },
            ],
            0,
        ],
        [[{ address: 0, bytes: [256] }], 0],
        [
            [
                { address: 0, bytes: [1] },
                { address: 0, bytes: [2] },
            ],
            0,
        ],
        [[{ address: 0, bytes: [1] }], 1],
    ]) {
        assert.throws(() => machine.load(segments, entry))
        assert.deepEqual(machine.snapshot(), before)
    }
})

test("step executes instructions, stores RAM and clocks through HALT; reset retains RAM", () => {
    const machine = new Machine()
    assert.throws(() => machine.step(), /No program/)
    assert.throws(() => machine.reset(), /No program/)
    machine.load([{ address: 0x8000, bytes: [0x3e, 0x42, 0x32, 0x00, 0x40, 0x76] }], 0x8000)
    let snapshot = machine.step()
    assert.equal(snapshot.cpu.a, 0x42)
    assert.equal(snapshot.cpu.pc, 0x8002)
    snapshot = machine.step()
    assert.equal(snapshot.memory[0x4000], 0x42)
    snapshot = machine.step()
    assert.equal(snapshot.cpu.halted, true)
    const halted = machine.step()
    assert.equal(halted.cpu.pc, snapshot.cpu.pc)
    assert.equal(halted.cpu.halted, true)
    assert.equal(halted.cpu.r, (snapshot.cpu.r + 1) & 0x7f)
    assert.deepEqual(halted.memory, snapshot.memory)
    snapshot = machine.reset()
    assert.equal(snapshot.cpu.pc, 0x8000)
    assert.equal(snapshot.cpu.halted, false)
    assert.equal(snapshot.memory[0x4000], 0x42)
})

test("reset restores every CPU register to fresh-load defaults without changing RAM", () => {
    const machine = new Machine()
    const initial = machine.load([{ address: 0x8000, bytes: [0x76] }], 0x8000).cpu
    const dirty = structuredClone(initial)
    for (const name of Object.keys(dirty)) {
        if (typeof dirty[name] === "number") dirty[name] = 1
        else if (typeof dirty[name] === "boolean") dirty[name] = true
    }
    for (const flags of [dirty.flags, dirty.flags_prime]) {
        for (const name of Object.keys(flags)) flags[name] = 1
    }
    machine.cpu.setState(dirty)
    machine.ram.write(0x4000, 0xa5)
    const before = machine.snapshot().memory
    const reset = machine.reset()
    assert.deepEqual(reset.cpu, initial)
    assert.deepEqual(reset.memory, before)
})

test("reloading clears previous program bytes and ORG gaps across all RAM", () => {
    const machine = new Machine()
    machine.ram.sram.fill(0xa5)
    machine.load(
        [
            { address: 0, bytes: [0x76] },
            { address: 0xffff, bytes: [0x42] },
        ],
        0,
    )
    const expected = new Uint8Array(65536)
    expected[0] = 0x76
    expected[0xffff] = 0x42
    assert.deepEqual(machine.snapshot().memory, expected)
    machine.load([{ address: 0x4000, bytes: [0x76] }], 0x4000)
    expected.fill(0)
    expected[0x4000] = 0x76
    assert.deepEqual(machine.snapshot().memory, expected)
})
