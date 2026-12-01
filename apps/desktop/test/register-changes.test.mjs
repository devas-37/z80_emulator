import test from "node:test"
import assert from "node:assert/strict"
import { Machine } from "@z80/cpu"
import { RegisterChanges } from "../src/renderer/src/utils/register-changes.ts"

test("highlights changed primary, alternate, special registers and individual flags", () => {
    const changes = new RegisterChanges()
    const cpu = new Machine().snapshot().cpu
    assert.equal(changes.update(cpu).size, 0)
    const updated = { ...cpu, a: cpu.a ^ 1, b_prime: cpu.b_prime ^ 1, pc: cpu.pc + 1, flags: { ...cpu.flags, C: cpu.flags.C ^ 1 } }
    assert.deepEqual([...changes.update(updated)].sort(), ["A", "B′", "F", "F.C", "PC"].sort())
    const next = { ...updated, sp: updated.sp - 2 }
    assert.deepEqual([...changes.update(next)], ["SP"])
})

test("Pause and repeated snapshots retain the highlight; reconnect starts a fresh baseline", () => {
    const changes = new RegisterChanges()
    const cpu = new Machine().snapshot().cpu
    changes.update(cpu)
    const next = { ...cpu, ix: cpu.ix + 1 }
    const highlighted = changes.update(next)
    assert.equal(highlighted.has("IX"), true)
    assert.equal(changes.update(structuredClone(next)), highlighted)
    assert.equal(changes.update(null).size, 0)
    assert.equal(changes.update(cpu).size, 0)
})
