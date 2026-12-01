import { DeviceMirror } from "@z80/devices"
import test from "node:test"
import assert from "node:assert/strict"
import { Worker as NodeWorker } from "node:worker_threads"
import { EmulationRuntime } from "../src/renderer/src/emulation/runtime.ts"
import { ExecutionEngine } from "../src/renderer/src/emulation/engine.ts"
import { EmulationClient } from "../src/renderer/src/emulation/client.ts"
import { defaultExecutionSettings } from "../src/shared/emulation.ts"

// Real worker_threads messaging exercises structured clone and independent ownership.
class BrowserWorker {
    onmessage
    onerror
    constructor() {
        this.thread = new NodeWorker(new URL("./helpers/emulation-worker.mjs", import.meta.url))
        this.thread.on("message", (data) => this.onmessage?.({ data }))
        this.thread.on("error", (error) => this.onerror?.(error))
    }
    postMessage(data) {
        this.thread.postMessage(data)
    }
    terminate() {
        void this.thread.terminate()
    }
}
globalThis.Worker = BrowserWorker
globalThis.requestAnimationFrame = (callback) => setTimeout(() => callback(performance.now()), 16)
globalThis.cancelAnimationFrame = clearTimeout

function fixture(transport = false, autoAck = true) {
    let now = 0,
        task,
        id = 0,
        runtime,
        response
    const deliveries = []
    const deviceMirror = new DeviceMirror()
    const mirror = new Uint8Array(65536)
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
    runtime = new EmulationRuntime(
        (result) => {
            // Actual message serialization, with a stable renderer RAM mirror.
            response = transport ? structuredClone(result) : result
            if (!result.success) return
            const delivery = response.delivery
            if (transport) {
                if (delivery.fullMemory) mirror.set(delivery.fullMemory)
                for (const delta of delivery.memoryChanges) mirror.set(delta.bytes, delta.address)
                response.snapshot.memory = mirror
                deviceMirror.apply(delivery.devices, delivery.sequence)
                response.snapshot.devices = deviceMirror.snapshot()
            }
            deliveries.push(response)
            if (transport && autoAck) runtime.handle({ command: "ack", sequence: delivery.sequence, id: 0 })
        },
        clock,
        transport,
    )
    return {
        runtime,
        deliveries,
        send(command) {
            runtime.handle({ ...command, id: ++id })
            return response
        },
        advance(ms) {
            const end = now + ms
            while (task && task.at <= end + 1e-7) {
                const next = task
                task = undefined
                now = next.at
                next.callback()
            }
            now = end
        },
    }
}
const program = [0x3e, 0x5a, 0x32, 0x00, 0x40, 0xd3, 0x10, 0x3c, 0xc3, 0x02, 0x00]
const load = { command: "load", segments: [{ address: 0, bytes: program }], entryPoint: 0 }

for (const frequency of [1, 10, 100, 500, 1000, 10000, 100000, 1000000]) {
    test(`direct and serialized worker execution agree at ${frequency} T/s`, () => {
        const outputs = []
        for (const transport of [false, true]) {
            const app = fixture(transport)
            app.send(load)
            const io = []
            app.runtime.engine.machine.bus.io_write = (port, value) => io.push([port, value])
            app.send({ command: "run", mode: "t-state", speed: frequency })
            app.advance(1000)
            const paused = app.send({ command: "pause" })
            assert.equal(paused.snapshot.totalTStates, frequency)
            const automatic = app.deliveries.filter((result) => result.id === 0)
            assert.ok(automatic.length <= 60, `delivery count ${automatic.length}`)
            assert.ok(automatic.every((result) => !result.delivery.fullMemory))
            outputs.push({
                cpu: paused.snapshot.cpu,
                memory: paused.snapshot.memory.slice(),
                t: paused.snapshot.totalTStates,
                instructions: paused.snapshot.instructions,
                bus: paused.snapshot.bus,
                history: paused.delivery.activity,
                io,
            })
            if (frequency === 100 || frequency === 1000) {
                assert.ok(paused.delivery.activity.lastData !== null)
                const history = paused.delivery.activity.transitions
                assert.ok(
                    history.some((value, index) => index % 5 === 4 && value === 1),
                    "driven transitions survive snapshot throttling",
                )
                assert.ok(
                    history.some((value, index) => index % 5 === 4 && value === 0),
                    "Hi-Z remains explicit",
                )
            }
        }
        assert.deepEqual(outputs[1], outputs[0])
    })
}

test("direct runtime retains RAM/CPU references; ordinary transport sends dirty pages only", () => {
    for (const transport of [false, true]) {
        const app = fixture(transport)
        const initial = app.send(load)
        const ram = initial.snapshot.memory
        const cpu = app.runtime.engine.machine.cpu
        app.send({ command: "step", mode: "instruction" })
        const stored = app.send({ command: "step", mode: "instruction" })
        assert.equal(stored.snapshot.memory, ram)
        assert.equal(stored.snapshot.memory[0x4000], 0x5a)
        assert.equal(stored.delivery.fullMemory, undefined)
        if (transport) {
            assert.equal(stored.delivery.memoryChanges.length, 1)
            assert.equal(stored.delivery.memoryChanges[0].address, 0x4000)
            assert.equal(stored.delivery.memoryChanges[0].bytes.byteLength, 256)
        }
        const reset = app.send({ command: "reset" })
        assert.equal(app.runtime.engine.machine.cpu, cpu)
        assert.equal(reset.snapshot.memory, ram)
        assert.equal(reset.snapshot.memory[0x4000], 0x5a)
    }
})

test("backpressure bounds automatic deliveries without dropping pending memory writes", () => {
    const app = fixture(true, false)
    app.send(load)
    app.send({ command: "run", mode: "t-state", speed: 10000 })
    app.advance(1000)
    const automatic = app.deliveries.filter((result) => result.id === 0)
    assert.equal(automatic.length, 1)
    const seq = automatic[0].delivery.sequence
    app.runtime.handle({ command: "ack", sequence: seq, id: 0 })
    app.advance(20)
    assert.equal(app.deliveries.filter((result) => result.id === 0).length, 2)
    const paused = app.send({ command: "pause" })
    assert.equal(paused.snapshot.memory[0x4000], app.runtime.engine.machine.ram.read(0x4000))
    assert.ok(paused.delivery.activity.dropped > 0)
})

test("checkpoint refuses partial instructions and restores registers, IRQ flags, HALT, RAM, bus and counters at a boundary", () => {
    const engine = new ExecutionEngine()
    engine.load([{ address: 0, bytes: [0x76] }], 0)
    engine.clockEdge()
    const partial = engine.snapshot()
    assert.throws(() => engine.capture(), /instruction boundary/)
    assert.deepEqual(engine.snapshot(), partial)
    engine.step("instruction")
    const checkpoint = engine.capture()
    checkpoint.cpu.a_prime = 0x77
    checkpoint.cpu.flags_prime.C = 1
    checkpoint.cpu.iff1 = checkpoint.cpu.iff2 = 1
    checkpoint.cpu.imode = 2
    const restored = new ExecutionEngine()
    restored.restore(checkpoint)
    assert.deepEqual(restored.capture(), checkpoint)
    const reference = new ExecutionEngine()
    reference.restore(checkpoint)
    for (let i = 0; i < 8; i++) {
        reference.step("clk")
        restored.step("clk")
    }
    assert.deepEqual(restored.snapshot(), reference.snapshot())
    assert.deepEqual(restored.activity(), reference.activity())
})

for (const environment of ["main", "worker"]) {
    test(`${environment}: controller switching is lossless and manual steps and breakpoints are deterministic`, async (t) => {
        let latest,
            active,
            errors = []
        const client = new EmulationClient(
            (snapshot, running) => {
                latest = snapshot
                active = running
            },
            (error) => errors.push(error),
            { ...defaultExecutionSettings, environment },
        )
        t.after(() => client.destroy())
        await client.snapshot()
        await client.load(load.segments, 0)
        await client.clock()
        await assert.rejects(
            client.configure({ ...defaultExecutionSettings, environment: environment === "main" ? "worker" : "main" }),
            /instruction boundary/,
        )
        assert.equal(active, false)
        assert.equal(latest.totalTStates, 0)
        assert.equal(latest.bus.signals.CLK, true)
        await client.step("instruction")
        const before = await client.snapshot()
        await client.setBreakpoints([5])
        await client.configure({ ...defaultExecutionSettings, environment: environment === "main" ? "worker" : "main" })
        const after = await client.snapshot()
        assert.deepEqual(after, before)
        await client.run("instruction", 1000)
        await new Promise((resolve) => setTimeout(resolve, 150))
        assert.equal(active, false)
        assert.equal(latest.cpu.pc, 5)
        assert.equal(latest.memory[0x4000], 0x5a)
        assert.deepEqual(errors, [])
    })
}

test("pending NMI survives boundary restore and both execution paths leave HALT identically", () => {
    const saved = fixture()
    saved.send({ command: "load", segments: [{ address: 0, bytes: [0x76] }], entryPoint: 0 })
    saved.send({ command: "step", mode: "instruction" })
    saved.send({ command: "interrupt", nonMaskable: true, data: 255 })
    const checkpoint = saved.send({ command: "capture" }).checkpoint
    const results = []
    for (const transport of [false, true]) {
        const app = fixture(transport)
        app.send({ command: "restore", checkpoint })
        const result = app.send({ command: "step", mode: "instruction" })
        assert.equal(result.snapshot.cpu.halted, false)
        assert.equal(result.snapshot.cpu.pc, 0x66)
        assert.equal(result.snapshot.totalTStates, 15)
        assert.equal(result.snapshot.instructions, 1)
        results.push({ ...result.snapshot, memory: result.snapshot.memory.slice() })
    }
    assert.deepEqual(results[0], results[1])
})

test("ordinary direct execution never copies the full RAM buffer", () => {
    const app = fixture(false)
    app.send(load)
    const original = Uint8Array.prototype.slice
    let fullCopies = 0
    Uint8Array.prototype.slice = function (...args) {
        if (this.length === 65536) fullCopies++
        return original.apply(this, args)
    }
    try {
        app.send({ command: "run", mode: "t-state", speed: 10000 })
        app.advance(1000)
        app.send({ command: "pause" })
        app.send({ command: "snapshot" })
        app.send({ command: "reset" })
        assert.equal(fullCopies, 0)
    } finally {
        Uint8Array.prototype.slice = original
    }
})

test("history disable keeps current electrical state and activity without retaining transitions", () => {
    const app = fixture()
    app.send({ command: "configure", settings: { ...defaultExecutionSettings, historyEnabled: false, historyCapacity: 16 } })
    app.send(load)
    app.send({ command: "run", mode: "t-state", speed: 1000 })
    app.advance(100)
    const result = app.send({ command: "pause" })
    assert.equal(result.delivery.activity.transitions.length, 0)
    assert.ok(result.delivery.activity.lastData !== null)
    assert.ok(app.deliveries.some((value) => value.delivery.activity.sinceLast.edges > 0))
    assert.equal(typeof result.snapshot.bus.dataDriven, "boolean")
})

test("failed worker initialization restores the paused main-thread state", async (t) => {
    const client = new EmulationClient(
        () => {},
        (error) => assert.fail(error.message),
        { ...defaultExecutionSettings, environment: "main" },
    )
    t.after(() => client.destroy())
    await client.load(load.segments, 0)
    await client.step("instruction")
    const before = await client.snapshot()
    globalThis.Worker = class {
        constructor() {
            throw new Error("Worker unavailable")
        }
    }
    try {
        await assert.rejects(client.configure({ ...defaultExecutionSettings, environment: "worker" }), /Worker unavailable/)
        assert.equal(client.environment, "main")
        assert.deepEqual(await client.snapshot(), before)
        assert.equal((await client.step("instruction")).memory[0x4000], 0x5a)
    } finally {
        globalThis.Worker = BrowserWorker
    }
})

test("CPU, bus and memory revisions invalidate independently", () => {
    const app = fixture()
    const initial = app.send(load).delivery
    const firstEdge = app.send({ command: "clock" }).delivery
    assert.equal(firstEdge.cpuRevision, initial.cpuRevision)
    assert.equal(firstEdge.memoryRevision, initial.memoryRevision)
    assert.ok(firstEdge.busRevision > initial.busRevision)
    const unchanged = app.send({ command: "pause" }).delivery
    assert.equal(unchanged.cpuRevision, firstEdge.cpuRevision)
    assert.equal(unchanged.busRevision, firstEdge.busRevision)
    app.send({ command: "step", mode: "instruction" })
    const stored = app.send({ command: "step", mode: "instruction" }).delivery
    assert.ok(stored.cpuRevision > initial.cpuRevision)
    assert.ok(stored.memoryRevision > initial.memoryRevision)
    assert.equal(stored.pageRevisions[0x40], 1)
})

test("breakpoint publishes immediately even with an unacknowledged automatic worker delivery", () => {
    const app = fixture(true, false)
    app.send(load)
    app.send({ command: "breakpoints", addresses: [5] })
    app.send({ command: "run", mode: "t-state", speed: 1000 })
    app.advance(100)
    const automatic = app.deliveries.filter((result) => result.id === 0)
    assert.equal(automatic.length, 2)
    assert.equal(automatic[0].running, true)
    assert.equal(automatic[1].running, false)
    assert.equal(automatic[1].snapshot.cpu.pc, 5)
    assert.equal(automatic[1].snapshot.memory[0x4000], 0x5a)
})

test("instruction-boundary snapshots can be Hi-Z while intervening transfers are driven", () => {
    const engine = new ExecutionEngine()
    engine.load([{ address: 0, bytes: [0, 0] }], 0)
    for (let i = 0; i < 2; i++) {
        engine.step("instruction")
        assert.equal(engine.snapshot().bus.dataDriven, false)
    }
    const activity = engine.activity()
    assert.equal(activity.lastData, 0)
    assert.ok(activity.transitions.some((value, index) => index % 5 === 4 && value === 1))
    assert.ok(activity.sinceLast.drivenEdges > 0)
})

test("120 Hz refresh is accepted and delivers more often than 60 Hz without changing CPU execution", () => {
    const results = []
    for (const refreshRate of [60, 120]) {
        const app = fixture()
        assert.equal(app.send({ command: "configure", settings: { ...defaultExecutionSettings, refreshRate } }).success, true)
        app.send(load)
        app.send({ command: "run", mode: "t-state", speed: 10000 })
        app.advance(1000)
        const paused = app.send({ command: "pause" })
        const count = app.deliveries.filter((value) => value.id === 0).length
        assert.ok(count <= refreshRate)
        results.push({ count, snapshot: { ...paused.snapshot, memory: paused.snapshot.memory.slice() } })
    }
    assert.ok(results[1].count > results[0].count)
    assert.deepEqual(results[1].snapshot, results[0].snapshot)
})

test("multiple device instances survive both backend switches and explicit removal", async (t) => {
    const client = new EmulationClient(
        () => {},
        (error) => {
            throw error
        },
        { ...defaultExecutionSettings, environment: "main" },
    )
    t.after(() => client.destroy())
    await client.registerDevice("second", "lcd2004", { basePort: 32 })
    await client.load([{ address: 0, bytes: [0x3e, 123, 0xd3, 32, 0x76] }], 0)
    await client.step("instruction")
    await client.step("instruction")
    await client.deviceInput("keyboard", { type: "key", key: "A", down: true })
    const before = (await client.snapshot()).devices
    assert.equal(before.find((device) => device.id === "second").data.data, 123)
    for (const environment of ["worker", "main"]) {
        await client.configure({ ...defaultExecutionSettings, environment })
        assert.deepEqual((await client.snapshot()).devices, before)
    }
    await client.removeDevice("second")
    assert.deepEqual(
        (await client.snapshot()).devices.map((entry) => entry.id),
        ["lcd2004", "keyboard"],
    )
})

test("Z80 IN (C) scans the selected keyboard half-row into memory", () => {
    const engine = new ExecutionEngine()
    engine.load([{ address: 0, bytes: [0x01, 0xfe, 0xfd, 0xed, 0x78, 0x32, 0x00, 0x40, 0x76] }], 0)
    engine.devices.input("keyboard", { type: "key", key: "A", down: true })
    for (let i = 0; i < 4; i++) engine.step("instruction")
    assert.equal(engine.snapshot().memory[0x4000], 0xfe)
    engine.devices.input("keyboard", { type: "release-all" })
    assert.equal(engine.devices.read(0xfdfe), 255)
})

test("PS/2 FIFO survives backend switching and Z80 consumes make/break bytes", async (t) => {
    const client = new EmulationClient(
        () => {},
        (error) => {
            throw error
        },
        { ...defaultExecutionSettings, environment: "main" },
    )
    t.after(() => client.destroy())
    // Three IN operations store make, break prefix and break code at $4000..$4002.
    const bytes = [0x21, 0, 0x40, 0xdb, 0x60, 0x77, 0x23, 0xdb, 0x60, 0x77, 0x23, 0xdb, 0x60, 0x77, 0x76]
    await client.deviceInput("keyboard", { type: "mode", mode: "ps2" })
    await client.load([{ address: 0, bytes }], 0)
    await client.deviceInput("keyboard", { type: "key", key: "A", down: true })
    await client.deviceInput("keyboard", { type: "key", key: "A", down: false })
    for (const environment of ["worker", "main"]) {
        await client.configure({ ...defaultExecutionSettings, environment })
        const keyboard = (await client.snapshot()).devices.find((entry) => entry.id === "keyboard").data
        assert.equal(keyboard.mode, "ps2")
        assert.equal(keyboard.queued, 3)
    }
    for (let i = 0; i < 11; i++) await client.step("instruction")
    assert.deepEqual(Array.from((await client.snapshot()).memory.slice(0x4000, 0x4003)), [0x1c, 0xf0, 0x1c])
})

for (const environment of ["main", "worker"]) {
    test(`${environment}: header interrupt actions queue INT/NMI without advancing a paused CPU`, async (t) => {
        const client = new EmulationClient(
            () => {},
            (error) => {
                throw error
            },
            { ...defaultExecutionSettings, environment },
        )
        t.after(() => client.destroy())
        for (const nonMaskable of [false, true]) {
            // LD SP,$FFFE; IM 1; EI; NOP; HALT
            await client.load([{ address: 0, bytes: [0x31, 0xfe, 0xff, 0xed, 0x56, 0xfb, 0x00, 0x76] }], 0)
            for (let i = 0; i < 5; i++) await client.step("instruction")
            const before = await client.snapshot()
            assert.equal(before.cpu.halted, true)
            const queued = await client.interrupt(nonMaskable, 0xff)
            assert.equal(queued.totalTStates, before.totalTStates)
            assert.equal(queued.cpu.halted, true)
            const handled = await client.step("instruction")
            assert.equal(handled.cpu.pc, nonMaskable ? 0x66 : 0x38)
            assert.equal(handled.cpu.halted, false)
        }
    })
}

test("monitor refresh updates preserve Run state and CPU clock in both backends", () => {
    for (const transport of [false, true]) {
        const app = fixture(transport)
        app.send(load)
        app.send({ command: "run", mode: "t-state", speed: 10000 })
        app.advance(100)
        const before = app.send({ command: "snapshot" })
        for (const refreshRate of [144, 165, 240, 59.94]) {
            const configured = app.send({ command: "configure", settings: { ...defaultExecutionSettings, refreshRate } })
            assert.equal(configured.success, true)
            assert.equal(configured.running, true)
            assert.equal(configured.snapshot.totalTStates, before.snapshot.totalTStates)
        }
        app.advance(100)
        const after = app.send({ command: "pause" })
        const baseline = fixture(transport)
        baseline.send(load)
        baseline.send({ command: "run", mode: "t-state", speed: 10000 })
        baseline.advance(100)
        baseline.send({ command: "snapshot" })
        baseline.advance(100)
        const control = baseline.send({ command: "pause" })
        assert.equal(after.snapshot.totalTStates, control.snapshot.totalTStates)
        assert.deepEqual(after.snapshot.cpu, control.snapshot.cpu)
    }
})

test("live CPU speed changes preserve execution state in both backends", () => {
    for (const transport of [false, true]) {
        const app = fixture(transport)
        app.send(load)
        app.send({ command: "run", mode: "t-state", speed: 1000 })
        app.advance(100)
        const before = app.send({ command: "snapshot" })
        const changed = app.send({ command: "run", mode: "t-state", speed: 10000 })
        assert.equal(changed.running, true)
        assert.equal(changed.snapshot.totalTStates, before.snapshot.totalTStates)
        assert.deepEqual(changed.snapshot.cpu, before.snapshot.cpu)
        app.advance(100)
        const after = app.send({ command: "pause" })
        assert.ok(Math.abs(after.snapshot.totalTStates - before.snapshot.totalTStates - 1000) <= 1)
    }
})

test("flag tracking threshold, manual override and serialized parity", () => {
    for (const transport of [false, true]) {
        const f = fixture(transport)
        f.send({ command: "load", segments: [{ address: 0, bytes: [0x3e, 0xe8, 0xc6, 0x20, 0x18, 0xfa] }], entryPoint: 0 })
        assert.equal(f.send({ command: "run", mode: "t-state", speed: 100 }).snapshot.flagTracking, "on")
        f.advance(500)
        const paused = f.send({ command: "pause" }).snapshot
        assert.equal(paused.flagTracking, "manual")
        assert(paused.flagChanges.X?.evidence)
        const old = structuredClone(paused.flagChanges)
        assert.deepEqual(f.send({ command: "snapshot" }).snapshot.flagChanges, old)
        assert.equal(f.send({ command: "run", mode: "t-state", speed: 101 }).snapshot.flagTracking, "off")
        f.advance(500)
        assert.deepEqual(f.send({ command: "pause" }).snapshot.flagChanges, {})
        const checkpoint = f.send({ command: "capture" }).checkpoint
        f.send({ command: "restore", checkpoint })
        f.send({ command: "reset" })
        f.send({ command: "step", mode: "instruction" })
        const result = f.send({ command: "step", mode: "instruction" })
        assert.equal(result.snapshot.flagTracking, "manual")
        assert(result.snapshot.flagChanges.X?.evidence)
    }
})

test("real worker and main flag evidence survives backend switching", async () => {
    const client = new EmulationClient(
        () => {},
        (error) => {
            throw error
        },
        { ...defaultExecutionSettings, environment: "main" },
    )
    try {
        await client.load([{ address: 0, bytes: [0x3e, 0xe8, 0xc6, 0x20] }], 0)
        await client.step("instruction")
        const before = await client.step("instruction")
        await client.configure({ ...defaultExecutionSettings, environment: "worker" })
        const worker = await client.snapshot()
        assert.deepEqual(worker.flagChanges, before.flagChanges)
        await client.reset()
        await client.step("instruction")
        const executedInWorker = await client.step("instruction")
        assert.deepEqual(executedInWorker.flagChanges, before.flagChanges)
        await client.configure({ ...defaultExecutionSettings, environment: "main" })
        assert.deepEqual((await client.snapshot()).flagChanges, before.flagChanges)
    } finally {
        client.destroy()
    }
})
