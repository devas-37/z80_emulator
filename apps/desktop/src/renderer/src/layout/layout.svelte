<script lang="ts">
	import { persisted } from "../state/persisted.svelte"
	import { isBoolean } from "../state/ui-state"
	import type { DeviceEntry } from "@z80/devices"
	import type { InspectionIndex, SourceLocation } from "../utils/memory-inspection"
	import type { ReadonlyMemory } from "../../../shared/emulation"
	import {
		CodeMirror,
		basicSetup,
		vim,
		githubTheme,
		z80Assembly,
		includeCompletions,
		lintGutter,
		linter,
		lintKeymap,
		buildDiagnostics,
		setDiagnostics,
		saveBinding,
		readOnly,
		executionHighlight,
		followExecution,
		keymap,
		indentWithTab,
		indentUnit,
	} from "@z80/editor"
	import type { BusActivity, BusSnapshot } from "../../../shared/emulation"
	import type { CpuState } from "@z80/cpu"
	import type { AssemblyDiagnostic } from "../../../shared/assembly"
	import type { ComponentProps } from "svelte"
	import { Stack, Button } from "@z80/ui"
    import { Info } from "lucide-svelte"
    import DeviceGuideModal from "../components/DeviceGuideModal.svelte"
    let deviceGuideOpen = $state(false)
	import BusPanel from "../components/BusPanel.svelte"
	import NumberConverter from "../components/NumberConverter.svelte"
	import DebuggerPanel from "../components/DebuggerPanel.svelte"
	import KeyboardDevice from "../devices/KeyboardDevice.svelte"
	import DevicesPanel from "../devices/DevicesPanel.svelte"
	let {
		diagnosticFile = "main.asm",
        includeFiles = [],
        activeFile = "main.asm",
		devices,
		ondeviceinput,
		oninterrupt,
		interruptEnabled = false,
		canGoToSource = false,
		ongotosource,
		sourceIndex,
		executionLine = null,
		running = false,
		busCollapsed = $bindable(true),
		cpuCollapsed = $bindable(false),
		readonly = false,
		onsave,
		doc = "",
		revision = 0,
		ondocchange,
		memoryRevision = 0,
		pageRevisions,
		activity,
		memory,
		flagTracking = "manual",
		flagChanges,
		cpu,
		bus,
		diagnostics = [],
		buildMessage = "Ready",
		buildError = false,
	}: {
		diagnosticFile?: string
        includeFiles?: readonly string[]
        activeFile?: string
		devices?: readonly DeviceEntry[]
		ondeviceinput?: (id: string, event: unknown) => void
		oninterrupt?: (nonMaskable: boolean) => void
		interruptEnabled?: boolean
		canGoToSource?: boolean
		ongotosource?: (source: SourceLocation) => void
		sourceIndex?: InspectionIndex
		executionLine?: number | null
		running?: boolean
		busCollapsed?: boolean
		cpuCollapsed?: boolean
		readonly?: boolean
		onsave?: () => void
		doc?: string
		revision?: number
		ondocchange?: (text: string) => void
		memoryRevision?: number
		pageRevisions?: Uint32Array
		activity?: BusActivity
		memory: ReadonlyMemory
		flagTracking?: "on" | "off" | "manual"
		flagChanges?: import("../../../shared/emulation").FlagChanges
		cpu: CpuState | null
		bus?: BusSnapshot
		diagnostics?: AssemblyDiagnostic[]
		buildMessage?: string
		buildError?: boolean
	} = $props()
	const devicesCollapsed = persisted("devices.collapsed", false, isBoolean)
	let view: ComponentProps<typeof CodeMirror>["view"] = $state(null)
	export function focusEditor(): void {
		view?.focus()
	}
	export function goToSourceLine(line: number): boolean {
		if (!view || !Number.isInteger(line) || line < 1 || line > view.state.doc.lines) return false
		const target = view.state.doc.line(line)
		view.dispatch({ selection: { anchor: target.from, head: target.to }, scrollIntoView: true })
		view.focus()
		return true
	}
	const extensions = $derived([
		keymap.of([indentWithTab]),
		indentUnit.of("	"),
		vim(),
		basicSetup,
		z80Assembly,
        includeCompletions(includeFiles, activeFile),
		githubTheme,
		executionHighlight,
		linter(null, { autoPanel: true }),
		lintGutter(),
		keymap.of(lintKeymap),
		saveBinding(() => onsave?.()),
		...(readonly ? [readOnly] : []),
	])
	$effect(() => {
		const editor = view
		const line = executionLine
		if (editor) followExecution(editor, line)
	})
	$effect(() => {
		const editor = view
		const items = diagnostics
		if (!editor) return
		const mapped = buildDiagnostics(editor.state.doc, items, diagnosticFile)
		editor.dispatch(setDiagnostics(editor.state, mapped))
	})
</script>

<Stack direction="row" sx={{ height: "100%", overflow: "hidden" }}>
	<div class="panel left-panel" style:grid-template-rows={devicesCollapsed.value ? "minmax(0, 1fr) auto" : "minmax(0, 1fr) minmax(0, 1fr)"}>
		<section class="editor-panel" aria-label="Editor">
			<div class="editor-host">
				{#key revision}<CodeMirror {doc} {extensions} bind:view onchange={({ view }) => ondocchange?.(view.state.doc.toString())} />{/key}
			</div>
			<div class="editor-footer">
                <div class="build-status" class:error={buildError} role="status">{buildMessage}</div>
                <Button variant="text" size="small" aria-label="Custom device yaratish yo‘riqnomasi" title="Custom device yaratish" onclick={() => { deviceGuideOpen = true }}><Info size={15} /></Button>
            </div>
		</section>
		<DevicesPanel bind:collapsed={devicesCollapsed.value} {devices} {ondeviceinput} />
	</div>
	<section class="panel inspector-panel" aria-label="Inspector">
		<Stack spacing={1}>
			<BusPanel
				bind:collapsed={busCollapsed}
				{activity}
				address={bus?.address ?? 0}
				data={bus?.data ?? 0}
				dataDriven={bus?.dataDriven ?? false}
				machineCycle={bus?.machineCycle ?? 0}
				tState={bus?.tState ?? 0}
				signals={bus?.signals ?? {}}
				operation={bus?.operation ?? "Ready"}
			/>
			<DebuggerPanel {flagTracking} {flagChanges} {canGoToSource} {ongotosource} {sourceIndex} {memoryRevision} {pageRevisions} {running} bind:collapsed={cpuCollapsed} {memory} {cpu} />
			{#each (devices ?? []).filter((device) => device.type === "spectrum-keyboard") as device (device.id)}
				<KeyboardDevice {oninterrupt} {interruptEnabled} data={device.data} oninput={(event) => ondeviceinput?.(device.id, event)} />
			{/each}
            <NumberConverter />
		</Stack>
	</section>
</Stack>

{#if deviceGuideOpen}<DeviceGuideModal onclose={() => { deviceGuideOpen = false }} />{/if}

<style>
    .editor-footer { display:flex; align-items:center; gap:6px; padding-right:4px; border-top:1px solid var(--border); flex-shrink:0; }
    .editor-footer :global(.button) { flex-shrink:0; }
	.build-status {
		flex: 1;
        min-width:0;
		padding: 6px 10px;
		font-size: 11px;
		color: var(--text-placeholder);
		overflow-wrap: anywhere;
	}
	.build-status.error {
		color: var(--error);
	}
	.panel {
		background: var(--editor-background);
		flex: 1 1 0;
		min-width: 0;
		min-height: 0;
		overflow: auto;
	}

	.left-panel {
		display: grid;
		grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
		overflow: hidden;
		border-right: 1px solid var(--border);
	}
	.editor-panel {
		display: flex;
		flex-direction: column;
		min-height: 0;
		min-width: 0;
		overflow: hidden;
		border-bottom: 1px solid var(--border);
	}

	.editor-host {
		flex: 1;
		min-height: 0;
		overflow: hidden;
	}

	.editor-panel :global(.cm-editor) {
		height: 100%;
	}

	.editor-panel :global(.cm-scroller) {
		overflow: auto;
	}
</style>
