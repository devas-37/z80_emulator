<script lang="ts">
	import type { InspectionIndex, SourceLocation } from "../utils/memory-inspection"
	import MemoryView from "./MemoryView.svelte"
	import { onMount } from "svelte"
	import { Cpu, Plug, Upload, Download, X, Code, CircleCheck, Copy, Binary } from "lucide-svelte"
	import { Button, Input, Select, Checkbox, Divider, Stack } from "@z80/ui"
	import type { AssemblyResult } from "../../../shared/assembly"
	import { hex } from "../utils/format"
	import type { HardwarePort, HardwareMemory, HardwareStatus } from "../../../shared/hardware"
	import { hardware } from "../hardware/controller"
	import { planUpload } from "../hardware/programmer"

	let {
		canGoToSource = false,
		ongotosource,
		program,
		filename = "main.asm",
		sourceIndex,
		sourceChanged = false,
		building = false,
		canBuild = false,
		onbuild,
		onclose,
	}: {
		canGoToSource?: boolean
		ongotosource?: (source: SourceLocation) => void
		program: AssemblyResult | null
		filename?: string
		sourceIndex?: InspectionIndex
		sourceChanged?: boolean
		building?: boolean
		canBuild?: boolean
		onbuild: () => void
		onclose: () => void
	} = $props()
	const uid = $props.id()
	let dialog: HTMLDialogElement
	let tab = $state<"upload" | "read">("upload")
	let port = $state("")
	let ports = $state.raw<HardwarePort[]>([])
	let choosing = $state(false)
	let status = $state.raw<HardwareStatus>({
		connected: false,
		busy: false,
		bus: "unknown",
		phase: "Disconnected",
		completed: 0,
		total: 0,
		attempt: 0,
		canResume: false,
		canStart: false,
	})
	let error = $state("")
	let memory = $state.raw<HardwareMemory | null>(null)
	let memoryPage = $state(0)
	let reset = $state(true)
	let releaseUpload = $state(true)
	let readAfterUpload = $state(false)
	let memoryRanges = $state.raw<HardwareMemory[]>([])
	let previewRange = $state("0")
	let releaseRead = $state(true)
	let startText = $state("0x4000")
	let length = $state<number | undefined>(256)
	const totalBytes = $derived(program?.segments.reduce((total, segment) => total + segment.bytes.length, 0) ?? 0)
	const start = $derived(/^(?:0x|\$)?[0-9a-f]{1,4}$/i.test(startText.trim()) ? parseInt(startText.trim().replace(/^(0x|\$)/i, ""), 16) : null)
	const validRange = $derived(start !== null && length !== undefined && Number.isInteger(length) && length > 0 && start + length <= 65536)
	const uploadIssue = $derived.by(() => {
		if (!program) return "Build a program first."
		if (sourceChanged) return "Build the changed source before uploading."
		try {
			planUpload(program.segments, { reset, release: releaseUpload })
			return ""
		} catch (cause) {
			return cause instanceof Error ? cause.message : String(cause)
		}
	})
	onMount(() => {
		dialog.showModal()
		const unsubscribe = hardware.subscribe((next) => {
			status = next
		})
		const unsubscribePorts = window.serialChooser.onPorts((next) => {
			ports = next
			choosing = true
			if (!next.some((item) => item.id === port)) port = next[0]?.id ?? ""
		})
		return () => {
			unsubscribe()
			unsubscribePorts()
			if (choosing) void window.serialChooser.choose("")
		}
	})
	async function connection(): Promise<void> {
		error = ""
		try {
			if (choosing) {
				if (!port || !(await window.serialChooser.choose(port))) {
					error = "Select an available serial port"
					return
				}
				choosing = false
			} else if (status.connected) await hardware.disconnect()
			// @ts-ignore
			else await hardware.connect(() => ports.find((item) => item.id === port)?.label ?? "Serial programmer")
		} catch (cause) {
			choosing = false
			error = cause instanceof Error ? cause.message : String(cause)
		}
	}
	async function cancelSelection(): Promise<void> {
		await window.serialChooser.choose("")
		choosing = false
	}
	function close(): void {
		if (status.busy && !choosing) return
		if (choosing) void cancelSelection()
		onclose()
	}
	async function operate(): Promise<void> {
		error = ""
		try {
			if (tab === "upload") {
				if (!program || uploadIssue || building) return
				// @ts-ignore
				memoryRanges = await hardware.upload(program.segments, { reset, release: releaseUpload, readAfterUpload })
				previewRange = "0"
				memory = memoryRanges[0] ?? null
				if (memory) {
					startText = `0x${hex(memory.address, 4)}`
					length = memory.bytes.length
				}
			} else {
				if (!validRange) return
				memory = await hardware.read(start!, length!, releaseRead)
				memoryRanges = [memory]
				previewRange = "0"
			}
			memoryPage = memory ? memory.address & 0xff00 : 0
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause)
		}
	}
	async function resume(start: boolean): Promise<void> {
		error = ""
		try {
			await hardware.resume(start)
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause)
		}
	}
	async function copySample(): Promise<void> {
		if (!memory) return
		const start = Math.max(memory.address, memoryPage)
		const end = Math.min(memory.address + memory.bytes.length, memoryPage + 256)
		const sample = memory.bytes.subarray(start - memory.address, end - memory.address)
		const text = Array.from({ length: Math.ceil(sample.length / 16) }, (_, index) => {
			const at = index * 16
			return `${hex(start + at, 4)}  ${Array.from(sample.subarray(at, at + 16), (value) => hex(value)).join(" ")}`
		}).join("\n")
		try {
			await navigator.clipboard.writeText(text)
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause)
		}
	}

	function preset(bytes: number): void {
		if (bytes === 65536) startText = "0x0000"
		length = Math.min(bytes, 65536 - (bytes === 65536 ? 0 : (start ?? 0)))
	}
	function switchTab(event: KeyboardEvent): void {
		if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return
		event.preventDefault()
		tab = event.key === "Home" ? "upload" : event.key === "End" ? "read" : tab === "upload" ? "read" : "upload"
		document.getElementById(`${uid}-${tab}-tab`)?.focus()
	}
</script>

<dialog
	bind:this={dialog}
	aria-labelledby={`${uid}-title`}
	oncancel={(event) => {
		event.preventDefault()
		close()
	}}
>
	<header class="hardware-header">
        <div class="header-main">
            <h2 id={`${uid}-title`}><Cpu size={18} />Z80 Hardware</h2>
            <div class="header-controls" aria-label="Hardware connection">
                <div class="port-picker">
                    <Select label="Serial port" bind:value={port}
                        options={status.connected ? [{ value: port || 'connected', label: status.portName ?? 'Connected programmer' }] : ports.map((item) => ({ value: item.id, label: item.label }))}
                        placeholder={status.connected ? status.portName ?? 'Connected programmer' : choosing ? 'No serial ports available' : 'Select port'}
                        disabled={status.connected || !choosing || status.busy && !choosing} />
                </div>
                <span class="baud" title="Simple v2 firmware · 115200 baud · 8N1. Keep USB-UART DTR/RTS auto-reset disconnected during normal use.">115200 · 8N1</span>
                <span class="connection" class:success={status.connected} title={status.phase}>
                    <i></i>{status.connected ? `CPU ${status.bus}` : choosing ? 'Choose port' : 'Disconnected'}
                </span>
                <Button variant="outlined" size="small" disabled={(status.busy && !choosing) || (choosing && !port)} onclick={connection}>
                    <Plug size={14} />{status.connected ? 'Disconnect' : 'Connect'}
                </Button>
                {#if choosing}<Button variant="text" size="small" onclick={cancelSelection}>Cancel</Button>{/if}
                <Button variant="text" size="small" aria-label="Close hardware" disabled={status.busy && !choosing} onclick={close}><X size={16} /></Button>
            </div>
        </div>
        {#if status.phase !== 'Disconnected' || (status.connected && status.canResume)}
            <div class="header-status" role="status">
                <span class="hardware-status">{status.phase}</span>
                {#if status.busy && status.total > 0}
                    <progress aria-label="Hardware transfer progress" value={status.completed} max={status.total}></progress>
                    <span class="muted">{status.completed} / {status.total} B{status.attempt ? ` · attempt ${status.attempt}/10` : ''}</span>
                {/if}
                {#if status.connected && !status.busy && status.canResume}
                    <span class="muted">CPU held</span>
                    <Button variant="outlined" size="small" onclick={() => resume(false)}>Resume CPU</Button>
                    {#if status.canStart}<Button variant="outlined" size="small" onclick={() => resume(true)}>Reset/start $0000</Button>{/if}
                {/if}
            </div>
        {/if}
        {#if error}<p class="error connection-error" role="alert">{error}</p>{/if}
    </header>
    <Divider />
	<div class="tabs" role="tablist" aria-label="Hardware operation">
		{#each ["upload", "read"] as name}
			<button
				type="button"
				role="tab"
				id={`${uid}-${name}-tab`}
				aria-controls={`${uid}-${name}`}
				aria-selected={tab === name}
				tabindex={tab === name ? 0 : -1}
				class:active={tab === name}
				onclick={() => {
					tab = name as typeof tab
				}}
				onkeydown={switchTab}
			>
				{#if name === "upload"}<Upload size={15} />Upload Program{:else}<Download size={15} />Read Memory{/if}
			</button>
		{/each}
	</div>
	<Divider />
	<div class="content">
		<div id={`${uid}-upload`} role="tabpanel" tabindex="0" aria-labelledby={`${uid}-upload-tab`} hidden={tab !== "upload"}>
			<div class="section-heading">
				<h3>Program</h3>
				{#if building}<span class="muted" role="status">Assembling…</span>
				{:else if program && !sourceChanged}<span class="success"><CircleCheck size={13} />Build successful</span>
				{:else if program}<span class="muted">Last successful build</span>{/if}
			</div>
			{#if program}
				<div class="program-summary">
					<div class="program-heading">
						<Code size={18} />
						<div><strong>{filename}</strong><span class="muted">{program.segments.length} memory segment(s)</span></div>
						<strong class="byte-count">{totalBytes} B</strong>
					</div>
					<Divider />
					<table aria-label="Program memory segments">
						<thead><tr><th>Segment</th><th>Start</th><th>End</th><th>Size</th></tr></thead>
						<tbody>
							{#each program.segments as segment, index}
								<tr>
									<td>Segment {index + 1}</td><td class="mono">{hex(segment.address, 4)}</td><td class="mono">
										{hex(segment.address + segment.bytes.length - 1, 4)}
									</td><td>{segment.bytes.length} B</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				{#if sourceChanged}<p class="hint">Source has changed. Build again to update this program.</p>{/if}
			{:else}
				<div class="empty"><Code size={20} /><span>Build your assembly source to see the program and its memory segments.</span></div>
			{/if}
			<div class="build-action">
				<Button variant="outlined" size="small" loading={building} disabled={!canBuild || status.busy} onclick={onbuild}>
					{program ? "Rebuild program" : "Build program"}
				</Button>
			</div>
			<Stack spacing={1.5}>
				<Checkbox label="Read RAM after upload" bind:checked={readAfterUpload} disabled={status.busy} />
				<Checkbox label="Verify every byte (required by firmware)" checked={true} disabled />
				<Checkbox label="Reset/start CPU at $0000 after upload" bind:checked={reset} disabled={status.busy} />
				<Checkbox label="Release CPU after upload" bind:checked={releaseUpload} disabled={status.busy || reset} />
			</Stack>
			{#if uploadIssue}<p class="hint">{uploadIssue}</p>{/if}
			<p class="hint">Only program bytes are written at their segment addresses. Memory between segments is untouched.</p>
			{#if reset}<p class="hint">
					Reset/start releases the CPU and starts at $0000. Requires a running Z80 clock ≥ 1 kHz.
				</p>{:else if releaseUpload}<p class="hint">
					CPU resumes at its current PC; the assembler entry point is not applied to hardware.
				</p>{:else}<p class="hint">CPU remains held after verification until you explicitly resume or reset/start.</p>{/if}
		</div>
		<div id={`${uid}-read`} role="tabpanel" tabindex="0" aria-labelledby={`${uid}-read-tab`} hidden={tab !== "read"}>
			<h3>Memory range</h3>
			<div class="range-fields">
				<Input
					label="Start address (HEX)"
					bind:value={startText}
					disabled={status.busy}
					maxlength={6}
					error={start === null}
					spellcheck={false}
				/>
				<Input label="Length (bytes)" type="number" bind:value={length} disabled={status.busy} min={1} max={65536} error={!validRange} />
				<Input label="End address" value={validRange ? hex(start! + length! - 1, 4) : "—"} readonly />
			</div>
			<div class="presets">
				<span class="muted">Presets</span>
				{#each [{ label: "256 B", bytes: 256 }, { label: "1 KB", bytes: 1024 }, { label: "4 KB", bytes: 4096 }, { label: "Full RAM", bytes: 65536 }] as item}
					<Button variant="outlined" size="small" disabled={status.busy} onclick={() => preset(item.bytes)}>{item.label}</Button>
				{/each}
			</div>
			{#if !validRange}<p class="error" role="alert">Choose a range within 0x0000–0xffff, with a length of 1–65536 bytes.</p>{/if}
			{#if memoryRanges.length > 1}
				<Select
					label="Read segment"
					bind:value={previewRange}
					options={memoryRanges.map((range, index) => ({
						value: String(index),
						label: `$${hex(range.address, 4)} · ${range.bytes.length} B`,
					}))}
					onchange={(value) => {
						memory = memoryRanges[Number(value)] ?? null
						memoryPage = memory ? memory.address & 0xff00 : 0
						if (memory) {
							startText = `0x${hex(memory.address, 4)}`
							length = memory.bytes.length
						}
					}}
				/>
			{/if}
			<div class="preview">
				<div class="preview-heading">
					<span><Binary size={15} />Memory preview</span><span class="muted">
						{memory ? `${memory.bytes.length} B at $${hex(memory.address, 4)}` : "No data"}
					</span>
				</div>
				{#if memory}
					<div class="hardware-memory-grid">
						<MemoryView stateKey="memory.hardware"
							paginationOnly={true}
							canGoToSource={canGoToSource && !status.busy}
							{ongotosource}
							inspectInstructions={true}
							{sourceIndex}
							memory={memory.bytes}
							baseAddress={memory.address}
							showRegisters={false}
							bind:page={memoryPage}
						/>
					</div>
				{:else}<div class="empty">Read hardware memory to inspect its bytes.</div>{/if}
				<div class="preview-footer">
					<span class="muted">
						{memory
							? `$${hex(Math.max(memory.address, memoryPage), 4)}–$${hex(Math.min(memory.address + memory.bytes.length, memoryPage + 256) - 1, 4)} · ${memory.bytes.length} B read`
							: "Waiting for memory read"}
					</span>
					<Button variant="text" size="small" disabled={!memory} onclick={copySample}><Copy size={14} />Copy page</Button>
				</div>
			</div>
			<Checkbox label="Release CPU after reading (only if previously running)" bind:checked={releaseRead} disabled={status.busy} />
			<p class="hint">An existing upload/failed-upload hold is always preserved.</p>
		</div>
	</div>
	<Divider />
	<footer>
		<span class="muted">{tab === "upload" ? totalBytes : validRange ? length : 0} bytes to {tab === "upload" ? "upload" : "read"}</span>
		{#if status.connected && status.busy}<Button variant="outlined" size="small" onclick={() => hardware.cancel()}>Cancel operation</Button>{/if}
		<Button
			size="small"
			disabled={!status.connected || status.busy || building || (tab === "upload" ? !!uploadIssue : !validRange)}
			onclick={operate}
		>
			{#if tab === "upload"}<Upload size={15} />Upload Program{:else}<Download size={15} />Read Memory{/if}
		</Button>
	</footer>
</dialog>

<style>
	dialog {
		width: min(960px, calc(100vw - 32px));
		max-height: calc(100dvh - 40px);
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 7px;
		background: var(--editor-background);
		color: var(--text);
		font-size: 12px;
		overflow-y: auto;
	}
	dialog::backdrop { background: transparent;
	}
	header,
	footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 12px 14px;
	}
	h2 {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0;
		font-size: 15px;
		font-weight: 600;
	}
	h3 {
		margin: 0;
		font-size: 12px;
		font-weight: 600;
	}
	.connection {
		display: flex;
		align-items: center;
		gap: 5px;
		color: var(--text-placeholder);
		font-size: 11px;
	}
	.connection i {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: currentColor;
	}
	.content {
		padding: 14px;
	}
	.hardware-header { display: block; padding: 10px 14px; }
    .header-main, .header-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
    .header-main h2 { flex-shrink: 0; font-size: 13px; }
    .header-controls { margin-left: auto; gap: 6px; }
    .port-picker { width: 220px; min-width: 0; max-width: 40vw; }
    .port-picker :global(.select) { width: 100%; }
    .port-picker :global(button) { min-width: 0; font-size: 11px; padding: 4px 8px; }
    .port-picker :global(label) { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .port-picker :global(button[role="combobox"] > span) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .baud { color: var(--text-placeholder); font-size: 10px; white-space: nowrap; }
    .header-status { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 8px; font-size: 11px; }
    .hardware-status { color: var(--text-placeholder); overflow-wrap: anywhere; }
    .connection-error { margin: 8px 0 0; overflow-wrap: anywhere; }
    progress { flex: 1; min-width: 100px; max-width: 260px; height: 6px; accent-color: var(--primary); }
	.hint {
		margin: 8px 0 0;
		font-size: 11px;
		color: var(--text-placeholder);
	}
	.muted {
		color: var(--text-placeholder);
	}
	.tabs {
		display: flex;
		gap: 16px;
		padding: 0 14px;
	}
	.tabs button {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 12px 2px;
		border: 1px solid transparent;
		border-bottom: 2px solid transparent;
		background: transparent;
		color: var(--text-placeholder);
		font: inherit;
		cursor: pointer;
	}
	.tabs button.active {
		color: var(--text-accent);
		border-bottom-color: var(--primary);
	}
	.tabs button:focus-visible {
		outline: none; border-color: var(--border-focused);
		
	}
	.section-heading {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 10px;
	}
	.success,
	.preview-heading > span {
		display: flex;
		align-items: center;
		gap: 5px;
	}
	.success {
		color: var(--success);
		font-size: 11px;
	}
	.program-summary,
	.preview {
		border: 1px solid var(--border);
		border-radius: 5px;
		overflow: hidden;
	}
	.program-heading {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 12px;
	}
	.program-heading > div {
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.byte-count {
		margin-left: auto;
		white-space: nowrap;
		font-size: 16px;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		text-align: left;
		font-size: 11px;
	}
	th,
	td {
		padding: 8px 12px;
		border-bottom: 1px solid var(--border);
		font-weight: 400;
		white-space: nowrap;
	}
	th {
		color: var(--text-placeholder);
	}
	tr:last-child td {
		border-bottom: 0;
	}
	.mono {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	}
	.empty {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 24px 12px;
		border: 1px dashed var(--border);
		border-radius: 5px;
		color: var(--text-placeholder);
	}
	.build-action {
		margin: 10px 0 16px;
	}
	.range-fields {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 10px;
		margin-top: 12px;
	}
	.presets {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
		margin: 12px 0;
	}
	.preview {
		margin-bottom: 14px;
	}
	.preview-heading,
	.preview-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 9px 10px;
		gap: 8px;
	}
	.preview-heading {
		border-bottom: 1px solid var(--border);
	}
	.preview-footer {
		border-top: 1px solid var(--border);
	}
	.hardware-memory-grid {
		padding: 10px;
		min-width: 0;
	}

	.error {
		color: var(--error);
		font-size: 11px;
	}
	@media (max-width: 560px) {
        .header-controls { width: 100%; margin-left: 0; }
        .port-picker { flex: 1; width: auto; max-width: 100%; min-width: 140px; }
		.range-fields {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
