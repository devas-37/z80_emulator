import test from "node:test"
import assert from "node:assert/strict"
import { Machine } from "@z80/cpu"
import { ExecutionEngine } from "../src/renderer/src/emulation/engine.ts"
import { EmulationRuntime } from "../src/renderer/src/emulation/runtime.ts"

function engine(bytes, address = 0x8000) {
    const engine = new ExecutionEngine()
    engine.load([{ address, bytes }], address)
    return engine
}

function finish(engine, mode) {
    let count = 0
    do {
        engine.step(mode)
        assert.ok(++count < 1000, "instruction must finish")
    } while (!engine.snapshot().instructionBoundary)
}

test("T-state fetch samples at rising T3, refreshes during T3/T4 and executes operands at their sampling edge", () => {
    const cpu = engine([0x3e, 0x42, 0x76])
    cpu.step("t-state")
    assert.equal(cpu.snapshot().bus.tState, 1)
    assert.equal(cpu.snapshot().bus.dataDriven, true)
    assert.equal(cpu.snapshot().bus.signals.CLK, false)
    assert.equal(cpu.snapshot().cpu.pc, 0x8000)
    assert.equal(cpu.snapshot().bus.signals.M1, true)
    cpu.step("t-state")
    assert.equal(cpu.snapshot().bus.signals.RD, true)
    cpu.step("t-state")
    assert.equal(cpu.snapshot().cpu.pc, 0x8001)
    assert.equal(cpu.snapshot().bus.data, 0)
    assert.equal(cpu.snapshot().bus.dataDriven, false)
    assert.equal(cpu.snapshot().bus.signals.RFSH, true)
    cpu.step("t-state")
    assert.equal(cpu.snapshot().bus.signals.RFSH, true)
    assert.equal(cpu.snapshot().bus.dataDriven, false)
    assert.equal(cpu.snapshot().bus.signals.RD, false)
    cpu.step("t-state")
    cpu.step("t-state")
    assert.equal(cpu.snapshot().cpu.a, 0)
    cpu.step("t-state")
    assert.equal(cpu.snapshot().cpu.a, 0x42)
    assert.equal(cpu.snapshot().cpu.pc, 0x8002)
    assert.equal(cpu.snapshot().totalTStates, 7)
    assert.equal(cpu.snapshot().instructions, 1)
})

test("machine cycles and mode switching continue the suspended instruction", () => {
    const cpu = engine([0x3e, 0x42, 0x32, 0x00, 0x40, 0x76])
    cpu.step("machine-cycle")
    assert.equal(cpu.snapshot().totalTStates, 4)
    assert.equal(cpu.snapshot().instructions, 0)
    cpu.step("instruction")
    assert.equal(cpu.snapshot().totalTStates, 7)
    cpu.step("t-state")
    cpu.step("machine-cycle")
    assert.equal(cpu.snapshot().totalTStates, 11)
    cpu.step("machine-cycle")
    cpu.step("machine-cycle")
    assert.equal(cpu.snapshot().memory[0x4000], 0)
    cpu.step("t-state")
    cpu.step("t-state")
    assert.equal(cpu.snapshot().memory[0x4000], 0)
    cpu.step("t-state")
    assert.equal(cpu.snapshot().memory[0x4000], 0x42)
    assert.equal(cpu.snapshot().totalTStates, 20)
    cpu.step("instruction")
    assert.equal(cpu.halted, true)
    assert.equal(cpu.snapshot().totalTStates, 24)
    const halted = cpu.snapshot()
    cpu.step("t-state")
    assert.equal(cpu.snapshot().totalTStates, halted.totalTStates + 1)
    assert.equal(cpu.snapshot().cpu.pc, halted.cpu.pc)
    assert.equal(cpu.snapshot().bus.signals.HALT, true)
    assert.equal(cpu.snapshot().bus.signals.M1, true)
})

const cases = [
    ["NOP", [0x00]],
    ["LD rr,nn", [0x01, 0x34, 0x12]],
    ["INC rr extension", [0x03]],
    ["ADD HL internal cycles", [0x09]],
    ["JR taken", [0x18, 0x02]],
    ["JR not taken", [0x28, 0x02]],
    ["DJNZ", [0x10, 0xfe]],
    ["CALL", [0xcd, 0x00, 0x40]],
    ["RET", [0xc9]],
    ["PUSH", [0xc5]],
    ["EX (SP),HL", [0xe3]],
    ["CB register", [0xcb, 0x00]],
    ["CB memory RMW", [0xcb, 0x06]],
    ["CB BIT memory", [0xcb, 0x46]],
    ["IX load", [0xdd, 0x21, 0x00, 0x40]],
    ["IX indexed store", [0xdd, 0x36, 0x01, 0x42]],
    ["IX indexed RMW", [0xdd, 0xcb, 0x01, 0x06]],
    ["IY indexed BIT", [0xfd, 0xcb, 0x01, 0x46]],
    ["ED arithmetic", [0xed, 0x4a]],
    ["LD I,A", [0xed, 0x47]],
    ["LDI", [0xed, 0xa0]],
    ["LDIR repeat", [0xed, 0xb0]],
    ["IN", [0xdb, 0x12]],
    ["OUT", [0xd3, 0x12]],
    ["INI", [0xed, 0xa2]],
    ["OUTI", [0xed, 0xa3]],
]
for (const [name, bytes] of cases) {
    test(`${name}: all granularities match direct CPU state, memory, I/O and cycle count`, () => {
        const direct = new Machine()
        direct.load([{ address: 0x8000, bytes }], 0x8000)
        const expectedIO = []
        direct.bus.io_read = (port) => {
            expectedIO.push(["read", port])
            return 0x42
        }
        direct.bus.io_write = (port, data) => expectedIO.push(["write", port, data])
        const cycles = direct.cpu.run_instruction()
        for (const mode of ["instruction", "machine-cycle", "t-state", "clk"]) {
            const cpu = engine(bytes)
            const actualIO = []
            cpu.machine.bus.io_read = (port) => {
                actualIO.push(["read", port])
                return 0x42
            }
            cpu.machine.bus.io_write = (port, data) => actualIO.push(["write", port, data])
            finish(cpu, mode)
            const result = cpu.snapshot()
            assert.equal(result.totalTStates, cycles, mode)
            assert.deepEqual(result.cpu, direct.snapshot().cpu, mode)
            assert.deepEqual(result.memory, direct.snapshot().memory, mode)
            assert.deepEqual(actualIO, expectedIO, mode)
        }
    })
}

test("internal extensions stay in the preceding machine cycle", () => {
    const cpu = engine([0x03]) // INC BC = M1 with two internal T-states
    cpu.step("machine-cycle")
    assert.equal(cpu.snapshot().totalTStates, 6)
    assert.equal(cpu.snapshot().bus.machineCycle, 1)
    assert.equal(cpu.snapshot().bus.tState, 6)
    assert.equal(cpu.snapshot().instructionBoundary, true)
})

test("reset/load discard pending writes; rejected loads preserve suspended execution", () => {
    const cpu = engine([0x32, 0x00, 0x40])
    cpu.machine.cpu.setState({ ...cpu.machine.cpu.getState(), a: 0x42 })
    for (let i = 0; i < 12; i++) cpu.step("t-state")
    const before = cpu.snapshot()
    assert.throws(() => cpu.load([{ address: 65535, bytes: [1, 2] }], 65535))
    assert.deepEqual(cpu.snapshot(), before)
    cpu.step("t-state")
    assert.equal(cpu.snapshot().memory[0x4000], 0x42)
    cpu.reset()
    assert.equal(cpu.snapshot().cpu.pc, 0x8000)
    assert.equal(cpu.snapshot().totalTStates, 0)
    assert.equal(cpu.snapshot().memory[0x4000], 0x42)
    cpu.step("t-state")
    cpu.load([{ address: 0x9000, bytes: [0x76] }], 0x9000)
    cpu.step("instruction")
    assert.equal(cpu.halted, true)
    assert.equal(cpu.snapshot().totalTStates, 4)
    assert.equal(cpu.snapshot().memory[0x4000], 0)
})

function runtime() {
    let now = 0
    let task
    const responses = []
    const clock = {
        now: () => now,
        schedule(callback, delay) {
            task = { callback, at: now + delay }
            return task
        },
        cancel(handle) {
            if (handle === task) task = undefined
        },
    }
    const runtime = new EmulationRuntime((response) => responses.push(response), clock)
    let id = 0
    return {
        send(request) {
            runtime.handle({ ...request, id: ++id })
            return responses.at(-1)
        },
        advance(ms) {
            const end = now + ms
            while (task && task.at <= end) {
                const next = task
                task = undefined
                now = next.at
                next.callback()
            }
            now = end
        },
        get scheduled() {
            return !!task
        },
        get last() {
            return responses.at(-1)
        },
    }
}

for (const mode of ["instruction", "machine-cycle", "t-state", "clk"]) {
    test(`runtime Run uses ${mode} speed and Pause resumes at the same position`, () => {
        const app = runtime()
        app.send({ command: "load", segments: [{ address: 0, bytes: [0x3e, 0x42, 0x76] }], entryPoint: 0 })
        app.send({ command: "run", mode, speed: 10 })
        app.advance(mode === "clk" ? 50 : 100)
        const paused = app.send({ command: "pause" })
        assert.equal(paused.running, false)
        assert.equal(paused.snapshot.bus.signals.CLK, mode === "clk")
        assert.equal(paused.snapshot.totalTStates, mode === "instruction" ? 7 : mode === "machine-cycle" ? 4 : mode === "clk" ? 0 : 1)
        app.advance(1000)
        assert.deepEqual(app.send({ command: "snapshot" }).snapshot, paused.snapshot)
        app.send({ command: "run", mode: "t-state", speed: 100 })
        app.advance(200)
        assert.equal(app.last.snapshot.cpu.halted, true)
        assert.ok(app.last.snapshot.totalTStates > 11)
        assert.equal(app.last.snapshot.instructions, 2)
        assert.equal(app.last.snapshot.cpu.pc, 3)
        assert.equal(app.last.running, true)
        assert.equal(app.scheduled, true)
        app.send({ command: "pause" })
        assert.equal(app.last.running, false)
        assert.equal(app.scheduled, false)
        assert.equal(app.send({ command: "step", mode: "instruction" }).success, true)
        assert.equal(app.last.snapshot.cpu.halted, true)
    })
}

test("runtime rejects invalid controls and preserves running program on failed load", () => {
    const app = runtime()
    assert.equal(app.send({ command: "step", mode: "instruction" }).success, false)
    app.send({ command: "load", segments: [{ address: 0, bytes: [0, 0, 0x76] }], entryPoint: 0 })
    assert.equal(app.send({ command: "run", mode: "invalid", speed: 1 }).success, false)
    assert.equal(app.send({ command: "run", mode: "instruction", speed: NaN }).success, false)
    app.send({ command: "run", mode: "instruction", speed: 10 })
    assert.equal(app.send({ command: "step", mode: "instruction" }).success, false)
    assert.equal(app.send({ command: "load", segments: [{ address: -1, bytes: [0] }], entryPoint: 0 }).success, false)
    app.advance(100)
    assert.equal(app.last.snapshot.instructions, 1)
    assert.equal(app.last.running, true)
    app.send({ command: "reset" })
    app.advance(1000)
    const result = app.send({ command: "snapshot" })
    assert.equal(result.running, false)
    assert.equal(result.snapshot.totalTStates, 0)
})

test("HALT repeats M1 and refresh, increments R and holds PC without executing following bytes", () => {
    const cpu = engine([0x76, 0x3e, 0x42])
    cpu.step("instruction")
    const halted = cpu.snapshot()
    for (let cycle = 0; cycle < 3; cycle++) {
        cpu.step("t-state")
        assert.equal(cpu.snapshot().bus.address, 0x8000)
        assert.equal(cpu.snapshot().bus.signals.M1, true)
        assert.equal(cpu.snapshot().bus.signals.HALT, true)
        cpu.step("t-state")
        cpu.step("t-state")
        assert.equal(cpu.snapshot().cpu.r, halted.cpu.r + cycle + 1)
        cpu.step("t-state")
        assert.equal(cpu.snapshot().bus.signals.RFSH, true)
        assert.equal(cpu.snapshot().cpu.pc, 0x8001)
        assert.equal(cpu.snapshot().cpu.a, 0)
        assert.equal(cpu.snapshot().instructions, 1)
    }
    assert.equal(cpu.snapshot().totalTStates, 16)
    cpu.reset()
    assert.equal(cpu.halted, false)
})

// Keep editor follow tied to the instruction start while stream PC samples operands.
test("execution address follows instruction boundaries, jumps, HALT and suspended operands", () => {
    const cpu = engine([0x21, 0x00, 0x40, 0xc3, 0x06, 0x80, 0x76])
    for (let tick = 0; tick < 9; tick++) {
        cpu.step("t-state")
        assert.equal(cpu.snapshot().instructionAddress, 0x8000)
    }
    cpu.step("t-state")
    assert.equal(cpu.snapshot().instructionAddress, 0x8003)
    cpu.step("instruction")
    assert.equal(cpu.snapshot().instructionAddress, 0x8006)
    cpu.step("instruction")
    assert.equal(cpu.snapshot().cpu.pc, 0x8007)
    assert.equal(cpu.snapshot().instructionAddress, 0x8006)
    cpu.step("instruction")
    assert.equal(cpu.snapshot().instructionAddress, 0x8006)
})

test("CLK toggles half-periods; fetch samples on rising T3 and full T-state steps preserve phase", () => {
    const cpu = engine([0x3e, 0x42, 0x76])
    assert.equal(cpu.snapshot().bus.signals.CLK, false)
    for (let edge = 1; edge <= 5; edge++) cpu.clockEdge()
    assert.equal(cpu.snapshot().bus.signals.CLK, true)
    assert.equal(cpu.snapshot().bus.tState, 3)
    assert.equal(cpu.snapshot().totalTStates, 2)
    assert.equal(cpu.snapshot().cpu.pc, 0x8001)
    cpu.clockEdge()
    assert.equal(cpu.snapshot().bus.signals.CLK, false)
    assert.equal(cpu.snapshot().cpu.pc, 0x8001)
    assert.equal(cpu.snapshot().cpu.r, 1)
    cpu.clockEdge() // rising T4
    cpu.step("t-state") // falling T4, rising operand T1
    assert.equal(cpu.snapshot().bus.signals.CLK, true)
    assert.equal(cpu.snapshot().totalTStates, 4)
    cpu.step("instruction")
    assert.equal(cpu.snapshot().bus.signals.CLK, false)
    assert.equal(cpu.snapshot().totalTStates, 7)
    assert.equal(cpu.snapshot().cpu.a, 0x42)
})

test("CLK writes memory and I/O exactly once at falling sampling edges", () => {
    const cpu = engine([0x3e, 0x42, 0x32, 0x00, 0x40, 0xd3, 0x12])
    const writes = []
    const memWrite = cpu.machine.bus.mem_write
    cpu.machine.bus.mem_write = (address, data) => {
        writes.push(["memory", address, data])
        memWrite(address, data)
    }
    cpu.machine.bus.io_write = (port, data) => writes.push(["io", port, data])
    cpu.step("instruction")
    for (let edge = 0; edge < 25; edge++) cpu.clockEdge() // final memory write T3 rising
    assert.equal(cpu.snapshot().bus.signals.CLK, true)
    assert.equal(cpu.snapshot().memory[0x4000], 0)
    assert.deepEqual(writes, [])
    cpu.clockEdge()
    assert.equal(cpu.snapshot().memory[0x4000], 0x42)
    assert.deepEqual(writes, [["memory", 0x4000, 0x42]])
    for (let edge = 0; edge < 21; edge++) cpu.clockEdge() // final I/O T3 rising
    assert.equal(writes.length, 1)
    cpu.clockEdge()
    assert.deepEqual(writes, [
        ["memory", 0x4000, 0x42],
        ["io", 0x4212, 0x42],
    ])
})

test("runtime rejects CLK during Run and resumes a paused half-period without resetting phase", () => {
    const app = runtime()
    assert.equal(app.send({ command: "clock" }).success, false)
    app.send({ command: "load", segments: [{ address: 0, bytes: [0x3e, 0x42, 0x76] }], entryPoint: 0 })
    assert.equal(app.send({ command: "clock" }).snapshot.bus.signals.CLK, true)
    app.send({ command: "run", mode: "instruction", speed: 10 })
    assert.equal(app.send({ command: "clock" }).success, false)
    const paused = app.send({ command: "pause" })
    assert.equal(paused.snapshot.bus.signals.CLK, true)
    assert.equal(paused.snapshot.totalTStates, 0)
    app.send({ command: "run", mode: "instruction", speed: 10 })
    app.advance(100)
    assert.equal(app.last.snapshot.totalTStates, 7)
    assert.equal(app.last.snapshot.cpu.a, 0x42)
    assert.equal(app.last.snapshot.bus.signals.CLK, false)
    app.send({ command: "pause" })
    app.send({ command: "clock" })
    const reset = app.send({ command: "reset" })
    assert.equal(reset.snapshot.bus.signals.CLK, false)
    assert.equal(reset.snapshot.totalTStates, 0)
})

test("CLK mode Step advances one edge and preserves phase across mode switches", () => {
    const cpu = engine([0x00])
    cpu.step("clk")
    assert.equal(cpu.snapshot().bus.signals.CLK, true)
    assert.equal(cpu.snapshot().totalTStates, 0)
    cpu.step("t-state")
    assert.equal(cpu.snapshot().bus.signals.CLK, true)
    assert.equal(cpu.snapshot().totalTStates, 1)
    cpu.step("clk")
    assert.equal(cpu.snapshot().bus.signals.CLK, false)
    assert.equal(cpu.snapshot().totalTStates, 2)
})

test("CLK Run Hz counts full periods with two edges per period", () => {
    const app = runtime()
    app.send({ command: "load", segments: [{ address: 0, bytes: [0] }], entryPoint: 0 })
    app.send({ command: "run", mode: "clk", speed: 1 })
    app.advance(500)
    let snapshot = app.send({ command: "snapshot" }).snapshot
    assert.equal(snapshot.bus.signals.CLK, true)
    assert.equal(snapshot.totalTStates, 0)
    app.advance(500)
    snapshot = app.send({ command: "pause" }).snapshot
    assert.equal(snapshot.bus.signals.CLK, false)
    assert.equal(snapshot.totalTStates, 1)
})

test("opcode fetch control signals follow the half-clock waveform", () => {
    const cpu = engine([0x00])
    const samples = []
    cpu.machine.bus.opcode_read = (address) => {
        samples.push(address)
        return 0
    }
    const expected = [
        [true, true, false, false, false],
        [false, true, true, true, false],
        [true, true, true, true, false],
        [false, true, true, true, false],
        [true, false, false, false, true],
        [false, false, true, false, true],
        [true, false, true, false, true],
        [false, false, false, false, true],
    ]
    for (let edge = 0; edge < expected.length; edge++) {
        cpu.step("clk")
        const pins = cpu.snapshot().bus.signals
        assert.deepEqual([pins.CLK, pins.M1, pins.MREQ, pins.RD, pins.RFSH], expected[edge], `edge ${edge + 1}`)
        assert.equal(samples.length, edge < 4 ? 0 : 1)
    }
    assert.equal(cpu.snapshot().totalTStates, 4)
    assert.equal(cpu.snapshot().instructions, 1)
})

test("DATA shows SRAM during reads before sampling, then releases during refresh", () => {
    const cpu = engine([0x3e, 0xa5])
    let reads = 0
    cpu.machine.bus.opcode_read = (address) => {
        reads++
        return cpu.machine.ram.read(address)
    }
    cpu.step("clk") // rising T1: address only
    assert.equal(cpu.snapshot().bus.dataDriven, false)
    cpu.step("clk") // falling T1: SRAM responds to read
    assert.equal(cpu.snapshot().bus.dataDriven, true)
    assert.equal(cpu.snapshot().bus.data, 0x3e)
    assert.equal(reads, 0)
    cpu.step("clk")
    cpu.step("clk")
    cpu.step("clk") // rising T3: latch once
    assert.equal(reads, 1)
    assert.equal(cpu.snapshot().bus.dataDriven, true)
    assert.equal(cpu.snapshot().bus.data, 0x3e)
    cpu.step("clk") // refresh releases DATA
    assert.equal(cpu.snapshot().bus.dataDriven, false)
    cpu.step("clk")
    cpu.step("clk")
    assert.equal(reads, 1)
    cpu.step("clk")
    cpu.step("clk") // operand read, before CPU sampling
    assert.equal(cpu.snapshot().bus.dataDriven, true)
    assert.equal(cpu.snapshot().bus.data, 0xa5)
    assert.equal(cpu.snapshot().cpu.a, 0)
    cpu.step("instruction")
    assert.equal(cpu.snapshot().cpu.a, 0xa5)
    assert.equal(cpu.snapshot().bus.dataDriven, false)
})

test("T-State Run at 1 T/s exposes 500 ms edges and preserves paused phase", () => {
    const app = runtime()
    app.send({ command: "load", segments: [{ address: 0, bytes: [0] }], entryPoint: 0 })
    app.send({ command: "run", mode: "t-state", speed: 1 })
    app.advance(499)
    assert.equal(app.send({ command: "snapshot" }).snapshot.bus.signals.CLK, false)
    app.advance(1)
    const high = app.send({ command: "pause" }).snapshot
    assert.equal(high.bus.signals.CLK, true)
    assert.equal(high.totalTStates, 0)
    app.advance(1000)
    assert.deepEqual(app.send({ command: "snapshot" }).snapshot, high)
    app.send({ command: "run", mode: "t-state", speed: 1 })
    app.advance(500)
    const low = app.send({ command: "snapshot" }).snapshot
    assert.equal(low.bus.signals.CLK, false)
    assert.equal(low.totalTStates, 1)
    app.advance(3000)
    const complete = app.send({ command: "pause" }).snapshot
    assert.equal(complete.totalTStates, 4)
    assert.equal(complete.instructions, 1)
    assert.equal(complete.bus.signals.CLK, false)
})

test("load publishes cleared pages outside the new program segments", () => {
    const cpu = engine([0x76])
    cpu.load(
        [
            { address: 0x4000, bytes: [0x42] },
            { address: 0xffff, bytes: [0xa5] },
        ],
        0x4000,
    )
    cpu.dirtyPages.fill(0)
    const revision = cpu.memoryRevision
    const pageRevision = cpu.pageRevisions[0x40]
    cpu.load([{ address: 0, bytes: [0x76] }], 0)
    assert.equal(cpu.machine.ram.read(0x4000), 0)
    assert.equal(cpu.machine.ram.read(0xffff), 0)
    assert.equal(cpu.dirtyPages[0x40], 1)
    assert.equal(cpu.dirtyPages[0xff], 1)
    assert.equal(cpu.pageRevisions[0x40], pageRevision + 1)
    assert.equal(cpu.memoryRevision, revision + 1)
})
