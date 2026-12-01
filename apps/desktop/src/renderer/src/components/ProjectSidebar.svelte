<script lang="ts">
    import { FolderOpen, Folder, FileCode, File, RefreshCw, ChevronDown, ChevronRight } from 'lucide-svelte'
    import { Button } from '@z80/ui'
    import { persisted } from '../state/persisted.svelte'
    import type { ProjectSnapshot, ProjectAction } from '../../../shared/project'
    import { isProjectTextFile } from '../../../shared/project'
    import { untrack, tick } from 'svelte'
    let { project, active, dirty = false, disabled = false, onfolder, onrefresh, onopen, onaction }: {
        project: ProjectSnapshot | null; active: string | null; dirty?: boolean; disabled?: boolean
        onfolder: () => void; onrefresh: () => void; onopen: (path: string) => void; onaction: (action: ProjectAction, path: string) => void
    } = $props()
    const uid=$props.id()
    let context=$state<{path:string;directory:boolean;x:number;y:number}|null>(null)
    async function openContext(event:MouseEvent,path='',directory=true){
        event.preventDefault();event.stopPropagation();if(disabled||!project)return
        context={path,directory,x:Math.max(8,Math.min(event.clientX,window.innerWidth-210)),y:Math.max(8,Math.min(event.clientY,window.innerHeight-310))}
        await tick();document.getElementById(`${uid}-menu`)?.querySelector<HTMLButtonElement>("button")?.focus()
    }
    function choose(action:ProjectAction|'open'|'refresh'){
        if(!context)return
        const target=context;context=null
        if(action==='open'){onopen(target.path);return}
        if(action==='refresh'){onrefresh();return}
        const parent=target.directory?target.path:target.path.split('/').slice(0,-1).join('/')
        onaction(action,action==='new-file'||action==='new-folder'?parent:target.path)
    }
    function menuKey(event:KeyboardEvent){
        const items=[...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button')]
        const index=items.indexOf(document.activeElement as HTMLButtonElement)
        if(event.key==='Escape'){context=null;event.preventDefault();return}
        const next=event.key==='ArrowDown'?(index+1)%items.length:event.key==='ArrowUp'?(index+items.length-1)%items.length:event.key==='Home'?0:event.key==='End'?items.length-1:-1
        if(next>=0){event.preventDefault();items[next]?.focus()}
    }
    const collapsed = persisted(`project.${untrack(()=>project?.root ?? 'empty')}.collapsed`, [] as string[], (value): value is string[] => Array.isArray(value) && value.every((item)=>typeof item==='string'))
    const visible = $derived((project?.entries ?? []).filter((entry)=>{
        const parts=entry.path.split('/');parts.pop()
        return !parts.some((_,index)=>collapsed.value.includes(parts.slice(0,index+1).join('/')))
    }))
    function toggle(path: string) { collapsed.value = collapsed.value.includes(path) ? collapsed.value.filter((item)=>item!==path) : [...collapsed.value,path] }
</script>

<svelte:window onpointerdown={(event)=>{if(context && event.target instanceof Element && !event.target.closest('.project-context'))context=null}} onkeydown={(event)=>{if(event.key==='Escape')context=null}} />
<aside aria-label="Project files" oncontextmenu={(event)=>{void openContext(event)}}>
    <header><strong>Project</strong><div>
        <Button variant="text" size="small" title="Open folder" aria-label="Open folder" {disabled} onclick={onfolder}><FolderOpen size={14}/></Button>
        <Button variant="text" size="small" title="Refresh project files" aria-label="Refresh project files" disabled={disabled || !project} onclick={onrefresh}><RefreshCw size={13}/></Button>
    </div></header>
    {#if project}
        <p class="root" title={project.root}><Folder size={14}/>{project.name}</p>
        <p class="entry">Entry: main.asm{#if !project.entry}<span class="missing">Not found — create it manually</span>{/if}</p>
        <nav aria-label="Project file browser">
            {#each visible as entry (entry.path)}
                <button type="button" class:active={active===entry.path} class:directory={entry.directory}
                    style:padding-left={`${10 + (entry.path.split('/').length-1)*12}px`}
                    disabled={disabled}
                    aria-expanded={entry.directory ? !collapsed.value.includes(entry.path) : undefined}
                    aria-current={active===entry.path ? 'page' : undefined}
                    title={entry.path} aria-label={entry.path} oncontextmenu={(event)=>{void openContext(event,entry.path,entry.directory)}} onclick={()=>entry.directory ? toggle(entry.path) : isProjectTextFile(entry.path) && onopen(entry.path)}>
                    {#if entry.directory}{#if collapsed.value.includes(entry.path)}<ChevronRight size={12}/>{:else}<ChevronDown size={12}/>{/if}<Folder size={13}/>
                    {:else if isProjectTextFile(entry.path)}<FileCode size={13}/>{:else}<File size={13}/>{/if}
                    <span>{entry.path.split('/').at(-1)}</span>
                    {#if entry.path===project.entry}<small>entry</small>{/if}
                    {#if dirty && active===entry.path}<span aria-label="Unsaved changes">•</span>{/if}
                </button>
            {/each}
        </nav>
    {:else}<div class="empty"><p>Open a folder to browse your ASM project and include files.</p><Button size="small" variant="outlined" {disabled} onclick={onfolder}>Open Folder</Button></div>{/if}
</aside>
{#if context}
    <div id={`${uid}-menu`} class="project-context" role="menu" aria-label="Project actions" tabindex="-1" style:left={`${context.x}px`} style:top={`${context.y}px`} onkeydown={menuKey}>
        {#if context.path && !context.directory && isProjectTextFile(context.path)}<button role="menuitem" onclick={()=>choose('open')}>Open</button>{/if}
        <button role="menuitem" onclick={()=>choose('new-file')}>New File…</button>
        <button role="menuitem" onclick={()=>choose('new-folder')}>New Folder…</button>
        {#if context.path}
            <button role="menuitem" onclick={()=>choose('rename')}>Rename…</button>
            <button role="menuitem" onclick={()=>choose('trash')}>Move to Trash</button>
        {/if}
        <button role="menuitem" onclick={()=>choose('copy-path')}>Copy Relative Path</button>
        <button role="menuitem" onclick={()=>choose('reveal')}>Reveal in File Manager</button>
        <button role="menuitem" onclick={()=>choose('refresh')}>Refresh</button>
        {#if !context.path}<button role="menuitem" onclick={()=>choose('close')}>Close Project</button>{/if}
    </div>
{/if}

<style>
    .project-context {position:fixed;z-index:1000;width:200px;padding:4px;border:1px solid var(--border);border-radius:6px;background:var(--elevated-surface-background);box-shadow:0 6px 20px #0003}
    .project-context button {display:block;width:100%;padding:6px 10px;border: 1px solid transparent;border-radius:3px;background:transparent;color:var(--text);text-align:left;font:12px inherit;cursor:pointer}
    .project-context button:hover,.project-context button:focus-visible{background:var(--element-hover);outline:none}
    aside { width:220px; min-width:180px; max-width:35vw; height:100%; display:flex; flex-direction:column; border-right:1px solid var(--border); background:var(--surface-background); color:var(--text); font-size:12px; }
    header { display:flex; justify-content:space-between; align-items:center; padding:6px 8px; border-bottom:1px solid var(--border); }
    header > div { display:flex; gap:2px; }
    header :global(.button) { padding:4px; }
    .root { display:flex; align-items:center; gap:6px; margin:10px; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
    .entry { display:grid; gap:5px; margin:0 10px 10px; color:var(--text-placeholder); font-size:10px; }
    .missing {color:var(--text-placeholder)}
    nav { flex:1; min-height:0; overflow:auto; }
    nav button { display:flex; align-items:center; gap:5px; width:100%; padding:6px 8px; border: 1px solid transparent; background:transparent; color:var(--text); text-align:left; font:inherit; cursor:pointer; }
    nav button:hover { background:var(--element-hover); }
    nav button.active { background:var(--element-selected); color:var(--text-accent); }
    nav button:disabled { opacity:0.5; cursor:default; }
    nav button span:first-of-type { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    nav button :global(svg) { flex-shrink:0; }
    small { margin-left:auto; color:var(--text-placeholder); font-size:9px; }
    .empty { padding:12px; color:var(--text-placeholder); line-height:1.5; }
    button:focus-visible,select:focus-visible { outline: none; border-color: var(--border-focused);  }
</style>
