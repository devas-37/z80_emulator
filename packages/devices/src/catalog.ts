import { MatrixKeyboard } from "./keyboard/device.ts"
import { LcdPeripheral } from "./lcd2004/peripheral.ts"
import type { DeviceFactory } from "./registry.ts"
import { DeviceRegistry } from "./registry.ts"
export const deviceFactories = new Map<string, DeviceFactory>([
    [
        "lcd2004",
        (id, configuration) => {
            const config = configuration as { basePort: number }
            if (!config || !Number.isInteger(config.basePort) || config.basePort < 0 || config.basePort > 253)
                throw new Error("Invalid LCD base port")
            return new LcdPeripheral(id, { ...config })
        },
    ],
])
deviceFactories.set("spectrum-keyboard", (id, configuration) => new MatrixKeyboard(id, configuration))
export function createDeviceRegistry(): DeviceRegistry {
    const registry = new DeviceRegistry(deviceFactories)
    registry.create("lcd2004", "lcd2004", { basePort: 0x10 })
    registry.create("keyboard", "spectrum-keyboard", { port: 0xfe })
    return registry
}
