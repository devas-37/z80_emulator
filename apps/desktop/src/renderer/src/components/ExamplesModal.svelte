<script lang="ts">
	import { onMount } from "svelte";
	import { BookOpen, X, ClipboardPaste, Code, Search } from "lucide-svelte";
	import { Button, Input, Select } from "@z80/ui";
	import {
		CodeMirror,
		basicSetup,
		githubTheme,
		z80Assembly,
		readOnly,
	} from "@z80/editor";
	import type { AsmExample } from "../../../shared/examples";
  let { onclose, onpaste }: { onclose: () => void; onpaste: (example: AsmExample) => void } = $props();
	let dialog: HTMLDialogElement;
	let examples = $state<AsmExample[]>([]);
	let loading = $state(true);
	let error = $state("");
	let query = $state("");
	let category = $state("all");
	let selectedId = $state("");
	const extensions = [basicSetup, z80Assembly, githubTheme, readOnly];
	const categories = $derived([
		{ value: "all", label: "All examples" },
		...Array.from(new Set(examples.map((example) => example.category)))
			.sort()
			.map((name) => ({ value: name, label: name })),
	]);
	const filtered = $derived(
		examples.filter(
			(example) =>
				(category === "all" || example.category === category) &&
				`${example.title} ${example.description} ${example.filename}`
					.toLowerCase()
					.includes(query.toLowerCase()),
		),
	);
	const selected = $derived(
		filtered.find((example) => example.id === selectedId) ?? filtered[0],
	);
	async function load(): Promise<void> {
		loading = true;
		error = "";
		try {
			examples = await window.examples.list();
		} catch {
			error = "Could not read ASM examples. Please try again.";
		} finally {
			loading = false;
		}
	}
  function paste(): void {
    if (!selected) return;
    onpaste(selected);
  }
  function choose(id: string): void { selectedId = id; }
	onMount(() => {
		dialog.showModal();
		void load();
	});
</script>

<dialog
	bind:this={dialog}
	{onclose}
	aria-labelledby="examples-title"
	onclick={(event) => {
		if (event.target !== dialog) return;
		const rect = dialog.getBoundingClientRect();
		if (
			event.clientX < rect.left ||
			event.clientX > rect.right ||
			event.clientY < rect.top ||
			event.clientY > rect.bottom
		)
			dialog.close();
	}}
>
	<header>
		<h2 id="examples-title"><BookOpen size={18} />ASM Examples</h2>
		<Button
			variant="text"
			size="small"
			aria-label="Close examples"
			onclick={() => dialog.close()}
		>
			<X size={16} />
		</Button>
	</header>
	<div class="content">
		<aside aria-label="Examples library">
			<div class="search">
				<Search size={14} /><Input
					aria-label="Search examples"
					placeholder="Search examples…"
					bind:value={query}
					fullWidth
					autofocus
				/>
			</div>
			<Select
				placeholder="Example category"
				options={categories}
				bind:value={category}
				fullWidth
			/>
			<nav aria-label="ASM examples">
				{#if loading}<p class="muted" role="status">
						Loading examples…
					</p>
				{:else if error}<p class="error" role="alert">{error}</p>
					<Button variant="outlined" size="small" onclick={load}>
						Retry
					</Button>
				{:else if filtered.length === 0}<p class="muted">
						No examples found.
					</p>
				{:else}
					{#each Array.from(new Set(filtered.map((example) => example.category))) as group}
						<h3>{group}</h3>
						{#each filtered.filter((example) => example.category === group) as example}
							<button
								type="button"
								class:active={selected?.id === example.id}
								aria-current={selected?.id === example.id
									? "true"
									: undefined}
								onclick={() => choose(example.id)}
							>
								<Code size={14} /><span>{example.title}</span>
							</button>
						{/each}
					{/each}
				{/if}
			</nav>
		</aside>
		<section class="detail" aria-label="Example preview">
			{#if selected}
				<span class="muted">{selected.category}</span>

				<p class="description">{selected.description}</p>
				<div class="preview">
					<div class="filename">
						<span>{selected.id}</span>
					</div>
					<div class="source">
						<CodeMirror doc={selected.source} {extensions} />
					</div>
				</div>

			{:else if !loading && !error}<p class="muted">
					Choose an example from the library.
				</p>{/if}
		</section>
	</div>
	<footer>
		<span class="muted" role="status">
			{filtered.length}{filtered.length !== examples.length
				? ` / ${examples.length}`
				: ""} examples
		</span>
		<div>
			<Button variant="text" size="small" onclick={() => dialog.close()}>
				Cancel
			</Button><Button size="small" disabled={!selected} onclick={paste}>
        <ClipboardPaste size={14} />Paste to editor
      </Button>
		</div>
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
		color: var(--text);
		background: var(--background);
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
		padding: 12px 16px;
		flex-shrink: 0;
	}
	header {
		border-bottom: 1px solid var(--border);
	}
	h2 {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 16px;
		font-weight: 550;
		margin: 0;
	}
	.content {
		display: grid;
		grid-template-columns: 260px minmax(0, 1fr);
		flex: 1;
		min-height: 0;
	}
	aside {
		padding: 12px;
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-height: 0;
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
		overflow-y: auto;
		min-height: 0;
		flex: 1;
	}
	nav h3 {
		margin: 16px 8px 6px;
		text-transform: uppercase;
		font-size: 10px;
		font-weight: 500;
		color: var(--text-placeholder);
	}
	nav button {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 10px;
		text-align: left;
		color: var(--text-placeholder);
		background: transparent;
		border: 1px solid transparent;
		border-radius: 6px;
		font: inherit;
		cursor: pointer;
	}
	nav button:hover {
		background: var(--element-hover);
	}
	nav button.active {
		color: var(--text-accent);
		background: var(--editor-document-highlight-read-background);
	}
	nav button :global(svg) {
		flex-shrink: 0;
	}
	nav button:focus-visible {
		outline: none; border-color: var(--border-focused);
		
	}
	.detail {
		padding: 16px;
		overflow: auto;
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.description {
		color: var(--text-placeholder);
		margin: 0 0 16px;
	}
	.preview {
		border: 1px solid var(--border);
		border-radius: 7px;
		overflow: hidden;
		flex: 1;
		min-height: 200px;
		display: flex;
		flex-direction: column;
	}
	.filename {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 6px 10px;
		border-bottom: 1px solid var(--border);
		color: var(--text-placeholder);
		background: var(--panel-background);
	}
	.filename span {
		overflow-wrap: anywhere;
	}
	.source {
		flex: 1;
		min-height: 0;
		overflow: hidden;
	}
	.source :global(.cm-editor) {
		height: 100%;
	}
	.source :global(.cm-scroller) {
		overflow: auto;
	}
	.muted {
		color: var(--text-placeholder);
	}
	.error {
		color: var(--error);
	}
	footer {
		border-top: 1px solid var(--border);
	}
	footer > div {
		display: flex;
		gap: 10px;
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
	}
</style>
