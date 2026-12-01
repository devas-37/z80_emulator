import test from "node:test"
import assert from "node:assert/strict"
import { shortcuts, shortcutFor, shortcutLabel, nextSpeed } from "../src/renderer/src/utils/shortcuts.ts"
const event = (code, rest = {}) => ({ code, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...rest })

test("shortcut map matches exact modifiers on macOS and Windows/Linux", () => {
    assert.equal(shortcutFor(event("KeyB", { metaKey: true }), true), "sidebar")
    assert.equal(shortcutFor(event("KeyB", { ctrlKey: true }), false), "sidebar")
    assert.equal(shortcutFor(event("KeyB"), false), undefined)
    assert.equal(shortcutFor(event("KeyB", { metaKey: true, shiftKey: true }), true), "build")
    assert.equal(shortcutFor(event("KeyB", { ctrlKey: true, altKey: true }), false), undefined)
    assert.equal(shortcutFor(event("KeyB", { metaKey: true, ctrlKey: true }), true), undefined)
    assert.equal(shortcutFor(event("F5"), true), "run")
    assert.equal(shortcutFor(event("F5", { shiftKey: true }), false), "reset")
    assert.equal(shortcutFor(event("ArrowUp", { altKey: true }), true), "speed-up")
    assert.equal(shortcutFor(event("ArrowDown", { altKey: true }), false), "speed-down")
    assert.equal(shortcutFor(event("KeyI", { ctrlKey: true, shiftKey: true }), false), undefined, "leave DevTools shortcut alone")
    assert.equal(shortcutLabel("build", true), "⌘ + Shift + B")
    assert.equal(shortcutLabel("build", false), "Ctrl + Shift + B")
    assert.equal(new Set(shortcuts.map((item) => shortcutLabel(item.id, false))).size, shortcuts.length)
})
test("speed increments use shared presets and clamp at limits", () => {
    assert.equal(nextSpeed(1, -1), 1)
    assert.equal(nextSpeed(1000000, 1), 1000000)
    assert.equal(nextSpeed(100, 1), 200)
    assert.equal(nextSpeed(100, -1), 50)
    assert.equal(nextSpeed(345, 1), 500)
    assert.equal(nextSpeed(345, -1), 200)
})
