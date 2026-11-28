<script lang="ts">
  import { app } from "#lib/state/app.svelte.ts";

  let email = $state("");

  function submit(event: SubmitEvent) {
    event.preventDefault();
    app.signIn(email.trim());
  }
</script>

<div class="login">
  <form onsubmit={submit}>
    <div class="brand">Classy</div>
    <p class="sub">Sign in with your student Google account to see your classes.</p>

    <div class="search">
      <input type="email" bind:value={email} required autocomplete="email" placeholder="you@school.edu" aria-label="Student email" />
    </div>

    <button class="pill fx" type="submit">Continue with Google</button>

  </form>
</div>
