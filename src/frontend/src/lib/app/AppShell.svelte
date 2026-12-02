<script lang="ts">
  import type { Snippet } from 'svelte';

  import { page } from '$app/state';
  import { Toaster } from '$ds';

  import { session } from '$features/auth/session.svelte';
  import { libraryView } from '$features/recipes/stores/libraryView.svelte';
  import { recipes } from '$features/recipes/stores/recipes.svelte';
  import KitchenRuntime from '$features/cooking/KitchenRuntime.svelte';
  import TourHost from '$features/onboarding/TourHost.svelte';

  import { m } from './i18n';
  import { offersSearch } from './navigation';
  import AppHeader from './shell/AppHeader.svelte';
  import BottomBar from './shell/BottomBar.svelte';
  import SearchHost from './shell/SearchHost.svelte';
  import ShellDock from './shell/ShellDock.svelte';
  import SkipLink from './shell/SkipLink.svelte';

  /** The frame every signed-in page sits in; the dock reserves space for the cooking bar. */
  interface Props {
    children: Snippet;
    dock?: Snippet;
  }

  let { children, dock }: Props = $props();

  /**
   * Viewport bottom already taken by the dock and bottom bar, which cover page content stuck to the viewport bottom.
   * Measured: the bottom bar is display:none on wide screens and reports zero.
   */
  let dockHeight = $state(0);
  let barHeight = $state(0);

  /** Measured, so it follows the bottom bar receding to its icons while a page is read downwards. */
  const barInset = $derived(barHeight);

  const dockInset = $derived(dockHeight);

  /**
   * Height of the floating header, for pages that put content on its line; measured because it follows the wordmark's font metrics.
   * Unset until measured so the token's figure holds the place in SSR rather than a zero.
   */
  let headerHeight = $state<number>();

  const focusedCooking = $derived(page.route.id === '/(app)/recipes/[recipeId]/cook');

  const readingRecipe = $derived(page.route.id === '/(app)/recipes/[recipeId]');

  const searchable = $derived(
    offersSearch(page.url.pathname) && session.activeHouseholdId !== null
  );

  /** Nothing to search in an empty library; its own invitation is the way on. The shortcut still opens search. */
  const emptyLibrary = $derived(
    recipes.status === 'ready' && recipes.items.length === 0 && !libraryView.filtered
  );

  const findable = $derived(searchable && !emptyLibrary);

  let viewportHeight = $state(0);

  /**
   * Header, dock and bar would take half the screen: all grow with enlarged text and no media query can see it
   * (320x568 at 200%: 521px of chrome around 47px of recipe).
   */
  const crowded = $derived(
    viewportHeight > 0 && (headerHeight ?? 0) + dockInset + barInset > viewportHeight / 2
  );
</script>

<KitchenRuntime />
<TourHost />

<svelte:window bind:innerHeight={viewportHeight} />

<div
  class="shell"
  class:crowded
  class:focused-cooking={focusedCooking}
  class:reading-recipe={readingRecipe}
  style:--bar-inset="{barInset}px"
  style:--bottom-inset="{dockInset + barInset}px"
  style:--header-inset={headerHeight === undefined ? null : `${headerHeight}px`}
>
  <SkipLink />

  <AppHeader searchable={findable} bind:height={headerHeight} />

  <main class="content" id="content" tabindex="-1">
    {@render children()}
  </main>

  <ShellDock bind:height={dockHeight}>{@render dock?.()}</ShellDock>

  <BottomBar searchable={findable} bind:height={barHeight} />

  <Toaster label={m['app.notifications']()} dismissLabel={m['app.dismiss']()} />

  <SearchHost {searchable} />
</div>

<style>
  .shell {
    /* Where a column pinned beside a scrolling one sticks: where it already starts, so it never moves. Restated here,
       not only inherited from scales.css, so it follows the measured --header-inset set on this element. */
    --pinned-top: calc(var(--header-inset) + var(--layout-page-space));

    display: grid;
    min-height: 100dvh;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto 1fr auto auto;
    grid-template-areas:
      'header'
      'content'
      'dock'
      'bar';
  }

  /* Subtle iOS modal-card depth behind an open or dragged phone sheet (`Dialog.svelte` drives `--sheet-depth`). */
  @media (width < 48rem) and (prefers-reduced-motion: no-preference) {
    :global(html[data-sheet-depth]) .shell {
      transform-origin: center top;
      transform: scale(calc(1 - var(--sheet-depth) * 0.03));
      border-radius: calc(var(--sheet-depth) * var(--radius-xl));
      transition:
        transform var(--duration-enter) var(--ease-spatial),
        border-radius var(--duration-enter) var(--ease-spatial);
    }

    :global(html[data-sheet-dragging]) .shell {
      transition: none;
    }
  }

  .content {
    grid-area: content;
    min-width: 0;
    /* Skip-link target: focusable but no ring. */
    outline: none;
    scroll-margin-top: var(--space-24);
  }

  /* Guided cooking hides the header at every width (it has its own way back), so the page clears the notch itself. */
  .focused-cooking .content {
    padding-top: env(safe-area-inset-top, 0px);
  }

  /* The cooking controls end the page: space after them would leave the sticky bar short of the bottom on the last step. */
  .focused-cooking .content :global(.page) {
    padding-block-end: 0;
  }

  /* A recipe on a phone has no header above it, and its sticky back bar brings its own top padding. */
  @media (width < 52rem) {
    .reading-recipe .content :global(.page) {
      padding-block-start: 0;
    }
  }

  @media print {
    .shell,
    .content {
      display: block;
      min-height: 0;
      margin: 0;
      padding: 0;
    }
  }
</style>
