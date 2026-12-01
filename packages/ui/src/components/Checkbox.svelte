<script lang="ts">
	import type { HTMLInputAttributes } from "svelte/elements"
	interface Props extends Omit<HTMLInputAttributes, "type" | "size"> {
		label?: string
		indeterminate?: boolean
	}
	const uid = $props.id()
	let { checked = $bindable(false), indeterminate = $bindable(false), label, id = uid, class: className = "", ...rest }: Props = $props()
</script>

<label class="checkbox {className}" for={id}>
	<input {...rest} {id} type="checkbox" bind:checked bind:indeterminate />
	{#if label}<span>{label}</span>{/if}
</label>

<style>
	.checkbox {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font: inherit;
		font-size: 12px;
		color: var(--text, #1f2328);
		cursor: pointer;
	}
	input {
		width: 16px;
		height: 16px;
		margin: 0;
        appearance: none;
        box-sizing: border-box;
        display: grid;
        place-content: center;
        border: 1px solid var(--border);
        border-radius: 3px;
        background: var(--editor-background);
        color: var(--text);
		cursor: inherit;
	}
    input::before {
        content: "";
        width: 8px;
        height: 4px;
        border-left: 2px solid currentColor;
        border-bottom: 2px solid currentColor;
        transform: rotate(-45deg) translateY(-1px);
        visibility: hidden;
    }
    input:checked::before, input:indeterminate::before { visibility: visible; }
    input:checked { background: var(--element-selected); }
    input:indeterminate::before { height: 0; border-left: 0; transform: none; }
	input:focus-visible {
		outline: none; border-color: var(--border-focused);
		
	}
	.checkbox:has(input:disabled) {
		opacity: 0.5;
		cursor: not-allowed;
	}
</style>
