<script lang="ts">
    import { persisted } from "../state/persisted.svelte"
    import { isString } from "../state/ui-state"
    import { CollapsibleSection } from "@z80/ui"
    import { deviceViews } from "./views"

    import type { DeviceEntry } from "@z80/devices"
    let { devices: entries = [], ondeviceinput, collapsed = $bindable(false) }: { collapsed?: boolean; devices?: readonly DeviceEntry[]; ondeviceinput?: (id: string, event: unknown) => void } = $props()

    const uid = $props.id()
    // Add another device component here; mounted panels retain state between tabs.
    const devices = $derived(entries.flatMap((entry) => {
        const view = deviceViews.get(entry.type)
        return view && entry.type !== "spectrum-keyboard" ? [{ ...view, id: entry.id, data: entry.data }] : []
    }))
    const selected = persisted("devices.selected", "", isString)
    $effect(() => { if (devices.length && !devices.some((device) => device.id === selected.value)) selected.value = devices[0]?.id ?? "" })

    function navigate(event: KeyboardEvent, index: number): void {
        let next: number
        switch (event.key) {
            case "ArrowRight": next = (index + 1) % devices.length; break
            case "ArrowLeft": next = (index - 1 + devices.length) % devices.length; break
            case "Home": next = 0; break
            case "End": next = devices.length - 1; break
            default: return
        }
        event.preventDefault()
        collapsed = false
        selected.value = devices[next].id
        document.getElementById(`${uid}-${selected.value}-tab`)?.focus()
    }
</script>

<div class="devices-shell">
<CollapsibleSection title="Devices" bind:collapsed style="height:100%;display:flex;flex-direction:column">
{#snippet actions()}
    <div class="device-tabs" role="tablist" aria-label="Devices">
        {#each devices as device, index (device.id)}
            <button
                type="button"
                role="tab"
                id={`${uid}-${device.id}-tab`}
                aria-controls={`${uid}-${device.id}-panel`}
                aria-selected={selected.value === device.id}
                tabindex={selected.value === device.id ? 0 : -1}
                class:active={selected.value === device.id}
                onclick={() => { selected.value = device.id; collapsed = false }}
                onkeydown={(event) => navigate(event, index)}
            >{device.label}</button>
        {/each}
    </div>
{/snippet}
<section class="devices" aria-label="Devices">
    <div class="device-content">
        {#each devices as device (device.id)}
            <div
                class="device-panel"
                id={`${uid}-${device.id}-panel`}
                role="tabpanel"
                aria-labelledby={`${uid}-${device.id}-tab`}
                tabindex="0"
                hidden={selected.value !== device.id}
            >
                <device.component data={device.data} oninput={(event) => ondeviceinput?.(device.id, event)} />
            </div>
        {/each}
    </div>
</section>
</CollapsibleSection>
</div>

<style>
    .devices-shell { min-height:0; overflow:hidden; }
    .devices-shell :global(.section > div) { flex:1; min-height:0; }
    .devices { display: flex; flex-direction: column; height: 100%; min-height: 0; }
    .device-tabs {
        display: flex;
        flex-shrink: 0;
        overflow-x: auto;
        gap: 4px;
        padding-block: 4px;
        max-width: 70vw;
    }
    .device-tabs button {
        flex-shrink: 0;
        padding: 4px 10px;
        border: 1px solid transparent;
        border-radius: 5px;
        background: transparent;
        color: var(--text-placeholder);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
    }
    .device-tabs button:hover { background: var(--element-hover); }
    .device-tabs button.active {
        color: var(--text-accent);
        border-color: var(--border);
        background: var(--editor-background);
    }
    .device-tabs button:focus-visible, .device-panel:focus-visible {
        outline: none; border-color: var(--border-focused);
        
    }
    .device-content { flex: 1; min-height: 0; overflow: auto; }
    .device-panel { height: 100%; min-height: 0; box-sizing: border-box; border: 1px solid transparent; }
    .device-panel[hidden] { display: none; }
</style>
