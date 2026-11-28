<script lang="ts">

    
  import "../app.css";
  import { onMount } from "svelte";
  import Login from "#lib/components/Login.svelte";
  import TopBar from "#lib/components/TopBar.svelte";
  import { app } from "#lib/state/app.svelte.ts";
  import { downloads } from "#lib/state/downloads.svelte.ts";

  let { children } = $props();

  onMount(() => {
    app.start();
    downloads.start();
  });

  export const ssr = false;
  export const prerender = false;
</script>

{#if !app.ready}
  <!-- Still looking for a saved login. Show nothing so the login form doesn't flash. -->
{:else if !app.signedIn}
  <Login />
{:else}
  <TopBar />

  <main class="main">
    {#if app.snapshot}
      {@render children()}
    {:else}
      <!-- First time ever: nothing saved yet, so we wait for Classroom. -->
 <p class="center">{app.error || app.loading}</p>
    {/if}
  </main>
{/if}
