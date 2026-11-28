<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";

  interface Props extends HTMLButtonAttributes {
    progress?: number | null;
    busy?: boolean;
    minFill?: number;
    children?: Snippet<[number]>;
  }

  let {
    progress = null,
    busy = false,
    minFill = 0.04,
    disabled = false,
    class: className = "",
    children,
    ...rest
  }: Props = $props();

  const clamped = $derived(Math.min(1, Math.max(0, progress ?? 0)));
  const level = $derived(progress == null ? 0 : busy ? Math.max(clamped, minFill) : clamped);
  const percent = $derived(Math.round(clamped * 100));
</script>

<button
  {...rest}
  class="progress-btn {className}"
  disabled={disabled || busy}
  aria-busy={busy}
  data-filling={progress != null ? "" : undefined}
  style:--progress={level}
>
  <!-- The water sits behind the content, so text and icons always stay on top and readable. -->
  <span class="water" aria-hidden="true">
    <span class="level"><span class="wave"></span></span>
  </span>
  {@render children?.(percent)}
</button>

<style>
  .progress-btn {
    background: var(--pb-bg, #000);
    color: var(--pb-color, #fff);
    border: 1px solid var(--pb-border, #000);

    position: relative;
    isolation: isolate; 
    overflow: hidden; 
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
  }

  .water {
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    opacity: 0;
  }
  .progress-btn[data-filling] .water {
    opacity: 1;
  }

  .level {
    position: absolute;
    inset: 0;
    background: var(--pb-fill,  #FFDAB9); 
    transform: translateY(calc((1 - var(--progress, 0)) * (100% + 6px)));
  }

  .wave {
    position: absolute;
    left: 0;
    bottom: 100%;
    width: calc(100% + 40px);
    height: 6px;
    background: var(--pb-fill, #FFDAB9);
    -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 6'%3E%3Cpath d='M0 3Q10 0 20 3T40 3V6H0Z'/%3E%3C/svg%3E") 0 0 / 40px 6px repeat-x;
    mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 6'%3E%3Cpath d='M0 3Q10 0 20 3T40 3V6H0Z'/%3E%3C/svg%3E") 0 0 / 40px 6px repeat-x;
    animation: drift 1.6s linear infinite; 
  }

  .progress-btn[aria-busy="true"] {
    cursor: progress;
  }
  .progress-btn[aria-busy="true"]:disabled {
    opacity: 1; 
  }
  .progress-btn[aria-busy="true"] .level {
    transition: transform 0.5s ease; 
  }

  @keyframes drift {
    to {
      transform: translateX(-40px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .wave {
      animation: none;
    }
    .progress-btn[aria-busy="true"] .level {
      transition: none;
    }
  }
</style>
