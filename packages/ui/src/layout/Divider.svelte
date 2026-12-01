<script lang="ts">
	import type { LayoutProps } from "./types"
	import { styles } from "./types"
	interface Props extends LayoutProps {
		orientation?: "horizontal" | "vertical"
		variant?: "fullWidth" | "inset" | "middle"
		flexItem?: boolean
	}
	let { children, orientation = "horizontal", variant = "fullWidth", flexItem = false, sx, style, class: className = "", ...rest }: Props = $props()
</script>

<div
	{...rest}
	role="separator"
	aria-orientation={orientation}
	class="divider {orientation} {variant} {className}"
	class:flex-item={flexItem}
	style={styles(sx, style)}
>
	{#if children}<span>{@render children()}</span>{/if}
</div>

<style>
	.divider {
		--divider-color: rgba(127, 127, 127, 0.3);
		display: flex;
		align-items: center;
		flex-shrink: 0;
		color: inherit;
	}
	.divider::before,
	.divider::after {
		content: "";
		flex: 1;
		background: var(--divider-color);
	}
	.horizontal::before,
	.horizontal::after {
		height: 1px;
	}
	.vertical {
		flex-direction: column;
		align-self: stretch;
	}
	.vertical::before,
	.vertical::after {
		width: 1px;
		min-height: 0;
	}
	.vertical:not(:has(span)) {
		width: 1px;
		background: var(--divider-color);
	}
	.flex-item {
		align-self: stretch;
	}
	.horizontal.inset {
		margin-inline-start: 72px;
	}
	.horizontal.middle {
		margin-inline: 16px;
	}
	.vertical.inset {
		margin-block-start: 16px;
	}
	.vertical.middle {
		margin-block: 8px;
	}
</style>
