/** Shared storage boundary: corrupt/unavailable storage never interrupts emulation. */
export type Validator<T> = (value: unknown) => value is T
export const isBoolean: Validator<boolean> = (value): value is boolean => typeof value === "boolean"
export const isString: Validator<string> = (value): value is string => typeof value === "string"
export function oneOf<const T extends string>(...values: T[]): Validator<T> {
    return (value): value is T => typeof value === "string" && values.includes(value as T)
}
export function integer(min: number, max: number): Validator<number> {
    return (value): value is number => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max
}
export function readUIState<T>(key: string, fallback: T, valid: Validator<T>): T {
    try {
        const raw = localStorage.getItem(`z80-lab:${key}`)
        if (raw === null) return fallback
        const value: unknown = JSON.parse(raw)
        return valid(value) ? value : fallback
    } catch {
        return fallback
    }
}
export function writeUIState<T>(key: string, value: T): void {
    try {
        localStorage.setItem(`z80-lab:${key}`, JSON.stringify(value))
    } catch {
        /* Best effort. */
    }
}
