import { FONT_A00 } from "./font-a00.ts"

export const ROW_ADDRESSES = [0x00, 0x40, 0x14, 0x54] as const
export interface LcdPins {
    rs: boolean
    rw: boolean
    e: boolean
    /** D7..D0; in 4-bit mode only D7..D4 are connected. */
    data: number
}
export interface LcdSnapshot {
    /** Eight 5-bit rows per cell, in visible row-major order. */
    ddram: readonly number[]
    cgram: readonly number[]
    address: number
    shift: number
    fourBit: boolean
    pixels: readonly (readonly number[])[]
    codes: readonly number[]
    displayOn: boolean
    cursorOn: boolean
    blinkOn: boolean
    cursorCell: number
}
export interface LcdState {
    ddram: Uint8Array
    cgram: Uint8Array
    address: number
    cgramSelected: boolean
    increment: boolean
    entryShift: boolean
    shift: number
    displayOn: boolean
    cursorOn: boolean
    blinkOn: boolean
    fourBit: boolean
    highNibble: number | null
    nibbleRs: boolean
    pins: LcdPins
    readLatch: number
    readLow: boolean
    timeUs: number
    busyUntil: number
}

/** HD44780 command-level model for a fixed 20x4, 5x8 module (A00 ROM). */
export class Lcd2004 {
    private ddram = new Uint8Array(128).fill(0x20)
    private cgram = new Uint8Array(64)
    private address = 0
    private cgramSelected = false
    private increment = true
    private entryShift = false
    private shift = 0
    private displayOn = false
    private cursorOn = false
    private blinkOn = false
    private fourBit = false
    private highNibble: number | null = null
    private nibbleRs = false
    private pins: LcdPins = { rs: false, rw: false, e: false, data: 0 }
    private readLatch = 0
    private readLow = false
    private timeUs = 0
    private busyUntil = 0

    revision = 0

    get busy(): boolean {
        return this.timeUs < this.busyUntil
    }

    capture(): LcdState {
        return {
            ddram: this.ddram.slice(),
            cgram: this.cgram.slice(),
            address: this.address,
            cgramSelected: this.cgramSelected,
            increment: this.increment,
            entryShift: this.entryShift,
            shift: this.shift,
            displayOn: this.displayOn,
            cursorOn: this.cursorOn,
            blinkOn: this.blinkOn,
            fourBit: this.fourBit,
            highNibble: this.highNibble,
            nibbleRs: this.nibbleRs,
            pins: { ...this.pins },
            readLatch: this.readLatch,
            readLow: this.readLow,
            timeUs: this.timeUs,
            busyUntil: this.busyUntil,
        }
    }

    restore(state: LcdState): void {
        this.revision++
        Object.assign(this, state, { ddram: state.ddram.slice(), cgram: state.cgram.slice(), pins: { ...state.pins } })
    }

    advance(microseconds: number): void {
        if (!Number.isFinite(microseconds) || microseconds < 0) throw new RangeError("Time must be finite and nonnegative")
        const phase = Math.floor(this.timeUs / 409600)
        this.timeUs += microseconds
        if (this.displayOn && this.blinkOn && phase !== Math.floor(this.timeUs / 409600)) this.revision++
    }

    /** Byte-level register write. False means the controller was busy. */
    write(rs: boolean, value: number): boolean {
        if (this.busy) return false
        this.revision++
        value &= 0xff
        let duration = 37
        if (rs) {
            if (this.cgramSelected) this.cgram[this.address & 63] = value & 31
            else if (this.validAddress(this.address)) this.ddram[this.address] = value
            this.stepAddress(this.increment ? 1 : -1)
            if (!this.cgramSelected && this.entryShift) this.shift = this.mod(this.shift + (this.increment ? 1 : -1), 40)
        } else if (value & 0x80) {
            this.address = value & 0x7f
            this.cgramSelected = false
        } else if (value & 0x40) {
            this.address = value & 63
            this.cgramSelected = true
        } else if (value & 0x20) {
            this.fourBit = !(value & 0x10)
            this.highNibble = null
            this.readLow = false
            // Physical 20x4 modules use two internal 40-character lines and 5x8 dots.
        } else if (value & 0x10) {
            if (value & 8) this.shift = this.mod(this.shift + (value & 4 ? -1 : 1), 40)
            else this.stepAddress(value & 4 ? 1 : -1)
        } else if (value & 8) {
            this.displayOn = Boolean(value & 4)
            this.cursorOn = Boolean(value & 2)
            this.blinkOn = Boolean(value & 1)
        } else if (value & 4) {
            this.increment = Boolean(value & 2)
            this.entryShift = Boolean(value & 1)
        } else if (value & 2) {
            this.address = 0
            this.cgramSelected = false
            this.shift = 0
            duration = 1520
        } else if (value & 1) {
            this.ddram.fill(0x20)
            this.address = 0
            this.cgramSelected = false
            this.shift = 0
            this.increment = true
            duration = 1520
        }
        this.busyUntil = this.timeUs + duration
        return true
    }

    /** Status = BF in bit 7 plus AC. Data reads advance AC when not busy. */
    read(rs = false): number {
        if (!rs) return (this.busy ? 0x80 : 0) | this.address
        if (this.busy) return 0
        this.revision++
        const value = this.peekData()
        this.stepAddress(this.increment ? 1 : -1)
        this.busyUntil = this.timeUs + 37
        return value
    }

    /** Learning helpers wait for readiness automatically; pins/write() do not. */
    command(value: number): void {
        this.wait()
        this.write(false, value)
    }
    data(value: number): void {
        this.wait()
        this.write(true, value)
    }
    clear(): void {
        this.command(0x01)
    }
    setCursor(column: number, row: number): void {
        if (!Number.isInteger(column) || !Number.isInteger(row) || column < 0 || column >= 20 || row < 0 || row >= 4)
            throw new RangeError("LCD cursor must be within 20 columns and 4 rows")
        this.command(0x80 | (ROW_ADDRESSES[row] + column))
    }
    /** Raw A00 character codes, not UTF-8. Newlines are not LCD commands. */
    print(text: string): void {
        for (const char of text) {
            const code = char.codePointAt(0)!
            if (code > 255) throw new RangeError("Use A00 byte codes or custom CGRAM glyphs")
            this.data(code)
        }
    }
    createChar(slot: number, rows: readonly number[]): void {
        if (!Number.isInteger(slot) || slot < 0 || slot > 7 || rows.length !== 8 || rows.some((r) => !Number.isInteger(r) || r < 0 || r > 31))
            throw new RangeError("Custom glyph needs slot 0..7 and eight rows 0..31")
        const address = this.address
        const selected = this.cgramSelected
        const entryMode = 0x04 | (this.increment ? 2 : 0) | (this.entryShift ? 1 : 0)
        this.command(0x06)
        this.command(0x40 | (slot << 3))
        for (const row of rows) this.data(row)
        this.command((selected ? 0x40 : 0x80) | address)
        this.command(entryMode)
    }

    /** Drive parallel pins. Writes latch on E falling; reads drive data while E is high. */
    setPins(next: LcdPins): void {
        const rising = !this.pins.e && next.e
        const falling = this.pins.e && !next.e
        this.pins = { ...next, data: next.data & 255 }
        if (next.rw) {
            if (rising && !this.readLow) this.readLatch = next.rs ? (this.busy ? 0 : this.peekData()) : this.read(false)
            if (falling) {
                if (!this.fourBit || this.readLow) {
                    if (next.rs) this.read(true)
                    this.readLow = false
                } else this.readLow = true
            }
        } else if (falling) {
            this.readLow = false
            if (!this.fourBit) this.write(next.rs, next.data)
            else if (this.highNibble === null) {
                this.highNibble = next.data & 0xf0
                this.nibbleRs = next.rs
            } else {
                const value = this.highNibble | ((next.data >> 4) & 15)
                this.highNibble = null
                if (this.nibbleRs === next.rs) this.write(next.rs, value)
            }
        }
    }
    /** null = LCD is not driving D7..D0 (high impedance). */
    readPins(): number | null {
        if (!this.pins.rw || !this.pins.e) return null
        return this.fourBit ? (this.readLow ? (this.readLatch << 4) & 0xf0 : this.readLatch & 0xf0) : this.readLatch
    }

    snapshot(): LcdSnapshot {
        const codes: number[] = []
        const pixels: number[][] = []
        let cursorCell = -1
        for (let row = 0; row < 4; row++)
            for (let col = 0; col < 20; col++) {
                const base = ROW_ADDRESSES[row]
                const address = (base & 0x40) + this.mod((base & 0x3f) + col + this.shift, 40)
                const code = this.ddram[address]
                codes.push(code)
                const glyph = code < 16 ? Array.from(this.cgram.slice((code & 7) * 8, (code & 7) * 8 + 8)) : [...FONT_A00[code]]
                const cursor = !this.cgramSelected && address === this.address
                if (cursor) cursorCell = codes.length - 1
                if (!this.displayOn) glyph.fill(0)
                else if (cursor) {
                    if (this.cursorOn) glyph[7] = 31
                    if (this.blinkOn && Math.floor(this.timeUs / 409600) % 2 === 1) glyph.fill(31)
                }
                pixels.push(glyph)
            }
        return {
            ddram: Array.from(this.ddram),
            cgram: Array.from(this.cgram),
            address: this.address,
            shift: this.shift,
            fourBit: this.fourBit,
            pixels,
            codes,
            displayOn: this.displayOn,
            cursorOn: this.cursorOn,
            blinkOn: this.blinkOn,
            cursorCell,
        }
    }

    private wait(): void {
        this.timeUs = Math.max(this.timeUs, this.busyUntil)
    }
    private peekData(): number {
        return this.cgramSelected ? this.cgram[this.address & 63] : this.ddram[this.address]
    }
    private validAddress(address: number): boolean {
        return address <= 0x27 || (address >= 0x40 && address <= 0x67)
    }
    private mod(value: number, modulus: number): number {
        return ((value % modulus) + modulus) % modulus
    }
    private stepAddress(delta: number): void {
        if (this.cgramSelected) this.address = this.mod(this.address + delta, 64)
        else if (delta > 0) this.address = this.address === 0x27 ? 0x40 : this.address === 0x67 ? 0 : (this.address + 1) & 0x7f
        else this.address = this.address === 0x40 ? 0x27 : this.address === 0 ? 0x67 : (this.address - 1) & 0x7f
    }
}
