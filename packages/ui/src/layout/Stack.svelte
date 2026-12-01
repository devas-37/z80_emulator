<script lang="ts">
  import type { LayoutProps, Responsive } from './types';
  import { responsive, spacing, styles } from './types';
  interface Props extends LayoutProps {
    direction?: Responsive<'row' | 'column' | 'row-reverse' | 'column-reverse'>;
    spacing?: Responsive<number | string>;
    alignItems?: string;
    justifyContent?: string;
    flexWrap?: 'nowrap' | 'wrap' | 'wrap-reverse';
  }
  let { children, direction = 'column', spacing: gap = 0, alignItems, justifyContent, flexWrap = 'nowrap', sx, style, class: className = '', ...rest }: Props = $props();
</script>

<div {...rest} class="stack {className}" style={`${responsive('direction', direction)};${responsive('gap', gap, spacing)};${styles({ alignItems, justifyContent, flexWrap, ...sx }, style)}`}>
  {@render children?.()}
</div>

<style>
  .stack { display: flex; min-width: 0; flex-direction: var(--direction-xs, column); gap: var(--gap-xs, 0); }
  @media (min-width: 600px) { .stack { flex-direction: var(--direction-sm, var(--direction-xs, column)); gap: var(--gap-sm, var(--gap-xs, 0)); } }
  @media (min-width: 900px) { .stack { flex-direction: var(--direction-md, var(--direction-sm, var(--direction-xs, column))); gap: var(--gap-md, var(--gap-sm, var(--gap-xs, 0))); } }
  @media (min-width: 1200px) { .stack { flex-direction: var(--direction-lg, var(--direction-md, var(--direction-sm, var(--direction-xs, column)))); gap: var(--gap-lg, var(--gap-md, var(--gap-sm, var(--gap-xs, 0)))); } }
  @media (min-width: 1536px) { .stack { flex-direction: var(--direction-xl, var(--direction-lg, var(--direction-md, var(--direction-sm, var(--direction-xs, column))))); gap: var(--gap-xl, var(--gap-lg, var(--gap-md, var(--gap-sm, var(--gap-xs, 0))))); } }
</style>
