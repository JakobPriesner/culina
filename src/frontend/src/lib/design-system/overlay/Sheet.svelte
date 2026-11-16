<script lang="ts">
  import type { Snippet } from 'svelte';

  import Dialog from './Dialog.svelte';

  /**
   * The modal's content placed where the hand is: bottom sheet on a phone, centred dialog on larger
   * screens, with one API so features can't pick the wrong one.
   */
  interface Props {
    open: boolean;
    /** Frequent tools such as search appear immediately, including keyboard activation. */
    motion?: 'standard' | 'none';
    title: string;
    children: Snippet;
    footer?: Snippet;
    closeLabel: string;
    hideTitle?: boolean;
    /** See `Dialog`: `top` keeps a growing panel's top edge still on wide screens. */
    anchor?: 'centre' | 'top';
    /** See `Dialog`: `large` is a phone's full-height sheet, for one that searches. */
    size?: 'fit' | 'large';
    /** See `Dialog`: the page's colour behind `ListSection` cards. */
    grouped?: boolean;
    onclose?: () => void;
  }

  let { open = $bindable(), ...rest }: Props = $props();
</script>

<Dialog bind:open placement="sheet" {...rest} />
