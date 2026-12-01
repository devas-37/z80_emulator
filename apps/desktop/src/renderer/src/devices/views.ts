import KeyboardDevice from "./KeyboardDevice.svelte"
import type { Component } from "svelte"
import LcdDevice from "./LcdDevice.svelte"
export const deviceViews = new Map<string, { label: string; component: Component<{ data: unknown; oninput?: (event: unknown) => void }> }>([
    ["spectrum-keyboard", { label: "Keyboard", component: KeyboardDevice }],
    ["lcd2004", { label: "LCD 20×4", component: LcdDevice }],
])
