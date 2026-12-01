<script lang="ts">
    import { PanelLeft } from "lucide-svelte"
    import { shortcutTitle } from "./utils/shortcuts"
    import ProjectNameDialog from "./components/ProjectNameDialog.svelte"
    import type { ProjectAction } from "../../shared/project"
    import ProjectSidebar from "./components/ProjectSidebar.svelte"
    import type { ProjectSnapshot } from "../../shared/project"
    import { isBoolean } from "./state/ui-state"
    const sidebar = persisted("project.sidebar", true, isBoolean)
    let project = $state.raw<ProjectSnapshot | null>(null)
    let nameDialog = $state<{action: "new-file"|"new-folder"|"rename";path:string;initial:string}|null>(null)
    let loadedPath = $state<string | null>(null)
	import { validateSettings } from "./emulation/runtime"
	import { shortcutFor, nextSpeed } from "./utils/shortcuts"
	import { persisted } from "./state/persisted.svelte"
	import { validRefreshRate, displayRefreshRate } from "../../shared/display"
	import type { DisplayInfo, RefreshMode } from "../../shared/display"
	import { readEditorSession } from "./state/editor-session"
    import { createDraftWriter } from "./state/draft-writer"
    import type { DraftWorkspace } from "../../shared/drafts"
    import RecentDrafts from "./components/RecentDrafts.svelte"
    let drafts = $state.raw<DraftWorkspace>({version:1, activeId:null, documents:[]})
    let draftError = $state("")
    let draftsOpen = $state(false)
    let draftReady = $state(false)
    const draftWriter = createDraftWriter(
        async (id, source) => { await window.files.updateDraft(id, source); draftError = "" },
        error => { draftError = error instanceof Error ? error.message : String(error) },
    )
	import { readUIState, oneOf } from "./state/ui-state"
	import "./styles/github.css"
	import { executionRate, hex } from "./utils/format"
	import { readPreferences, writePreferences } from "./state/preferences"
	import { tick, onMount, untrack } from "svelte"
	import type { BusActivity, Delivery, ExecutionSettings, ExecutionMode, ReadonlyExecutionSnapshot } from "../../shared/emulation"
	import type { AssemblerId, AssemblyResult, AssemblyDiagnostic } from "../../shared/assembly"
	import { inspectionSourceIndex, type SourceLocation } from "./utils/memory-inspection"
	import { sourceLineIndex } from "./emulation/source-map"
	import { EmulationClient } from "./emulation/client"
	import type { ExecutionAction } from "./components/TopBar.svelte"
	import type { AsmExample } from "../../shared/examples"
	import HardwareModal from "./components/HardwareModal.svelte"
	let hardwareOpen = $state(false)
	let loadedFilename = $state("main.asm")
	import SettingsModal from "./components/SettingsModal.svelte"
	let settingsOpen = $state(false)
	import InstructionsModal from "./components/InstructionsModal.svelte"
	let instructionsOpen = $state(false)
	import ExamplesModal from "./components/ExamplesModal.svelte"
	let examplesOpen = $state(false)
	import AboutModal from "./components/AboutModal.svelte"
	let aboutOpen = $state(false)
	import AsciiTableModal from "./components/AsciiTableModal.svelte"
	let asciiTableOpen = $state(false)
	const preferences = readPreferences()
    const refreshMode = persisted("refresh.mode", "auto", oneOf("auto", "manual"))
    const manualRefresh = persisted("refresh.manual", preferences.execution.refreshRate, validRefreshRate)
    let currentDisplay = $state.raw<DisplayInfo>({ id: -1, label: "Display", refreshRate: 60 })
    let displaySyncing = $state(false)
    let failedAutoRate = $state<number | null>(null)
    let refreshUpdate: Promise<void> | undefined
	let executionSettings = $state.raw<ExecutionSettings>(preferences.execution)
	let memoryRevision = $state(0)
	let pageRevisions = $state.raw<Uint32Array>(new Uint32Array(256))
	let activity = $state.raw<BusActivity | undefined>()
	let metrics = $state.raw<Delivery['metrics'] | undefined>()
	let metricsAt = 0
	let assembler = $state<AssemblerId>(preferences.assembler)
	let busCollapsed = $state(preferences.busCollapsed)
	let cpuCollapsed = $state(preferences.cpuCollapsed)
	let fileBusy = $state(true)
	let filePath = $state<string | null>(null)
    const projectFile = $derived.by(() => {
        if(!project || !filePath)return null
        const root=project.root.replaceAll('\\','/')+'/'
        const file=filePath.replaceAll('\\','/')
        return file.startsWith(root) ? file.slice(root.length) : null
    })
	let savedSource = $state("")
	let editorDocument = $state("")
	let documentRevision = $state(0)
	let layout: { focusEditor: () => void; goToSourceLine: (line: number) => boolean }
	let execution = $state.raw<ReadonlyExecutionSnapshot | null>(null)
	const emptyMemory = new Uint8Array(65536)
	const memory = $derived(execution?.memory ?? emptyMemory)
	const cpu = $derived(execution?.cpu ?? null)
	let loadedSource = $state<string | null>(null)
    let builtEditorSource = $state<string | null>(null)
	let loadedProgram = $state.raw<AssemblyResult | null>(null)
	const sourceIndex = $derived(loadedProgram && loadedSource !== null ? inspectionSourceIndex(loadedProgram.mappings, loadedSource, loadedProgram.symbols) : undefined)
	const canGoToSource = $derived(loadedSource !== null && loadedSource === editorDocument && filePath === loadedPath && !fileBusy)
	const loadedLines = $derived(sourceLineIndex(loadedProgram?.mappings ?? []))
	const executionLine = $derived(loadedSource === editorDocument && filePath === loadedPath && execution ? (loadedLines.get(execution.instructionAddress) ?? null) : null)
	let diagnostics = $state<AssemblyDiagnostic[]>([])
	let running = $state(false)
	let executionMode = $state<ExecutionMode>(preferences.executionMode)
	let controlling = $state(false)
	let executionSpeed = $state(String(preferences.execution.frequency))
	let building = $state(false)
	let ready = $state(false)
	let buildMessage = $state("Ready")
	let buildError = $state(false)
	let sourceRevision = 0
	let emulation: EmulationClient | undefined
	onMount(() => {
		let alive = true
        const receiveDisplay = (display: DisplayInfo) => {
            if (alive) currentDisplay = { ...display, refreshRate: displayRefreshRate(display.refreshRate) }
        }
        const stopDraftFlush = window.files.onDraftFlush(async () => {
            if (!draftReady) throw new Error("Draft recovery is not ready")
            if (fileBusy) throw new Error("A file operation is still in progress. Try closing again when it finishes.")
            fileBusy = true
            try { await flushDraft() } finally { fileBusy = false }
        })
        const stopDisplay = window.desktop.onDisplay(receiveDisplay)
        void window.desktop.getDisplay().then(receiveDisplay).catch(() => {})
        const savedKeyboardMode = readUIState("keyboard.mode", "matrix", oneOf("matrix", "ps2"))
		void restoreEditor()
            .catch(error => { draftError = error instanceof Error ? error.message : String(error); reportError(error) })
            .finally(() => { fileBusy = false })
		emulation = new EmulationClient(
			(snapshot, active, delivery) => {
				if (delivery) {
					if (memoryRevision !== delivery.memoryRevision) {
						memoryRevision = delivery.memoryRevision
						pageRevisions = delivery.pageRevisions
					}
					activity = delivery.activity
					if (!active || performance.now() - metricsAt >= 200) {
						metrics = delivery.metrics
						metricsAt = performance.now()
					}
				}
				execution = snapshot
				running = active
				if (!building && !buildError) {
					buildMessage = active
						? snapshot.cpu.halted
							? "Program running · HALT · waiting for interrupt"
							: "Program running"
						: snapshot.loaded
							? snapshot.cpu.halted
								? "Program paused · HALT"
								: "Program paused"
							: "Ready"
				}
			},
			(error) => {
				running = false
				ready = false
				buildError = true
				buildMessage = error.message
			},
			executionSettings,
		)
		void emulation
			.snapshot()
			.then(async () => {
				await emulation!.deviceInput("keyboard", { type: "mode", mode: savedKeyboardMode })
				ready = true
			})
			.catch(reportError)
		return () => {
			alive = false
			stopDisplay()
            stopDraftFlush()
			void draftWriter.flush().catch(error => { draftError = String(error) })
			void window.assembler.cancel()
			emulation?.destroy()
		}
	})
    async function requestInterrupt(nonMaskable: boolean): Promise<void> {
        if (!emulation || !ready || !loadedProgram || building || controlling || fileBusy) return
        controlling = true
        try { await emulation.interrupt(nonMaskable, 0xff) }
        catch (error) { reportError(error) }
        finally { controlling = false }
    }
    $effect(() => {
        if (refreshMode.value !== 'auto' || failedAutoRate === currentDisplay.refreshRate || !ready || controlling || building || displaySyncing || !emulation || executionSettings.refreshRate === currentDisplay.refreshRate) return
        const settings = { ...executionSettings, refreshRate: currentDisplay.refreshRate }
        displaySyncing = true
        refreshUpdate = emulation.configure(settings)
            .then(() => { executionSettings = settings })
            .catch((error) => { failedAutoRate = settings.refreshRate; reportError(error) })
            .finally(() => { displaySyncing = false; refreshUpdate = undefined })
    })
	async function configureExecution(settings: ExecutionSettings, mode: RefreshMode = refreshMode.value): Promise<void> {
		if (!emulation || controlling || building) throw new Error('Emulator is busy')
		controlling = true
		try {
            await refreshUpdate
            const manual = settings.refreshRate
            settings = { ...settings, refreshRate: mode === "auto" ? currentDisplay.refreshRate : manual }
            validateSettings(settings)
			await emulation.pause()
			await emulation.configure(settings)
			executionSettings = settings
            refreshMode.value = mode
            failedAutoRate = null
            if (mode === "manual") manualRefresh.value = manual
			executionSpeed = String(settings.frequency)
		} finally { controlling = false }
	}
	async function goToSource(source: SourceLocation): Promise<void> {
		if (!canGoToSource || source.file !== 'main.asm') return
		hardwareOpen = false
		await tick()
		if (canGoToSource) layout.goToSourceLine(source.line)
	}
	function editDocument(text: string): void {
		if (text === editorDocument) return
		editorDocument = text
		sourceRevision++
		diagnostics = []
		if (building) void window.assembler.cancel()
		else {
			buildError = false
			buildMessage = loadedProgram ? "Source changed · RAM retains the last successful build" : "Ready"
		}
	}
	async function build(): Promise<void> {
		if (building || controlling || fileBusy || !ready || !emulation || (project && !project.entry && (projectFile !== null || filePath === null))) return
		const revision = sourceRevision
		const source = editorDocument
		const backend = assembler
        const buildPath = filePath
        const buildProject = project?.root
        const buildEntry = project?.entry
		const filename = projectFile && project?.entry ? project.entry : filePath?.split(/[\\/]/).pop() ?? "main.asm"
		building = true
		buildError = false
		buildMessage = `Assembling with ${backend === "z80asm" ? "z80asm" : "SjASMPlus"}…`
		diagnostics = []
		try {
			const result = await window.assembler.assemble({ source, revision, assembler: backend })
			if (sourceRevision !== revision || assembler !== backend || filePath !== buildPath || project?.root !== buildProject || project?.entry !== buildEntry) {
				buildMessage = "Source changed. Build again to load the new revision."
				return
			}
			diagnostics = result.diagnostics
			if (!result.success) {
				buildError = true
				const first = result.diagnostics.find((item) => item.severity === "error")
				const count = result.diagnostics.filter((item) => item.severity === "error").length
				buildMessage = first ? `${count} error(s) · ${first.line ? `Line ${first.line}: ` : ""}${first.message}` : "Compilation failed"
				return
			}
			await emulation.load(result.segments, result.entryPoint)
			builtEditorSource = source
			loadedProgram = result
			loadedSource = projectFile && project?.entry !== projectFile ? null : source
            loadedPath = buildPath
			loadedFilename = filename
			const bytes = result.segments.reduce((sum, segment) => sum + segment.bytes.length, 0)
			buildMessage = `Loaded ${bytes} bytes in ${result.segments.length} segment(s) · PC ${hex(result.entryPoint, 4)} · ${result.durationMs} ms`
		} catch (error) {
            if(sourceRevision === revision && filePath === buildPath && assembler === backend) {
                reportError(error)
                diagnostics = [{ severity: 'error', message: error instanceof Error ? error.message : String(error) }]
            }
		} finally {
			building = false
		}
	}
	function reportError(error: unknown): void {
		buildError = true
		buildMessage = error instanceof Error ? error.message : String(error)
	}

    async function changeSpeed(value: number): Promise<void> {
        if (controlling || building || !Number.isFinite(value) || value < 1 || value > 1000000) return
        const previous = executionSpeed
        controlling = true
        try {
            if (running && emulation) await emulation.run(executionMode, value)
            executionSpeed = String(value)
            executionSettings = { ...executionSettings, frequency: value }
        } catch (error) { executionSpeed = previous; reportError(error) }
        finally { controlling = false }
    }
    function handleShortcut(event: KeyboardEvent): void {
        if (event.defaultPrevented || event.isComposing) return
        const id = shortcutFor(event, window.desktop.platform === 'darwin')
        if (!id) return
        if (document.querySelector('dialog[open]') || (event.target instanceof Element && event.target.closest('[role="application"],[role="combobox"],[role="listbox"],[role="menu"],[role="dialog"],select'))) {
            if (event.code.startsWith('F') || id === 'save' || id === 'open' || id === 'new') event.preventDefault()
            return
        }
        event.preventDefault()
        event.stopPropagation()
        if (event.repeat && id !== 'speed-up' && id !== 'speed-down') return
        if (controlling || fileBusy) return
        switch (id) {
            case 'new': if(project)projectAction('new-file','');else void fileAction('new'); break
            case 'open': void fileAction('open'); break
            case 'open-folder': void openFolder(); break
            case 'new-project': void newProject(); break
            case 'save-as': void fileAction('save-as'); break
            case 'sidebar': sidebar.value = !sidebar.value; break
            case 'save': void fileAction('save'); break
            case 'run': void action(running ? 'pause' : 'run'); break
            case 'speed-up': void changeSpeed(nextSpeed(Number(executionSpeed),1)); break
            case 'speed-down': void changeSpeed(nextSpeed(Number(executionSpeed),-1)); break
            case 'hardware': hardwareOpen = true; break
            case 'settings': settingsOpen = true; break
            case 'examples': examplesOpen = true; break
            case 'instructions': instructionsOpen = true; break
            default: void action(id)
        }
    }
	async function action(command: ExecutionAction): Promise<void> {
		if (command === "build") {
			await build()
			return
		}
		if (command === "stop" && building) {
			await window.assembler.cancel()
			return
		}
		if (!emulation || !loadedProgram || building || controlling) return
		controlling = true
		try {
			switch (command) {
				case "run":
					await emulation.run(executionMode, Number(executionSpeed))
					break
				case "pause":
					await emulation.pause()
					break
				case "reset":
					await emulation.reset()
					break
				case "step-into":
					if (!running) await emulation.step(executionMode)
					break
				case "clock":
					if (!running) await emulation.clock()
					break
				case "tick":
					if (!running) await emulation.step("t-state")
					break
			}
		} catch (error) {
			reportError(error)
		} finally {
			controlling = false
		}
	}
	const dirty = $derived(editorDocument !== savedSource)
	$effect(() => {
		writePreferences({ execution: { ...executionSettings, frequency: Number(executionSpeed) }, assembler, executionMode, executionSpeed, busCollapsed, cpuCollapsed })
	})
	$effect(() => {
		const name = activeDraft?.title ?? "Untitled"
		document.title = `${dirty ? "• " : ""}${name} — Z80 LAB`
	})

    const activeDraft = $derived(drafts.documents.find(d => d.id === drafts.activeId))
    $effect(() => {
        if (!fileBusy && drafts.activeId) {
            const id = drafts.activeId
            const source = editorDocument
            untrack(() => draftWriter.schedule(id, source))
        }
    })
    async function flushDraft(): Promise<void> {
        if (!draftReady || !drafts.activeId) throw new Error("Draft recovery is not ready")
        draftWriter.schedule(drafts.activeId, editorDocument)
        await draftWriter.flush()
    }
    function applyDrafts(workspace: DraftWorkspace): void {
        drafts = workspace
        const active = workspace.documents.find(d => d.id === workspace.activeId)
        if (!active) throw new Error("No active draft")
        filePath = active.conflict ? null : active.path
        savedSource = active.savedSource
        editDocument(active.source)
        diagnostics = []
        buildError = false
        documentRevision++
    }
    async function restoreEditor(): Promise<void> {
        project = await window.files.restoreProject()
        applyDrafts(await window.files.restoreDrafts(readEditorSession()))
        draftReady = true
    }
    async function refreshDrafts(): Promise<void> {
        applyDrafts(await window.files.getDrafts())
    }
    async function openDraft(id: string): Promise<void> {
        if (fileBusy || building) return
        fileBusy = true
        try {
            await flushDraft()
            applyDrafts(await window.files.activateDraft(id))
            draftsOpen = false
        } catch (error) { reportError(error) }
        finally { fileBusy = false; await tick(); layout.focusEditor() }
    }
    async function removeDraft(id: string): Promise<void> {
        if (fileBusy || building) return
        fileBusy = true
        try { await flushDraft(); applyDrafts(await window.files.removeDraft(id)) }
        catch (error) { reportError(error) }
        finally { fileBusy = false }
    }
    async function showDrafts(): Promise<void> {
        if (fileBusy || building) return
        fileBusy = true
        try { await flushDraft(); drafts = await window.files.getDrafts(); draftsOpen = true }
        catch (error) { reportError(error) }
        finally { fileBusy = false }
    }

	async function saveCurrent(saveAs = false): Promise<boolean> {
		await flushDraft()
		const source = editorDocument
		const path = await window.files.save(source, saveAs)
		if (!path) return false
		filePath = path
		savedSource = source
        drafts = await window.files.getDrafts()
		buildError = false
		buildMessage = `Saved ${path}`
        if(project) { try { project=await window.files.refreshProject() } catch(error) { reportError(error) } }
		return true
	}

    async function openFolder(): Promise<void> {
        if(fileBusy || building)return
        fileBusy=true
        try {
            await flushDraft()
            const opened=await window.files.openFolder()
            if(opened){
                project=opened;sidebar.value=true
                if(opened.entry) await window.files.openProjectFile(opened.entry)
                else await window.files.newFile()
                await refreshDrafts()
            }
        } catch(error){reportError(error)} finally{fileBusy=false}
    }
    async function refreshProject(): Promise<void> {
        if(fileBusy || building)return
        fileBusy=true
        try { project=await window.files.refreshProject() } catch(error){reportError(error)} finally{fileBusy=false}
    }
    async function openProjectFile(path: string): Promise<void> {
        if(fileBusy || building || path===projectFile)return
        fileBusy=true
        try { await flushDraft(); await window.files.openProjectFile(path); await refreshDrafts() }
        catch(error){reportError(error)} finally{fileBusy=false;await tick();layout.focusEditor()}
    }
    async function newProject(): Promise<void> {
        if(fileBusy || building)return
        fileBusy=true
        try {
            await flushDraft()
            const created=await window.files.newProject()
            if(created){project=created;sidebar.value=true;await window.files.openProjectFile('main.asm');await refreshDrafts()}
        } catch(error){reportError(error)} finally{fileBusy=false}
    }
    function projectAction(action: ProjectAction,path: string): void {
        if(fileBusy || building)return
        if(action==='new-file'||action==='new-folder'||action==='rename') {
            nameDialog={action,path,initial:action==='rename' ? path.split('/').at(-1)! : action==='new-file' ? 'new.asm' : 'new-folder'}
        } else void performProjectAction(action,path).catch(reportError)
    }
    async function performProjectAction(action: ProjectAction,path: string,name?: string): Promise<void> {
        if(fileBusy || building)throw new Error('File operation is busy')
        fileBusy=true
        try {
            await flushDraft()
            const result=await window.files.projectAction(action,path,name)
            project=result.project
            if(action==='rename'||action==='trash') await refreshDrafts()
            if(result.created && /\.(asm|inc|z80|s|txt|md|json)$/i.test(result.created)) { await window.files.openProjectFile(result.created); await refreshDrafts() }
        } finally{fileBusy=false}
    }
	async function fileAction(command: "new" | "open" | "save" | "save-as"): Promise<void> {
		if (fileBusy) return
		fileBusy = true
		try {
			if (command === "save" || command === "save-as") {
				await saveCurrent(command === "save-as")
				return
			}
			await flushDraft()
			if (command === "open") {
				const file = await window.files.open()
				if (file) await refreshDrafts()
			} else {
				await window.files.newFile()
				await refreshDrafts()
			}
		} catch (error) {
			reportError(error)
		} finally {
			fileBusy = false
			await tick()
			layout.focusEditor()
		}
	}
	async function pasteExample(example: AsmExample): Promise<void> {
		if (fileBusy) return
		fileBusy = true
		try {
            await flushDraft()
			await window.files.newFile()
			await refreshDrafts()
			editDocument(example.source)
            await flushDraft()
			examplesOpen = false
		} catch (error) {
			reportError(error)
		} finally {
			fileBusy = false
			await tick()
			layout.focusEditor()
		}
	}
	import TopBar from "./components/TopBar.svelte"
	import Layout from "./layout/layout.svelte"
</script>

<svelte:window onkeydowncapture={handleShortcut} />

<div class="app-shell">
    {#if draftError}<div role="alert" class="draft-notice">Draft recovery could not be saved: {draftError}</div>{/if}
    {#if activeDraft?.conflict}<div role="status" class="draft-notice">{activeDraft.conflict}</div>{/if}
	{#if window.desktop.platform === "darwin"}
		<div class="window-titlebar">
			<span>{dirty ? "• " : ""}{activeDraft?.title ?? "Untitled"} — Z80 LAB</span>
		</div>
	{/if}
	<TopBar
        ondrafts={() => { void showDrafts() }}
        onfolder={() => { void openFolder() }}
        onnewproject={() => { void newProject() }}
        oncloseproject={() => projectAction('close','')}
        hasProject={!!project}
        onsave={() => { void fileAction('save') }}
        onsaveas={() => { void fileAction('save-as') }}
        buildAvailable={!(project && !project.entry && (projectFile !== null || filePath === null))}
		onhardware={() => {
			hardwareOpen = true
		}}
		onsettings={() => {
			settingsOpen = true
		}}
		{fileBusy}
		onnew={() => {
			if(project)projectAction('new-file','');else void fileAction("new")
		}}
		onopen={() => {
			void fileAction("open")
		}}
		{building}
		{ready}
		{running}
		{controlling}
		bind:executionMode
		loaded={!!loadedProgram}
		executionSpeed={executionSpeed}
		onspeedchange={(value) => { void changeSpeed(value) }}
		onaction={action}
		onexamples={() => {
			examplesOpen = true
		}}
		oninstructions={() => {
			instructionsOpen = true
		}}
		onabout={() => { aboutOpen = true }}
		onasciitable={() => {
			asciiTableOpen = true
		}}
	/>
	<main class="project-workspace">
        {#if sidebar.value}
            {#key project?.root ?? 'empty'}<ProjectSidebar {project} active={projectFile} {dirty} disabled={fileBusy || building}
                onfolder={() => { void openFolder() }} onrefresh={() => { void refreshProject() }}
                onopen={(path) => { void openProjectFile(path) }} onaction={projectAction} />{/key}
        {/if}
        <div class="workspace-content">
		<Layout flagTracking={execution?.flagTracking} flagChanges={execution?.flagChanges}
            includeFiles={project && projectFile !== null ? project.entries.filter(entry => !entry.directory).map(entry => entry.path) : []}
            activeFile={projectFile ?? "main.asm"}
            diagnosticFile={projectFile && project?.entry !== projectFile ? projectFile : "main.asm"}
			devices={execution?.devices}
			interruptEnabled={ready && !!loadedProgram && !building && !controlling && !fileBusy}
			oninterrupt={(nonMaskable) => { void requestInterrupt(nonMaskable) }}
			ondeviceinput={(id, event) => { void emulation?.deviceInput(id, event).catch(reportError) }}
			{canGoToSource}
			ongotosource={goToSource}
			{sourceIndex}
			{executionLine}
			{running}
			bind:this={layout}
			bind:busCollapsed
			bind:cpuCollapsed
			readonly={fileBusy || !draftReady}
			onsave={() => {
				void fileAction("save")
			}}
			doc={editorDocument}
			revision={documentRevision}
			ondocchange={editDocument}
			{memoryRevision}
			{pageRevisions}
			{activity}
			{memory}
			{cpu}
			bus={execution?.bus}
			{diagnostics}
			{buildMessage}
			{buildError}
		/>
        </div>
	</main>
	<footer class="execution-status" aria-label="Execution status">
        <button type="button" class="sidebar-toggle" aria-label="Toggle project sidebar" aria-pressed={sidebar.value} title={shortcutTitle('sidebar',window.desktop.platform==='darwin')} onclick={() => {sidebar.value=!sidebar.value}}><PanelLeft size={13}/></button>
        <span>{project && (projectFile !== null || filePath === null) ? `${project.name} · main.asm${project.entry ? '' : ' missing'}` : filePath ? 'Single file' : 'Untitled'}</span>
		<span>{executionSettings.environment === 'main' ? 'Main Thread' : 'Web Worker'}</span>
		<span>Target {executionRate(Number(executionSpeed), "t-state")}</span>
		<span>Actual {executionRate(running ? Math.round(metrics?.actualFrequency ?? 0) : 0, "t-state")}</span>
		<span>{executionSettings.refreshRate} Hz UI limit · {refreshMode.value === "auto" ? "Auto" : "Manual"}</span>
	</footer>
</div>
{#if draftsOpen}<RecentDrafts {drafts} busy={fileBusy || building} onselect={openDraft} onremove={removeDraft} onclose={() => { draftsOpen = false }} />{/if}
{#if nameDialog}<ProjectNameDialog title={nameDialog.action === 'rename' ? 'Rename' : nameDialog.action === 'new-file' ? 'New File' : 'New Folder'} initial={nameDialog.initial} onsubmit={(name) => performProjectAction(nameDialog!.action,nameDialog!.path,name)} onclose={() => { nameDialog=null }} />{/if}
{#if examplesOpen}<ExamplesModal
		onpaste={pasteExample}
		onclose={() => {
			examplesOpen = false
		}}
	/>{/if}

{#if hardwareOpen}<HardwareModal
		{canGoToSource}
		ongotosource={goToSource}
		program={loadedProgram}
		{sourceIndex}
		filename={loadedFilename}
		sourceChanged={builtEditorSource !== editorDocument || loadedPath !== filePath}
		{building}
		canBuild={ready && !building && !controlling && !fileBusy}
		onbuild={() => {
			void build()
		}}
		onclose={() => {
			hardwareOpen = false
		}}
	/>{/if}

{#if settingsOpen}<SettingsModal
		execution={{ ...executionSettings, frequency: Number(executionSpeed) }}
		{executionMode}
		onexecution={configureExecution}
        refreshMode={refreshMode.value}
        manualRefreshRate={manualRefresh.value}
        display={currentDisplay}
		bind:assembler
		disabled={building}
		onclose={() => {
			settingsOpen = false
		}}
	/>{/if}

{#if instructionsOpen}<InstructionsModal
		onclose={() => {
			instructionsOpen = false
		}}
	/>{/if}

{#if aboutOpen}<AboutModal onclose={() => { aboutOpen = false }} />{/if}
{#if asciiTableOpen}<AsciiTableModal
		onclose={() => {
			asciiTableOpen = false
		}}
	/>{/if}

<style>
    .draft-notice { padding: 5px 10px; font-size: 12px; color: var(--error); background: var(--editor-background); border-bottom: 1px solid var(--border); }
    .sidebar-toggle {display:inline-flex;align-items:center;padding:0 4px;border: 1px solid transparent;background:transparent;color:var(--text-placeholder);cursor:pointer}
    .sidebar-toggle[aria-pressed="true"] {color:var(--text-accent)}
    .sidebar-toggle:focus-visible { outline:none; border-color:var(--border-focused); }
    .project-workspace { display:flex; min-width:0; }
    .workspace-content { flex:1; min-width:0; height:100%; }
	.window-titlebar {
		-webkit-app-region: drag;
		app-region: drag;
		height: 38px;
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0 88px;
		background: var(--toolbar-background);
		border-bottom: 1px solid var(--border);
		color: var(--text-placeholder);
		font-size: 12px;
		user-select: none;
	}
	.window-titlebar span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.execution-status { display: flex; gap: 16px; padding: 4px 10px; border-top: 1px solid var(--border); color: var(--text-placeholder); font-size: 11px; }
	.app-shell {
		height: 100dvh;
		display: flex;
		flex-direction: column;
	}
	main {
		flex: 1;
		min-height: 0;
		overflow: hidden;
	}
	:global(body) {
		font-size: 12px;
		line-height: 1.4;
	}
	:global(button),
	:global(input),
	:global(select),
	:global(textarea) {
		font-family: inherit;
	}
	:global(html),
	:global(body) {
		margin: 0;
		height: 100%;
	}

	:global(body) {
		overflow: hidden;
	}
</style>
