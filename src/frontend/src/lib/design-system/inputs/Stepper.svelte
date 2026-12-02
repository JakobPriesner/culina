<script lang="ts">
  import { haptics } from '$shell/haptics';
  import IconButton from '../actions/IconButton.svelte';

  /** A small whole number changed by pressing; stays a real input so it can still be typed. */
  interface Props {
    id: string;
    value: number;
    label: string;
    decreaseLabel: string;
    increaseLabel: string;
    min?: number;
    max?: number;
    step?: number;
    disabled?: boolean;
    describedBy?: string | undefined;
    onchange?: (value: number) => void;
    /**
     * Replaces where a tap lands, for a value displayed rounded (7½ shown, 7.4 held); typing still
     * goes through `onchange`.
     */
    onstep?: (direction: 1 | -1) => void;
  }

  let {
    id,
    value = $bindable(),
    label,
    decreaseLabel,
    increaseLabel,
    min = 1,
    max = 99,
    step = 1,
    disabled = false,
    describedBy,
    onchange,
    onstep
  }: Props = $props();

  const atMin = $derived(value <= min);
  const atMax = $derived(value >= max);

  /** Returns what the value is afterwards, which is not always what was asked for. */
  function set(next: number): number {
    // Clamped here, so typing 500 doesn't produce a shopping list for a wedding.
    const clamped = Math.min(max, Math.max(min, Math.round(next)));

    if (clamped !== value) {
      value = clamped;
      onchange?.(clamped);
    }

    return clamped;
  }

  // The input is one-way, so a typed 500 clamped to an unchanged 99 would never repaint: written back by hand.
  function type(input: HTMLInputElement) {
    input.value = String(set(Number(input.value)));
  }
  function nudge(direction: 1 | -1) {
    haptics.select();

    if (onstep) {
      onstep(direction);
    } else {
      set(value + direction * step);
    }
  }
</script>

<div class="stepper" class:disabled>
  <IconButton
    label={decreaseLabel}
    size="sm"
    disabled={disabled || atMin}
    onclick={() => nudge(-1)}
  >
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M5 12h14" stroke-linecap="round" />
    </svg>
  </IconButton>

  <input
    class="value"
    {id}
    type="number"
    inputmode="numeric"
    {min}
    {max}
    {step}
    {disabled}
    aria-label={label}
    aria-describedby={describedBy}
    value={String(value)}
    onchange={(event) => type(event.currentTarget)}
  />

  <IconButton label={increaseLabel} size="sm" disabled={disabled || atMax} onclick={() => nudge(1)}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M12 5v14M5 12h14" stroke-linecap="round" />
    </svg>
  </IconButton>
</div>

<style>
  .stepper {
    display: inline-flex;
    /* Sized by its contents inside a stretching column, or it would look like a text field. */
    align-self: flex-start;
    align-items: center;
    gap: var(--space-1);
    border: 1px solid var(--field-border);
    border-radius: var(--radius-full);
    background: var(--field-surface);
  }

  .stepper.disabled {
    opacity: 0.55;
  }

  .value {
    width: 3ch;
    border: none;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-variant-numeric: tabular-nums;
    font-weight: var(--weight-semibold);
    text-align: center;
    /* The spinners duplicate the buttons and are too small to hit. */
    appearance: textfield;
  }

  .value::-webkit-outer-spin-button,
  .value::-webkit-inner-spin-button {
    appearance: none;
    margin: 0;
  }
</style>
