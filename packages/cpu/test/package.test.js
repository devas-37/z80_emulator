import test from "node:test"
import assert from "node:assert/strict"
import DefaultZ80, { Z80, SRAM } from "@z80/cpu"
import SubpathZ80 from "@z80/cpu/Z80"
import { SRAM as SubpathSRAM } from "@z80/cpu/sram"

test("package entry points expose the same CPU and memory constructors", () => {
    assert.equal(DefaultZ80, Z80)
    assert.equal(SubpathZ80, Z80)
    assert.equal(SubpathSRAM, SRAM)
})

test("CPU runs in Node without DOM globals and writes through the memory bus", () => {
    const ram = new SRAM()
    // LD A,42h; LD (4000h),A; NOP
    ram.init(Uint8Array.of(0x3e, 0x42, 0x32, 0x00, 0x40, 0x00))
    const bus = {
        mem_read: (address) => ram.read(address),
        mem_write: (address, value) => ram.write(address, value),
        io_read: () => 0xff,
        io_write: () => {},
    }
    const cpu = new Z80(bus)
    assert.equal(cpu.run_instruction(), 7)
    assert.equal(cpu.getState().a, 0x42)
    assert.equal(cpu.run_instruction(), 13)
    assert.equal(ram.read(0x4000), 0x42)
    assert.equal(cpu.run_instruction(), 4)
    assert.equal(cpu.getState().pc, 6)
    assert.throws(() => Z80(bus))
})
