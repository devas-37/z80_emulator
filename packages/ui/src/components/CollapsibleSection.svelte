<script lang="ts">
	import { ChevronDown } from "lucide-svelte"
	import type { Snippet } from "svelte"
	interface Props {
		title: string
		collapsed?: boolean
		summary?: Snippet
		actions?: Snippet
		children?: Snippet
		class?: string
		style?: string
	}
	const uid = $props.id()
	let { title, collapsed = $bindable(false), summary, actions, children, class: className = "", style }: Props = $props()
</script>

<section class="section {className}" aria-labelledby={`${uid}-title`} {style}>
	<header>
		<h2 id={`${uid}-title`}>
			<button
				type="button"
				aria-expanded={!collapsed}
				aria-controls={`${uid}-content`}
				onclick={() => {
					collapsed = !collapsed
				}}
			>
				<span class="chevron" class:collapsed><ChevronDown size={14} /></span>
				<span>{title}</span>
				{#if summary}<span class="summary">{@render summary()}</span>{/if}
			</button>
		</h2>
		{#if actions}<div class="actions">{@render actions()}</div>{/if}
	</header>
	<div id={`${uid}-content`} hidden={collapsed}>{@render children?.()}</div>
</section>

<style>
	.section {
		min-width: 0;
		border-top: 1px solid var(--border, #d1d9e0);
		border-bottom: 1px solid var(--border, #d1d9e0);
		background: var(--surface-background, #f6f8fa);
		color: var(--text, #1f2328);
		overflow: hidden;
	}
	header {
		display: flex;
		align-items: center;
		min-width: 0;
	}
	h2 {
		margin: 0;
		flex: 1;
		min-width: 0;
		font-size: 12px;
		font-weight: 550;
	}
	button {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-width: 0;
		padding: 8px 10px;
		border: 1px solid transparent;
		font: inherit;
		text-align: left;
		color: inherit;
		background: transparent;
		cursor: pointer;
	}

	button:focus-visible {
		outline: none; border-color: var(--border-focused);
		
	}
	.chevron {
		display: inline-flex;
		flex-shrink: 0;
	}
	.chevron.collapsed {
		transform: rotate(-90deg);
	}
	.summary {
		margin-left: auto;
		padding-left: 8px;
		font-size: 11px;
		font-weight: 400;
		color: var(--text-placeholder, #59636e);
		white-space: nowrap;
	}
	.actions {
		display: flex;
		align-items: center;
		padding-right: 10px;
	}
</style>
