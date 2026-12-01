<script module lang="ts">
  export type { Placement } from '@floating-ui/dom';
</script>

<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import { autoUpdate, computePosition, offset, flip, shift, size, type Placement } from '@floating-ui/dom';
  interface Props {
    open?: boolean;
    trigger?: Snippet;
    anchor?: HTMLButtonElement;
    children?: Snippet<[{ close: () => void }]>;
    placement?: Placement;
    gap?: number;
    matchWidth?: boolean;
    disabled?: boolean;
    label?: string;
    triggerProps?: HTMLButtonAttributes;
    role?: 'dialog' | 'presentation';
    class?: string;
  }
  const uid = $props.id();
  let { open = $bindable(false), anchor = $bindable<HTMLButtonElement>(), trigger, children, placement = 'bottom-start', gap = 6, matchWidth = false, disabled = false, label, triggerProps = {}, role = 'dialog', class: className = '' }: Props = $props();
  let panel = $state<HTMLDivElement>();
  let position = $state('position:fixed;visibility:hidden');

  function close(): void { open = false; anchor?.focus(); }
  function portal(node: HTMLElement) {
    (anchor?.closest('dialog') ?? document.body).appendChild(node);
    return { destroy() { node.remove(); } };
  }

  $effect(() => {
    if (!open || !panel || !anchor) return;
    const reference = anchor;
    const floating = panel;
    let active = true;
    const update = () => {
      void computePosition(reference, floating, {
        placement, strategy: 'fixed', middleware: [offset(gap), flip(), shift({ padding: 8 }), size({ padding: 8, apply({ availableHeight, availableWidth, rects, elements }) {
          Object.assign(elements.floating.style, { maxHeight: `${Math.max(0, availableHeight)}px`, maxWidth: `${Math.max(0, availableWidth)}px`, minWidth: matchWidth ? `${Math.min(rects.reference.width, Math.max(0, availableWidth))}px` : '' });
        } })],
      }).then(({ x, y }) => { if (active) position = `position:fixed;left:${x}px;top:${y}px`; });
    };
    const cleanup = autoUpdate(reference, floating, update);
    if (role === 'dialog') void tick().then(() => {
      if (!active) return;
      const first = floating.querySelector<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]');
      (first ?? floating).focus();
    });
    function outside(event: PointerEvent) {
      if (!event.composedPath().includes(reference) && !event.composedPath().includes(floating)) open = false;
    }
    function keyboard(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); close(); }
    }
    function focusOutside(event: FocusEvent) {
      if (!reference.contains(event.target as Node) && !floating.contains(event.target as Node)) open = false;
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', keyboard);
    document.addEventListener('focusin', focusOutside);
    return () => {
      active = false;
      position = 'position:fixed;visibility:hidden';
      cleanup();
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', keyboard);
      document.removeEventListener('focusin', focusOutside);
    };
  });
</script>

{#if trigger}
<button {...triggerProps} type="button" bind:this={anchor} disabled={disabled || triggerProps.disabled} aria-haspopup={triggerProps['aria-haspopup'] ?? (role === 'dialog' ? 'dialog' : 'listbox')} aria-expanded={open} aria-controls={triggerProps['aria-controls'] ?? (open ? uid : undefined)} onclick={(event) => { triggerProps.onclick?.(event); if (!event.defaultPrevented) open = !open; }}>
  {@render trigger()}
</button>
{/if}
{#if open}
  <div use:portal bind:this={panel} id={uid} {role} tabindex="-1" aria-label={label} class="popover {className}" style={position}>
    {@render children?.({ close })}
  </div>
{/if}

<style>
  button { display: inline-flex; align-items: center; justify-content: space-between; gap: 8px; padding: 5px 8px; border: 1px solid var(--border, #d1d9e0); border-radius: 6px; color: var(--text, #1f2328); background: var(--background, #fff); font: inherit; font-size: 12px; line-height: 1.4; cursor: pointer; }
  button:hover:not(:disabled) { background: var(--element-hover, #818b981f); }
  button:disabled { opacity: .5; cursor: not-allowed; }
  button:focus-visible { outline: none; border-color: var(--border-focused);  }
  .popover { font-size: 12px; line-height: 1.4; z-index: 1000; box-sizing: border-box; overflow: auto; padding: 8px; border: 1px solid var(--border, #d1d9e0); border-radius: 8px; background: var(--elevated-surface-background, #fff); color: var(--text, #1f2328); box-shadow: 0 8px 24px #0003; }
</style>
