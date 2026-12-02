<script lang="ts">
  import type { Snippet } from 'svelte';
  import { m } from '$shell/i18n';
  import type { Ingredient, Step } from '../types';
  import { followCurrentStep } from './followCurrentStep.svelte';
  import IngredientList from './IngredientList.svelte';
  import type { Scaling } from './scaled.svelte';
  import SectionHead from './SectionHead.svelte';
  import StepNeeds from './StepNeeds.svelte';
  import StepText from './StepText.svelte';

  interface Props {
    steps: readonly Step[];
    cooking: boolean;
    currentStep: number;
    perStep: boolean;
    divisible: boolean;
    scaling: Scaling;
    highlighted: string | null;
    written: readonly Ingredient[];
    needsOf: (step: Step) => Ingredient[];
    /** Extra controls under the step being cooked, supplied by the cook page. */
    stepaction?: Snippet;
    onstep?: (index: number) => void;
    onhighlight: (ingredientId: string | null) => void;
    onlocate: (ingredientId: string) => void;
    /** Your own note on a step, shown under its words; absent where notes are not yours (a shared link). */
    stepNote?: (stepId: string) => string;
  }

  let {
    steps,
    cooking,
    currentStep,
    perStep,
    divisible,
    scaling,
    highlighted,
    written,
    needsOf,
    stepaction,
    onstep,
    onhighlight,
    onlocate,
    stepNote
  }: Props = $props();

  let list = $state<HTMLOListElement>();

  followCurrentStep({
    list: () => list,
    cooking: () => cooking,
    current: () => currentStep
  });
</script>

<section class="steps" class:cooking class:perStep aria-label={m['recipe.steps']()}>
  <SectionHead title={m['recipe.steps']()} />

  {#if steps.length > 0}
    <ol class="list" bind:this={list}>
      {#each steps as step, index (step.id ?? index)}
        {@const active = cooking && index === currentStep}
        {@const needs = needsOf(step)}
        <!-- What the words already show as an amount pill is not said again above them. -->
        {@const unsaid = needs.filter(
          (one) =>
            !step.segments.some(
              (segment) => segment.kind === 'ingredient' && segment.ingredientId === one.id
            )
        )}
        {@const note = step.id ? stepNote?.(step.id).trim() : ''}

        <li class="step" class:current={active}>
          {#if perStep && needs.length > 0}
            <div class="step-needs">
              <IngredientList ingredients={needs} {scaling} {highlighted} onhover={onhighlight} />
            </div>
          {/if}

          <div class="step-body">
            {#if cooking}
              <button
                type="button"
                class="step-select"
                aria-current={active ? 'step' : undefined}
                onclick={() => onstep?.(index)}
              >
                <span class="step-label">{m['recipe.step']({ number: index + 1 })}</span>
                {#if step.title}<span class="step-title">{step.title}</span>{/if}
              </button>
            {:else}
              <span class="number">{step.title ?? m['recipe.step']({ number: index + 1 })}</span>
            {/if}

            {#if !cooking && !perStep && divisible && unsaid.length > 0}
              <StepNeeds ingredients={unsaid} {scaling} />
            {/if}

            {#key active}
              <StepText
                {step}
                {scaling}
                interactive={!cooking || active}
                {highlighted}
                {onhighlight}
                recipeIngredients={written}
                {onlocate}
              />
            {/key}
            {#if note}<p class="step-note">{note}</p>{/if}
            {#if active && stepaction}
              <div class="step-action">{@render stepaction()}</div>
            {/if}
          </div>
        </li>
      {/each}
    </ol>
  {:else}
    <p class="empty">{m['recipe.noSteps']()}</p>
  {/if}
</section>

<style>
  .steps {
    min-width: 0;
  }

  /* No box here, so the heading takes the panel card's block inset to line up with it. */
  .steps > :global(.section-head) {
    padding-block-start: var(--card-padding);
    min-height: calc(var(--control-lg) + var(--card-padding));
  }

  /*
   * Per-step: `display: contents` lets each row start in the panel's column while the heading stays
   * in the method's.
   */
  .perStep {
    display: contents;
  }

  .perStep > :global(.section-head) {
    grid-column: 2;
    grid-row: 1;
  }

  .perStep > .list,
  .perStep > .empty {
    grid-column: 1 / -1;
    grid-row: 2;
  }

  .perStep > .list {
    display: grid;
    grid-template-columns: subgrid;
  }

  .list {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .step {
    /* Clear of the page's own floating controls too; see `--controls-inset`. */
    scroll-margin-block: var(--step-top-inset) calc(var(--bottom-inset) + var(--controls-inset));
    padding-block: var(--space-6);
    border-top: 1px solid var(--border);
  }

  /*
   * One row on the body's two subgrid tracks; the text column is placed explicitly because a step
   * with no needs has no first cell.
   */
  .perStep .step {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: subgrid;
    align-items: start;
  }

  /*
   * The card sits on the ingredients only; a background under the whole row would put the prose
   * method on a panel.
   */
  .perStep .step-needs {
    grid-column: 1;
    padding: var(--card-padding);
    background: var(--surface-sunken);
    border-radius: var(--radius-lg);
  }

  .perStep .step-body {
    grid-column: 2;
  }

  .step-action {
    display: flex;
    align-self: flex-start;
  }

  .step-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    line-height: var(--leading-relaxed);
    width: 100%;
    min-width: 0;
  }

  /* Yours, beside the author's words: a margin note, never mistaken for the method. */
  .step-note {
    display: block;
    margin: 0;
    padding-inline-start: var(--space-3);
    border-inline-start: 2px solid var(--accent);
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-style: italic;
    white-space: pre-wrap;
    text-align: start;
  }

  .number {
    color: var(--accent);
    font-size: var(--text-xs);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .cooking .list {
    display: grid;
    gap: var(--space-2);
  }

  .cooking .step {
    position: relative;
    min-width: 0;
    padding: var(--space-4);
    border: 1px solid transparent;
    border-radius: var(--radius-lg);
    color: var(--text-muted);
  }

  .cooking .step.current {
    border-color: var(--border);
    background: var(--surface-raised);
    box-shadow: var(--shadow-card);
    color: var(--text);
    font-size: var(--text-cook);
  }

  .cooking .step-body {
    max-width: var(--measure);
  }

  .step-select {
    display: flex;
    align-items: center;
    align-self: flex-start;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-3);
    max-width: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }

  /* The next instruction is a large tap target. The active instruction exposes its own links and amounts. */
  .step:not(.current) .step-select::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
  }

  .step-select:focus-visible {
    outline: 2px solid var(--border-focus);
    outline-offset: var(--space-1);
    border-radius: var(--radius-sm);
  }

  .step-label {
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius-full);
    background: var(--surface-sunken);
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
    font-variant-numeric: tabular-nums;
  }

  .current .step-label {
    background: var(--accent);
    color: var(--accent-contrast);
  }

  .step-title {
    font-family: var(--font-editorial);
    font-size: var(--text-xl);
    line-height: var(--leading-tight);
  }

  @media (hover: hover) and (pointer: fine) {
    .cooking .step:not(.current):hover {
      background: var(--surface-hover);
    }
  }

  .empty {
    color: var(--text-muted);
  }

  @media screen and (width < 64rem) {
    .perStep {
      display: block;
    }

    .steps > :global(.section-head) {
      padding-block-start: 0;
      min-height: var(--control-lg);
    }

    .perStep .step {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }

    /*
     * Below the step so its number still introduces it; the card is a sibling cell, so it cannot
     * sit between title and words.
     */
    .perStep .step-needs {
      order: 1;
    }
  }

  @media print {
    .perStep .step {
      gap: 8mm;
    }

    /* Ink, not three grey blocks. */
    .perStep .step-needs {
      padding: 0;
      background: none;
    }

    .steps > :global(.section-head) {
      padding-block-start: 0;
    }

    .steps .list {
      gap: 4mm;
    }
  }
</style>
