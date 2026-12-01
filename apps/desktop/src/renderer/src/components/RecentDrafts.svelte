<script lang="ts">
    import { onMount } from "svelte"
    import { Button } from "@z80/ui"
    import type { DraftWorkspace } from "../../../shared/drafts"
    let { drafts, busy, onselect, onremove, onclose }: {
        drafts: DraftWorkspace; busy: boolean
        onselect: (id:string) => Promise<void>; onremove: (id:string) => Promise<void>; onclose: () => void
    } = $props()
    let dialog: HTMLDialogElement
    const sorted = $derived([...drafts.documents].sort((a,b) => b.updatedAt - a.updatedAt))
    onMount(() => dialog.showModal())
</script>
<dialog bind:this={dialog} aria-label="Recent Drafts" oncancel={(event) => { event.preventDefault(); if (!busy) onclose() }}>
    <header><h2>Recent Drafts</h2><Button variant="text" size="small" disabled={busy} onclick={onclose}>Close</Button></header>
    <div class="drafts">
        {#each sorted as draft (draft.id)}
            <div class="draft">
                <button class="open" disabled={busy} onclick={() => { void onselect(draft.id) }} title={draft.path ?? draft.id}>
                    <span>{draft.source !== draft.savedSource ? "• " : ""}{draft.title}{draft.id === drafts.activeId ? " (active)" : ""}</span>
                    <small>{draft.path ?? (draft.source.split("\n").find(line => line.trim()) || "Empty draft")}{draft.conflict ? " · Save As required" : ""}</small>
                </button>
                <Button variant="text" size="small" disabled={busy} aria-label={'Delete draft ' + draft.title} onclick={() => { void onremove(draft.id) }}>Delete</Button>
            </div>
        {/each}
    </div>
</dialog>
<style>
    dialog { width:min(560px,calc(100vw - 32px)); padding:14px; border:1px solid var(--border); border-radius:6px; background:var(--editor-background); color:var(--text); }
    dialog::backdrop { background:transparent; }
    header { display:flex; align-items:center; justify-content:space-between; margin-bottom:8px; }
    h2 { margin:0; font-size:14px; }
    .drafts { max-height:60vh; overflow:auto; }
    .draft { display:flex; gap:8px; align-items:center; border-top:1px solid var(--border); }
    .open { flex:1; min-width:0; display:flex; flex-direction:column; gap:3px; padding:8px 4px; text-align:left; border:0; background:transparent; color:var(--text); cursor:pointer; }
    .open:hover { background:var(--element-background); }
    small { max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--text-placeholder); }
</style>
