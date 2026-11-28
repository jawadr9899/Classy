<script lang="ts">
  import { page } from "$app/state";
  import FileRow from "#lib/components/FileRow.svelte";
  import { shortDate } from "#lib/format.ts";
  import { app } from "#lib/state/app.svelte.ts";
  import { downloads } from "#lib/state/downloads.svelte.ts";
  import type { Material } from "#lib/types.ts";
  import Icon from "#lib/components/Icon.svelte";
    import ProgressButton from "#lib/components/ProgressButton.svelte";
  
  let allBusy = $state(false);
  
  async function downloadAll() {
    allBusy = true;
    try {
     await Promise.all([downloads.downloadZip(files, course?.name ?? "Classy"), new Promise((done) => setTimeout(done, 500))]);
    } finally {
      allBusy = false;
    }
  }
  const course = $derived(app.courses.find((c) => c.id === page.params.id));

  let text = $state("");
  // "prob stats" becomes ["prob", "stats"]
  const words = $derived(text.trim().toLowerCase().split(/\s+/).filter(Boolean));

  const files = $derived(
    app.materials
      .filter((m) => m.courseId === page.params.id)
      .filter((m) => {
        const text = `${m.title} ${m.topic} ${m.type}`.toLowerCase();
        return words.every((word) => text.includes(word)); // true for an empty search, so everything shows
      })
      .sort((a, b) => b.updated.localeCompare(a.updated)),
  );


  const teacherFiles = $derived(files.filter((m) => m.owner === "teacher"));
  const myFiles = $derived(files.filter((m) => m.owner === "me"));

  function byTopic(list: Material[]) {
    const groups = new Map<string, Material[]>();
    for (const file of list) groups.set(file.topic, [...(groups.get(file.topic) ?? []), file]);
    return [...groups];
  }
</script>

{#if course}
    <div class="class-page">
  <a class="back" href="#/">← All classes</a>

  <div class="head">
    <div>
      <h1>{course.name}</h1>
      <p class="sub">{course.section} · {course.teacher}</p>
    </div>

    <ProgressButton
      class="pill fx"
      busy={downloads.busy}
      progress={downloads.busy ? downloads.progress.done / downloads.progress.total : null}
      onclick={downloadAll}
    >
      <Icon name={downloads.busy ? "refresh" : "download"} />
      Download all
    </ProgressButton>
  </div>

  <div class="class-search search big">
    <input type="search" bind:value={text} placeholder="Search in {course.name}" aria-label="Search this class" />
  </div>
{#if downloads.error}<p class="err" role="alert">{downloads.error}</p>{/if}


  <div class="columns">
    {@render column("Teacher's Materials", teacherFiles)}
    {@render column("My Materials", myFiles)}
  </div>
    </div>
  {#snippet column(title: string, list: Material[])}
    <section>
      <h2>{title} <span class="meta">{list.length}</span></h2>
      <div class="scroll">
          
          {#each byTopic(list) as [topic, items], i}
            <!-- the newest topic starts open, and everything opens while searching -->
              {#each items as file (file.id)}
                <FileRow title={file.title} meta="{file.type} · {shortDate(file.updated)}" onDownload={() => downloads.download([file])} />
              {/each}
          {:else}
      <p class="sub">{words.length > 0 ? "No matches." : "Nothing here yet."}</p>
      {/each}
      </div>
    </section>
  {/snippet}
{:else}
  <p class="sub">This class isn't in your Classroom anymore.</p>
{/if}
