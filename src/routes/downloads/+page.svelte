<script lang="ts">
  import FileRow from "#lib/components/FileRow.svelte";
  import { shortDate } from "#lib/format.ts";
  import { downloads } from "#lib/state/downloads.svelte.ts";
</script>

<h1>Downloads</h1>
<p class="sub">Files you saved with Classy</p>

{#each downloads.history as item}
  <FileRow title={item.title} meta="{item.course} · {shortDate(item.at)}" />
{:else}
  <p class="sub">Nothing downloaded yet.</p>
{/each}
