import { DeviceMirror } from "@z80/devices"
import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { Worker } from "node:worker_threads"
import { assemble } from "../src/main/assembler/service.ts"
import { ExecutionEngine } from "../src/renderer/src/emulation/engine.ts"
import { LcdParallelPort } from "@z80/devices/lcd2004"

const executable =
    process.env.SJASMPLUS_PATH ||
    fileURLToPath(
        new URL(
            `../resources/assemblers/sjasmplus/${process.platform}-${process.arch}/${process.platform === "win32" ? "sjasmplus.exe" : "sjasmplus"}`,
            import.meta.url,
        ),
    )
const source = await readFile(new URL("../../../examples/devices/lcd2004_pins.asm", import.meta.url), "utf8")
const result = await assemble({ source, revision: 1 }, executable)
assert.equal(result.success, true, JSON.stringify(result.diagnostics))
const messages = ["HELLO FROM Z80!", "LCD 20x4 - 8 BIT", "RS RW E + D0-D7", "ALL 16 PINS WIRED"]
function checkDisplay(snapshot) {
    assert.equal(snapshot.devices.find((d) => d.id === "lcd2004").data.display.displayOn, true)
    for (let row = 0; row < 4; row++) {
        const text = String.fromCharCode(...snapshot.devices.find((d) => d.id === "lcd2004").data.display.codes.slice(row * 20, row * 20 + 20))
        assert.equal(text, messages[row].padEnd(20))
    }
    assert.equal(snapshot.devices.find((d) => d.id === "lcd2004").data.control, 8)
    assert.equal(snapshot.devices.find((d) => d.id === "lcd2004").data.backlight, true)
    assert.equal(snapshot.devices.find((d) => d.id === "lcd2004").data.vo, 38)
}
function load() {
    const engine = new ExecutionEngine()
    engine.load(result.segments, result.entryPoint)
    return engine
}
function finish(engine, mode = "instruction") {
    let count = 0
    while (!engine.halted) {
        engine.step(mode)
        assert.ok(++count < 300000, "LCD program must reach HALT")
    }
    return engine.snapshot()
}

for (const mode of ["instruction", "machine-cycle", "t-state", "clk"]) {
    test(`real SjASMPlus example writes four LCD rows and reads H via pins (${mode})`, () => {
        const engine = load()
        let busySeen = false,
            reads = 0,
            eHigh = false,
            eLow = false
        const read = engine.machine.bus.io_read
        engine.machine.bus.io_read = (port) => {
            const value = read(port)
            if ((port & 255) === 0x10) {
                reads++
                if (engine.devices.get("lcd2004").snapshot().control === 14 && value & 0x80) busySeen = true
            }
            return value
        }
        const write = engine.machine.bus.io_write
        engine.machine.bus.io_write = (port, value) => {
            write(port, value)
            if ((port & 255) === 0x11) {
                if (value & 4) eHigh = true
                else eLow = true
            }
        }
        const snapshot = finish(engine, mode)
        checkDisplay(snapshot)
        assert.equal(snapshot.memory[0x4000], 0x48)
        assert.ok(reads > 4 && busySeen && eHigh && eLow)
    })
}

test("LCD reset/load and failed-load behavior", () => {
    const engine = load()
    finish(engine)
    const before = engine.devices.get("lcd2004").capture()
    assert.throws(() => engine.load([{ address: 65535, bytes: [1, 2] }], 65535))
    assert.deepEqual(engine.devices.get("lcd2004").capture(), before)
    engine.reset()
    assert.equal(engine.snapshot().devices.find((d) => d.id === "lcd2004").data.display.displayOn, false)
    assert.ok(
        engine
            .snapshot()
            .devices.find((d) => d.id === "lcd2004")
            .data.display.codes.every((code) => code === 32),
    )
    checkDisplay(finish(engine))
    engine.load(result.segments, result.entryPoint)
    assert.equal(engine.snapshot().devices.find((d) => d.id === "lcd2004").data.display.displayOn, false)
})

test("GPIO read/write direction, latch values, contrast and backlight", () => {
    const port = new LcdParallelPort()
    port.write(0xab10, 0x5a)
    assert.equal(port.read(0x10), 0x5a)
    port.write(0x11, 10) // RW high, E low: host releases all data pins
    assert.equal(port.snapshot().data, null)
    assert.equal(port.read(0x10), 255)
    port.write(0x11, 14) // E high: LCD drives status
    assert.equal(port.snapshot().data, 0)
    port.write(0x11, 10)
    port.write(0x11, 0)
    port.write(0x12, 100)
    assert.equal(port.snapshot().backlight, false)
    assert.equal(port.snapshot().vo, 100)
    assert.equal(port.snapshot().data, 0x5a)
    assert.equal(port.read(0x99), 255)
})

test("checkpoint preserves E-high pending transfer and detached LCD RAM", () => {
    const engine = load()
    engine.devices.get("lcd2004").write(0x10, 0x0c)
    engine.devices.get("lcd2004").write(0x11, 12) // pending instruction: E high, latch at next falling edge
    const saved = structuredClone(engine.capture())
    const restored = new ExecutionEngine()
    restored.restore(saved)
    assert.deepEqual(restored.snapshot().devices.find((d) => d.id === "lcd2004").data, engine.snapshot().devices.find((d) => d.id === "lcd2004").data)
    restored.devices.get("lcd2004").write(0x11, 8)
    assert.equal(restored.snapshot().devices.find((d) => d.id === "lcd2004").data.display.displayOn, true)
    assert.equal(engine.snapshot().devices.find((d) => d.id === "lcd2004").data.display.displayOn, false)
    saved.devices[0].state.lcd.ddram[0] = 0
    assert.equal(restored.snapshot().devices.find((d) => d.id === "lcd2004").data.display.codes[0], 32)
    checkDisplay(finish(restored))
})

test("LCD 4-bit half-byte survives capture/restore", () => {
    const port = new LcdParallelPort()
    const write = (value) => {
        port.write(0x10, value)
        port.write(0x11, 12)
        port.write(0x11, 8)
        port.advance(37)
    }
    write(0x20) // four-bit mode
    write(0x00) // first nibble of display ON command 0x0c
    const saved = structuredClone(port.capture())
    const restored = new LcdParallelPort()
    restored.restore(saved)
    restored.write(0x10, 0xc0)
    restored.write(0x11, 12)
    restored.write(0x11, 8)
    assert.equal(restored.snapshot().display.displayOn, true)
    assert.equal(port.snapshot().display.displayOn, false)
})

test("actual Worker transports LCD state and checkpoint to main thread", async () => {
    const engine = load()
    const expected = finish(engine)
    const worker = new Worker(new URL("./helpers/emulation-worker.mjs", import.meta.url))
    const mirror = new DeviceMirror()
    let id = 0
    const send = (request) =>
        new Promise((resolve, reject) => {
            const current = ++id
            const receive = (response) => {
                if (response.id !== current) return
                worker.off("message", receive)
                worker.off("error", fail)
                if (!response.success) reject(new Error(response.error))
                else {
                    mirror.apply(response.delivery.devices, response.delivery.sequence)
                    response.snapshot.devices = mirror.snapshot()
                    resolve(response)
                }
            }
            const fail = (error) => {
                worker.off("message", receive)
                reject(error)
            }
            worker.on("message", receive)
            worker.once("error", fail)
            worker.postMessage({ ...request, id: current })
        })
    try {
        await send({ command: "load", segments: result.segments, entryPoint: result.entryPoint })
        await send({ command: "run", mode: "t-state", speed: 1000000 })
        let ran
        const deadline = Date.now() + 5000
        do {
            await new Promise((resolve) => setTimeout(resolve, 10))
            ran = await send({ command: "snapshot" })
            assert.ok(Date.now() < deadline, "worker example must reach HALT")
        } while (!ran.snapshot.cpu.halted)
        checkDisplay(ran.snapshot)
        assert.equal(ran.delivery.fullMemory[0x4000], 0x48)
        await send({ command: "pause" })
        const checkpoint = engine.capture()
        const restored = await send({ command: "restore", checkpoint })
        checkDisplay(restored.snapshot)
        assert.deepEqual(restored.snapshot.devices.find((d) => d.id === "lcd2004").data, expected.devices.find((d) => d.id === "lcd2004").data)
        // Continue real execution in the worker and compare the same next instruction.
        const stepped = await send({ command: "step", mode: "instruction" })
        engine.step("instruction")
        assert.deepEqual(
            stepped.snapshot.devices.find((d) => d.id === "lcd2004").data,
            engine.snapshot().devices.find((d) => d.id === "lcd2004").data,
        )
        const captured = await send({ command: "capture" })
        assert.deepEqual(captured.checkpoint.devices, engine.capture().devices)
    } finally {
        await worker.terminate()
    }
})

test("same LCD example builds with z80asm and SjASMPlus and produces identical output", async () => {
    const executable =
        process.env.Z80ASM_PATH ||
        fileURLToPath(
            new URL(
                `../resources/assemblers/z80asm/${process.platform}-${process.arch}/${process.platform === "win32" ? "z80asm.exe" : "z80asm"}`,
                import.meta.url,
            ),
        )
    const alternate = await assemble({ source, revision: 1, assembler: "z80asm" }, executable)
    assert.equal(alternate.success, true, JSON.stringify(alternate.diagnostics))
    assert.deepEqual(alternate.segments, result.segments)
    const engine = new ExecutionEngine()
    engine.load(alternate.segments, alternate.entryPoint)
    const snapshot = finish(engine)
    checkDisplay(snapshot)
    assert.equal(snapshot.memory[0x4000], 0x48)
    for (const label of ["line1", "line2", "line3", "line4"]) {
        assert.ok(alternate.mappings.some((mapping) => mapping.address === alternate.symbols[label] && mapping.bytes.at(-1) === 0))
    }
})
