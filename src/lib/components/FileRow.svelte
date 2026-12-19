<script lang="ts">
  import Icon from "./Icon.svelte";

  let { title, meta, onDownload }: { title: string; meta: string; onDownload?: () => unknown } = $props();

  let busy = $state(false);

  async function start() {
    console.log(`FILE: downloading started! ${title}`);
    busy = true;
    try {
      await Promise.all([onDownload?.(), new Promise((done) => setTimeout(done, 500))]);
    } finally {
      busy = false;
    }
  }
</script>

<div class="row">
  <div class="rt">
    {title}
    <div class="meta">{meta}</div>
  </div>

  {#if onDownload}
      <button class="dl fx" class:spin={busy} disabled={busy} onclick={start} aria-label="Download {title}">
        <Icon name={busy ? "refresh" : "download"} />
      </button>

  {/if}
</div>
