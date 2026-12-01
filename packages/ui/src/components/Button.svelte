<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  interface Props extends HTMLButtonAttributes {
    children?: Snippet;
    variant?: 'contained' | 'outlined' | 'text';
    size?: 'small' | 'medium' | 'large';
    fullWidth?: boolean;
    loading?: boolean;
  }
  let { children, variant = 'contained', size = 'medium', fullWidth = false, loading = false, disabled = false, type = 'button', class: className = '', ...rest }: Props = $props();
</script>

<button {...rest} {type} disabled={disabled || loading} aria-busy={loading || undefined} class="button {variant} {size} {className}" class:full-width={fullWidth}>
  {#if loading}<span class="spinner" aria-hidden="true"></span>{/if}
  {@render children?.()}
</button>

<style>
  .button { display: inline-flex; justify-content: center; align-items: center; gap: 6px; box-sizing: border-box; border: 1px solid transparent; border-radius: 6px; padding: 5px 10px; font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; background: var(--primary, #006edb); color: #fff; }
  .outlined { background: transparent; color: var(--text-accent, #0969da); border-color: var(--border, #d1d9e0); }
  .text { background: transparent; color: var(--text-accent, #0969da); }
  .button:hover:not(:disabled) { filter: brightness(.92); }
  .outlined:hover:not(:disabled), .text:hover:not(:disabled) { background: var(--element-hover, #818b981f); }
  .button:focus-visible { outline: none; border-color: var(--border-focused);  }
  .button:disabled { opacity: .5; cursor: not-allowed; }
  .small { padding: 4px 10px; font-size: 12px; }
  .large { padding: 12px 22px; }
  .full-width { width: 100%; }
  .spinner { width: 12px; height: 12px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: spin .7s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spinner { animation: none; } }
</style>
