<script lang="ts">
    import { persisted } from "../state/persisted.svelte"
    import { isBoolean, writeUIState } from "../state/ui-state"
	import { untrack } from "svelte"
	import { CollapsibleSection, Select, Button } from "@z80/ui"
	const collapsed = persisted("keyboard.collapsed", false, isBoolean)
	$effect(() => {
		if (collapsed.value) untrack(releaseAll)
	})
	import type { KeyboardSnapshot } from "@z80/devices/keyboard"
	let { data, oninput, oninterrupt, interruptEnabled = false }: { data: unknown; oninput?: (event: unknown) => void; oninterrupt?: (nonMaskable: boolean) => void; interruptEnabled?: boolean } = $props()
	const current = $derived(data as KeyboardSnapshot)
	const rows = [
		["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
		["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
		["A", "S", "D", "F", "G", "H", "J", "K", "L", "Enter"],
		["CapsShift", "Z", "X", "C", "V", "B", "N", "M", "SymbolShift", "Space"],
	]
	const commands: Record<string, string> = {
		Q: "PLOT",
		W: "DRAW",
		E: "REM",
		R: "RUN",
		T: "RAND",
		Y: "RETURN",
		U: "IF",
		I: "INPUT",
		O: "POKE",
		P: "PRINT",
		A: "NEW",
		S: "SAVE",
		D: "DIM",
		F: "FOR",
		G: "GOTO",
		H: "GOSUB",
		J: "LOAD",
		K: "LIST",
		L: "LET",
		Enter: "ENTER",
		CapsShift: "CAPS",
		SymbolShift: "SYMBOL",
		Space: "BREAK",
	}
	const held = new Set<string>()
	const pointers = new Map<number, string>()
	function send(key: string, down: boolean) {
		oninput?.({ type: "key", key, down })
	}
	function mapping(code: string): string | undefined {
		if (/^Key[A-Z]$/.test(code)) return code.slice(3)
		if (/^Digit[0-9]$/.test(code)) return code.slice(5)
		return (
			{
				ShiftLeft: "CapsShift",
				ShiftRight: "CapsShift",
				ControlLeft: "SymbolShift",
				ControlRight: "SymbolShift",
				Enter: "Enter",
				Space: "Space",
			} as Record<string, string>
		)[code]
	}
	function physical(event: KeyboardEvent, down: boolean) {
		if (event.metaKey || event.altKey) return
		const key = mapping(event.code)
		if (!key) return
		event.preventDefault()
		event.stopPropagation()
		if (down) {
			if (held.has(event.code)) return
			held.add(event.code)
		} else held.delete(event.code)
		send(key, down || [...held].some((code) => mapping(code) === key) || [...pointers.values()].includes(key))
	}
	function releaseAll() {
		held.clear()
		pointers.clear()
		oninput?.({ type: "release-all" })
	}
	function releasePointer(event: PointerEvent) {
		const key = pointers.get(event.pointerId)
		if (!key) return
		pointers.delete(event.pointerId)
		send(key, [...held].some((code) => mapping(code) === key) || [...pointers.values()].includes(key))
	}
</script>

<svelte:window onblur={releaseAll} />
<CollapsibleSection title="Keyboard" bind:collapsed={collapsed.value}>
	{#snippet summary()}<span>{current.mode === 'ps2' ? 'PS/2 · $60/$64' : 'Matrix · $FE'}</span>{/snippet}
    {#snippet actions()}
        <div class="keyboard-actions">
        <Button variant="outlined" size="small" disabled={!interruptEnabled || !oninterrupt} aria-label="Request maskable interrupt" title="Queue INT · data FF · accepted when interrupts are enabled; Step or Run to execute" onclick={() => oninterrupt?.(false)}>INT</Button>
        <Button variant="outlined" size="small" disabled={!interruptEnabled || !oninterrupt} aria-label="Request non-maskable interrupt" title="Queue NMI · vector 0066 · Step or Run to execute" onclick={() => oninterrupt?.(true)}>NMI</Button>
        <Select value={current.mode} placeholder="Keyboard protocol" options={[{value:'matrix',label:'Matrix'},{value:'ps2',label:'PS/2'}]} onchange={(mode) => { held.clear(); pointers.clear(); writeUIState("keyboard.mode", mode); oninput?.({type:'mode',mode}) }} />
        </div>
    {/snippet}
	<div
		role="application"
		class="keyboard"
		aria-label="ZX Spectrum keyboard"
		tabindex="0"
		onkeydown={(event) => physical(event, true)}
		onkeyup={(event) => physical(event, false)}
		onfocusout={(event) => {
			if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) releaseAll()
		}}
	>
		<p>Click here to type · Shift = Caps · Ctrl = Symbol{#if current.mode === "ps2"} · FIFO {current.queued}/256{current.overflow ? " · Overflow" : ""}{/if}</p>
		<div class="key-board">
            <div class="key-row pin-labels" aria-hidden="true">
                {#each [0, 1] as half}
                    <span></span>
                    {#each (half === 0 ? [0, 1, 2, 3, 4] : [4, 3, 2, 1, 0]) as col}<span class="pin-label">D{col}<span class="pin-indicator"></span></span>{/each}
                {/each}
            </div>
			{#each rows as row, rowIndex}
				<div class="key-row">
					{#each row as key, colIndex}
                        {#if colIndex === 0 || colIndex === 5}
                            <span class="row-pin" title="Active-low half-row select">A{colIndex === 0 ? [11, 10, 9, 8][rowIndex] : [12, 13, 14, 15][rowIndex]}<span class="pin-indicator" aria-hidden="true"></span></span>
                        {/if}
						<button
							type="button"
							class:pressed={current.pressed.includes(key)}
							aria-label={key}
							aria-pressed={current.pressed.includes(key)}
							onpointerdown={(event) => {
								if (event.button !== 0) return
								event.currentTarget.focus()
								event.currentTarget.setPointerCapture(event.pointerId)
								pointers.set(event.pointerId, key)
								send(key, true)
							}}
							onpointerup={releasePointer}
							onpointercancel={releasePointer}
							onlostpointercapture={releasePointer}
							onclick={(event) => {
								if (event.detail === 0) {
									send(key, !current.pressed.includes(key))
								}
							}}
						>
							<small aria-hidden="true">{commands[key] ?? ""}</small>
							<span class:modifier={key === "CapsShift" || key === "SymbolShift" || key === "Space" || key === "Enter"}>
								{key === "CapsShift"
									? "Caps Shift"
									: key === "SymbolShift"
										? "Symbol"
										: key === "Enter"
											? "Enter"
											: key === "Space"
												? "Space"
												: key}
							</span>
						</button>
					{/each}
				</div>
			{/each}
		</div>
	</div>
</CollapsibleSection>

<style>
    .keyboard-actions { display: flex; align-items: center; gap: 6px; }
	.keyboard {
		padding: 0 10px 10px;
		color: var(--text);
	}
	p {
		margin: 2px 0 10px;
		color: var(--text-placeholder);
		font-size: 10px;
	}
	.key-board {
		padding: 0;
	}
	.key-row {
		display: grid;
		grid-template-columns: 24px repeat(5, minmax(0, 1fr)) 24px repeat(5, minmax(0, 1fr));
		gap: 5px;
		margin-top: 5px;
	}
    .pin-label, .row-pin {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 3px;
    }
    .pin-indicator {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background: var(--element-background);
        border: 1px solid var(--border);
    }
    .pin-labels, .row-pin {
        color: var(--text-placeholder);
        font: 9px/1.3 ui-monospace, monospace;
        text-align: center;
        align-self: center;
    }
	.key-row:first-child {
		margin-top: 0;
	}
	.key-row button {
		min-width: 0;
		min-height: 38px;
		padding: 5px 2px;
		background: var(--element-background);
		color: var(--text);
		border: 1px solid var(--border);
		border-radius: 4px;
		display: flex;
		flex-direction: column;
		gap: 4px;
		justify-content: center;
		align-items: center;
		touch-action: none;
		user-select: none;
		cursor: pointer;
		font:
			12px/1.2 ui-monospace,
			monospace;
	}
	.key-row button:hover {
		background: var(--element-hover);
		border-color: var(--border-focused);
	}
	.key-row button.pressed {
		background: var(--element-selected);
		color: var(--text-accent);
	}
	.key-row small {
		color: var(--text-placeholder);
		font:
			7px/1.2 ui-monospace,
			monospace;
		min-height: 9px;
	}
	.key-row button.pressed small {
		color: var(--text-accent);
	}
	.modifier {
		font-size: 9px;
	}
</style>
