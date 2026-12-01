<script lang="ts">
  import type { LayoutProps } from './types';
  import { styles } from './types';
  interface Props extends LayoutProps { component?: keyof HTMLElementTagNameMap }
  let { component = 'div', children, sx, style, ...rest }: Props = $props();
</script>

<svelte:element this={component} {...rest} style={styles(sx, style)}>
  {@render children?.()}
</svelte:element>
