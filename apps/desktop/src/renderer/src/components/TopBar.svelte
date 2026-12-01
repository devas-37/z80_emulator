<script module lang="ts">
	export type ExecutionAction = "build" | "run" | "pause" | "stop" | "reset" | "step-into" | "tick" | "clock"
</script>

<script lang="ts">
	import type { ShortcutId } from "../utils/shortcuts"
	import { SPEED_STEPS, nextSpeed, shortcutTitle, shortcutLabel } from "../utils/shortcuts"
	const mac = window.desktop.platform === "darwin"
	import { executionRate } from "../utils/format"
	import type { ExecutionMode } from "../../../shared/emulation"
	import {
		Menu,
		Plus,
		Minus,
		Settings,
		Cpu,
		FilePlus,
		FolderOpen,
		FolderTree,
		PanelLeft,
		BookMarked,
		BookOpen,
		Info,
		Table,
		Hammer,
		CirclePlay,
		Pause,
		Square,
		RotateCcw,
		Activity,
		SquareActivity,
		ArrowRight,
	} from "lucide-svelte"
	import { Button, Select, Popover, Divider } from "@z80/ui"
	interface Props {
		fileBusy?: boolean
		onnew?: () => void
		onopen?: () => void
		onfolder?: () => void
		onnewproject?: () => void
		oncloseproject?: () => void
		hasProject?: boolean
		onsave?: () => void
		onsaveas?: () => void
        ondrafts?: () => void
		buildAvailable?: boolean
		controlling?: boolean
		running?: boolean
		loaded?: boolean
		building?: boolean
		ready?: boolean
		executionMode?: ExecutionMode
		executionSpeed?: string
		onspeedchange?: (value: number) => void
		onhardware?: () => void
		onsettings?: () => void
		oninstructions?: () => void
		onexamples?: () => void
		onabout?: () => void
		onasciitable?: () => void
		onaction?: (action: ExecutionAction) => void
	}
	let {
		fileBusy = false,
		onnew,
		onopen,
		onfolder,
		onnewproject,
		oncloseproject,
		hasProject = false,
		onsave,
		onsaveas,
        ondrafts,
		buildAvailable = true,
		controlling = false,
		running = false,
		loaded = false,
		building = false,
		ready = true,
		executionMode = $bindable("t-state"),
		executionSpeed = $bindable("1"),
		onspeedchange,
		onexamples,
		oninstructions,
		onabout,
		onasciitable,
		onsettings,
		onhardware,
		onaction,
	}: Props = $props()
	const canExecute = $derived(ready && loaded && !building)
	const canStep = $derived(canExecute && !running)
	const speeds = SPEED_STEPS
	const speedOptions = $derived(
		[...new Set([...speeds, Number(executionSpeed)])]
			.sort((a, b) => a - b)
			.map((speed) => ({
				value: String(speed),
				label: executionRate(speed, "t-state"),
			})),
	)
	$effect(() => {
		if (!Number.isFinite(Number(executionSpeed)) || Number(executionSpeed) < 1 || Number(executionSpeed) > 1000000) executionSpeed = "1"
	})
</script>

<header class="topbar" class:busy={controlling} aria-busy={controlling} aria-label="Emulator controls">
	<div class="commands">
		<Popover label="File menu" placement="bottom-start" triggerProps={{ "aria-label": "File menu", style: "padding:5px 8px" }}>
			{#snippet trigger()}File{/snippet}
			{#snippet children({ close })}
				<div class="file-menu">
					{#each [{ label: "New Project…", callback: onnewproject, id: "new-project" }, { label: "Open Folder…", callback: onfolder, id: "open-folder" }, { label: "New File", callback: onnew, id: "new" }, { label: "Open File…", callback: onopen, id: "open" }, { label: "Save", callback: onsave, id: "save" }, { label: "Save As…", callback: onsaveas, id: "save-as" }] as item}
						<Button
							variant="text"
							size="small"
							fullWidth
							disabled={fileBusy || building}
							onclick={() => {
								close()
								item.callback?.()
							}}
						>
							{item.label}<kbd>{shortcutLabel(item.id as ShortcutId, mac)}</kbd>
						</Button>
					{/each}
                    <Button variant="text" size="small" fullWidth disabled={fileBusy || building} onclick={() => { close(); ondrafts?.() }}>Recent Drafts…</Button>
					<Button
						variant="text"
						size="small"
						fullWidth
						disabled={!hasProject || fileBusy || building}
						onclick={() => {
							close()
							oncloseproject?.()
						}}
					>
						Close Project
					</Button>
				</div>
			{/snippet}
		</Popover>
		<span class="separator"></span>
		<Button
			variant="outlined"
			size="small"
			loading={building}
			disabled={!ready || fileBusy || !buildAvailable}
			title={shortcutTitle("build", mac)}
			onclick={() => onaction?.("build")}
		>
			<Hammer size={16} />Build
		</Button>
		<Button variant="outlined" size="small" title={shortcutTitle("hardware", mac)} onclick={() => onhardware?.()}>
			<Cpu size={16} /> Upload
		</Button>
		<span class="separator"></span>
		<Button
			variant="text"
			size="small"
			class="run"
			title={shortcutTitle("run", mac)}
			disabled={!canExecute}
			onclick={() => onaction?.(running ? "pause" : "run")}
		>
			{#if running}<Pause size={16} />Pause{:else}<CirclePlay size={16} />Run{/if}
		</Button>

		<Button variant="text" size="small" disabled={!canExecute} title={shortcutTitle("reset", mac)} onclick={() => onaction?.("reset")}>
			<RotateCcw size={16} />Reset
		</Button>
		<span class="separator"></span>
		<Button variant="text" size="small" disabled={!canStep} title={shortcutTitle("step-into", mac)} onclick={() => onaction?.("step-into")}>
			<ArrowRight size={16} />Step
		</Button>
		<span class="separator"></span>
		<Button variant="text" size="small" disabled={!canStep} title={shortcutTitle("tick", mac)} onclick={() => onaction?.("tick")}>
			<Activity size={16} />Tick
		</Button>
		<Button variant="text" size="small" disabled={!canStep} title={shortcutTitle("clock", mac)} onclick={() => onaction?.("clock")}>
			<SquareActivity size={16} />CLK
		</Button>
	</div>
	<div class="execution-settings">
		<Select
			disabled={running}
			placeholder="Manual step mode"
			bind:value={executionMode}
			options={[
				{ value: "t-state", label: "T-State" },
				{ value: "clk", label: "CLK" },
			]}
		/>
		<Select
			disabled={building || controlling}
			placeholder="CPU speed"
			value={executionSpeed}
			options={speedOptions}
			onchange={(value) => onspeedchange?.(Number(value))}
		/>

		<Popover
			label="Reference menu"
			placement="bottom-end"
			triggerProps={{
				"aria-label": "Open menu",
				style: "padding:6px;align-self:center",
			}}
		>
			{#snippet trigger()}<Menu size={18} />{/snippet}
			{#snippet children({ close })}
				<div class="reference-menu">
					<Button
						variant="text"
						size="small"
						fullWidth
						onclick={() => {
							close()
							onhardware?.()
						}}
					>
						<span class="menu-label"><Cpu size={15} />Z80 Hardware</span><kbd>{shortcutLabel("hardware", mac)}</kbd>
					</Button>
					<Button
						variant="text"
						size="small"
						fullWidth
						onclick={() => {
							close()
							onsettings?.()
						}}
					>
						<span class="menu-label"><Settings size={15} />Settings</span><kbd>{shortcutLabel("settings", mac)}</kbd>
					</Button>
					<Button
						variant="text"
						size="small"
						fullWidth
						onclick={() => {
							close()
							if (!fileBusy) onexamples?.()
						}}
					>
						<span class="menu-label"><BookOpen size={15} />Examples</span><kbd>{shortcutLabel("examples", mac)}</kbd>
					</Button>
					<Button
						variant="text"
						size="small"
						fullWidth
						onclick={() => {
							close()
							oninstructions?.()
						}}
					>
						<span class="menu-label"><BookMarked size={15} />Instructions</span><kbd>{shortcutLabel("instructions", mac)}</kbd>
					</Button>
					<Button
						variant="text"
						size="small"
						fullWidth
						onclick={() => {
							close()
							onasciitable?.()
						}}
					>
						<Table size={15} />ASCII Table
					</Button>
					<Divider />
					<Button
						variant="text"
						size="small"
						fullWidth
						onclick={() => {
							close()
							onabout?.()
						}}
					>
						<Info size={15} />About
					</Button>
				</div>
			{/snippet}
		</Popover>
	</div>
</header>

<style>
	.file-menu {
		display: flex;
		flex-direction: column;
		min-width: 230px;
		gap: 3px;
	}
	.file-menu :global(.button) {
		border: 1px solid transparent;
		justify-content: space-between;
		color: var(--text);
		gap: 20px;
	}
	kbd {
        white-space: nowrap;
		color: var(--text-placeholder);
		font:
			10px ui-monospace,
			monospace;
	}
    .menu-label { display: inline-flex; align-items: center; gap: 6px; }
    .reference-menu kbd { margin-left: auto; padding-left: 20px; }
	.reference-menu {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 160px;
	}
	.reference-menu :global(.button) {
		border: 1px solid transparent;
		justify-content: flex-start;
		color: var(--text);
	}
	.topbar.busy {
		pointer-events: none;
	}
	.topbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 6px 10px;
		border-bottom: 1px solid var(--border);
		background: var(--toolbar-background);
		flex-shrink: 0;
	}
	.commands {
		display: flex;
		align-items: center;
		gap: 4px;
		flex-wrap: wrap;
	}
	.commands :global(.button) {
		white-space: nowrap;
		color: var(--text);
		padding: 5px 8px;
		gap: 6px;
	}
	.commands :global(.run) {
		color: var(--success);
		background: var(--success-background);
	}
	.separator {
		height: 20px;
		width: 1px;
		background: var(--border);
		margin-inline: 3px;
	}
	.execution-settings {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 10px;
		flex-shrink: 0;
	}
	.execution-settings :global(.select) {
		min-width: 110px;
		gap: 2px;
	}
	.execution-settings :global(label) {
		font-size: 10px;
		color: var(--text-placeholder);
	}
	.execution-settings :global(button) {
		padding: 4px 8px;
		min-height: 26px;
	}
	@media (max-width: 1100px) {
		.topbar {
			flex-wrap: wrap;
		}
		.execution-settings {
			margin-left: auto;
		}
	}
</style>
