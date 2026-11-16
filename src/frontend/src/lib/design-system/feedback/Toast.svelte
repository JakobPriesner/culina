<script lang="ts">
  import { olliSetting } from '$shell/olli/setting.svelte';
  import type { Toast, ToastTone } from '$shell/toaster.svelte';

  import IconButton from '../actions/IconButton.svelte';

  /** One message, presentation only; the queue and clock live in the toaster. */
  interface Props {
    toast: Toast;
    dismissLabel: string;
    onact: (id: string) => void;
    ondismiss: (id: string) => void;
    onpause: (id: string) => void;
    onresume: (id: string) => void;
  }

  let { toast, dismissLabel, onact, ondismiss, onpause, onresume }: Props = $props();

  const tones: Record<ToastTone, string> = {
    neutral: 'neutral',
    success: 'success',
    danger: 'danger'
  };
</script>

<!-- Pause on hover and on focus: a keyboard user reading inside it is doing what a hovering pointer user is. -->
<div
  class="toast {tones[toast.tone]}"
  role="status"
  onmouseenter={() => onpause(toast.id)}
  onmouseleave={() => onresume(toast.id)}
  onfocusin={() => onpause(toast.id)}
  onfocusout={() => onresume(toast.id)}
>
  {#if toast.art}
    <span class="art" class:still-art={!olliSetting.animated}>{@render toast.art()}</span>
  {/if}
  <div class="surface">
    <p class="message">{toast.message()}</p>

    {#if toast.action}
      <button class="action" type="button" onclick={() => onact(toast.id)}>
        {toast.action.label()}
      </button>
    {/if}

    <IconButton label={dismissLabel} size="sm" onclick={() => ondismiss(toast.id)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="m6 6 12 12M18 6 6 18" stroke-linecap="round" />
      </svg>
    </IconButton>
  </div>
</div>

<style>
  .toast {
    position: relative;
    isolation: isolate;
    pointer-events: auto;
    animation: enter var(--duration-base) var(--ease-spatial);
  }

  .surface {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface-overlay);
    box-shadow: var(--shadow-overlay);
  }

  /* The tone is a stripe on the leading edge, never the only signal: the
     message says what happened in words. */
  .success .surface {
    border-inline-start: 3px solid var(--success);
  }

  .danger .surface {
    border-inline-start: 3px solid var(--danger);
  }

  .message {
    flex: 1;
    min-width: 0;
    font-size: var(--text-sm);
  }

  .art {
    position: absolute;
    z-index: 0;
    inset-block-start: 0;
    inset-inline-start: var(--space-4);
    pointer-events: none;
    animation: peek 3600ms var(--ease-out) both;
  }

  .still-art {
    animation: none;
    transform: translateY(calc(-100% + var(--space-2)));
  }

  .art:empty {
    display: none;
  }

  .action {
    flex: none;
    min-height: var(--control-sm);
    padding-inline: var(--space-3);
    border: none;
    border-radius: var(--radius-full);
    background: transparent;
    color: var(--accent);
    font: inherit;
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
    cursor: pointer;
  }

  @media (hover: hover) and (pointer: fine) {
    .action:hover {
      background: var(--surface-hover);
    }
  }

  /* A short appearance above the card, then back behind its opaque surface.
     The artwork never takes width from the message or its Undo action. */
  @keyframes peek {
    0%,
    100% {
      opacity: 0;
      transform: translateY(var(--space-2));
    }

    15% {
      opacity: 1;
      transform: translateY(calc(-100% + var(--space-2))) rotate(-4deg);
    }

    25% {
      opacity: 1;
      transform: translateY(calc(-100% + var(--space-2))) rotate(3deg);
    }

    38%,
    75% {
      opacity: 1;
      transform: translateY(calc(-100% + var(--space-2)));
    }
  }

  @keyframes enter {
    from {
      opacity: 0;
      transform: translateY(var(--space-2));
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .toast {
      animation: none;
    }

    .art {
      animation: none;
      transform: translateY(calc(-100% + var(--space-2)));
    }
  }
</style>
