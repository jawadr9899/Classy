<script lang="ts">
  import { page } from "$app/state";
  import { app } from "#lib/state/app.svelte.ts";
  import Icon from "./Icon.svelte";

  const tabs = [
    { label: "My Classes", icon: "courses", href: "#/", routes: ["/", "/class/[id]"] },
    { label: "Downloads", icon: "download", href: "#/downloads", routes: ["/downloads"] },
  ];
</script>

<style>
    .brand-logo {
        width: 36px;
        height: 36px;
        border-radius: 10px;
        object-fit: cover;
      }
      .menu {
          display: flex;
      }
</style>

<header class="top">
  
   <img src="/logo.png" alt="Classy mascot" class="brand-logo" />
  
 <div class="menu">
     <nav class="nav">
       {#each tabs as tab}
         <a href={tab.href} class:on={tab.routes.includes(page.route.id ?? "")}>
           <Icon name={tab.icon} />{tab.label}
         </a>
       {/each}
     </nav>
   
     <button class="icon fx" class:spin={app.busy} disabled={app.busy} onclick={() => app.refresh()} aria-label="Refresh from Classroom" title="Refresh from Classroom">
       <Icon name="refresh" />
     </button>
   
     <button class="icon fx" onclick={() => app.signOut()} aria-label="Sign out" title="Sign out {app.email}">
      <Icon name="logout" />
     </button>
 </div>
</header>
