<script>
 import "$lib/client/assets/styles.css"
 import { resolve } from '$app/paths';
 import { setContext } from "svelte";
 import { CONTEXT } from "$lib/utils/constants.js";

 let { children } = $props();

 // Set to "true" only by the workflow of the preview repository (orige-networks-preview).
 // On the official site it is undefined, so nothing below is shown.
 const isPreview = import.meta.env.VITE_PREVIEW === 'true';

</script>

<svelte:head>
 {#if isPreview}
  <meta name="robots" content="noindex, nofollow">
 {/if}
</svelte:head>

{#if isPreview}
 <a class="preview-badge" href="https://ghdr90.github.io/orige-networks/">
  Preview site · not the official Orige.net
 </a>
{/if}

<nav>
 <div class="nav-item">
  <a href={resolve("/")}>Orige.net</a>
 </div>
    <div class="nav-item">
        <a href={resolve("/glossaries")}>Glossaries</a>
    </div>
    <div class="nav-item">
        <a href={resolve("/how-to-use")}>How to use</a>
    </div>
 <div class="nav-item">
  <a href={resolve("/about")}>About</a>
 </div>
</nav>
  {@render children()}