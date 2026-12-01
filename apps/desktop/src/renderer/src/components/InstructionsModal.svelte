<script lang="ts">
	import { onMount } from "svelte"
	import { BookMarked, X, Search } from "lucide-svelte"
	import { Button, Input, Select } from "@z80/ui"
	import { instructions, instructionGroups } from "../../../../../../instructions"
	import { highlightAsm } from "../lib/highlightAsm"
	let { onclose }: { onclose: () => void } = $props()
	let dialog: HTMLDialogElement
	let query = $state("")
	let group = $state("all")
	let selectedName = $state("LD")
	const groups = [{ value: "all", label: "All groups" }, ...instructionGroups.map((name) => ({ value: name, label: name }))]
	const filtered = $derived(
		instructions.filter(
			(item) =>
				(group === "all" || item.group === group) &&
				`${item.name} ${item.title} ${item.description} ${item.syntax.join(" ")}`.toLowerCase().includes(query.toLowerCase()),
		),
	)
	const selected = $derived(filtered.find((item) => item.name === selectedName) ?? filtered[0])
	const exampleHtml = $derived(selected ? highlightAsm(selected.example) : "")
	onMount(() => dialog.showModal())
</script>

<dialog
	bind:this={dialog}
	{onclose}
	aria-labelledby="instructions-title"
	onclick={(event) => {
		if (event.target !== dialog) return
		const r = dialog.getBoundingClientRect()
		if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close()
	}}
>
	<header>
		<h2 id="instructions-title"><BookMarked size={18} />Z80 Instructions</h2>
		<Button variant="text" size="small" aria-label="Close instructions" onclick={() => dialog.close()}><X size={16} /></Button>
	</header>
	<div class="content">
		<aside>
			<div class="search">
				<Search size={14} /><Input aria-label="Search instructions" placeholder="Search instructions…" bind:value={query} fullWidth autofocus />
			</div>
			<Select placeholder="Instruction group" options={groups} bind:value={group} fullWidth />
			<nav aria-label="Instructions">
				{#each instructionGroups as category}
					{@const entries = filtered.filter((item) => item.group === category)}
					{#if entries.length}<h3>{category}</h3>{/if}
					{#each entries as item}
						<button
							type="button"
							class:active={selected?.name === item.name}
							aria-current={selected?.name === item.name ? "true" : undefined}
							onclick={() => {
								selectedName = item.name
							}}
						>
							<code>{item.name}</code><span>{item.title}</span>
						</button>
					{/each}
				{/each}
				{#if !filtered.length}<p class="muted">No instructions found.</p>{/if}
			</nav>
		</aside>
		<section class="detail" aria-label="Instruction reference">
			{#if selected}
				<span class="muted">{selected.group}</span>
				<h1><code>{selected.name}</code> <span>{selected.title}</span></h1>
				<p>{selected.description}</p>
				<h3>Syntax</h3>
				<div class="syntax">
					{#each selected.syntax as syntax}<code>{syntax}</code>{/each}
				</div>
				<h3>Flags</h3>
				<p>{selected.flags}</p>
				<h3>Example</h3>
				<pre role="region" aria-label={`${selected.name} assembly example`}><code>{@html exampleHtml}</code></pre>
				<h3>Result</h3>
				<p>{selected.result}</p>
				{#if selected.note}<div class="note">
						<h3>Note</h3>
						<p>{selected.note}</p>
					</div>{/if}
			{:else}<p class="muted">Try a different search or group.</p>{/if}
		</section>
	</div>
	<footer>
		<span class="muted">{filtered.length} / {instructions.length} instructions</span><Button
			variant="outlined"
			size="small"
			onclick={() => dialog.close()}
		>
			Close
		</Button>
	</footer>
</dialog>

<style>
	dialog {
		width: min(1000px, calc(100vw - 48px));
		height: min(720px, calc(100dvh - 48px));
		max-width: none;
		max-height: none;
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
	dialog::backdrop { background: transparent;
	}
	header,
	footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 12px 16px;
		flex-shrink: 0;
	}
	header {
		border-bottom: 1px solid var(--border);
	}
	footer {
		border-top: 1px solid var(--border);
	}
	h2 {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 0;
		font-size: 16px;
		font-weight: 550;
	}
	.content {
		display: grid;
		grid-template-columns: 280px minmax(0, 1fr);
		min-height: 0;
		flex: 1;
	}
	aside {
		display: flex;
		flex-direction: column;
		min-height: 0;
		gap: 10px;
		padding: 12px;
		border-right: 1px solid var(--border);
	}
	.search {
		display: flex;
		align-items: center;
		position: relative;
	}
	.search :global(svg) {
		position: absolute;
		left: 8px;
		color: var(--text-placeholder);
		pointer-events: none;
	}
	.search :global(input) {
		padding-left: 28px;
	}
	nav {
		flex: 1;
		min-height: 0;
		overflow: auto;
	}
	nav h3 {
		margin: 16px 8px 6px;
		font-size: 10px;
		color: var(--text-placeholder);
		font-weight: 500;
	}
	nav button {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		border: 1px solid transparent;
		border-radius: 5px;
		background: transparent;
		color: var(--text-placeholder);
		padding: 8px;
		text-align: left;
		font: inherit;
		cursor: pointer;
	}
	nav code {
		min-width: 40px;
		color: var(--text);
	}
	nav button:hover {
		background: var(--element-hover);
	}
	nav button.active {
		color: var(--text-accent);
		background: var(--editor-document-highlight-read-background);
	}
	nav button:focus-visible {
		outline: none; border-color: var(--border-focused);
		
	}
	.detail {
		padding: 18px;
		overflow: auto;
		min-width: 0;
	}
	h1 {
		display: flex;
		gap: 12px;
		align-items: baseline;
		margin: 6px 0 14px;
		font-size: 20px;
	}
	h1 code {
		color: var(--text-accent);
	}
	h1 span {
		font-size: 15px;
		font-weight: 500;
	}
	.detail h3 {
		font-size: 11px;
		margin: 18px 0 8px;
		font-weight: 600;
	}
	p {
		margin: 0 0 10px;
		line-height: 1.6;
	}
	.muted {
		color: var(--text-placeholder);
	}
	.syntax {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 10px;
		border: 1px solid var(--border);
		border-radius: 6px;
		overflow: auto;
		background: var(--panel-background);
	}
	code,
	pre {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	}
	pre {
		margin: 0;
		padding: 14px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--editor-background);
		color: var(--editor-foreground);
		font-size: 14px;
		line-height: 1.6;
		overflow: auto;
		tab-size: 4;
	}
	.note {
		border-left: 2px solid var(--border-focused);
		padding-left: 12px;
	}
	pre :global(.token.comment) {
		color: var(--syntax-comment-color);
	}
	pre :global(.token.keyword) {
		color: var(--syntax-keyword-color);
	}
	pre :global(.token.directive) {
		color: var(--syntax-preproc-color);
	}
	pre :global(.token.register) {
		color: var(--syntax-variable-special-color);
	}
	pre :global(.token.label) {
		color: var(--syntax-label-color);
	}
	pre :global(.token.number) {
		color: var(--syntax-number-color);
	}
	pre :global(.token.string) {
		color: var(--syntax-string-color);
	}
	pre :global(.token.operator) {
		color: var(--syntax-operator-color);
	}
	pre :global(.token.punctuation) {
		color: var(--syntax-punctuation-delimiter-color);
	}
	@media (max-width: 650px) {
		.content {
			grid-template-columns: 180px minmax(0, 1fr);
		}
		aside {
			padding: 8px;
		}
		.detail {
			padding: 10px;
		}
		h1 {
			flex-wrap: wrap;
		}
	}
</style>
