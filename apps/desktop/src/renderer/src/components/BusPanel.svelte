<script lang="ts">
	import CopyLog from "./CopyLog.svelte"
	import { hex } from "../utils/format"
	import { CollapsibleSection } from "@z80/ui"
	import type { BusActivity, BusSignal } from "../../../shared/emulation"
	import { DotIcon } from "lucide-svelte"

	interface Props {
		activity?: BusActivity
		collapsed?: boolean
		address?: number
		data?: number
		dataDriven?: boolean
		machineCycle?: number
		tState?: number
		signals?: Partial<Record<BusSignal, boolean>>
		operation?: string
	}
	let {
		activity,
		collapsed = $bindable(true),
		address = 0,
		data = 0,
		dataDriven = false,
		machineCycle = 0,
		tState = 0,
		signals = {},
		operation = "Ready",
	}: Props = $props()

	let historyOpen = $state(false)
	const recent = $derived.by(() => {
		const packed = activity?.transitions
		if (!packed || !historyOpen || collapsed) return []
		const rows = []
		for (let i = Math.max(0, packed.length - 32 * 5); i < packed.length; i += 5) {
			rows.push({ edge: packed[i]!, address: packed[i + 1]!, data: packed[i + 2]!, pins: packed[i + 3]!, driven: Boolean(packed[i + 4]) })
		}
		return rows
	})
	const addressBits = Array.from({ length: 16 }, (_, index) => index)
	const dataBits = Array.from({ length: 8 }, (_, index) => index)
	const controlPins = ["M1", "MREQ", "IORQ", "RD", "WR", "RFSH", "HALT", "CLK", "WAIT"] as const
    function getLog(): string {
        const lines = ['Z80 Bus', `Captured: ${new Date().toISOString()}`, `Operation: ${operation}`, `M${machineCycle} T${tState}`, `ADDRESS=${hex(address,4)} DATA=${dataDriven ? hex(data) : 'Z'}`,
            controlPins.map((name) => name === 'CLK' ? `CLK=${Number(signals[name] === true)}` : `!${name}=${Number(signals[name] !== true)}`).join(' ')]
        if (activity) {
            lines.push(`History: half-cycle address data asserted-signals driven (retained; dropped=${activity.dropped})`)
            const history = activity.transitions
            const names = ['MREQ','IORQ','RD','WR','M1','RFSH','HALT','CLK','WAIT']
            for (let i = 0; i < history.length; i += 5) lines.push(`${history[i]} ${hex(history[i+1],4)} ${history[i+4] ? hex(history[i+2]) : 'Z'} ${names.filter((_, bit) => history[i+3] & (1 << bit)).join('|') || '-'} ${history[i+4]}`)
        }
        return lines.join('\n')
    }
</script>

<CollapsibleSection title="Bus" bind:collapsed style="border-top: none;">
	{#snippet actions()}<CopyLog getText={getLog} label="Copy bus log" />{/snippet}
	{#snippet summary()}<span class="cycle">M{machineCycle} · T{tState}</span>{/snippet}
	<div class="bus-scroll" aria-label={`Bus · ${operation}`}>
		<div class="bus-board">
			<div class="bus-row address-row" aria-label={`Address ${hex(address & 0xffff, 4)}`}>
				<div class="bus-value"><span>ADDRESS</span><output>{hex(address & 0xffff, 4)}</output></div>
				<div class="address-pins">
					{#each addressBits as bit}
						{@const high = Boolean(address & (1 << bit))}
						<div class="pin address-pin" class:high aria-label={`A${bit}: ${Number(high)}`}>
							<i aria-hidden="true"></i><span>A{bit}</span>
						</div>
					{/each}
				</div>
			</div>
			<div class="bus-row data-row">
				<div class="bus-value"><span>DATA</span><output>{dataDriven ? hex(data & 0xff, 2) : "Z"}</output></div>
				<div class="data-pins" aria-label={dataDriven ? `Data ${hex(data & 0xff, 2)}` : "Data high impedance"}>
					{#each dataBits as bit, index}
						{@const high = dataDriven && Boolean(data & (1 << bit))}

						<div class="pin data-pin" class:high class:floating={!dataDriven} aria-label={`D${bit}: ${dataDriven ? Number(high) : "Z"}`}>
							<i aria-hidden="true"></i><span>D{index}</span>
						</div>
					{/each}
				</div>
				<div class="control-pins" aria-label="Bus control signals">
					{#each controlPins as name}
						{@const active = signals[name] === true}
						{@const clock = name === "CLK"}
						<div
							class="pin control-pin"
							class:active
							class:clock
							title={clock ? "Clock level · CLK advances one edge" : `${name} · active low`}
							aria-label={`${clock ? name : `!${name}`}: ${clock ? Number(active) : Number(!active)}`}
						>
							<i aria-hidden="true"></i><span>{clock ? name : `!${name}`}</span>
						</div>
					{/each}
				</div>
			</div>
		</div>
	</div>
</CollapsibleSection>

<style>
	.activity {
		display: flex;
		gap: 12px;
		padding: 10px 0;
		flex-wrap: wrap;
		color: var(--text-placeholder);
	}
	details {
		max-height: 220px;
		overflow: auto;
	}
	table {
		border-collapse: collapse;
		font-size: 11px;
		text-align: left;
		width: 100%;
	}
	th,
	td {
		padding: 3px 8px;
		border-bottom: 1px solid var(--border);
	}
	.cycle {
		color: var(--text-placeholder);
		font-size: 12px;
		white-space: nowrap;
	}
	.bus-scroll {
		overflow-x: auto;
		border-top: 1px solid var(--border);
	}
	.bus-board {
		min-width: 700px;
		padding: 10px 12px;
		font-family: var(--bus-font, ui-monospace, SFMono-Regular, Consolas, monospace);
	}
	.bus-row {
		display: flex;
		align-items: center;
		gap: 16px;
	}
	.data-row {
		margin-top: 10px;
	}
	.bus-value {
		flex: 0 0 72px;
		display: flex;
		flex-direction: column;
		gap: 3px;
		color: var(--text-placeholder);
		font-size: 11px;
	}
	.bus-value output {
		font-size: 17px;
		color: var(--text);
		font-variant-numeric: tabular-nums;
	}
	.address-pins {
		width: 64%;
		display: grid;
		grid-template-columns: repeat(16, minmax(0, 1fr));
		gap: 4px;
	}
	.data-pins {
		width: 32%;
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		gap: 4px;
	}
	.control-pins {
		flex: 1;
		display: grid;
		grid-template-columns: repeat(9, minmax(0, 1fr));
		gap: 6px;
		color: var(--text-placeholder);
	}
	.pin {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 3px;
		color: var(--text-placeholder);
		font-size: 11px;
		font-weight: 500;
		line-height: 1.2;
		white-space: nowrap;
	}
	.pin i {
		position: relative;
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: color-mix(in srgb, var(--text-placeholder) 12%, var(--editor-background));
		border: 1px solid color-mix(in srgb, var(--text-placeholder) 45%, var(--border));
	}
	.pin.high i {
		background: var(--terminal-ansi-bright-green);
		border-color: var(--terminal-ansi-green);
	}
	.pin.floating {
		color: var(--text-disabled);
	}
	.pin.floating i {
		background: transparent;
		border-color: var(--text-disabled);
		box-shadow: none;
	}
	.pin.floating i::after {
		content: "";
		position: absolute;
		top: 5px;
		left: 0;
		width: 12px;
		height: 1px;
		background: var(--text-disabled);
		transform: rotate(45deg);
	}
	.control-pin.active i {
		background: color-mix(in srgb, var(--error) 75%, var(--editor-background));
		border-color: var(--error);
		box-shadow: 0 0 5px color-mix(in srgb, var(--error) 25%, transparent);
	}
	.control-pin.clock.active i {
		background: color-mix(in srgb, var(--primary) 70%, var(--editor-background));
		border-color: var(--primary);
	}
</style>
