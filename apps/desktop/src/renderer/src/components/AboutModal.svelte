<script lang="ts">
	import { onMount } from "svelte"
	import { X } from "lucide-svelte"
	import { Button } from "@z80/ui"
	import icon from "../../../../../../logo.png?url"

	let { onclose }: { onclose: () => void } = $props()
	let dialog: HTMLDialogElement
	const uid = $props.id()
	onMount(() => dialog.showModal())
</script>

<dialog
	bind:this={dialog}
	{onclose}
	aria-labelledby={uid}
	onclick={(event) => {
		if (event.target !== dialog) return
		const rect = dialog.getBoundingClientRect()
		if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close()
	}}
>
	<header>
		<span>About</span>
		<Button variant="text" size="small" aria-label="Close About" onclick={() => dialog.close()}><X size={16} /></Button>
	</header>
	<div class="content">
		<img src={icon} alt="Z80 LAB app icon" width="80" height="80" />
		<h2 id={uid}>Z80 LAB</h2>
		<span class="badge">Open source · MIT License</span>
		<p>Z80 assembly yozish, dasturlarni bajarish va virtual hardware’ni o‘rganish uchun desktop workspace.</p>
		<p class="muted">Electron · Svelte · TypeScript · CodeMirror</p>
	</div>
	<footer>
		<span>
			© 2026 <a href="https://github.com/devas-37">devas-37</a> /
			<a href="https://t.me/bekmanbekov">@bekmanbekov</a>
		</span>
		<span>Third-party komponentlar o‘z litsenziyalariga ega.</span>
	</footer>
</dialog>

<style>
	dialog {
		box-sizing: border-box;
		width: min(400px, calc(100vw - 32px));
		max-height: calc(100dvh - 32px);
		overflow: auto;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--background);
		color: var(--text);
		font-size: 12px;
	}
	dialog::backdrop {
		background: transparent;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 8px 12px;
		border-bottom: 1px solid var(--border);
		font-weight: 600;
	}
	.content {
		padding: 24px;
		text-align: center;
	}
	img {
		object-fit: contain;
	}
	h2 {
		margin: 12px 0 8px;
		font-size: 24px;
	}
	.badge {
		display: inline-block;
		padding: 3px 8px;
		border: 1px solid var(--border);
		border-radius: 12px;
		color: var(--text-placeholder);
		font-size: 11px;
	}
	p {
		margin: 16px 0 0;
		line-height: 1.6;
	}
	.muted {
		color: var(--text-placeholder);
		font-size: 11px;
	}
	footer {
		display: flex;
		flex-direction: column;
		gap: 5px;
		border-top: 1px solid var(--border);
		padding: 12px;
		color: var(--text-placeholder);
		text-align: center;
		font-size: 11px;
	}
</style>
