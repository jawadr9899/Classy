<script lang="ts">
  import { app } from "#lib/state/app.svelte.ts";



</script>

<h1>Your classes</h1>
<p class="sub">{app.courses.length} active</p>

<div class="grid">
  {#each app.courses as course (course.id)}
    <a class="card fx" href="#/class/{course.id}">
      <span class="code">{course.section}</span>
      <span class="cn">{course.name}</span>
      <span class="meta">{course.teacher}</span>
    </a>
  {/each}
</div>
