<script lang="ts">
	import { onMount } from "svelte"
	import { Search, Table, X } from "lucide-svelte"
	import { Button, Input } from "@z80/ui"
	import { hex } from "../utils/format"

	let { onclose }: { onclose: () => void } = $props()
	let dialog: HTMLDialogElement
	let grid: HTMLTableElement
	let query = $state("")
	let selectedCode = $state(0)
	const search = $derived(query.trim())
	const normalized = $derived(search.toLowerCase())
	const numericCode = $derived.by(() => {
		const hexadecimal = /^(?:\$|0x)([0-9a-f]+)$/.exec(normalized)
		if (hexadecimal) return Number.parseInt(hexadecimal[1], 16)
		const binary = /^(?:%|0b)([01]+)$/.exec(normalized)
		if (binary) return Number.parseInt(binary[1], 2)
		return /^[0-9]+$/.test(normalized) ? Number(normalized) : null
	})
	const names = [
		["NUL", "Null"],
		["SOH", "Start of Header"],
		["STX", "Start of Text"],
		["ETX", "End of Text"],
		["EOT", "End of Transmission"],
		["ENQ", "Enquiry"],
		["ACK", "Acknowledge"],
		["BEL", "Bell"],
		["BS", "Backspace"],
		["HT", "Horizontal Tab"],
		["LF", "Line Feed"],
		["VT", "Vertical Tab"],
		["FF", "Form Feed"],
		["CR", "Carriage Return"],
		["SO", "Shift Out"],
		["SI", "Shift In"],
		["DLE", "Data Link Escape"],
		["DC1", "Device Control 1"],
		["DC2", "Device Control 2"],
		["DC3", "Device Control 3"],
		["DC4", "Device Control 4"],
		["NAK", "Negative Acknowledge"],
		["SYN", "Synchronous Idle"],
		["ETB", "End of Transmission Block"],
		["CAN", "Cancel"],
		["EM", "End of Medium"],
		["SUB", "Substitute"],
		["ESC", "Escape"],
		["FS", "File Separator"],
		["GS", "Group Separator"],
		["RS", "Record Separator"],
		["US", "Unit Separator"],
		["SP", "Space"],
	]
	const entries = Array.from({ length: 128 }, (_, code) => {
		const [symbol, name] = (code === 127 ? ["DEL", "Delete"] : names[code]) ?? [String.fromCharCode(code), ""]
		return { code, hex: `$${hex(code).toUpperCase()}`, binary: code.toString(2).padStart(8, "0"), symbol, name }
	})
	const columnCount = 16
	const columns = Array.from({ length: columnCount }, (_, column) => hex(column, 1).toUpperCase())
	const rows = Array.from({ length: entries.length / columnCount }, (_, row) =>
		entries.slice(row * columnCount, (row + 1) * columnCount),
	)
	const filtered = $derived(
		search === "" ? entries : entries.filter((entry) => (
			search === entry.symbol ||
			entry.code === numericCode ||
			normalized === entry.binary ||
			(entry.name !== "" && (normalized === entry.symbol.toLowerCase() || (normalized.length > 1 && entry.name.toLowerCase().includes(normalized))))
		)),
	)
	const matches = $derived(new Set(filtered.map((entry) => entry.code)))
	const selected = $derived(entries[selectedCode])
	const arrows: Partial<Record<string, number>> = {
		ArrowLeft: -1,
		ArrowRight: 1,
		ArrowUp: -columnCount,
		ArrowDown: columnCount,
	}

	function updateSearch(event: Event & { currentTarget: HTMLInputElement }): void {
		query = event.currentTarget.value
		const firstMatch = filtered[0]
		if (!search || !firstMatch) return
		selectedCode = firstMatch.code
		grid.querySelector<HTMLButtonElement>(`[data-code="${selectedCode}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" })
	}

	function moveSelection(event: KeyboardEvent, code: number): void {
		const offset = arrows[event.key]
		if (offset === undefined) return
		event.preventDefault()
		selectedCode = Math.max(0, Math.min(code + offset, entries.length - 1))
		grid.querySelector<HTMLButtonElement>(`[data-code="${selectedCode}"]`)?.focus()
	}

	onMount(() => dialog.showModal())
</script>

<dialog
	bind:this={dialog}
	{onclose}
	aria-labelledby="ascii-table-title"
	onclick={(event) => {
		if (event.target !== dialog) return
		const rect = dialog.getBoundingClientRect()
		if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close()
	}}
>
	<header>
		<h2 id="ascii-table-title"><Table size={18} />ASCII Table</h2>
		<Button variant="text" size="small" aria-label="Close ASCII table" onclick={() => dialog.close()}><X size={16} /></Button>
	</header>
	<div class="search">
		<Search size={14} />
		<Input
			aria-label="Search ASCII table"
			placeholder="Search by character, code, or name (A, 65, $41, LF)"
			value={query}
			oninput={updateSearch}
			fullWidth
			autofocus
		/>
		<span class="match-count" role="status">
			{#if !search}{entries.length} codes
			{:else if !filtered.length}No matches
			{:else}{filtered.length} {filtered.length === 1 ? "match" : "matches"}{/if}
		</span>
	</div>
	<div class="table-scroll">
		<table bind:this={grid} aria-labelledby="ascii-table-title">
			<thead>
				<tr>
					<th scope="col">Hex</th>
					{#each columns as column}<th scope="col">{column}</th>{/each}
				</tr>
			</thead>
			<tbody>
				{#each rows as row, index}
					<tr>
						<th scope="row">{hex(index, 1)}_</th>
						{#each row as entry (entry.code)}
							<td>
								<button
									type="button"
									data-code={entry.code}
									class:match={search !== "" && matches.has(entry.code)}
									class:muted={search !== "" && !matches.has(entry.code)}
									aria-pressed={selectedCode === entry.code}
									aria-label={`${entry.hex} ${entry.name || entry.symbol}`}
									tabindex={selectedCode === entry.code ? 0 : -1}
									onclick={() => { selectedCode = entry.code }}
									onkeydown={(event) => moveSelection(event, entry.code)}
								>
									<span class="symbol" class:named={entry.name !== ""}>{entry.symbol}</span>
									<span class="cell-code">{entry.hex}</span>
								</button>
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	<footer>
		<div class="details">
			<strong><code>{selected.symbol}</code>{#if selected.name} · {selected.name}{/if}</strong>
			<span>Dec <code>{selected.code}</code></span>
			<span>Hex <code>{selected.hex}</code></span>
			<span>Binary <code>{selected.binary}</code></span>
		</div>
		<Button variant="outlined" size="small" onclick={() => dialog.close()}>Close</Button>
	</footer>
</dialog>

<style>
	dialog {
		width: min(900px, calc(100vw - 48px));
		max-height: calc(100dvh - 48px);
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--background);
		color: var(--text);
		overflow: hidden;
		font-size: 12px;
	}
	dialog[open] {
		display: flex;
		flex-direction: column;
	}
	dialog::backdrop { background: transparent; }
	header,
	footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 12px 16px;
		flex-shrink: 0;
	}
	header { border-bottom: 1px solid var(--border); }
	footer { border-top: 1px solid var(--border); color: var(--text-placeholder); }
	h2 {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 0;
		font-size: 16px;
		font-weight: 550;
	}
	.search { display: flex; align-items: center; gap: 12px; position: relative; padding: 10px 16px; }
	.search :global(svg) {
		position: absolute;
		left: 24px;
		top: 50%;
		transform: translateY(-50%);
		color: var(--text-placeholder);
		pointer-events: none;
	}
	.search :global(input) { padding-left: 28px; }
	.match-count { min-width: 9ch; text-align: right; white-space: nowrap; color: var(--text-placeholder); }
	.table-scroll { min-height: 0; overflow: auto; scroll-padding: 24px 0 0 40px; }
	table { width: 100%; min-width: 660px; table-layout: fixed; border-collapse: separate; border-spacing: 0; }
	th {
		padding: 4px;
		background: var(--editor-subheader-background);
		color: var(--text-placeholder);
		font: 11px ui-monospace, monospace;
	}
	thead th { position: sticky; top: 0; z-index: 1; }
	tbody th { position: sticky; left: 0; }
	thead th:first-child { left: 0; z-index: 2; }
	td { padding: 0; border-left: 1px solid var(--border-variant); }
	th, td { border-bottom: 1px solid var(--border-variant); }
	tbody tr:last-child > * { border-bottom: 0; }
	td button {
		display: grid;
		justify-items: center;
		align-content: center;
		gap: 3px;
		width: 100%;
		min-height: 42px;
		padding: 2px;
		border: 1px solid transparent;
		background: transparent;
		color: var(--text);
		font-family: ui-monospace, monospace;
		cursor: pointer;
	}
	.symbol { font-size: 14px; }
	.symbol.named, .cell-code { font-size: 10px; }
	.cell-code, .muted { color: var(--text-placeholder); }
	td button:hover { background: var(--element-hover); }
	td button.match { background: var(--search-match-background); }
	td button[aria-pressed="true"], td button:focus-visible { outline: none; border-color: var(--border-focused);  }
	.details { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; }
	.details strong, .details code { color: var(--text); }
</style>
