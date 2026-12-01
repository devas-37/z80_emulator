export const SPEED_STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 10000, 100000, 1000000] as const
export function nextSpeed(value: number, direction: number): number {
    return direction > 0 ? (SPEED_STEPS.find((speed) => speed > value) ?? 1000000) : ([...SPEED_STEPS].reverse().find((speed) => speed < value) ?? 1)
}
export const shortcuts = [
    { id: "new-project", label: "New project", group: "Files", key: "KeyN", mod: true, shift: true },
    { id: "save-as", label: "Save as", group: "Files", key: "KeyS", mod: true, shift: true },
    { id: "open-folder", label: "Open folder", group: "Files", key: "KeyO", mod: true, shift: true },
    { id: "sidebar", label: "Toggle project sidebar", group: "Panels", key: "KeyB", mod: true },
    { id: "new", label: "New file", group: "Files", key: "KeyN", mod: true },
    { id: "open", label: "Open file", group: "Files", key: "KeyO", mod: true },
    { id: "save", label: "Save file", group: "Files", key: "KeyS", mod: true },
    { id: "build", label: "Build", group: "Execution", key: "KeyB", mod: true, shift: true },
    { id: "run", label: "Run / Pause", group: "Execution", key: "F5" },
    { id: "reset", label: "Reset CPU", group: "Execution", key: "F5", shift: true },
    { id: "step-into", label: "Step", group: "Execution", key: "F10" },
    { id: "tick", label: "One T-state", group: "Execution", key: "KeyT", alt: true },
    { id: "clock", label: "One clock edge", group: "Execution", key: "KeyC", alt: true },
    { id: "speed-up", label: "Increase CPU speed", group: "Execution", key: "ArrowUp", alt: true },
    { id: "speed-down", label: "Decrease CPU speed", group: "Execution", key: "ArrowDown", alt: true },
    { id: "hardware", label: "Open hardware", group: "Panels", key: "KeyU", mod: true, shift: true },
    { id: "examples", label: "Open examples", group: "Panels", key: "KeyE", mod: true, shift: true },
    { id: "instructions", label: "Instruction reference", group: "Panels", key: "KeyL", mod: true, shift: true },
    { id: "settings", label: "Settings", group: "Panels", key: "Comma", mod: true },
] as const
export type ShortcutId = (typeof shortcuts)[number]["id"]
type Binding = { key: string; mod?: boolean; shift?: boolean; alt?: boolean }
export function shortcutFor(
    event: Pick<KeyboardEvent, "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">,
    mac: boolean,
): ShortcutId | undefined {
    return shortcuts.find((item) => {
        const binding: Binding = item
        return (
            binding.key === event.code &&
            Boolean(binding.mod) === (mac ? event.metaKey : event.ctrlKey) &&
            !(mac ? event.ctrlKey : event.metaKey) &&
            Boolean(binding.alt) === event.altKey &&
            Boolean(binding.shift) === event.shiftKey
        )
    })?.id
}
export function shortcutLabel(id: ShortcutId, mac: boolean): string {
    const binding: Binding = shortcuts.find((item) => item.id === id)!
    const key = binding.key.replace(/^Key/, "").replace("ArrowUp", "↑").replace("ArrowDown", "↓").replace("Comma", ",").replace("Backslash", "\\")
    return [binding.mod ? (mac ? "⌘" : "Ctrl") : "", binding.alt ? (mac ? "⌥" : "Alt") : "", binding.shift ? "Shift" : "", key]
        .filter(Boolean)
        .join(" + ")
}
export function shortcutTitle(id: ShortcutId, mac: boolean): string {
    return `${shortcuts.find((item) => item.id === id)!.label} (${shortcutLabel(id, mac)})`
}
