<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';
  interface Props extends Omit<HTMLInputAttributes, 'size'> {
    label?: string;
    helperText?: string;
    error?: boolean;
    fullWidth?: boolean;
    size?: 'small' | 'medium';
  }
  const uid = $props.id();
  let { value = $bindable(''), id = uid, label, helperText, error = false, fullWidth = false, size = 'medium', class: className = '', 'aria-describedby': describedBy, ...rest }: Props = $props();
</script>

<div class="field {className}" class:full-width={fullWidth} class:error>
  {#if label}<label for={id}>{label}</label>{/if}
  <input {...rest} {id} bind:value class:small={size === 'small'} aria-invalid={error || rest['aria-invalid']} aria-describedby={[describedBy, helperText ? `${id}-helper` : undefined].filter(Boolean).join(' ') || undefined} />
  {#if helperText}<span id={`${id}-helper`} class="helper">{helperText}</span>{/if}
</div>

<style>
  .field { display: inline-flex; flex-direction: column; gap: 6px; color: var(--text, #1f2328); min-width: 0; }
  .full-width { display: flex; width: 100%; }
  label { font-size: 12px; font-weight: 500; }
  input { box-sizing: border-box; width: 100%; min-width: 0; padding: 5px 8px; font: inherit; font-size: 12px; border: 1px solid var(--border, #d1d9e0); border-radius: 6px; color: inherit; background: var(--editor-background, #fff); }
  input::placeholder { color: var(--text-placeholder, #59636e); }
  input:focus-visible { outline: none; border-color: var(--border-focused);  }
  input:disabled { opacity: .5; cursor: not-allowed; background: var(--element-disabled, #eff2f5); }
  .small { padding: 4px 8px; font-size: 12px; }
  .helper { font-size: 12px; color: var(--text-placeholder, #59636e); }
  .error input { border-color: var(--error, #d1242f); }
  .error .helper { color: var(--error, #d1242f); }
</style>
