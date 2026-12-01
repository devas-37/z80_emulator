<script lang="ts">
    import { persisted } from "../state/persisted.svelte"
    import { isBoolean, oneOf } from "../state/ui-state"
	import CopyLog from "./CopyLog.svelte"
	import { registerLog } from "../utils/debug-log"
	let memoryView: { getLog(): string } | undefined = $state()
	import type { InspectionIndex, SourceLocation } from "../utils/memory-inspection"
	import type { ReadonlyMemory } from "../../../shared/emulation"
	import { onDestroy } from "svelte"
	import { hex } from "../utils/format"
	import { RegisterChanges, flagsByte } from "../utils/register-changes"
	import { CollapsibleSection, Stack, Divider, Popover, Checkbox, Select } from "@z80/ui"
	import MemoryView from "./MemoryView.svelte"
    let selectedFlag = $state<string | null>(null)
    let flagAnchor = $state<HTMLButtonElement>()
    const purposes: Record<string, string> = { S: "Natija ishorasi (bit 7).", Z: "Natija nol ekanini bildiradi.", Y: "Undocumented flag: bit 5.", H: "Yarim carry / borrow.", X: "Undocumented flag: bit 3.", PV: "Parity yoki overflow; instruction turiga bog‘liq.", N: "Ayirish operatsiyasi indikatori.", C: "Carry yoki borrow." }
    import { explainFlag } from "../utils/flag-reasons"
    let flagOpen = $state(false)

	const uid = $props.id()
	const tab = persisted("registers.tab", "registers", oneOf("registers", "memory"))
	const alternate = persisted("registers.alternate", true, isBoolean)
	const format = persisted("registers.format", "hex", oneOf("hex", "decimal"))
	import type { CpuState } from "@z80/cpu"
	let {
		canGoToSource = false,
		ongotosource,
		sourceIndex,
		memoryRevision = 0,
		pageRevisions,
		memory,
		flagTracking = "manual",
		flagChanges,
		cpu,
		running = false,
		collapsed = $bindable(false),
	}: {
		canGoToSource?: boolean
		ongotosource?: (source: SourceLocation) => void
		sourceIndex?: InspectionIndex
		memoryRevision?: number
		pageRevisions?: Uint32Array
		memory: ReadonlyMemory
		flagTracking?: "on" | "off" | "manual"
		flagChanges?: import("../../../shared/emulation").FlagChanges
		cpu: CpuState | null
		running?: boolean
		collapsed?: boolean
	} = $props()
    const flagChange = $derived(flagChanges?.[(selectedFlag === "PV" ? "P" : selectedFlag) as keyof import("@z80/cpu").Flags])
    $effect(() => { if (running) { selectedFlag = null; flagOpen = false } })
	const changes = new RegisterChanges()
	let changed = $state.raw<ReadonlySet<string>>(new Set())
	let lastChanges: ReadonlySet<string> | undefined
	let highlightTimer: ReturnType<typeof setTimeout> | undefined
	$effect(() => {
		const next = changes.update(cpu)
		if (next === lastChanges) return
		lastChanges = next
		clearTimeout(highlightTimer)
		changed = next
		if (next.size) {
			highlightTimer = setTimeout(() => {
				changed = new Set()
			}, 500)
		}
	})
	onDestroy(() => clearTimeout(highlightTimer))
	const primary = $derived([
		{ name: "AF", bytes: [cpu?.a ?? 0, flagsByte(cpu?.flags)], alternate: [cpu?.a_prime ?? 0, flagsByte(cpu?.flags_prime)] },
		{ name: "BC", bytes: [cpu?.b ?? 0, cpu?.c ?? 0], alternate: [cpu?.b_prime ?? 0, cpu?.c_prime ?? 0] },
		{ name: "DE", bytes: [cpu?.d ?? 0, cpu?.e ?? 0], alternate: [cpu?.d_prime ?? 0, cpu?.e_prime ?? 0] },
		{ name: "HL", bytes: [cpu?.h ?? 0, cpu?.l ?? 0], alternate: [cpu?.h_prime ?? 0, cpu?.l_prime ?? 0] },
	])
	const special = $derived([
		{ name: "PC", value: cpu?.pc ?? 0, width: 4 },
		{ name: "IX", value: cpu?.ix ?? 0, width: 4 },
		{ name: "I", value: cpu?.i ?? 0, width: 2 },
		{ name: "SP", value: cpu?.sp ?? 0, width: 4 },
		{ name: "IY", value: cpu?.iy ?? 0, width: 4 },
		{ name: "R", value: cpu?.r ?? 0, width: 2 },
	])
	const flags = $derived(
		(["S", "Z", "Y", "H", "X", "P", "N", "C"] as const).map((name) => ({ name: name === "P" ? "PV" : name, on: Boolean(cpu?.flags[name]) })),
	)
	function binary(value: number, width = 2): string {
		return value
			.toString(2)
			.padStart(width * 4, "0")
			.match(/.{4}/g)!
			.join(" ")
	}
	function display(value: number, width = 2): string {
		if (format.value === "decimal") return String(value)
		return hex(value, width)
	}
	function switchTab(event: KeyboardEvent): void {
		if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
			event.preventDefault()
			collapsed = false
			tab.value = event.key === "Home" ? "registers" : event.key === "End" ? "memory" : tab.value === "registers" ? "memory" : "registers"
			document.getElementById(`${uid}-${tab.value}-tab`)?.focus()
		}
	}
</script>

<CollapsibleSection title="CPU" bind:collapsed>
	{#snippet actions()}
		<Stack direction="row" alignItems="center" spacing={1}>
			<CopyLog label={tab.value === "registers" ? "Copy registers log" : "Copy memory log"} getText={() => tab.value === "registers" ? registerLog(cpu) : memoryView?.getLog() ?? "Memory unavailable"} />
			{#if tab.value === "registers"}
				<Select
					bind:value={format.value}
					placeholder="Register display mode"
					class="register-format"
					options={[
						{ value: "hex", label: "HEX" },
						{ value: "decimal", label: "DEC" },
					]}
				/>
			{/if}
			<div class="tabs" role="tablist" aria-label="CPU inspector">
				{#each ["registers", "memory"] as name}
					<button
						type="button"
						role="tab"
						id={`${uid}-${name}-tab`}
						aria-controls={`${uid}-${name}`}
						aria-selected={tab.value === name}
						tabindex={tab.value === name ? 0 : -1}
						class:current={tab.value === name}
						onclick={() => {
							tab.value = name as typeof tab.value
							collapsed = false
						}}
						onkeydown={switchTab}
					>
						{name === "registers" ? "Registers" : "Memory"}
					</button>
				{/each}
			</div>

			<Popover
				label="Inspector settings"
				placement="bottom-end"
				triggerProps={{
					"aria-label": "Inspector settings",
					style: "border:1px solid transparent;background:transparent;padding:4px",
				}}
			>
				{#snippet trigger()}<span aria-hidden="true"> ··· </span>{/snippet}
				{#snippet children()}<Checkbox label="Alternate registers" bind:checked={alternate.value} />{/snippet}
			</Popover>
		</Stack>
	{/snippet}
	<div class="debugger">
		<div
			id={`${uid}-registers`}
			role="tabpanel"
			aria-labelledby={`${uid}-registers-tab`}
			hidden={tab.value !== "registers"}
			tabindex="0"
			class="registers"
		>
			<div class="banks">
				{#each alternate.value ? [false, true] : [false] as isAlternate}
					<div class="bank">
						<div class="bank-label">{isAlternate ? "ALTERNATE" : "MAIN"}</div>
						{#each primary as register}
							<div class="register-row">
								<span class="muted">{register.name}{isAlternate ? "′" : ""}</span>
								{#each isAlternate ? register.alternate : register.bytes as byte, index}
									<output
										class:changed={changed.has(`${register.name[index]}${isAlternate ? "′" : ""}`)}
										title={`${register.name[index]}${isAlternate ? "′" : ""} · HEX ${hex(byte)} · DEC ${byte}`}
										class:empty={byte === 0}
									>
										<span>{display(byte)}</span>
										<span class="binary-value">{binary(byte)}</span>
									</output>
								{/each}
							</div>
						{/each}
					</div>
				{/each}
			</div>
			<Divider />
			<div class="special">
				{#each special as register}
					<div class="special-row">
						<span class="muted">{register.name}</span>
						<output
							class:changed={changed.has(register.name)}
							title={`HEX ${hex(register.value, register.width)} · DEC ${register.value}`}
						>
							<span>{display(register.value, register.width)}</span>
							<span class="binary-value">{binary(register.value, register.width)}</span>
						</output>
					</div>
				{/each}
			</div>
			<Divider />
			<div class="flags" aria-label="CPU flags">
                <span class="tracking-status" title={flagTracking === "manual" ? "Step/CLK har doim kuzatiladi" : "Run tracking ≤100 T/s da ishlaydi"}>Tracking: {flagTracking === "on" ? "On" : flagTracking === "off" ? "Off" : "Manual"}</span>
				<span class="muted">F</span>{#each flags as flag}<button type="button" disabled={running} onclick={(event) => { flagAnchor = event.currentTarget; selectedFlag = flag.name; flagOpen = true }}
						class="flag"
						class:active={flag.on}
						class:changed={changed.has(`F.${flag.name}`)}
						aria-haspopup="dialog"
                        aria-expanded={flagOpen && selectedFlag === flag.name}
                        aria-label={`${flag.name}: ${Number(flag.on)}`}
					>
						<span>{flag.name}</span><output>
							{Number(flag.on)}
						</output>
					</button>{/each}
			</div>
            <Popover anchor={flagAnchor} bind:open={flagOpen} label="Flag izohi">
                {#snippet children({ close })}
                    <div class="flag-details">
                        <header class="flag-heading">
                            <span class="flag-symbol">{selectedFlag}</span>
                            <strong>{purposes[selectedFlag ?? ""]}</strong>
                            <button type="button" class="flag-close" aria-label="Yopish" onclick={close}>×</button>
                        </header>
                        <section>
                            <span class="flag-label">Oxirgi o‘zgarish</span>
                            {#if flagChange}
                                <div class="flag-transition">
                                    <span class="flag-bit">{flagChange.before}</span>
                                    <span class="muted" aria-hidden="true">→</span>
                                    <span class="flag-bit current">{flagChange.after}</span>
                                </div>
                                <div class="flag-instruction"><code>0x{hex(flagChange.address, 4)}</code><code>{flagChange.instruction}</code></div>
                                {#each explainFlag(selectedFlag ?? "", flagChange) as line}<p>{line}</p>{/each}
                            {:else}
                                <p class="muted">O‘zgarish tarixi mavjud emas.</p>
                            {/if}
                        </section>
                    </div>
                {/snippet}
            </Popover>

			<div class="interrupts">
				{#each [["IFF1", cpu?.iff1 ?? 0], ["IFF2", cpu?.iff2 ?? 0], ["IM", cpu?.imode ?? 0], ["HALT", Number(cpu?.halted ?? false)]] as [name, value]}<span
						class:changed={changed.has(String(name))}
					>
						<span class="muted">{name}</span>
						{value}
					</span>{/each}
			</div>
		</div>

		<div id={`${uid}-memory`} role="tabpanel" aria-labelledby={`${uid}-memory-tab`} hidden={tab.value !== "memory"} tabindex="0" class="memory">
			<MemoryView
				bind:this={memoryView}
				{canGoToSource}
				{ongotosource}
				inspectInstructions={true}
				{sourceIndex}
				{memoryRevision}
				{pageRevisions}
				{memory}
				{running}
				pc={cpu?.pc ?? 0}
				sp={cpu?.sp ?? 0}
				hl={((cpu?.h ?? 0) << 8) | (cpu?.l ?? 0)}
				ix={cpu?.ix ?? 0}
				iy={cpu?.iy ?? 0}
			/>
		</div>
	</div>
</CollapsibleSection>

<style>
    .tracking-status { font-size: 10px; color: var(--text-placeholder); margin-right: 4px; }
	.debugger {
		font-size: 12px;
	}
	.tabs {
		display: flex;
		gap: 4px;
		padding-block: 4px;
	}
	.tabs button {
		padding: 4px 10px;
		border: 1px solid transparent;
		border-radius: 5px;
		background: transparent;
		color: var(--text-placeholder);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.tabs button.current {
		color: var(--text-accent);
		border-color: var(--border);
		background: var(--element-selected);
	}
	.tabs button:hover {
		background: var(--element-hover);
	}
	button:focus-visible {
		outline: none; border-color: var(--border-focused);
		
	}
	.registers {
		padding: 8px 10px;
		container-type: inline-size;
		overflow-x: auto;
	}
	.memory {
		padding: 0px 12px 16px;
	}
	:global(.register-format) {
		min-width: 76px;
	}
	:global(.register-format button) {
		padding: 3px 6px;
		font-size: 12px;
	}
	.bank {
		min-width: 0;
	}
	.bank-label {
		color: var(--text-placeholder);
		font-size: 9px;
		letter-spacing: 0.06em;
		margin-bottom: 4px;
	}
	.banks {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
		gap: 12px;
		padding-bottom: 8px;
	}
	.register-row output,
	.special-row output {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
	}
	.binary-value {
		color: var(--text-placeholder);
		font-size: 12px;
	}
	.register-row {
		display: grid;
		grid-template-columns: 24px repeat(2, minmax(0, 1fr));
		gap: 5px;
		align-items: center;
		margin-top: 3px;
	}
	output {
		display: block;
		background: var(--element-background);
		text-align: center;
		border-radius: 3px;
		padding: 3px 4px;
		font:
			12px/1.5 ui-monospace,
			SFMono-Regular,
			Menlo,
			monospace;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.muted {
		color: var(--text-disabled);
	}
	.special {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
		gap: 4px 12px;
		padding: 8px 0;
	}
	.special-row {
		display: grid;
		grid-template-columns: 24px minmax(0, 1fr);
		align-items: center;
		gap: 5px;
	}
	.flags {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		align-items: center;
		padding-top: 6px;
	}
	.flags > .muted {
		margin-right: 4px;
		font-size: 11px;
	}
	.flag {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		border-radius: 3px;
		padding: 2px 5px;
		background: var(--element-background);
		color: var(--text-placeholder);
		font-size: 10px;
		line-height: 16px;
	}
    .flag {
        border: 1px solid var(--border);
        min-width: 42px;
        min-height: 28px;
        justify-content: center;
        font-family: inherit;
        font-weight: 600;
        cursor: pointer;
        transition: background 120ms, border-color 120ms;
    }
    .flag:hover:not(:disabled) { background: var(--element-hover); border-color: var(--text-placeholder); }
    .flag:focus-visible, .flag-close:focus-visible { outline: none; border-color: var(--border-focused);  }
    .flag[aria-expanded="true"] { border-color: var(--border-focused); }
    .flag:disabled { cursor: default; }
    .flag-details { width: 280px; max-width: 100%; padding: 4px; }
    .flag-heading { display: flex; align-items: center; gap: 10px; padding-bottom: 12px; }
    .flag-symbol { display: grid; place-items: center; min-width: 32px; height: 30px; border: 1px solid var(--border); border-radius: 6px; background: var(--element-background); font-weight: 700; font-family: monospace; }
    .flag-close { margin-left: auto; border: 1px solid transparent; border-radius: 4px; background: transparent; color: var(--text-placeholder); font: inherit; font-size: 20px; cursor: pointer; padding: 0 6px; }
    .flag-close:hover { background: var(--element-hover); color: var(--text); }
    .flag-details section { border-top: 1px solid var(--border); padding: 10px 0 2px; }
    .flag-label { color: var(--text-placeholder); font-size: 11px; font-weight: 600; }
    .flag-details p { margin: 6px 0 10px; line-height: 1.5; }
    .flag-transition { display: flex; align-items: center; gap: 10px; margin: 10px 0; }
    .flag-bit { display: grid; place-items: center; width: 30px; height: 28px; border: 1px solid var(--border); border-radius: 5px; background: var(--element-background); font: 600 14px monospace; }
    .flag-bit.current { color: var(--success); background: var(--success-background); }
    .flag-instruction { display: flex; flex-wrap: wrap; gap: 8px; padding: 7px 8px; border-radius: 5px; background: var(--element-background); }
    .flag-instruction code:first-child { color: var(--text-placeholder); }

	.flag output {
		background: none;
		padding: 0;
		font-size: 10px;
		line-height: inherit;
		border-radius: 0;
	}
	.flag.active {
		background: var(--success-background);
		color: var(--success);
	}
	.interrupts {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin-top: 6px;
		font-size: 10px;
	}
	.status {
		display: flex;
		justify-content: space-between;
		padding: 6px 10px;
		border-top: 1px solid var(--border);
		font-size: 12px;
		color: var(--text-placeholder);
	}
	.status span:first-child {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.status i {
		width: 6px;
		height: 6px;
		background: var(--warning);
		border-radius: 50%;
	}
	.registers output.changed,
	.flag.changed,
	.interrupts > .changed {
		background: color-mix(in srgb, var(--warning) 20%, var(--editor-background));
		color: var(--text);
	}
	.registers output.empty {
		color: var(--text-disabled);
	}
	@container (max-width: 380px) {
		.special {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
