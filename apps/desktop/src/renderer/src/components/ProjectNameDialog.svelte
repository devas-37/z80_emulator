<script lang="ts">
    import { onMount, untrack } from 'svelte'
    import { Button, Input } from '@z80/ui'
    let { title, initial, onsubmit, onclose }: { title:string; initial:string; onsubmit:(name:string)=>Promise<void>; onclose:()=>void }=$props()
    let dialog:HTMLDialogElement
    let name=$state(untrack(()=>initial)), error=$state(''), busy=$state(false)
    onMount(()=>{dialog.showModal();dialog.querySelector<HTMLInputElement>("input")?.select()})
    async function submit(){busy=true;error='';try{await onsubmit(name);onclose()}catch(cause){error=cause instanceof Error?cause.message:String(cause)}finally{busy=false}}
</script>
<dialog bind:this={dialog} aria-label={title} oncancel={(event)=>{event.preventDefault();if(!busy)onclose()}}>
    <form onsubmit={(event)=>{event.preventDefault();void submit()}}>
        <h2>{title}</h2>
        <Input label="Name" bind:value={name} disabled={busy} required maxlength={255} />
        {#if error}<p role="alert">{error}</p>{/if}
        <footer><Button variant="text" size="small" disabled={busy} onclick={onclose}>Cancel</Button><Button type="submit" size="small" disabled={busy || !name.trim()}>{busy?'Working…':'Confirm'}</Button></footer>
    </form>
</dialog>
<style>
    dialog{width:min(360px,calc(100vw - 32px));padding:16px;border:1px solid var(--border);border-radius:6px;background:var(--editor-background);color:var(--text)}
    dialog::backdrop{ background: transparent;font-size:14px}form{display:grid;gap:12px}footer{display:flex;justify-content:flex-end;gap:8px}p{color:var(--error);font-size:12px}
</style>
