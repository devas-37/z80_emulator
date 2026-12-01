<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { ChevronDown, Check } from 'lucide-svelte';
  import Popover from './Popover.svelte';
  import type { SelectOption } from './types';
  interface Props {
    options: SelectOption[];
    value?: string;
    label?: string;
    placeholder?: string;
    name?: string;
    disabled?: boolean;
    error?: boolean;
    helperText?: string;
    fullWidth?: boolean;
    onchange?: (value: string) => void;
    class?: string;
  }
  const uid = $props.id();
  let { options, value = $bindable(''), label, placeholder = 'Select…', name, disabled = false, error = false, helperText, fullWidth = false, onchange, class: className = '' }: Props = $props();
  let open = $state(false);
  let active = $state(-1);
  let list: HTMLDivElement;
  let search = '';
  let lastSearch = 0;
  const selected = $derived(options.find(option => option.value === value));

  function move(direction: number): void {
    for (let step = 1; step <= options.length; step++) {
      const index = (active + direction * step + options.length) % options.length;
      if (!options[index].disabled) { active = index; break; }
    }
    void tick().then(() => document.getElementById(`${uid}-option-${active}`)?.scrollIntoView({ block: 'nearest' }));
  }
  function choose(index: number, close: () => void): void {
    const option = options[index];
    if (!option || option.disabled) return;
    value = option.value;
    onchange?.(value);
    close();
  }
  function keyboard(event: KeyboardEvent, close: () => void): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); move(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault(); active = event.key === 'Home' ? -1 : 0; move(event.key === 'Home' ? 1 : -1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault(); choose(active, close);
    } else if (event.key === 'Tab') {
      close();
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const now = Date.now(); search = (now - lastSearch > 700 ? '' : search) + event.key.toLocaleLowerCase(); lastSearch = now;
      const index = options.findIndex(option => !option.disabled && option.label.toLocaleLowerCase().startsWith(search));
      if (index >= 0) active = index;
    }
  }
  $effect(() => {
    if (open) {
      untrack(() => {
        active = options.findIndex(option => option.value === value && !option.disabled);
        if (active < 0) active = options.findIndex(option => !option.disabled);
      });
      void tick().then(() => list?.focus());
    }
  });
</script>

<div class="select {className}" class:full-width={fullWidth} class:error>
  {#if label}<label for={uid}>{label}</label>{/if}
  {#if name}<input type="hidden" {name} {value} {disabled} />{/if}
  <Popover bind:open {disabled} matchWidth role="presentation" triggerProps={{
    id: uid, role: 'combobox', 'aria-label': label ?? placeholder, 'aria-haspopup': 'listbox',
    'aria-controls': `${uid}-list`, 'aria-autocomplete': 'none', 'aria-invalid': error,
    'aria-describedby': helperText ? `${uid}-helper` : undefined,
    style: `width:100%;font-size:12px;line-height:1.4`,
    onkeydown: (event) => {
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) { event.preventDefault(); open = true; }
    },
  }}>
    {#snippet trigger()}
      <span class:placeholder={!selected}>{selected?.label ?? placeholder}</span>
      <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" class="select-chevron" />
    {/snippet}
    {#snippet children({ close })}
      <div bind:this={list} id={`${uid}-list`} class="options" role="listbox" aria-label={label ?? placeholder} tabindex="-1" aria-activedescendant={active >= 0 ? `${uid}-option-${active}` : undefined} onkeydown={(event) => keyboard(event, close)}>
        {#each options as option, index (option.value)}
          <button type="button" role="option" id={`${uid}-option-${index}`} aria-selected={option.value === value} disabled={option.disabled} tabindex="-1" class:active={index === active} onclick={() => choose(index, close)} onpointermove={() => { if (!option.disabled) active = index; }}>
            <span>{option.label}</span><span class="checkmark" aria-hidden="true">{#if option.value === value}<Check size={14} />{/if}</span>
          </button>
        {:else}<span class="empty">No options</span>{/each}
      </div>
    {/snippet}
  </Popover>
  {#if helperText}<span id={`${uid}-helper`} class="helper">{helperText}</span>{/if}
</div>

<style>
  .select { display: inline-flex; flex-direction: column; gap: 4px; min-width: 120px; font-size: 12px; color: var(--text, #1f2328); }
  .full-width { display: flex; width: 100%; min-width: 0; }
  label { font-size: 12px; font-weight: 500; }
  .placeholder, .helper, .empty { color: var(--text-placeholder, #59636e); }
  .helper { font-size: 12px; }
  .error .helper { color: var(--error, #d1242f); }
  .select :global([aria-invalid='true']) { border-color: var(--error, #d1242f); }
  .select :global(.select-chevron) { flex-shrink: 0; margin-left: auto; }
  .checkmark { display: inline-flex; width: 14px; }
  .options { font-size: 12px; line-height: 1.4; outline: none; min-width: 120px; }
  .options button { display: flex; justify-content: space-between; gap: 16px; width: 100%; padding: 5px 8px; border: 1px solid transparent; border-radius: 4px; text-align: left; font: inherit; background: transparent; color: inherit; cursor: pointer; }
  .options button.active { background: var(--element-hover, #818b981f); }
  .options button[aria-selected='true'] { color: var(--text-accent, #0969da); }
  .options button:disabled { opacity: .5; cursor: not-allowed; }
  .empty { display: block; padding: 8px; }
</style>
