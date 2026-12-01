<script lang="ts">
    import { onMount } from "svelte"
    import { X } from "lucide-svelte"
    import { Button } from "@z80/ui"
    import { Marked } from "marked"
    import { highlightCode } from "../lib/highlightCode"
    import guide from "../content/custom-devices.md?raw"

    let { onclose }: { onclose: () => void } = $props()
    let dialog: HTMLDialogElement
    const uid = $props.id()
    // Only bundled documentation is rendered; raw HTML is disabled.
    const markdown = new Marked({ gfm: true, renderer: {
        html: () => "",
        code: ({ text, lang }) => `<pre><code>${highlightCode(text, lang?.split(/\s+/)[0] ?? "")}</code></pre>\n`,
    } })
    const html = markdown.parse(guide, { async: false })
    onMount(() => dialog.showModal())
</script>

<dialog bind:this={dialog} {onclose} aria-labelledby={uid}>
    <header>
        <h2 id={uid}>Custom device yaratish</h2>
        <Button variant="text" size="small" aria-label="Close device guide" onclick={() => dialog.close()}><X size={16} /></Button>
    </header>
    <article class="markdown">{@html html}</article>
</dialog>

<style>
    dialog { box-sizing: border-box; width:min(820px,calc(100vw - 32px)); max-height:calc(100dvh - 32px); padding:0; overflow:hidden; border:1px solid var(--border); border-radius:8px; background:var(--editor-background); color:var(--text); font-size:13px; }
    dialog[open] { display:flex; flex-direction:column; }
    dialog::backdrop { background:transparent; }
    header { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:8px 14px; border-bottom:1px solid var(--border); flex-shrink:0; }
    h2 { margin:0; font-size:14px; font-weight:600; }
    .markdown { padding:4px 20px 20px; overflow:auto; line-height:1.65; overflow-wrap:anywhere; }
    .markdown :global(h1) { font-size:20px; }
    .markdown :global(h2) { margin:24px 0 8px; font-size:16px; }
    .markdown :global(p), .markdown :global(ul) { margin:10px 0; }
    .markdown :global(li) { margin:6px 0; }
    .markdown :global(code) { padding:2px 4px; border-radius:3px; background:var(--element-background); font:12px/1.6 ui-monospace,monospace; }
    .markdown :global(pre) { padding:12px; overflow:auto; border:1px solid var(--border); border-radius:5px; background:var(--element-background); }
    .markdown :global(.token.comment), .markdown :global(.token.prolog) { color:var(--syntax-comment-color); }
    .markdown :global(.token.keyword), .markdown :global(.token.boolean) { color:var(--syntax-keyword-color); }
    .markdown :global(.token.directive), .markdown :global(.token.attr-name) { color:var(--syntax-preproc-color); }
    .markdown :global(.token.register) { color:var(--syntax-variable-special-color); }
    .markdown :global(.token.label) { color:var(--syntax-label-color); }
    .markdown :global(.token.number) { color:var(--syntax-number-color); }
    .markdown :global(.token.string), .markdown :global(.token.attr-value) { color:var(--syntax-string-color); }
    .markdown :global(.token.operator) { color:var(--syntax-operator-color); }
    .markdown :global(.token.punctuation) { color:var(--syntax-punctuation-delimiter-color); }
    .markdown :global(.token.function) { color:var(--syntax-function-color); }
    .markdown :global(.token.class-name), .markdown :global(.token.builtin), .markdown :global(.token.tag) { color:var(--syntax-keyword-color); }
    .markdown :global(pre code) { padding:0; background:transparent; white-space:pre; }
</style>
