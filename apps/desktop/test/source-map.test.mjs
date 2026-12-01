import test from "node:test"
import assert from "node:assert/strict"
import { sourceLineIndex } from "../src/renderer/src/emulation/source-map.ts"

test("source lookup covers operand bytes and disjoint ORGs without mapping gaps or includes", () => {
    const lines = sourceLineIndex([
        { file: "main.asm", line: 3, address: 0, bytes: [0x21, 0, 0x40] },
        { file: "main.asm", line: 4, address: 3, bytes: [0x76] },
        { file: "main.asm", line: 7, address: 0x4000, bytes: [1, 2] },
        { file: "included.asm", line: 1, address: 0x5000, bytes: [0] },
        { file: "main.asm", line: 8, address: 0x6000, bytes: [] },
    ])
    assert.equal(lines.get(0), 3)
    assert.equal(lines.get(2), 3)
    assert.equal(lines.get(3), 4)
    assert.equal(lines.get(4), undefined)
    assert.equal(lines.get(0x4001), 7)
    assert.equal(lines.get(0x5000), undefined)
    assert.equal(lines.get(0x6000), undefined)
})
