import test from "node:test"
import assert from "node:assert/strict"
import { MatrixKeyboard, KEY_MATRIX } from "../src/keyboard/device.ts"

test("all 40 keys scan active low in the correct half-row", () => {
    const keyboard = new MatrixKeyboard("keys", { port: 254 })
    for (let row = 0; row < 8; row++)
        for (let col = 0; col < 5; col++) {
            const key = KEY_MATRIX[row][col]
            keyboard.input({ type: "key", key, down: true })
            assert.equal(keyboard.read(((255 ^ (1 << row)) << 8) | 254), 255 ^ (1 << col))
            assert.equal(keyboard.read(65534), 255)
            const revision = keyboard.revision
            keyboard.input({ type: "key", key, down: true })
            assert.equal(keyboard.revision, revision)
            keyboard.input({ type: "key", key, down: false })
        }
})
test("chords, save/restore and release-all preserve matrix state", () => {
    const keyboard = new MatrixKeyboard("keys", { port: 254 })
    keyboard.input({ type: "key", key: "A", down: true })
    keyboard.input({ type: "key", key: "S", down: true })
    keyboard.input({ type: "key", key: "CapsShift", down: true })
    assert.equal(keyboard.read(0xfcfe), 252)
    const saved = structuredClone(keyboard.capture())
    keyboard.input({ type: "release-all" })
    assert.equal(keyboard.read(254), 255)
    keyboard.restore(saved)
    assert.equal(keyboard.read(0xfdfe), 252)
    assert.throws(() => keyboard.input({ type: "key", key: "Invalid", down: true }))
})

test("PS/2 make/break FIFO, non-destructive status, release and mode transitions", () => {
    const keyboard = new MatrixKeyboard("keys", { port: 254 })
    keyboard.input({ type: "mode", mode: "ps2" })
    keyboard.input({ type: "key", key: "A", down: true })
    keyboard.input({ type: "key", key: "A", down: true })
    assert.equal(keyboard.read(0x64), 1)
    assert.equal(keyboard.read(0x64), 1)
    assert.equal(keyboard.read(0xfe), 255)
    keyboard.input({ type: "release-all" })
    assert.deepEqual([keyboard.read(0x60), keyboard.read(0x60), keyboard.read(0x60)], [0x1c, 0xf0, 0x1c])
    assert.equal(keyboard.read(0x64), 0)
    assert.equal(keyboard.read(0x60), 255)
    keyboard.input({ type: "key", key: "CapsShift", down: true })
    keyboard.input({ type: "key", key: "SymbolShift", down: true })
    const saved = structuredClone(keyboard.capture())
    const restored = new MatrixKeyboard("copy", { port: 254 })
    restored.restore(saved)
    assert.deepEqual(restored.capture(), saved)
    assert.deepEqual([restored.read(0x60), restored.read(0x60)], [0x12, 0x14])
    keyboard.reset()
    assert.equal(keyboard.snapshot().mode, "ps2")
    assert.equal(keyboard.read(0x64), 0)
    keyboard.input({ type: "mode", mode: "matrix" })
    assert.equal(keyboard.read(0x60), 255)
    assert.throws(() => keyboard.input({ type: "mode", mode: "bad" }))
})

test("PS/2 bounded FIFO drops complete sequences and reports overflow", () => {
    const keyboard = new MatrixKeyboard("keys", { port: 254 })
    keyboard.input({ type: "mode", mode: "ps2" })
    for (let i = 0; i < 86; i++) {
        keyboard.input({ type: "key", key: "A", down: true })
        keyboard.input({ type: "key", key: "A", down: false })
    }
    assert.equal(keyboard.snapshot().queued, 256)
    assert.equal(keyboard.read(0x64), 129)
    const actual = []
    while (keyboard.snapshot().queued) actual.push(keyboard.read(0x60))
    assert.deepEqual(actual.slice(0, 255), Array.from({ length: 85 }, () => [0x1c, 0xf0, 0x1c]).flat())
    assert.equal(actual[255], 0x1c)
    assert.equal(keyboard.read(0x64), 128)
    keyboard.reset()
    assert.equal(keyboard.read(0x64), 0)
})
