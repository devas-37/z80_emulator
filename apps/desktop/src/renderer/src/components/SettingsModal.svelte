<script lang="ts">
    import { persisted } from "../state/persisted.svelte"
    import { oneOf, isBoolean } from "../state/ui-state"
    import { shortcuts, shortcutLabel } from "../utils/shortcuts"
    const mac = window.desktop.platform === 'darwin'
    const selectedTab = persisted('settings.tab', 'execution', oneOf('execution','display','shortcuts'))
    const historyExpanded = persisted('settings.historyExpanded', false, isBoolean)
    const tabs = [{id:'execution',label:'Execution'},{id:'display',label:'Display'},{id:'shortcuts',label:'Shortcuts'}] as const
    let applied = $state(false)
    let chosenAssembler = $state<AssemblerId>('sjasmplus')
    function navigateTab(event: KeyboardEvent, index: number) {
        let next: number
        if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
        else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = tabs.length - 1
        else return
        event.preventDefault()
        selectedTab.value = tabs[next].id
        document.getElementById(`settings-tab-${tabs[next].id}`)?.focus()
    }
	import { onMount } from "svelte"
	import { X } from "lucide-svelte"
	import { Button, Select, Checkbox } from "@z80/ui"
	import type { DisplayInfo, RefreshMode } from "../../../shared/display"
	import type { AssemblerId } from "../../../shared/assembly"

	import type { ExecutionMode, ExecutionSettings } from "../../../shared/emulation"

	let {
		execution,
        refreshMode = "auto",
        manualRefreshRate = 60,
        display,
		executionMode = "t-state",
		onexecution,
		assembler = $bindable("sjasmplus"),
		disabled = false,
		onclose,
	}: {
		refreshMode?: RefreshMode
        manualRefreshRate?: number
        display: DisplayInfo
		execution: ExecutionSettings
		executionMode?: ExecutionMode
		onexecution: (settings: ExecutionSettings, mode: RefreshMode) => Promise<void>
		assembler?: AssemblerId
		disabled?: boolean
		onclose: () => void
	} = $props()
	let dialog: HTMLDialogElement
	let environment = $state<ExecutionSettings["environment"]>("worker")
	let frequency = $state(100)
	let refreshRate = $state("60")
    let mode = $state<RefreshMode>("auto")
	let historyEnabled = $state(true)
	let historyCapacity = $state("512")
	let applying = $state(false)
	let error = $state("")
	async function apply(): Promise<void> {
		applying = true
        applied = false
		error = ""
		try {
			await onexecution({
				environment,
				frequency: Number(frequency),
				refreshRate: Number(refreshRate),
				historyEnabled,
				historyCapacity: Number(historyCapacity),
			}, mode)
            assembler = chosenAssembler
            applied = true
		} catch (cause) {
			error = cause instanceof Error ? cause.message : String(cause)
		} finally {
			applying = false
		}
	}
	onMount(() => {
		chosenAssembler = assembler
        environment = execution.environment
		frequency = execution.frequency
		refreshRate = String(manualRefreshRate)
        mode = refreshMode
		historyEnabled = execution.historyEnabled
		historyCapacity = String(execution.historyCapacity)
		dialog.showModal()
	})
</script>

<dialog
	bind:this={dialog}
	aria-labelledby="settings-title"
	oncancel={(event) => {
		event.preventDefault()
		onclose()
	}}
>
	<header>
		<h2 id="settings-title">Settings</h2>
		<Button variant="text" size="small" aria-label="Close settings" onclick={onclose}><X size={16} /></Button>
	</header>
    <nav class="settings-tabs" role="tablist" aria-label="Settings sections">
        {#each tabs as item,index}
            <button type="button" role="tab" id={`settings-tab-${item.id}`} aria-controls={`settings-panel-${item.id}`}
                aria-selected={selectedTab.value === item.id} tabindex={selectedTab.value === item.id ? 0 : -1}
                class:active={selectedTab.value === item.id} onclick={() => { selectedTab.value = item.id }}
                onkeydown={(event) => navigateTab(event,index)}>{item.label}</button>
        {/each}
    </nav>
    <div class="settings-body">
        <section role="tabpanel" id="settings-panel-execution" aria-labelledby="settings-tab-execution" hidden={selectedTab.value !== 'execution'} tabindex="0">
            <h3>Build and run</h3>
            <Select onchange={() => { applied = false }} label="Assembler" bind:value={chosenAssembler} disabled={applying || disabled}
                options={[{value:'sjasmplus',label:'SjASMPlus 1.24.1'},{value:'z80asm',label:'z80asm 1.8'}]} />
            <p>Used for the next Build. Changing this does not rebuild your program.</p>
            <Select onchange={() => { applied = false }} label="Run engine" bind:value={environment} disabled={applying || disabled}
                options={[{value:'worker',label:'Web Worker (recommended)'},{value:'main',label:'Main Thread'}]} />
            <p>Web Worker keeps CPU execution off the interface thread.</p>
            <label>CPU target speed (T/s)<input oninput={() => { applied = false }} type="number" min="1" max="1000000" bind:value={frequency} disabled={applying || disabled} /></label>
            <p>Controls how fast the program runs. Change it from the toolbar with − / + or {shortcutLabel('speed-down',mac)} / {shortcutLabel('speed-up',mac)}.</p>
            <details bind:open={historyExpanded.value}>
                <summary>Bus history</summary>
                <div class="advanced-fields">
                    <Checkbox onchange={() => { applied = false }} label="Record bus history" bind:checked={historyEnabled} disabled={applying || disabled} />
                    <Select onchange={() => { applied = false }} label="Retained clock edges" bind:value={historyCapacity} disabled={applying || disabled || !historyEnabled}
                        options={[128,512,2048,8192].map((value)=>({value:String(value),label:`${value} edges`}))} />
                    <p>History helps inspect recent activity. A larger buffer uses more memory.</p>
                </div>
            </details>
        </section>
        <section role="tabpanel" id="settings-panel-display" aria-labelledby="settings-tab-display" hidden={selectedTab.value !== 'display'} tabindex="0">
            <h3>Interface updates</h3>
            <div class="display-info"><strong>{display.label}</strong><span>{display.refreshRate} Hz detected</span></div>
            <Select onchange={() => { applied = false }} label="UI refresh rate" bind:value={mode} disabled={applying || disabled}
                options={[{value:'auto',label:'Auto — follow display'},{value:'manual',label:'Manual limit'}]} />
            {#if mode === 'manual'}
                <label>Refresh limit (Hz)<input oninput={() => { applied = false }} type="number" min="1" max="1000" step="any" bind:value={refreshRate} disabled={applying || disabled} /></label>
            {:else}<p>Follows the display containing this window, including when you move it to another monitor.</p>{/if}
            <p>This limits UI updates. It does not change CPU speed or device clocks.</p>
        </section>
        <section role="tabpanel" id="settings-panel-shortcuts" aria-labelledby="settings-tab-shortcuts" hidden={selectedTab.value !== 'shortcuts'} tabindex="0">
            <h3>Keyboard shortcuts</h3>
            <p>Available in the workspace, including the editor. Dialogs and the virtual keyboard keep their own keyboard controls. {mac ? 'Some keyboards require Fn for function keys.' : ''}</p>
            {#each ['Files','Execution','Panels'] as group}
                <h4>{group}</h4>
                <dl class="shortcut-list">
                    {#each shortcuts.filter((item)=>item.group===group) as item}
                        <div><dt>{item.label}</dt><dd><kbd>{shortcutLabel(item.id,mac)}</kbd></dd></div>
                    {/each}
                </dl>
            {/each}
        </section>
    </div>
    {#if selectedTab.value !== 'shortcuts'}
        <footer>
            <p>Apply pauses a running program. Switch engines at an instruction boundary.</p>
            {#if error}<p role="alert">{error}</p>{/if}
            {#if applied}<span role="status" class="applied">Settings applied</span>{/if}
            <Button size="small" disabled={applying || disabled} onclick={apply}>{applying ? 'Applying…' : 'Apply settings'}</Button>
        </footer>
    {/if}
</dialog>

<style>
    section { display: grid; gap: 12px; }
    section[hidden] { display: none; }
    h3 { font-size: 13px; margin: 0 0 2px; }
    h4 { font-size: 11px; margin: 10px 0 0; color: var(--text-placeholder); }
    .settings-tabs { display:flex; gap:4px; border-bottom:1px solid var(--border); padding-bottom:8px; }
    .settings-tabs button { flex:1; border:1px solid transparent; border-radius:4px; background:transparent; color:var(--text-placeholder); font:inherit; padding:6px 8px; cursor:pointer; }
    .settings-tabs button.active { background:var(--element-selected); color:var(--text-accent); border-color:var(--border); }
    .settings-tabs button:focus-visible { outline: none; border-color: var(--border-focused); }
    .settings-body { padding:16px 0; max-height:60dvh; overflow:auto; }
    .settings-body p { margin:0; }
    details { border-top:1px solid var(--border); padding-top:12px; }
    summary { cursor:pointer; font-size:12px; color:var(--text-placeholder); }
    .advanced-fields { display:grid; gap:12px; padding-top:12px; }
    .display-info { display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; font-size:12px; }
    .display-info span { color:var(--text-placeholder); }
    .shortcut-list { margin:0; display:grid; gap:8px; }
    .shortcut-list > div { display:flex; justify-content:space-between; align-items:center; gap:12px; }
    .shortcut-list dt { font-size:12px; }
    .shortcut-list dd { margin:0; }
    kbd { padding:2px 5px; border:1px solid var(--border); border-radius:4px; background:var(--element-background); font:11px ui-monospace,monospace; }
    footer { display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:10px; border-top:1px solid var(--border); padding-top:12px; }
    footer p { flex-basis:100%; margin:0; }
    .applied { font-size:11px; color:var(--success); }
	label {
		display: grid;
		gap: 5px;
	}
	input {
		padding: 6px;
		color: var(--text);
		background: var(--editor-background);
		border: 1px solid var(--border);
		border-radius: 4px;
	}
	[role="alert"] {
		color: var(--error);
	}
	dialog {
		width: min(480px, calc(100vw - 32px));
		box-sizing: border-box;
		padding: 16px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--editor-background);
		color: var(--text);
	}
	dialog::backdrop { background: transparent;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 16px;
	}
	h2 {
		margin: 0;
		font-size: 14px;
		font-weight: 600;
	}
	p {
		margin: 10px 0 0;
		font-size: 11px;
		color: var(--text-placeholder);
	}
</style>
