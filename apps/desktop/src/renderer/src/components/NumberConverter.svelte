<script lang="ts">
    import { CollapsibleSection } from "@z80/ui"
    import { persisted } from "../state/persisted.svelte"
    import { isBoolean } from "../state/ui-state"
    const collapsed = persisted("converter.collapsed", true, isBoolean)
    const uid = $props.id()
    let value = $state(0)
    let hex = $state("0000")
    let decimal = $state("0")
    let hexInvalid = $state(false)
    let decimalInvalid = $state(false)

    function update(next: number) {
        value = next
        hex = next.toString(16).toUpperCase().padStart(4, "0")
        decimal = String(next)
        hexInvalid = decimalInvalid = false
    }
    function edit(text: string, base: 10 | 16) {
        if (base === 16) hex = text
        else decimal = text
        const trimmed = text.trim()
        const valid = (base === 16 ? /^(?:0x)?[0-9a-f]{1,4}$/i : /^\d+$/).test(trimmed)
        const next = valid ? parseInt(trimmed, base) : NaN
        if (!Number.isFinite(next) || next > 65535) {
            if (base === 16) hexInvalid = true
            else decimalInvalid = true
            return
        }
        value = next
        if (base === 16) { hexInvalid = false; decimal = String(next); decimalInvalid = false }
        else { decimalInvalid = false; hex = next.toString(16).toUpperCase().padStart(4, "0"); hexInvalid = false }
    }
</script>

<CollapsibleSection title="Converter" bind:collapsed={collapsed.value}>
    <div class="converter">
        <div class="row binary-row">
            <span class="label" id={`${uid}-bin`}>BIN</span>
            <div class="binary" role="group" aria-labelledby={`${uid}-bin`}>
                {#each [0, 1, 2, 3] as group}
                    <div class="nibble">
                        {#each [0, 1, 2, 3] as offset}
                            {@const bit = 15 - group * 4 - offset}
                            {@const on = Boolean(value & (1 << bit))}
                            <button type="button" class:active={on} aria-label={`Bit ${bit}: ${Number(on)}`} aria-pressed={on} title={`Bit ${bit} · ${1 << bit}`} onclick={() => update(value ^ (1 << bit))}>{Number(on)}</button>
                        {/each}
                    </div>
                {/each}
            </div>
        </div>
        <div class="row">
            <label class="label" for={`${uid}-hex`}>HEX</label>
            <input id={`${uid}-hex`} value={hex} aria-invalid={hexInvalid} aria-describedby={hexInvalid ? `${uid}-range` : undefined} spellcheck={false} autocomplete="off" oninput={(event) => edit(event.currentTarget.value, 16)} onblur={() => { if (!hexInvalid) hex = value.toString(16).toUpperCase().padStart(4, "0") }} />
        </div>
        <div class="row">
            <label class="label" for={`${uid}-dec`}>DEC</label>
            <input id={`${uid}-dec`} value={decimal} inputmode="numeric" aria-invalid={decimalInvalid} aria-describedby={decimalInvalid ? `${uid}-range` : undefined} autocomplete="off" oninput={(event) => edit(event.currentTarget.value, 10)} onblur={() => { if (!decimalInvalid) decimal = String(value) }} />
        </div>
        {#if hexInvalid || decimalInvalid}<p id={`${uid}-range`} role="status">HEX: 0000–FFFF · DEC: 0–65535</p>{/if}
    </div>
</CollapsibleSection>

<style>
    .converter { padding: 10px; display: grid; gap: 10px; }
    .row { display: grid; grid-template-columns: 34px minmax(0, 1fr); align-items: center; gap: 10px; }
    .label { font-size: 11px; font-weight: 600; color: var(--text-placeholder); }
    .binary { display: flex; flex-wrap: wrap; gap: 10px; }
    .nibble { display: flex; gap: 2px; }
    button, input { font-family: monospace; font-size: 20px; color: var(--text); background: var(--editor-background); border: 1px solid var(--border); border-radius: 5px; }
    button { width: 25px; height: 34px; padding: 0; cursor: pointer; }
    button.active { background: var(--success-background); color: var(--success); }
    button:hover { border-color: var(--border-focused); }
    button:focus-visible, input:focus-visible { outline: none; border-color: var(--border-focused);  }
    input { min-width: 0; width: 100%; box-sizing: border-box; padding: 5px 8px; }
    input[aria-invalid="true"] { border-color: var(--error); }
    p { margin: 0 0 0 44px; font-size: 11px; color: var(--error); }
</style>
