/** Hex bytes use 0xff; 16-bit registers and addresses use 0xffff. */
export function hex(value: number, width = 2): string {
    return value.toString(16).padStart(width, "0")
}

/** Full clock periods: Hz in CLK mode, T/s in T-State mode. */
export function executionRate(value: number, mode: string): string {
    const scaled = value >= 1000
    const amount = scaled ? Number((value / 1000).toFixed(3)) : value
    return mode === "clk" ? `${amount} ${scaled ? "kHz" : "Hz"}` : scaled ? `${amount}kT/s` : `${amount} T/s`
}
