<script lang="ts">
	import { persisted } from "../state/persisted.svelte"
	import { isBoolean } from "../state/ui-state"
	import { untrack } from "svelte"
	import { LcdParallelPort } from "@z80/devices/lcd2004"
	import type { LcdPortSnapshot } from "@z80/devices/lcd2004"
	import LcdDisplay from "@z80/devices/Lcd2004.svelte"
	import { hex } from "../utils/format"

	let { data }: { data: unknown } = $props()
	const initial = new LcdParallelPort().snapshot()
	const current = $derived((data as LcdPortSnapshot | undefined) ?? initial)
	const blue = persisted(`lcd.${untrack(() => current.basePort)}.blue`, false, isBoolean)
	function pin(number: number, label: string, value: number | null, analog = false) {
		return {
			number,
			label,
			value: value === null ? "Z" : analog ? `${value.toFixed(2)}V` : String(value),
			high: analog ? value !== null && value >= 2.5 : value === 1,
			floating: value === null,
		}
	}
	const pins = $derived([
		pin(3, "VO", (current.vo * 5) / 255, true),
		pin(4, "RS", current.control & 1),
		pin(5, "R/W", (current.control >> 1) & 1),
		pin(6, "E", (current.control >> 2) & 1),
		...Array.from({ length: 8 }, (_, bit) => pin(7 + bit, `D${bit}`, current.data === null ? null : (current.data >> bit) & 1)),
	])
</script>

<div class="lcd-device">
	<!-- <div class="pin-header">
        <span>DATA <output>{current.data === null ? "Z" : hex(current.data)}</output></span>
        <span>DATA ${hex(current.basePort)} · CTRL ${hex(current.basePort + 1)} · VO ${hex(current.basePort + 2)}</span>
    </div> -->
	<div class="display">
		<div class="pins" aria-label="LCD 16-pin connector">
			{#each pins as pin (pin.number)}
				<div
					class="pin"
					class:high={pin.high}
					class:floating={pin.floating}
					aria-label={`Pin ${pin.number} ${pin.label}: ${pin.value}`}
					title={`Pin ${pin.number} · ${pin.label}: ${pin.value}`}
				>
					<span>{pin.label}</span>
					<i aria-hidden="true"></i>
					<output>{pin.value}</output>
				</div>
			{/each}
		</div>
		<LcdDisplay bind:blue={blue.value} snapshot={current.display} backlight={current.backlight} contrast={1 - current.vo / 255} />
	</div>
</div>

<style>
	.lcd-device {
		display: flex;
		flex-direction: column;
		min-height: 100%;
	}
	.pin-header {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 6px;
		padding: 8px 10px 4px;
		color: var(--text-placeholder);
		font-size: 10px;
	}
	.pin-header output {
		color: var(--text);
		font-family: ui-monospace, monospace;
	}
	.pin-scroll {
		overflow-x: auto;
		flex-shrink: 0;
		border-bottom: 1px solid var(--border);
	}
	.pins {
		display: grid;
		grid-template-columns: repeat(16, minmax(28px, 1fr));
		padding: 4px 8px 8px;
		min-width: 480px;
		gap: 2px;
		width: 100%;
		max-width: 810px;
	}
	.pin {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 3px;
		color: var(--text-placeholder);
		font:
			9px/1.3 ui-monospace,
			monospace;
	}
	.number {
		font-size: 8px;
		color: var(--text-disabled);
	}
	.pin i {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--element-background);
		border: 1px solid var(--border);
	}
	.pin.high {
		color: var(--success);
	}
	.pin.high i {
		background: var(--success);
		border-color: var(--success);
	}
	.pin.floating i {
		border-style: dashed;
		background: transparent;
	}
	.pin output {
		font: inherit;
	}
	.display {
		display: flex;
		flex-direction: column;
		align-items: center;
		flex: 1;
		padding: 12px 16px;
	}
</style>
