import test from "node:test"
import assert from "node:assert/strict"
import { createDeviceRegistry, DeviceMirror } from "../src/index.ts"

test("unchanged snapshots reuse identity and allocate no device views", () => {
    const registry = createDeviceRegistry()
    const lcd = registry.get("lcd2004")
    let calls = 0
    const original = lcd.snapshot.bind(lcd)
    lcd.snapshot = () => {
        calls++
        return original()
    }
    const first = registry.collect(true)
    for (let i = 0; i < 10000; i++) registry.advance(0.5)
    assert.deepEqual(registry.collect().entries, [])
    assert.equal(calls, 1)
    lcd.write(0x10, 42)
    assert.equal(registry.collect().entries.length, 1)
    assert.equal(calls, 2)
    assert.equal(registry.collect(true).entries.length, registry.enumerate().length)
    assert.equal(calls, 2)
    assert.throws(() => {
        first.entries[0].data.control = 99
    }, TypeError)
})

test("multiple instances, port conflicts, removal and deterministic save restoration", () => {
    const registry = createDeviceRegistry()
    registry.create("second", "lcd2004", { basePort: 32 })
    assert.throws(() => registry.create("conflict", "lcd2004", { basePort: 32 }), /conflict/)
    registry.write(32, 123)
    assert.equal(registry.read(32), 123)
    assert.equal(registry.read(16), 0)
    const saved = structuredClone(registry.capture())
    registry.collect(true)
    registry.remove("second")
    assert.deepEqual(registry.collect().removed, ["second"])
    registry.restore(saved)
    assert.equal(registry.read(32), 123)
    assert.deepEqual(registry.capture(), saved)
})

test("partial updates accumulate before coalescing; stale sequence and full removal", () => {
    const registry = createDeviceRegistry(),
        mirror = new DeviceMirror()
    mirror.apply(registry.collect(true), 1)
    const initial = mirror.snapshot()[0]
    registry.create("second", "lcd2004", { basePort: 32 })
    mirror.apply(registry.collect(), 2)
    assert.equal(mirror.snapshot()[0], initial)
    registry.write(32, 99)
    mirror.apply(registry.collect(), 3)
    assert.equal(mirror.apply({ full: true, entries: [], removed: [] }, 2), false)
    mirror.apply(registry.collect(), 4)
    assert.equal(mirror.snapshot().find((entry) => entry.id === "second").data.data, 99)
    registry.remove("second")
    mirror.apply(registry.collect(true), 5)
    assert.equal(mirror.snapshot().length, 2)
})
