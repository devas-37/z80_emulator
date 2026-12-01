import { test } from "node:test"
import assert from "node:assert/strict"
import { Lcd2004, ROW_ADDRESSES } from "../src/lcd2004/index.ts"

function ready() {
    const lcd = new Lcd2004()
    lcd.command(0x38)
    lcd.command(0x0c)
    lcd.command(0x06)
    return lcd
}
function pulse(lcd, rs, data, rw = false) {
    lcd.setPins({ rs, rw, e: false, data })
    lcd.setPins({ rs, rw, e: true, data })
    const result = lcd.readPins()
    lcd.setPins({ rs, rw, e: false, data })
    return result
}

test("20x4 maps visible rows to 00/40/14/54 and wraps internal lines", () => {
    const lcd = ready()
    for (let row = 0; row < 4; row++) {
        lcd.setCursor(0, row)
        assert.equal(lcd.read() & 127, ROW_ADDRESSES[row])
        lcd.print(String(row).repeat(20))
    }
    assert.deepEqual(
        lcd.snapshot().codes,
        [0, 1, 2, 3].flatMap((r) => Array(20).fill(48 + r)),
    )
    lcd.setCursor(19, 0)
    lcd.print("AB")
    assert.equal(lcd.snapshot().codes[19], 65)
    assert.equal(lcd.snapshot().codes[40], 66)
    lcd.setCursor(19, 2)
    lcd.print("CD")
    assert.equal(lcd.snapshot().codes[20], 68)
})

test("busy flag rejects early writes and clear takes 1520 us", () => {
    const lcd = new Lcd2004()
    assert.equal(lcd.write(false, 0x01), true)
    assert.equal(lcd.read(), 0x80)
    assert.equal(lcd.write(true, 65), false)
    lcd.advance(1519)
    assert.equal(lcd.busy, true)
    lcd.advance(1)
    assert.equal(lcd.write(true, 65), true)
    lcd.advance(37)
    assert.equal(lcd.read(), 1)
})

test("A00 dot font, display off/on, underline and timed blink", () => {
    const lcd = ready()
    lcd.print("A")
    assert.deepEqual(lcd.snapshot().pixels[0], [14, 17, 17, 31, 17, 17, 17, 0])
    lcd.command(8)
    assert.ok(lcd.snapshot().pixels.every((g) => g.every((r) => r === 0)))
    lcd.command(15)
    lcd.setCursor(0, 0)
    assert.equal(lcd.snapshot().pixels[0][7], 31)
    lcd.advance(409600)
    assert.deepEqual(lcd.snapshot().pixels[0], Array(8).fill(31))
    assert.equal(lcd.snapshot().codes[0], 65)
})

test("CGRAM glyph aliases, address restore and live glyph changes", () => {
    const lcd = ready()
    const heart = [0, 10, 31, 31, 14, 4, 0, 0]
    lcd.setCursor(3, 2)
    lcd.createChar(0, heart)
    assert.equal(lcd.read() & 127, 0x17)
    lcd.data(0)
    lcd.data(8)
    assert.deepEqual(lcd.snapshot().pixels[43], heart)
    assert.deepEqual(lcd.snapshot().pixels[44], heart)
    lcd.createChar(0, Array(8).fill(31))
    assert.deepEqual(lcd.snapshot().pixels[43], Array(8).fill(31))
})

test("display shifts and home retain DDRAM; decrement wraps", () => {
    const lcd = ready()
    lcd.print("ABC")
    lcd.command(0x18)
    assert.equal(lcd.snapshot().codes[0], 66)
    lcd.command(0x02)
    assert.equal(lcd.snapshot().codes[0], 65)
    lcd.command(0x04)
    lcd.data(90)
    assert.equal(lcd.read() & 127, 0x67)
    lcd.command(0x07)
    lcd.setCursor(0, 0)
    lcd.data(65)
    assert.equal(lcd.snapshot().codes[0], 66)
})

test("8-bit falling edge and 4-bit init/nibble writes and reads", () => {
    const lcd = new Lcd2004()
    pulse(lcd, false, 0x30)
    lcd.advance(4100)
    pulse(lcd, false, 0x30)
    lcd.advance(100)
    pulse(lcd, false, 0x20) // switch interface to four bits
    lcd.advance(37)
    const byte = (rs, value) => {
        pulse(lcd, rs, value & 0xf0)
        pulse(lcd, rs, value << 4)
        lcd.advance(37)
    }
    byte(false, 0x28)
    byte(false, 0x0c)
    byte(true, 0x41)
    assert.equal(lcd.snapshot().codes[0], 65)
    byte(false, 0x80)
    assert.equal(pulse(lcd, true, 0, true), 0x40)
    assert.equal(pulse(lcd, true, 0, true), 0x10)
    assert.equal(lcd.readPins(), null)
    lcd.advance(37)
    assert.equal(lcd.read(), 1)
})

test("data readback, bounds and ROM shape", () => {
    const lcd = ready()
    lcd.print("Z")
    lcd.setCursor(0, 0)
    lcd.advance(37)
    assert.equal(lcd.read(true), 90)
    assert.throws(() => lcd.setCursor(20, 0), RangeError)
    assert.throws(() => lcd.advance(-1), RangeError)
    assert.throws(() => lcd.createChar(8, Array(8).fill(0)), RangeError)
    for (let code = 16; code < 256; code++) {
        lcd.setCursor(0, 0)
        lcd.data(code)
        const glyph = lcd.snapshot().pixels[0]
        assert.equal(glyph.length, 8)
        assert.ok(glyph.every((r) => r >= 0 && r <= 31))
    }
})

test("createChar preserves decrement mode and does not shift the display", () => {
    const lcd = ready()
    lcd.print("ABC")
    lcd.command(0x05) // decrement + entry display shift
    lcd.setCursor(2, 0)
    const glyph = [1, 2, 3, 4, 5, 6, 7, 8]
    lcd.createChar(1, glyph)
    assert.deepEqual(lcd.snapshot().codes.slice(0, 3), [65, 66, 67])
    assert.equal(lcd.read() & 127, 2)
    lcd.data(1)
    assert.equal(lcd.read() & 127, 1)
    lcd.command(0x02)
    assert.deepEqual(lcd.snapshot().pixels[2], glyph)
})

test("checkpoint preserves CGRAM, DDRAM and busy time without sharing storage", () => {
    const lcd = ready()
    const glyph = [0, 10, 31, 31, 14, 4, 0, 0]
    lcd.createChar(0, glyph)
    lcd.setCursor(0, 0)
    lcd.data(0)
    const saved = structuredClone(lcd.capture())
    const copy = new Lcd2004()
    copy.restore(saved)
    assert.deepEqual(copy.snapshot(), lcd.snapshot())
    assert.equal(copy.busy, lcd.busy)
    saved.cgram.fill(0)
    saved.ddram.fill(32)
    assert.deepEqual(copy.snapshot().pixels[0], glyph)
    lcd.createChar(0, Array(8).fill(31))
    assert.deepEqual(copy.snapshot().pixels[0], glyph)
})
