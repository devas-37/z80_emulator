<script module lang="ts">
	import type { Transaction, Extension } from "@codemirror/state"
	import { EditorView } from "@codemirror/view"
	import type { HTMLAttributes } from "svelte/elements"

	export { minimalSetup, basicSetup } from "codemirror"

	export interface CodeMirrorChange {
		view: EditorView
		trs: readonly Transaction[]
	}

	export interface CodeMirrorProps extends Omit<HTMLAttributes<HTMLDivElement>, "children" | "onchange"> {
		view?: EditorView | null
		/** Initial or replacement text. Undefined leaves the document unchanged. */
		doc?: string
		extensions?: Extension
		verbose?: boolean
		onchange?: (event: CodeMirrorChange) => void
		onupdate?: (transactions: readonly Transaction[]) => void
	}
</script>

<script lang="ts">
	import { onMount, untrack } from "svelte"
	import { StateEffect } from "@codemirror/state"
	import { minimalSetup } from "codemirror"
	import type { Subscriber, Unsubscriber } from "svelte/store"

	let {
		view = $bindable(null),
		doc,
		extensions = minimalSetup,
		verbose = false,
		onchange,
		onupdate,
		class: className = "",
		...rest
	}: CodeMirrorProps = $props()

	let host: HTMLDivElement
	let mounted = $state(false)
	let cachedDoc: string | null = null
	const subscribers = new Set<Subscriber<string | null>>()

	function publish(value: string | null): void {
		for (const subscriber of subscribers) subscriber(value)
	}

	function currentDoc(): string | null {
		if (view === null) return null
		return (cachedDoc ??= view.state.doc.toString())
	}

	function setDocument(text: string): void {
		if (!mounted) throw new Error("Cannot set docStore when the component is not mounted.")
		if (view === null) {
			view = new EditorView({
				doc: text,
				extensions,
				parent: host,
				dispatchTransactions(trs, editor) {
					editor.update(trs)
					if (trs.some((transaction) => transaction.docChanged)) {
						cachedDoc = null
						if (subscribers.size) publish(currentDoc())
						onchange?.({ view: editor, trs })
					}
					if (verbose) onupdate?.(trs)
				},
			})
			cachedDoc = text
			publish(text)
		} else if (currentDoc() !== text) {
			view.dispatch({
				changes: { from: 0, to: view.state.doc.length, insert: text },
			})
		}
	}

	/** Lazy readable/writable document store; emits null before initialization. */
	export const docStore = {
		ready: (): boolean => view !== null,
		subscribe(subscriber: Subscriber<string | null>): Unsubscriber {
			subscribers.add(subscriber)
			subscriber(currentDoc())
			return () => {
				subscribers.delete(subscriber)
			}
		},
		set(text: string): void {
			setDocument(text)
		},
	}

	onMount(() => {
		mounted = true
		return () => {
			mounted = false
			view?.destroy()
			view = null
			cachedDoc = null
			publish(null)
			subscribers.clear()
		}
	})

	$effect(() => {
		const text = doc
		if (mounted && text !== undefined) untrack(() => setDocument(text))
	})

	$effect(() => {
		const next = extensions
		const active = mounted
		untrack(() => {
			if (active && view) view.dispatch({ effects: StateEffect.reconfigure.of(next) })
		})
	})
</script>

<div {...rest} class="codemirror {className}" bind:this={host}></div>

<style>
	.codemirror {
		display: contents;
		font-size: 20px;
	}
</style>
