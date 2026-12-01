<script lang="ts">
    import { persisted } from "../state/persisted.svelte"
    import { isBoolean, integer, readUIState, writeUIState, oneOf } from "../state/ui-state"
	import { memoryLog } from "../utils/debug-log"
	import { inspectMemory, type InspectionIndex, type SourceLocation } from "../utils/memory-inspection"
	import { untrack, onMount } from "svelte"
	import { containsMemoryAddress, memoryPage as sliceMemoryPage } from "../utils/memory-range"
	import type { ReadonlyMemory } from "../../../shared/emulation"
	import { hex } from "../utils/format"
	import { Button, Input, Popover, Stack, Checkbox } from "@z80/ui"
	interface Props {
		stateKey?: string
		paginationOnly?: boolean
		canGoToSource?: boolean
		ongotosource?: (source: SourceLocation) => void
		inspectInstructions?: boolean
		sourceIndex?: InspectionIndex
		baseAddress?: number
		showRegisters?: boolean
		page?: number
		memoryRevision?: number
		pageRevisions?: Uint32Array
		memory: ReadonlyMemory
		running?: boolean
		pc?: number
		sp?: number
		hl?: number
		ix?: number
		iy?: number
	}
	let {
		stateKey = "memory.debugger",
		paginationOnly = false,
		canGoToSource = false,
		ongotosource,
		inspectInstructions = false,
		sourceIndex,
		baseAddress = 0,
		showRegisters = true,
		page = $bindable(0),
		memoryRevision = 0,
		pageRevisions,
		memory,
		running = false,
		pc = 0,
		sp = 0,
		hl = 0,
		ix = 0,
		iy = 0,
	}: Props = $props()
	const scope = untrack(() => stateKey)
	let selected = $state<number | null>(null)
	let inspectorOpen = $state(false)
	let inspectorAnchor = $state.raw<HTMLButtonElement>()
	const location = persisted(`${scope}.location`, 0, integer(0, 65535))
	let cursor = $state(untrack(() => location.value))
	onMount(() => { setViewport(location.value) })
	let address = $state("0x0000")
	let addressError = $state(false)
	type PointerRegister = "PC" | "SP" | "HL" | "IX" | "IY"
	const savedFollow = readUIState(`${scope}.follow`, "auto", oneOf("auto", "PC", "SP", "HL", "IX", "IY"))
	let follow = $state<PointerRegister | null>(savedFollow === "auto" ? null : savedFollow)
	let browsing = $state(readUIState(`${scope}.browsing`, false, isBoolean))
	const registers = $derived(
		showRegisters
			? [
					{ name: "PC" as const, value: pc },
					{ name: "SP" as const, value: sp },
					{ name: "HL" as const, value: hl },
					{ name: "IX" as const, value: ix },
					{ name: "IY" as const, value: iy },
				]
			: [],
	)
	const followedRegister = $derived(follow ?? (running ? "PC" : null))
	const followAddress = $derived(registers.find((register) => register.name === followedRegister)?.value)
	const highlightedAddress = $derived(browsing ? cursor : followAddress ?? (running ? null : cursor))
	const columns = Array.from({ length: 16 }, (_, i) => i)
	const sixteenRows = persisted(`${scope}.sixteenRows`, false, isBoolean)
	const stride = $derived(sixteenRows.value ? 256 : 128)
	const viewport = $derived(page + (sixteenRows.value ? 0 : cursor & 128))
	const firstView = $derived(Math.floor(baseAddress / stride) * stride)
	const lastView = $derived(Math.floor((baseAddress + memory.length - 1) / stride) * stride)
	const rows = $derived(Array.from({ length: sixteenRows.value ? 16 : 8 }, (_, i) => i * 16))
	const blocks = Array.from({ length: 64 }, (_, i) => i * 1024)
	const bits = Array.from({ length: 8 }, (_, i) => 7 - i)
	// Only the visible 256-byte page is formatted. Other pages do not invalidate it.
	const visibleRevision = $derived(pageRevisions?.[page >>> 8] ?? memoryRevision)
	const visibleBytes = $derived.by(() => {
		void visibleRevision
		return sliceMemoryPage(memory, baseAddress, page)
	})
	const byte = (at: number) => {
		const address = at & 0xffff
		if ((address & 0xff00) === page) return visibleBytes.bytes[address - visibleBytes.start] ?? 0
		void memoryRevision
		return memory[address - baseAddress] ?? 0
	}
	const available = (at: number) => containsMemoryAddress(memory, baseAddress, at)
	const firstPage = $derived(baseAddress & 0xff00)
	const ascii = (value: number) => (value >= 32 && value <= 126 ? String.fromCharCode(value) : "·")
	let cachedMemory: ReadonlyMemory | undefined
	let cachedBase = -1
	const occupiedCache = Array<boolean>(64).fill(false)
	const blockRevisions = new Float64Array(64).fill(-1)
	const occupied = $derived.by(() => {
		if (cachedMemory !== memory || cachedBase !== baseAddress) {
			blockRevisions.fill(-1)
			cachedMemory = memory
			cachedBase = baseAddress
		}
		void memoryRevision
		for (let block = 0; block < 64; block++) {
			const first = block * 4
			const revision = pageRevisions
				? pageRevisions[first]! + pageRevisions[first + 1]! + pageRevisions[first + 2]! + pageRevisions[first + 3]!
				: memoryRevision
			if (blockRevisions[block] === revision) continue
			blockRevisions[block] = revision
			occupiedCache[block] = memory
				.subarray(Math.max(block * 1024 - baseAddress, 0), Math.max(0, Math.min((block + 1) * 1024 - baseAddress, memory.length)))
				.some((value) => value !== 0)
		}
		return occupiedCache.slice()
	})
	const currentByte = $derived(selected === null ? 0 : byte(selected))
	const word = $derived(selected !== null && available(selected) && available(selected + 1) ? currentByte | (byte(selected + 1) << 8) : null)
	const inspection = $derived.by(() => {
		if (!inspectInstructions || !inspectorOpen || selected === null) return null
		void memoryRevision
		void pageRevisions
		return inspectMemory((at) => (available(at) ? byte(at) : undefined), selected, sourceIndex)
	})
	const instructionByte = (at: number) => inspection !== null && ((at - inspection.address + 65536) & 0xffff) < inspection.length
	export function getLog(): string { return memoryLog(viewport, sixteenRows.value ? 16 : 8, (at) => available(at) ? byte(at) : undefined) }
	function setViewport(at: number): void {
		cursor = Math.max(baseAddress, Math.min(baseAddress + memory.length - 1, at))
		page = cursor & 0xff00
		address = hex(cursor, 4)
		addressError = false
	}
	function navigateTo(at: number): void {
		browsing = true
		setViewport(at)
		location.value = cursor
		writeUIState(`${scope}.browsing`, true)
	}
	function jump(): void {
		const text = address.trim().replace(/^(0x|\$)/i, "")
		addressError = !/^[0-9a-f]{1,4}$/i.test(text)
		if (!addressError) navigateTo(parseInt(text, 16))
	}
	function navigate(delta: number): void {
		navigateTo(viewport + delta)
	}
	function key(event: KeyboardEvent, at: number): void {
		const deltas: Record<string, number> = {
			ArrowLeft: -1,
			ArrowRight: 1,
			ArrowUp: -16,
			ArrowDown: 16,
		}
		if (event.key in deltas) {
			event.preventDefault()
			navigateTo(at + deltas[event.key])
			requestAnimationFrame(() => document.getElementById(`${uid}-byte-${cursor}`)?.focus())
		}
	}
	$effect(() => {
		const data = memory
		const base = baseAddress
		if (!showRegisters && data.length)
			untrack(() => {
				selected = null
				inspectorOpen = false
				setViewport(available(location.value) ? location.value : base)
			})
	})
	let wasRunning = false
	let lastFollowedRegister: PointerRegister = "PC"
	$effect(() => {
		if (running) {
			lastFollowedRegister = followedRegister ?? "PC"
		} else if (wasRunning && !browsing) {
			const register = registers.find((register) => register.name === lastFollowedRegister)
			if (register) {
				selected = register.value & 0xffff
				setViewport(selected)
			}
		}
		wasRunning = running
	})
	const uid = $props.id()
	$effect(() => {
		if (!browsing && followAddress !== undefined) setViewport(followAddress & 0xffff)
	})
	$effect(() => {
		if (running || selected === null || (selected & 0xff00) !== page) inspectorOpen = false
	})
</script>

<div class="memory-view">
	<Stack justifyContent="space-between">
		{#if paginationOnly}
			<nav class="pagination" aria-label="Hardware memory pages">
				<Button
					variant="outlined"
					size="small"
					aria-label="First memory page"
					disabled={viewport <= firstView}
					onclick={() => navigateTo(baseAddress)}
				>
					«
				</Button>
				<Button variant="outlined" size="small" aria-label="Previous memory page" disabled={viewport <= firstView} onclick={() => navigate(-stride)}>
					‹
				</Button>
				<span>Page {(viewport - firstView) / stride + 1} / {(lastView - firstView) / stride + 1}</span>
				<Button variant="outlined" size="small" aria-label="Next memory page" disabled={viewport >= lastView} onclick={() => navigate(stride)}>
					›
				</Button>
				<Button
					variant="outlined"
					size="small"
					aria-label="Last memory page"
					disabled={viewport >= lastView}
					onclick={() => navigateTo(lastView)}
				>
					»
				</Button>
			</nav>
		{:else}
			<div>
				<form
					class="toolbar"
					onsubmit={(event) => {
						event.preventDefault()
						jump()
					}}
				>
					<Input onfocus={() => { browsing = true }} aria-label="Memory address in hexadecimal" bind:value={address} size="small" maxlength={6} error={addressError} />
					<Button type="submit" variant="outlined" size="small">Go to ↵</Button>
					<Button
						variant="outlined"
						size="small"
						disabled={viewport <= firstView}
						aria-label="Previous memory page"
						onclick={() => navigate(-stride)}
					>
						‹
					</Button>
					<Button variant="outlined" size="small" disabled={viewport >= lastView} aria-label="Next memory page" onclick={() => navigate(stride)}>
						›
					</Button>
				</form>
			</div>
		{/if}
		{#if showRegisters}<div class="pointers">
				{#each registers as register}
					<button
						type="button"
						class:stack-pointer={register.name === "SP"}
						class:following={!browsing && followedRegister === register.name}
						aria-pressed={!browsing && followedRegister === register.name}
						title={`Follow ${register.name}`}
						onclick={() => {
							follow = !browsing && follow === register.name ? null : register.name
							browsing = false
							writeUIState(`${scope}.browsing`, false)
							writeUIState(`${scope}.follow`, follow ?? "auto")
						}}
					>
						{register.name}
						{hex(register.value & 0xffff, 4)}
					</button>
				{/each}
			</div>{/if}
	</Stack>
	<div class="view-options"><Checkbox label="16 rows" bind:checked={sixteenRows.value} />{#if browsing && showRegisters}<span>Browsing · select PC to follow</span>{/if}</div>
	<div class="workspace">
		<div class="table-scroll">
			<table aria-label="Memory bytes">
				<tbody>
					{#each rows as row}
						<tr>
							<th scope="row">{hex(viewport + row, 4)}</th>
							{#each columns as column}
								{@const at = viewport + row + column}
								<td>
									<button
										id={`${uid}-byte-${at}`}
										type="button"
										class:zero={available(at) && byte(at) === 0}
										class:unread={!available(at)}
										class:instruction-byte={instructionByte(at)}
										class:selected={highlightedAddress === at}
										class:pc={showRegisters && at === pc}
										aria-label={`Address ${hex(at, 4)}, ${available(at) ? `value ${hex(byte(at))}` : "not read"}`}
										aria-pressed={highlightedAddress === at}
										aria-haspopup="dialog"
										aria-expanded={inspectorOpen && selected === at}
										disabled={!available(at)}
										tabindex={available(at) && cursor === at ? 0 : -1}
										onclick={(event) => {
											navigateTo(at)
											selected = at
											inspectorAnchor = event.currentTarget
											inspectorOpen = !running
										}}
										onkeydown={(event) => key(event, at)}
									>
										{available(at) ? hex(byte(at)) : "—"}
									</button>
								</td>
							{/each}
							<td class="ascii" aria-label="ASCII">
								{#each columns as column}{@const at = viewport + row + column}<span class:highlight={highlightedAddress === at}>
										{available(at) ? ascii(byte(at)) : " "}
									</span>{/each}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<Popover bind:open={inspectorOpen} anchor={inspectorAnchor} label="Data Inspector" placement="bottom-start" gap={5}>
			{#snippet children({ close })}
				<div class="inspector" class:instruction-inspector={inspectInstructions}>
					<header class="inspector-header">
						<h3>DATA INSPECTOR</h3>
						<Button variant="text" size="small" aria-label="Close data inspector" onclick={close}>×</Button>
					</header>
					{#if selected !== null}
						<div class="inspector-field">
							<span class="muted">Address</span>
							<div class="inspector-address">{hex(selected, 4)}</div>
						</div>
						{#if inspection}
							<div class="operation" aria-label="Memory interpretation">
								<span class="muted">
									{inspection.kind === "data"
										? `Data · ${inspection.directive}`
										: inspection.kind === "instruction"
											? "Instruction · build bytes match"
											: "Possible instruction"}
								</span>
								{#if inspection.decoded}
									<strong>{inspection.decoded.mnemonic}</strong>
									<span class="opcode-bytes">{inspection.decoded.bytes.map((value) => hex(value)).join(" ")}</span>
									<span class="muted">
										At ${hex(inspection.address, 4)} · {inspection.decoded.status === "incomplete"
											? `needs at least ${inspection.decoded.length}`
											: inspection.decoded.length} bytes
									</span>
									{#if inspection.address !== selected}<span class="muted">
											Selected byte +{(selected - inspection.address + 65536) & 0xffff}
										</span>{/if}
									{#if inspection.decoded.undocumented}<span class="muted">Undocumented / alias encoding</span>{/if}
									{#if inspection.decoded.status === "undefined"}<span class="muted">
											Undefined opcode · shown as raw bytes
										</span>{/if}
									{#if inspection.kind === "possible"}<span class="muted">Assuming instruction start here.</span>{/if}
								{/if}
								{#if inspection.source}
									<span class="muted source-text" title={inspection.source.text}>
										{inspection.source.file}:{inspection.source.line} · {inspection.source.text}
									</span>
									{#if ongotosource}
										<Button
											variant="outlined"
											size="small"
											disabled={!canGoToSource || inspection.source.file !== "main.asm"}
											title={!canGoToSource
												? "Source navigation is currently unavailable"
												: inspection.source.file !== "main.asm"
													? "Source file is not open in the editor"
													: "Open this source line in the editor"}
											onclick={() => {
												const source = inspection?.source
												if (!source) return
												close()
												ongotosource?.(source)
											}}
										>
											Go to source
										</Button>
									{/if}
								{/if}
							</div>
						{/if}
						<dl>
							{#each [["Hex", hex(currentByte)], ["UInt8", currentByte], ["Int8", currentByte > 127 ? currentByte - 256 : currentByte], ["UInt16 LE", word ?? "—"], ["ASCII", ascii(currentByte)]] as [label, value]}
								<div>
									<dt>{label}</dt>
									<dd>{value}</dd>
								</div>
							{/each}
						</dl>
						<div class="inspector-field">
							<span class="muted">Binary</span>
							<div class="binary">
								{#each bits as bit}<div>
										<span>{bit}</span><output class:on={Boolean(currentByte & (1 << bit))}>
											{(currentByte >> bit) & 1}
										</output>
									</div>{/each}
							</div>
						</div>
					{/if}
				</div>
			{/snippet}
		</Popover>
	</div>
	{#if !paginationOnly}<div class="map">
			<div class="map-header">
				<strong>MEMORY MAP</strong>
				<div class="legend">
					<span>Data</span>{#if showRegisters}<span>PC</span><span class="stack-pointer"> SP </span>{/if}
				</div>
			</div>
			<div class="map-blocks">
				{#each blocks as start, index}<button
						type="button"
						class:occupied={occupied[index]}
						class:visible={page >= start && page < start + 1024}
						class:pc-block={showRegisters && pc >= start && pc < start + 1024}
						class:sp-block={showRegisters && sp >= start && sp < start + 1024}
						disabled={start >= baseAddress + memory.length || start + 1024 <= baseAddress}
						aria-label={`Memory ${hex(start, 4)} to ${hex(start + 1023, 4)}`}
						aria-pressed={page >= start && page < start + 1024}
						onclick={() => navigateTo(start)}
					></button>{/each}
			</div>
			<div class="map-labels">
				{#each [0, 0x4000, 0x8000, 0xc000, 0xffff] as label}<span>
						{hex(label, 4)}
					</span>{/each}
			</div>
		</div>{/if}
</div>

<style>
	.view-options { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; padding: 6px 0; }
	.view-options span { color: var(--text-placeholder); font-size: 10px; }
	.memory-view {
		container-type: inline-size;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		color: var(--text);
		font-size: 12px;
	}
	.pagination {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 4px 0 10px;
		white-space: nowrap;
	}
	.toolbar {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
		background: var(--panel-background);
		border-radius: 6px;
		padding: 10px 4px 0;
	}
	.toolbar :global(.field) {
		width: 92px;
	}
	.paused {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-left: auto;
		color: var(--success);
		font-size: 11px;
	}
	.paused i {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: currentColor;
	}
	.pointers {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		padding: 10px 4px;
	}
	.pointers button {
		border: 1px solid var(--border);
		border-radius: 4px;
		padding: 4px 7px;
		background: var(--editor-background);
		color: var(--success);
		font: inherit;
		cursor: pointer;
	}
	.pointers button:hover {
		background: var(--element-hover);
	}
	.pointers button.following {
		border-color: currentColor;
		background: var(--success-background);
	}
	.pointers .stack-pointer,
	.stack-pointer {
		color: var(--syntax-function-color);
	}
	.workspace {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
		gap: 12px;
		min-width: 0;
		overflow-x: auto;
	}
	.table-scroll {
		min-width: 0;
		overflow: auto;
	}
	table {
		border-collapse: collapse;
		border-spacing: 0;
		white-space: nowrap;
		font-size: 13px;
		line-height: 2;
		width: max-content;
	}
	tr:nth-child(odd) {
		background: var(--panel-background);
	}
	th {
		padding: 0 8px 0 4px;
		text-align: left;
		font-weight: 400;
		color: var(--text-placeholder);
	}
	td {
		padding: 0;
		text-align: center;
	}
	td button {
		display: block;
		border: 1px solid transparent;
		border-radius: 3px;
		background: transparent;
		padding: 0;
		min-width: 30px;
		font: inherit;
		line-height: inherit;
		color: var(--text);
		cursor: pointer;
	}
	td button:disabled {
		cursor: default;
	}
	td button.zero {
		color: var(--text-disabled);
	}
	td button.pc {
		color: var(--success);
	}
	td button.selected {
		color: var(--success);
		border-color: var(--success);
		background: var(--success-background);
	}
	button:focus-visible {
		outline: none; border-color: var(--border-focused);
		
	}
	.ascii {
		padding: 0 8px 0 12px;
		text-align: left;
		color: var(--text-placeholder);
		letter-spacing: 0;
	}
	.highlight {
		background: var(--success-background);
		color: var(--success);
	}
	td button.instruction-byte:not(.selected) {
		background: var(--element-selected);
		border-color: var(--border-focused);
	}
	.inspector.instruction-inspector {
		width: 280px;
	}
	.operation {
		display: grid;
		gap: 4px;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--border);
	}
	.operation strong {
		font-size: 13px;
	}
	.opcode-bytes {
		color: var(--text-accent);
	}
	.source-text {
		max-width: 280px;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	td button.unread {
		color: var(--text-disabled);
	}
	.map-blocks button:disabled {
		opacity: 0.35;
		cursor: default;
	}
	.inspector {
		display: flex;
		flex-direction: column;
		flex-wrap: nowrap;
		align-items: stretch;
		gap: 10px;
		width: 180px;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		color: var(--text);
		min-width: 0;
		overflow-x: auto;
		white-space: nowrap;
		font-size: 11px;
	}
	.inspector-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.inspector > * {
		flex: 0 0 auto;
	}
	h3 {
		margin: 0;
		font-size: 10px;
	}
	.inspector-field {
		display: grid;
		gap: 3px;
	}
	.muted,
	dt {
		color: var(--text-placeholder);
		font-size: 10px;
	}
	.inspector-address {
		color: var(--success);
		font-size: 14px;
	}
	dl {
		display: grid;
		gap: 6px;
		margin: 0;
	}
	dl div {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 10px;
	}
	dd {
		margin: 0;
		font-variant-numeric: tabular-nums;
	}
	.binary {
		display: grid;
		grid-template-columns: repeat(8, 16px);
		gap: 2px;
	}
	.binary div {
		text-align: center;
	}
	.binary span {
		color: var(--text-placeholder);
		font-size: 9px;
	}
	.binary output {
		display: block;
		margin-top: 1px;
		padding: 1px 0;
		border-radius: 2px;
		background: var(--element-background);
		color: var(--text-disabled);
	}
	.binary output.on {
		color: var(--success);
		background: var(--success-background);
	}
	.map {
		margin-top: 16px;
		padding: 10px 8px;
		background: var(--panel-background);
		border-radius: 6px;
	}
	.map-header {
		display: flex;
		justify-content: space-between;
		font-size: 10px;
		margin-bottom: 8px;
	}
	.legend {
		display: flex;
		gap: 10px;
		color: var(--success);
	}
	.legend span:nth-child(2) {
		color: var(--text-accent);
	}
	.map-blocks {
		display: grid;
		grid-template-columns: repeat(64, minmax(0, 1fr));
		gap: 2px;
	}
	.map-blocks button {
		min-width: 0;
		height: 17px;
		border: 1px solid transparent;
		border-radius: 2px;
		padding: 0;
		background: var(--element-background);
		cursor: pointer;
	}
	.map-blocks .occupied {
		background: var(--success-background);
	}
	.map-blocks .pc-block {
		background: var(--text-accent);
	}
	.map-blocks .sp-block {
		background: var(--syntax-function-color);
	}
	.map-blocks .visible {
		border-color: var(--success);
		outline: 1px solid var(--success);
		outline-offset: 1px;
	}
	.map-labels {
		display: flex;
		justify-content: space-between;
		color: var(--text-placeholder);
		font-size: 10px;
		margin-top: 8px;
	}
	.error {
		margin: 0;
		font-size: 12px;
		color: var(--error);
	}
</style>
