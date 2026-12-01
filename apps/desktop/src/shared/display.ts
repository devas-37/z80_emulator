export interface DisplayInfo {
    id: number
    label: string
    refreshRate: number
}
export type RefreshMode = "auto" | "manual"
export function displayRefreshRate(value: number): number {
    return Number.isFinite(value) && value >= 1 && value <= 1000 ? Math.round(value * 100) / 100 : 60
}
export function validRefreshRate(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 1000
}
