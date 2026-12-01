import { LcdParallelPort, LCD_PORTS } from "./parallel.ts"
import type { LcdPortState } from "./parallel.ts"
export class LcdPeripheral extends LcdParallelPort {
    readonly type = "lcd2004"
    readonly ports: readonly number[]
    readonly id: string
    readonly configuration: { basePort: number }
    constructor(id: string, configuration: { basePort: number }) {
        super()
        this.id = id
        this.configuration = Object.freeze(configuration)
        this.ports = [configuration.basePort, configuration.basePort + 1, configuration.basePort + 2]
    }
    override snapshot() {
        return { ...super.snapshot(), basePort: this.configuration.basePort }
    }
    override read(port: number): number {
        return super.read((port & 255) - this.configuration.basePort + LCD_PORTS.data)
    }
    override write(port: number, value: number): void {
        super.write((port & 255) - this.configuration.basePort + LCD_PORTS.data, value)
    }
    override restore(state: unknown): void {
        super.restore(state as LcdPortState)
    }
}
