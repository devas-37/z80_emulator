<script lang="ts">
  import type { LayoutProps, Responsive } from './types';
  import { responsive, spacing, styles } from './types';
  interface Props extends LayoutProps {
    container?: boolean;
    columns?: Responsive<number>;
    size?: Responsive<number | 'auto'>;
    spacing?: Responsive<number | string>;
    rowSpacing?: Responsive<number | string>;
    columnSpacing?: Responsive<number | string>;
    alignItems?: string;
    justifyContent?: string;
  }
  let { children, container = false, columns = 12, size = 'auto', spacing: gap = 0, rowSpacing, columnSpacing, alignItems, justifyContent, sx, style, class: className = '', ...rest }: Props = $props();
  function span(value: number | 'auto'): string {
    return typeof value === 'number' ? `span ${Math.max(1, Math.floor(value))}` : 'auto';
  }
</script>

<div {...rest} class="grid {className}" class:container style={`${responsive('columns', columns)};${responsive('span', size, span)};${responsive('row-gap', rowSpacing ?? gap, spacing)};${responsive('column-gap', columnSpacing ?? gap, spacing)};${styles({ alignItems, justifyContent, ...sx }, style)}`}>
  {@render children?.()}
</div>

<style>
  .grid { min-width: 0; box-sizing: border-box; --active-columns: var(--columns-xs, 12); --active-span: var(--span-xs, auto); --active-row-gap: var(--row-gap-xs, 0); --active-column-gap: var(--column-gap-xs, 0); grid-column: var(--active-span); }
  .container { display: grid; grid-template-columns: repeat(var(--active-columns), minmax(0, 1fr)); row-gap: var(--active-row-gap); column-gap: var(--active-column-gap); }
  @media (min-width: 600px) { .grid { --active-columns: var(--columns-sm, var(--columns-xs, 12)); --active-span: var(--span-sm, var(--span-xs, auto)); --active-row-gap: var(--row-gap-sm, var(--row-gap-xs, 0)); --active-column-gap: var(--column-gap-sm, var(--column-gap-xs, 0)); } }
  @media (min-width: 900px) { .grid { --active-columns: var(--columns-md, var(--columns-sm, var(--columns-xs, 12))); --active-span: var(--span-md, var(--span-sm, var(--span-xs, auto))); --active-row-gap: var(--row-gap-md, var(--row-gap-sm, var(--row-gap-xs, 0))); --active-column-gap: var(--column-gap-md, var(--column-gap-sm, var(--column-gap-xs, 0))); } }
  @media (min-width: 1200px) { .grid { --active-columns: var(--columns-lg, var(--columns-md, var(--columns-sm, var(--columns-xs, 12)))); --active-span: var(--span-lg, var(--span-md, var(--span-sm, var(--span-xs, auto)))); --active-row-gap: var(--row-gap-lg, var(--row-gap-md, var(--row-gap-sm, var(--row-gap-xs, 0)))); --active-column-gap: var(--column-gap-lg, var(--column-gap-md, var(--column-gap-sm, var(--column-gap-xs, 0)))); } }
  @media (min-width: 1536px) { .grid { --active-columns: var(--columns-xl, var(--columns-lg, var(--columns-md, var(--columns-sm, var(--columns-xs, 12))))); --active-span: var(--span-xl, var(--span-lg, var(--span-md, var(--span-sm, var(--span-xs, auto))))); --active-row-gap: var(--row-gap-xl, var(--row-gap-lg, var(--row-gap-md, var(--row-gap-sm, var(--row-gap-xs, 0))))); --active-column-gap: var(--column-gap-xl, var(--column-gap-lg, var(--column-gap-md, var(--column-gap-sm, var(--column-gap-xs, 0))))); } }
</style>
