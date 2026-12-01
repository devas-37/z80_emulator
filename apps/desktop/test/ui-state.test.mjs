import test from "node:test"
import assert from "node:assert/strict"
import { readUIState, writeUIState, isBoolean, oneOf, integer } from "../src/renderer/src/state/ui-state.ts"

test("UI API restores booleans, enums and bounded values with stable namespaces", () => {
    const values = new Map()
    globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
    assert.equal(readUIState("memory.rows", false, isBoolean), false)
    writeUIState("memory.rows", true)
    assert.equal(readUIState("memory.rows", false, isBoolean), true)
    writeUIState("keyboard.mode", "ps2")
    assert.equal(readUIState("keyboard.mode", "matrix", oneOf("matrix", "ps2")), "ps2")
    writeUIState("memory.location", 16384)
    assert.equal(readUIState("memory.location", 0, integer(0, 65535)), 16384)
    assert.equal(readUIState("hardware.location", 0, integer(0, 65535)), 0)
    assert.equal(values.get("z80-lab:memory.rows"), "true")
})
test("corrupt, invalid and inaccessible storage falls back without interrupting execution", () => {
    globalThis.localStorage = {
        getItem: () => "{bad json",
        setItem: () => {
            throw Error("quota")
        },
    }
    assert.equal(readUIState("key", false, isBoolean), false)
    assert.doesNotThrow(() => writeUIState("key", true))
    for (const value of ["null", "42", '"bogus"', "{}"]) {
        globalThis.localStorage.getItem = () => value
        assert.equal(readUIState("key", "matrix", oneOf("matrix", "ps2")), "matrix")
    }
    globalThis.localStorage.getItem = () => "-1"
    assert.equal(readUIState("key", 0, integer(0, 65535)), 0)
    delete globalThis.localStorage
    assert.equal(readUIState("key", false, isBoolean), false)
})

test("editor restores examples, unsaved edits and clean disk files without unsafe Save paths", async () => {
    const { recoverEditorSession, isEditorSession, createEditorSessionWriter, readEditorSession } =
        await import("../src/renderer/src/state/editor-session.ts")
    const disk = { path: "/code/main.asm", source: "OLD" }
    assert.deepEqual(recoverEditorSession(null, disk), { ...disk, savedSource: "OLD" })
    const draft = { path: disk.path, source: "EDITED", savedSource: "OLD" }
    assert.deepEqual(recoverEditorSession(draft, disk), draft)
    assert.deepEqual(recoverEditorSession({ ...draft, source: "OLD" }, { ...disk, source: "NEW ON DISK" }), {
        path: disk.path,
        source: "NEW ON DISK",
        savedSource: "NEW ON DISK",
    })
    for (const original of [null, { path: "/different.asm", source: "OTHER" }, { ...disk, source: "EXTERNAL" }]) {
        assert.deepEqual(recoverEditorSession(draft, original), { path: null, source: "EDITED", savedSource: "" })
    }
    const example = { path: null, source: "EXAMPLE", savedSource: "" }
    assert.deepEqual(recoverEditorSession(example, disk), example)
    assert.deepEqual(recoverEditorSession({ path: null, source: "", savedSource: "" }, disk), { path: null, source: "", savedSource: "" })
    assert.equal(isEditorSession({ source: 42, path: null, savedSource: "" }), false)
    const storage = new Map()
    let writes = 0
    globalThis.localStorage = {
        getItem: (k) => storage.get(k) ?? null,
        setItem: (k, v) => {
            storage.set(k, v)
            writes++
        },
    }
    const writer = createEditorSessionWriter(10000)
    writer.schedule(example)
    writer.schedule(draft)
    assert.equal(writes, 0)
    writer.flush()
    assert.equal(writes, 1)
    assert.deepEqual(readEditorSession(), draft)
    writer.flush()
    assert.equal(writes, 1)
    delete globalThis.localStorage
})

test("display refresh fallback, fractional rates and persisted auto/manual choices", async () => {
    const { displayRefreshRate, validRefreshRate } = await import("../src/shared/display.ts")
    for (const value of [0, -1, NaN, Infinity, 1001]) assert.equal(displayRefreshRate(value), 60)
    assert.equal(displayRefreshRate(59.94005), 59.94)
    for (const value of [60, 120, 144, 165, 240, 360, 480]) assert.equal(displayRefreshRate(value), value)
    assert.equal(validRefreshRate(144), true)
    assert.equal(validRefreshRate("144"), false)
    const values = new Map()
    globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
    writeUIState("refresh.mode", "manual")
    writeUIState("refresh.manual", 144)
    assert.equal(readUIState("refresh.mode", "auto", oneOf("auto", "manual")), "manual")
    writeUIState("refresh.mode", "auto")
    assert.equal(readUIState("refresh.manual", 60, validRefreshRate), 144)
    delete globalThis.localStorage
})
