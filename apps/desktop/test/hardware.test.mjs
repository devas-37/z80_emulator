import test, { after } from "node:test"
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { once } from "node:events"
import { crc16, frame, SimpleProtocol, FirmwareError } from "../src/renderer/src/hardware/protocol.ts"
import { RamProgrammer, planUpload, CancelledError, validateRange } from "../src/renderer/src/hardware/programmer.ts"

const root = fileURLToPath(new URL("../../../", import.meta.url))
const temporary = await mkdtemp(join(tmpdir(), "z80-hardware-test-"))
const binary = join(temporary, "firmware-bridge")
const compiled = spawnSync(
    "clang++",
    [
        "-std=c++11",
        "-Wall",
        "-Wextra",
        "-Werror",
        "-O2",
        "-DFIRMWARE_BRIDGE",
        "-I",
        join(root, "firmware/code/tests"),
        join(root, "firmware/code/tests/busreq_test.cpp"),
        "-o",
        binary,
    ],
    { encoding: "utf8" },
)
assert.equal(compiled.status, 0, compiled.stderr)
after(() => rm(temporary, { recursive: true, force: true }))

async function fixture(t, { corrupt = 0, loss = "", mutateWrite, dropRead, transformRead } = {}) {
    const child = spawn(binary, [String(corrupt), ...(loss ? [loss] : [])], { stdio: ["pipe", "pipe", "pipe"] })
    let stderr = "",
        closed,
        command
    child.stderr.on("data", (data) => {
        stderr += data
    })
    const exited = once(child, "exit")
    const iterator = child.stdout[Symbol.asyncIterator]()
    const commands = []
    const transport = {
        write(bytes) {
            command = String.fromCharCode(bytes[3])
            commands.push(command)
            const packet = mutateWrite?.(bytes.slice(), command) ?? bytes
            return new Promise((resolve, reject) => child.stdin.write(packet, (error) => (error ? reject(error) : resolve())))
        },
        async read() {
            if (dropRead?.(command)) throw new Error("Injected connection loss")
            const result = await iterator.next()
            if (result.done) throw new Error("Firmware bridge disconnected")
            return transformRead?.(new Uint8Array(result.value), command) ?? new Uint8Array(result.value)
        },
        close() {
            return (closed ??= (async () => {
                child.stdin.end()
                await exited
            })())
        },
    }
    const protocol = new SimpleProtocol(transport, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), 1000)
    const statuses = []
    const programmer = new RamProgrammer(protocol, (status) => statuses.push(status))
    await programmer.initialize()
    t.after(() => transport.close())
    return { programmer, protocol, transport, commands, statuses, stderr: () => stderr }
}
const upload = (programmer, bytes, options = { reset: false, release: true }, address = 0) =>
    programmer.upload(planUpload([{ address, bytes: [...bytes] }], options), options)

test("firmware startup preserves RAM and enables UART without acquiring bus", () => {
    const startupBinary = join(temporary, "startup")
    const build = spawnSync(
        "clang++",
        [
            "-std=c++11",
            "-Wall",
            "-Wextra",
            "-Werror",
            "-O2",
            "-DSTARTUP_TEST",
            "-I",
            join(root, "firmware/code/tests"),
            join(root, "firmware/code/tests/busreq_test.cpp"),
            "-o",
            startupBinary,
        ],
        { encoding: "utf8" },
    )
    assert.equal(build.status, 0, build.stderr)
    const run = spawnSync(startupBinary, [], { encoding: "utf8", timeout: 10000 })
    assert.equal(run.status, 0, run.stderr || String(run.error))
    assert.match(run.stdout, /Startup preserves RAM and starts UART without acquiring bus/)
})

test("CCITT CRC and Simple v2 request layout match known vectors", () => {
    assert.equal(crc16(new TextEncoder().encode("123456789")), 0x29b1)
    const packet = frame(72, 0x1234, new Uint8Array(8))
    assert.deepEqual([...packet.subarray(0, 8)], [90, 85, 2, 72, 0x34, 0x12, 8, 0])
    assert.equal(packet.length, 18)
})

test("upload verifies every block, FINISH precedes reset, and D reads exact hardware bytes", async (t) => {
    const app = await fixture(t)
    const bytes = Uint8Array.from({ length: 37 }, (_, i) => (i * 7) & 255)
    await upload(app.programmer, bytes, { reset: true, release: true })
    assert.deepEqual(app.commands, ["H", "B", "W", "W", "W", "F", "R"])
    const read = await app.programmer.read(0, bytes.length, true)
    assert.deepEqual(read.bytes, bytes)
    assert.equal(app.programmer.bus, "released")
    await app.transport.close()
    assert.match(app.stderr(), /writes=37 resets=1/)
})

test("single-byte range ending at FFFF uploads and reads without wrapping", async (t) => {
    const app = await fixture(t)
    await upload(app.programmer, [0xab], undefined, 0xffff)
    assert.deepEqual((await app.programmer.read(0xffff, 1, true)).bytes, new Uint8Array([0xab]))
    assert.throws(() => validateRange(0xffff, 2))
    assert.throws(() => validateRange(0, 0))
})

test("full 64 KiB count uses uint32 BEGIN length and all 4096 read blocks", async (t) => {
    const app = await fixture(t)
    const bytes = Uint8Array.from({ length: 65536 }, (_, i) => (i ^ (i >>> 8)) & 255)
    await upload(app.programmer, bytes)
    assert.deepEqual((await app.programmer.read(0, 65536, true)).bytes, bytes)
    assert.equal(app.commands.filter((command) => command === "D").length, 4096)
})

test("segments write directly without reading or writing gaps; origin 0000 is uploaded last for reset", async (t) => {
    const app = await fixture(t)
    await upload(app.programmer, [0x99, 0xaa], undefined, 0x10)
    const before = app.commands.length
    const options = { reset: true, release: true }
    const plan = planUpload(
        [
            { address: 0x100, bytes: [0x76] },
            { address: 0, bytes: [0xc3, 0, 1] },
        ],
        options,
    )
    await app.programmer.upload(plan, options)
    assert.deepEqual(app.commands.slice(before), ["B", "W", "B", "W", "F", "R"])
    const bytes = (await app.programmer.read(0, 257, true)).bytes
    assert.deepEqual([...bytes.subarray(0, 3)], [0xc3, 0, 1])
    assert.deepEqual([...bytes.subarray(16, 18)], [0x99, 0xaa])
    assert.equal(bytes[256], 0x76)
})

test("only identified verify mismatch triggers a complete BEGIN retry", async (t) => {
    const app = await fixture(t, { corrupt: 1 })
    await upload(app.programmer, [1, 2, 3, 4])
    assert.deepEqual(app.commands, ["H", "B", "W", "B", "W", "F", "E"])
    assert.ok(app.statuses.some((status) => status.attempt === 2))
})

test("persistent verify failure stops after ten attempts, without FINISH/reset/release", async (t) => {
    const app = await fixture(t, { corrupt: -1 })
    await assert.rejects(upload(app.programmer, [1, 2]), /RAM mismatch/)
    assert.equal(app.commands.filter((command) => command === "B").length, 10)
    assert.ok(!app.commands.some((command) => ["F", "R", "E"].includes(command)))
    await app.transport.close()
    assert.match(app.stderr(), /dirty=1 verified=0 requested=1/)
})

test("request CRC rejection never retries or releases a partial program", async (t) => {
    const app = await fixture(t, {
        mutateWrite: (bytes, command) => {
            if (command === "W") bytes[18] ^= 1
            return bytes
        },
    })
    await assert.rejects(upload(app.programmer, [1, 2]), (error) => error instanceof FirmwareError && error.status === 2)
    assert.deepEqual(app.commands, ["H", "B", "W"])
    await app.transport.close()
    assert.match(app.stderr(), /requested=1 writes=0 resets=0/)
})

test("response CRC corruption is fatal; there is no retry or reset/release", async (t) => {
    const app = await fixture(t, {
        transformRead: (bytes, command) => {
            if (command === "W") bytes[bytes.length - 1] ^= 1
            return bytes
        },
    })
    await assert.rejects(upload(app.programmer, [1, 2]), /CRC mismatch/)
    assert.deepEqual(app.commands, ["H", "B", "W"])
})

test("bus grant loss stops upload and cannot send FINISH/reset/release", async (t) => {
    const app = await fixture(t, { loss: "write" })
    await assert.rejects(upload(app.programmer, [1, 2]), (error) => error instanceof FirmwareError && error.status === 4)
    assert.deepEqual(app.commands, ["H", "B", "W"])
    await app.transport.close()
    assert.match(app.stderr(), /state=3 dirty=1 verified=0 requested=1/)
})

test("lost final release reply reports execution unconfirmed and is never retried", async (t) => {
    const app = await fixture(t, { dropRead: (command) => command === "E" })
    await assert.rejects(upload(app.programmer, [1, 2]), /execution state is unconfirmed/)
    assert.equal(app.commands.filter((command) => command === "E").length, 1)
    assert.equal(app.commands.filter((command) => command === "B").length, 1)
})

test("cancel leaves CPU held and a reconnect + read preserves the failed-upload hold", async (t) => {
    const app = await fixture(t)
    const original = app.programmer
    const cancelProgrammer = new RamProgrammer(app.protocol, (status) => {
        if (status.completed === 16) cancelProgrammer.cancel()
    })
    // Reuse the initialized protocol; do not send a second HELLO on it.
    cancelProgrammer.bus = original.bus
    await assert.rejects(upload(cancelProgrammer, new Uint8Array(32)), CancelledError)
    assert.deepEqual(app.commands, ["H", "B", "W"])
    const next = new RamProgrammer(new SimpleProtocol(app.transport, new Uint8Array(8).fill(9), 1000))
    await next.initialize()
    assert.equal(next.bus, "held")
    await next.read(0, 16, true)
    assert.equal(next.bus, "held")
    assert.equal(next.canResume, false)
    assert.ok(!app.commands.includes("E"))
    await upload(next, [0x76])
    assert.equal(next.bus, "released")
})

test("invalid ranges, overlap and nonzero reset origin fail before any serial writes", () => {
    assert.throws(() => planUpload([{ address: 0x4000, bytes: [0] }], { reset: true, release: true }), /ORG/)
    assert.throws(
        () =>
            planUpload(
                [
                    { address: 0, bytes: [1, 2] },
                    { address: 1, bytes: [3] },
                ],
                { reset: false, release: true },
            ),
        /Overlapping/,
    )
    assert.throws(() => planUpload([{ address: 65535, bytes: [1, 2] }], { reset: false, release: true }), /Invalid/)
})

function simulatedWire({ alter = (bytes) => bytes, fragment = 1, silent = false } = {}) {
    let reply = new Uint8Array(0),
        offset = 0,
        wake
    const wire = {
        writes: [],
        closed: false,
        async write(request) {
            wire.writes.push(request)
            const payload = new Uint8Array(request[3] === 72 ? 17 : 9)
            payload.set(request.subarray(8, 16), 1)
            if (request[3] === 72) payload.set(new TextEncoder().encode("SIMPLE2"), 9)
            reply = alter(frame(request[3] | 128, request[4] | (request[5] << 8), payload))
            offset = 0
        },
        async read() {
            if (silent)
                return new Promise((resolve) => {
                    wake = resolve
                })
            const chunk = reply.slice(offset, offset + fragment)
            offset += chunk.length
            return chunk
        },
        async close() {
            wire.closed = true
            wake?.(new Uint8Array(0))
        },
    }
    return wire
}

test("serial parser accepts responses fragmented at every byte boundary", async () => {
    const wire = simulatedWire()
    const protocol = new SimpleProtocol(wire, new Uint8Array(8).fill(7), 100)
    assert.equal(await protocol.hello(), 0)
    await protocol.close()
})

for (const field of ["command", "sequence", "session"]) {
    test(`CRC-valid stale ${field} response is rejected and closes the session`, async () => {
        const wire = simulatedWire({
            alter: (bytes) => {
                bytes[field === "command" ? 3 : field === "sequence" ? 4 : 9] ^= 1
                const checksum = crc16(bytes.subarray(2, -2))
                bytes[bytes.length - 2] = checksum & 255
                bytes[bytes.length - 1] = checksum >>> 8
                return bytes
            },
        })
        const protocol = new SimpleProtocol(wire, new Uint8Array(8), 100)
        await assert.rejects(protocol.hello(), /response identity/)
        assert.equal(wire.closed, true)
        assert.equal(wire.writes.length, 1)
    })
}

test("a response timeout closes the serial session and never retries", async () => {
    const wire = simulatedWire({ silent: true })
    const protocol = new SimpleProtocol(wire, new Uint8Array(8), 10)
    await assert.rejects(protocol.hello(), /timed out/)
    assert.equal(wire.closed, true)
    assert.equal(wire.writes.length, 1)
    await assert.rejects(protocol.exchange("E"), /unusable/)
})

test("read-only grant loss sends neither RAM writes nor execution commands", async (t) => {
    const app = await fixture(t, { loss: "read" })
    await assert.rejects(app.programmer.read(0x4000, 16, true), (error) => error instanceof FirmwareError && error.status === 4)
    assert.deepEqual(app.commands, ["H", "D"])
    await app.transport.close()
    assert.match(app.stderr(), /writes=0 resets=1/)
})

test("read without release keeps a trusted read-only hold until explicit resume", async (t) => {
    const app = await fixture(t)
    await app.programmer.read(0x4000, 20, false)
    assert.equal(app.programmer.bus, "held")
    assert.equal(app.programmer.canResume, true)
    assert.deepEqual(app.commands, ["H", "D", "D"])
    await app.programmer.handover(false)
    assert.equal(app.programmer.bus, "released")
})

test("renderer controller uses one Web Serial handle for connect, upload + RAM snapshot and explicit disconnect", async (t) => {
    const { HardwareController } = await import("../src/renderer/src/hardware/controller.ts")
    const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator")
    const child = spawn(binary, [], { stdio: ["pipe", "pipe", "pipe"] })
    const exited = once(child, "exit")
    let finished = false,
        opens = 0,
        selections = 0,
        status
    const commands = []
    const readRequests = []
    const port = new EventTarget()
    port.readable = new ReadableStream({
        start(controller) {
            child.stdout.on("data", (bytes) => {
                if (!finished) controller.enqueue(new Uint8Array(bytes))
            })
            child.stdout.on("end", () => {
                if (!finished) {
                    finished = true
                    controller.close()
                }
            })
        },
        cancel() {
            finished = true
        },
    })
    port.writable = new WritableStream({
        write(bytes) {
            commands.push(String.fromCharCode(bytes[3]))
            if (bytes[3] === 68) readRequests.push([bytes[16] | (bytes[17] << 8), bytes[18]])
            return new Promise((resolve, reject) => child.stdin.write(bytes, (error) => (error ? reject(error) : resolve())))
        },
        abort() {
            child.stdin.end()
        },
    })
    port.open = async (options) => {
        opens++
        assert.deepEqual(options, { baudRate: 115200, dataBits: 8, stopBits: 1, parity: "none", flowControl: "none" })
    }
    port.close = async () => {
        child.stdin.end()
        await exited
    }
    const serial = new EventTarget()
    serial.requestPort = async () => {
        selections++
        return port
    }
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { serial } })
    const controller = new HardwareController()
    controller.subscribe((next) => {
        status = next
    })
    t.after(async () => {
        await controller.disconnect()
        if (previousNavigator) Object.defineProperty(globalThis, "navigator", previousNavigator)
        else delete globalThis.navigator
    })
    await controller.connect(() => "/dev/test-programmer")
    assert.equal(status.connected, true)
    assert.equal(status.portName, "/dev/test-programmer")
    const snapshots = await controller.upload(
        [
            { address: 0, bytes: [0x3e, 0x41, 0x76] },
            { address: 0x4000, bytes: [0x55] },
        ],
        { reset: true, release: true, readAfterUpload: true },
    )
    assert.equal(snapshots.length, 2)
    assert.equal(snapshots[1].address, 0x4000)
    assert.deepEqual(readRequests, [
        [0, 3],
        [0x4000, 1],
    ])
    const memory = snapshots[0]
    assert.deepEqual([...memory.bytes], [0x3e, 0x41, 0x76])
    assert.equal(status.bus, "released")
    assert.equal(status.busy, false)
    const beforeDirect = commands.length
    assert.deepEqual(await controller.upload([{ address: 0x4000, bytes: [0x12] }], { reset: false, release: true, readAfterUpload: false }), [])
    assert.deepEqual(commands.slice(beforeDirect), ["B", "W", "F", "E"])
    const read = await controller.read(0, 3, false)
    assert.deepEqual(read.bytes, memory.bytes)
    assert.equal(status.bus, "held")
    await controller.resume(false)
    assert.equal(status.bus, "released")
    assert.equal(opens, 1)
    assert.equal(selections, 1)
    await controller.disconnect()
    assert.equal(status.connected, false)
})

test("a failed later BEGIN cannot authorize the earlier segment to execute", async (t) => {
    let begins = 0
    const app = await fixture(t, {
        mutateWrite: (bytes, command) => {
            if (command === "B" && ++begins === 2) bytes[16] ^= 1
            return bytes
        },
    })
    const options = { reset: true, release: true }
    const plan = planUpload(
        [
            { address: 0, bytes: [0x76] },
            { address: 0x4000, bytes: [0x12] },
        ],
        options,
    )
    await assert.rejects(app.programmer.upload(plan, options), (error) => error instanceof FirmwareError && error.status === 2)
    assert.deepEqual(app.commands, ["H", "B", "W", "B"])
    await app.transport.close()
    assert.match(app.stderr(), /dirty=1 verified=0 requested=1 writes=1 resets=0/)
})

test("multi-segment retry starts the entire program again and only FINISHes once", async (t) => {
    const app = await fixture(t, { corrupt: 1 })
    const options = { reset: true, release: true }
    const plan = planUpload(
        [
            { address: 0, bytes: [0x76] },
            { address: 0x4000, bytes: [0x12] },
        ],
        options,
    )
    await app.programmer.upload(plan, options)
    assert.deepEqual(app.commands, ["H", "B", "W", "B", "W", "B", "W", "F", "R"])
    assert.equal((await app.programmer.read(0x4000, 1, true)).bytes[0], 0x12)
    assert.equal((await app.programmer.read(0, 1, true)).bytes[0], 0x76)
})
