import type { Snippet } from "svelte"
import type { HTMLAttributes } from "svelte/elements"

export type Breakpoint = "xs" | "sm" | "md" | "lg" | "xl"
export type Responsive<T> = T | Partial<Record<Breakpoint, T>>
export type Sx = Record<string, string | number | undefined>
export interface LayoutProps extends Omit<HTMLAttributes<HTMLElement>, "children"> {
    children?: Snippet
    sx?: Sx
}

/** Numeric spacing follows MUI's 8px scale. Strings are CSS lengths. */
export function spacing(value: number | string): string {
    return typeof value === "number" ? `${value * 8}px` : value
}

export function styles(sx: Sx = {}, style?: string | null): string {
    const unitless = new Set(["opacity", "zIndex", "flex", "flexGrow", "flexShrink", "order", "fontWeight", "lineHeight", "gridColumn", "gridRow"])
    return Object.entries(sx)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => {
            const name = key.startsWith("--") ? key : key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
            const cssValue = typeof value === "number" && value !== 0 && !unitless.has(key) && !key.startsWith("--") ? `${value}px` : value
            return `${name}:${cssValue}`
        })
        .concat(style ?? "")
        .join(";")
}

export function responsive<T extends string | number>(name: string, value: Responsive<T>, format: (value: T) => string = String): string {
    const values = typeof value === "object" ? value : { xs: value }
    return Object.entries(values)
        .map(([key, item]) => `--${name}-${key}:${format(item as T)}`)
        .join(";")
}
