<script lang="ts">
  import { onMount } from 'svelte';
  import { Button } from '@z80/ui';
  let { ondiscard, oncancel }: { ondiscard: () => void; oncancel: () => void } = $props();
  let dialog: HTMLDialogElement;
  onMount(() => dialog.showModal());
</script>

<dialog bind:this={dialog} aria-labelledby="discard-title" aria-describedby="discard-description" oncancel={(event) => { event.preventDefault(); oncancel(); }}>
  <h2 id="discard-title">Unsaved changes</h2>
  <p id="discard-description">The editor has unsaved changes. Discard them and replace the code with this example?</p>
  <div class="actions">
    <Button variant="outlined" size="small" onclick={oncancel} autofocus>Cancel</Button>
    <Button size="small" onclick={ondiscard}>Discard and paste</Button>
  </div>
</dialog>

<style>
  dialog { box-sizing: border-box; width: min(420px, calc(100vw - 32px)); padding: 20px; border: 1px solid var(--border); border-radius: 8px; color: var(--text); background: var(--background); font-size: 12px; }
  dialog::backdrop { background: #0009; }
  h2 { margin: 0 0 10px; font-size: 16px; }
  p { color: var(--text-placeholder); margin: 0 0 20px; }
  .actions { display: flex; justify-content: flex-end; gap: 8px; }
</style>
