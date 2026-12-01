import { readUIState, writeUIState } from "./ui-state.ts"
import type { AssemblerId } from "../../../shared/assembly"
import { defaultExecutionSettings } from "../../../shared/emulation.ts"
import type { ExecutionSettings, ExecutionMode } from "../../../shared/emulation"

export interface Preferences {
    execution: ExecutionSettings
    assembler: AssemblerId
    executionMode: ExecutionMode
    executionSpeed: string
    busCollapsed: boolean
    cpuCollapsed: boolean
}
const defaults: Preferences = {
    execution: { ...defaultExecutionSettings },
    assembler: "sjasmplus",
    executionMode: "t-state",
    executionSpeed: "1",
    busCollapsed: true,
    cpuCollapsed: false,
}

export function readPreferences(): Preferences {
    try {
        const saved = readUIState("preferences", {} as any, (value): value is any => value !== null && typeof value === "object")
        const config = saved?.execution
        const legacyFrequency =
            !config && ["1", "2", "5", "10", "20", "50", "100", "200", "500"].includes(saved?.executionSpeed)
                ? Number(saved.executionSpeed)
                : defaultExecutionSettings.frequency
        return {
            execution: {
                environment: config?.environment === "main" ? "main" : "worker",
                frequency:
                    Number.isFinite(config?.frequency) && config.frequency >= 1 && config.frequency <= 1000000 ? config.frequency : legacyFrequency,
                refreshRate: Number.isFinite(config?.refreshRate) && config.refreshRate >= 1 && config.refreshRate <= 1000 ? config.refreshRate : 60,
                historyEnabled: typeof config?.historyEnabled === "boolean" ? config.historyEnabled : true,
                historyCapacity: [128, 512, 2048, 8192].includes(config?.historyCapacity) ? config.historyCapacity : 512,
            },
            assembler: saved?.assembler === "z80asm" ? "z80asm" : defaults.assembler,
            executionMode: ["t-state", "clk"].includes(saved?.executionMode) ? saved.executionMode : defaults.executionMode,
            executionSpeed: ["1", "2", "5", "10", "20", "50", "100", "200", "500", "1000", "10000", "100000", "1000000"].includes(
                saved?.executionSpeed,
            )
                ? saved.executionSpeed
                : defaults.executionSpeed,
            busCollapsed: typeof saved?.busCollapsed === "boolean" ? saved.busCollapsed : defaults.busCollapsed,
            cpuCollapsed: typeof saved?.cpuCollapsed === "boolean" ? saved.cpuCollapsed : defaults.cpuCollapsed,
        }
    } catch {
        return { ...defaults }
    }
}
export function writePreferences(preferences: Preferences): void {
    try {
        writeUIState("preferences", preferences)
    } catch {
        /* A storage failure must not interrupt editing or execution. */
    }
}
