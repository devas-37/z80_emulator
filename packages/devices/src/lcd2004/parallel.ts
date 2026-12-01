import { Lcd2004 } from "./lcd2004.ts"
import type { LcdSnapshot, LcdState } from "./lcd2004.ts"

/** Low eight address bits are decoded. D0..D7 are connected in both directions. */
export const LCD_PORTS = { data: 0x10, control: 0x11, contrast: 0x12 } as const
export const LCD_CONTROL = { rs: 1, rw: 2, e: 4, backlight: 8 } as const
export const LCD_CLOCK_HZ = 1_000_000
export interface LcdPortSnapshot {
    basePort: number
    display: LcdSnapshot
    data: number | null
    dataLatch: number
    control: number
    /** Virtual VO DAC: 0 = 0 V (maximum contrast), 255 = 5 V. */
    vo: number
    backlight: boolean
}
export interface LcdPortState {
    lcd: LcdState
    dataLatch: number
    control: number
    vo: number
}

/** GPIO latches driving all signal pins of a virtual 16-pin LCD2004. */
export class LcdParallelPort {
    private lcd = new Lcd2004()
    private dataLatch = 0
    private control: number = LCD_CONTROL.backlight
    private vo = 38

    revision = 0
    advance(microseconds: number): void {
        const revision = this.lcd.revision
        this.lcd.advance(microseconds)
        if (revision !== this.lcd.revision) this.revision++
    }
    reset(): void {
        this.revision++
        this.lcd = new Lcd2004()
        this.dataLatch = 0
        this.control = LCD_CONTROL.backlight
        this.vo = 38
    }
    write(port: number, value: number): void {
        if (![0x10, 0x11, 0x12].includes(port & 255)) return
        const old = (port & 255) === 0x10 ? this.dataLatch : (port & 255) === 0x11 ? this.control : this.vo
        const next = (port & 255) === 0x11 ? value & 15 : value & 255
        if (old !== next) this.revision++
        const revision = this.lcd.revision
        value &= 255
        switch (port & 255) {
            case LCD_PORTS.data:
                this.dataLatch = value
                break
            case LCD_PORTS.control:
                this.control = value & 15
                break
            case LCD_PORTS.contrast:
                this.vo = value
                return
            default:
                return
        }
        this.drivePins()
        if (revision !== this.lcd.revision) this.revision++
    }
    read(port: number): number {
        switch (port & 255) {
            case LCD_PORTS.data:
                return this.busData() ?? 255
            case LCD_PORTS.control:
                return this.control
            case LCD_PORTS.contrast:
                return this.vo
            default:
                return 255
        }
    }
    capture(): LcdPortState {
        return { lcd: this.lcd.capture(), dataLatch: this.dataLatch, control: this.control, vo: this.vo }
    }
    restore(state: LcdPortState): void {
        this.revision++
        this.lcd.restore(state.lcd)
        this.dataLatch = state.dataLatch
        this.control = state.control
        this.vo = state.vo
    }
    snapshot(): LcdPortSnapshot {
        return {
            basePort: LCD_PORTS.data,
            display: this.lcd.snapshot(),
            data: this.busData(),
            dataLatch: this.dataLatch,
            control: this.control,
            vo: this.vo,
            backlight: Boolean(this.control & LCD_CONTROL.backlight),
        }
    }
    private busData(): number | null {
        // Host releases D0..D7 during reads. LCD drives only while E is high.
        return this.control & LCD_CONTROL.rw ? this.lcd.readPins() : this.dataLatch
    }
    private drivePins(): void {
        this.lcd.setPins({
            rs: Boolean(this.control & LCD_CONTROL.rs),
            rw: Boolean(this.control & LCD_CONTROL.rw),
            e: Boolean(this.control & LCD_CONTROL.e),
            data: this.dataLatch,
        })
    }
}
