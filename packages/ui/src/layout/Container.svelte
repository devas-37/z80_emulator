<script lang="ts">
  import type { LayoutProps, Breakpoint } from './types';
  import { styles } from './types';
  interface Props extends LayoutProps {
    maxWidth?: Breakpoint | false;
    disableGutters?: boolean;
    fixed?: boolean;
  }
  let { children, maxWidth = 'lg', disableGutters = false, fixed = false, sx, style, class: className = '', ...rest }: Props = $props();
  const widths = { xs: '444px', sm: '600px', md: '900px', lg: '1200px', xl: '1536px' };
</script>

<div {...rest} class="container {className}" class:gutters={!disableGutters} class:fixed style={`--limit:${maxWidth === false ? 'none' : widths[maxWidth]};${styles(sx, style)}`}>
  {@render children?.()}
</div>

<style>
  .container { box-sizing: border-box; width: 100%; margin-inline: auto; max-width: var(--limit); }
  .gutters { padding-inline: 16px; }
  @media (min-width: 600px) { .gutters { padding-inline: 24px; } .fixed { width: min(100%, 600px); } }
  @media (min-width: 900px) { .fixed { width: min(100%, 900px); } }
  @media (min-width: 1200px) { .fixed { width: min(100%, 1200px); } }
  @media (min-width: 1536px) { .fixed { width: min(100%, 1536px); } }
</style>
