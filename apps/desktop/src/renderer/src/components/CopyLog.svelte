<script lang="ts">
    import { onDestroy } from 'svelte'
    import { Copy, Check } from 'lucide-svelte'
    import { Button } from '@z80/ui'
    let { getText, label = 'Copy log', disabled = false }: { getText: () => string; label?: string; disabled?: boolean } = $props()
    let status = $state<'idle' | 'copied' | 'error'>('idle')
    let timer: ReturnType<typeof setTimeout> | undefined
    onDestroy(() => clearTimeout(timer))
    async function copy() {
        try {
            const text = getText()
            await navigator.clipboard.writeText(text)
            status = 'copied'
        } catch { status = 'error' }
        clearTimeout(timer)
        timer = setTimeout(() => { status = 'idle' }, 2000)
    }
</script>

<Button variant="text" size="small" {disabled} onclick={copy} aria-label={label} title={label}>
    {#if status === 'copied'}<Check size={13} />{:else}<Copy size={13} />{/if}
    <span aria-live="polite">{status === 'copied' ? 'Copied' : status === 'error' ? 'Copy failed' : 'Copy'}</span>
</Button>
