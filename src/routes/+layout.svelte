<script>
 import "$lib/client/assets/styles.css"
 import { resolve, asset } from '$app/paths';
 import { page } from '$app/state';
 import LogoMark from '$lib/client/components/LogoMark.svelte';

 let { children } = $props();

 // Set to "true" only by the workflow of the preview repository (orige-networks-preview).
 // On the official site it is undefined, so nothing below is shown.
 const isPreview = import.meta.env.VITE_PREVIEW === 'true';

 // Link previews need absolute addresses
 const siteUrl = isPreview
  ? 'https://ghdr90.github.io/orige-networks-preview'
  : 'https://ghdr90.github.io/orige-networks';
 const siteDescription = 'Explore how Origen of Alexandria reads Scripture: an interactive map linking '
  + 'his passages, the verses they quote and the doctrines they discuss.';

 /** The Explore page (the network) fills the window; the other pages are text pages */
 let isExplorePage = $derived(page.route.id === '/(main)');

 const links = [
  { href: resolve('/'), label: 'Explore', routeId: '/(main)' },
  { href: resolve('/how-to-use'), label: 'How to use', routeId: '/how-to-use' },
  { href: resolve('/glossaries'), label: 'Glossaries', routeId: '/glossaries' },
  { href: resolve('/about'), label: 'About', routeId: '/about' },
  { href: resolve('/download'), label: 'Download data', routeId: '/download' }
 ];
</script>

<svelte:head>
 <link rel="preconnect" href="https://fonts.googleapis.com">
 <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous">
 <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600&display=swap" rel="stylesheet">
 {#if isPreview}
  <meta name="robots" content="noindex, nofollow">
 {/if}
 <meta name="description" content={siteDescription}>
 <!-- Link previews (WhatsApp, LinkedIn, Bluesky, mail…) -->
 <meta property="og:type" content="website">
 <meta property="og:site_name" content="Orige.net">
 <meta property="og:title" content="Orige.net">
 <meta property="og:description" content={siteDescription}>
 <meta property="og:image" content={`${siteUrl}/og-image.png`}>
 <meta property="og:image:width" content="1200">
 <meta property="og:image:height" content="630">
 <meta property="og:image:alt" content="Orige.net logo: biblical quotations and doctrines in Origen of Alexandria">
 <meta name="twitter:card" content="summary_large_image">
</svelte:head>

{#if isPreview}
 <a class="preview-badge" href="https://ghdr90.github.io/orige-networks/">
  Preview site · not the official Orige.net
 </a>
{/if}

<header class="site-header">
 <div class="site-brand">
  <a class="site-title" href={resolve('/')}><LogoMark />Orige<span class="site-title-net">.net</span></a>
  <span class="site-tagline">Biblical quotations and doctrines in Origen of Alexandria</span>
 </div>
 <nav aria-label="Main" class="site-nav">
  {#each links as link}
   <a
     href={link.href}
     aria-current={page.route.id === link.routeId ? 'page' : undefined}
   >{link.label}</a>
  {/each}
 </nav>
</header>

{#if isExplorePage}
 {@render children()}
{:else}
 <main class="content-page">
  {@render children()}
 </main>
 <footer class="site-footer">
  <p>
   Funded by the European Union (HORIZON-MSCA-2023-PF-01, grant agreement 101149891).
   Project PI: Dr. <a href="https://pure.au.dk/portal/en/persons/giovanni.hermanin%40cas.au.dk/publications/" target="_blank" rel="noopener">Giovanni Hermanin de Reichenfeld</a>.
   Site originally developed by the <a href="https://chc.au.dk" target="_blank" rel="noopener">Center for Humanities Computing</a>, Aarhus University.
   Data under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>.
  </p>
  <div class="site-footer-logos">
   <img src="https://github.com/user-attachments/assets/c17a0944-274e-4e30-a3f4-3910f6c4cdde" alt="Funded by the European Union">
   <img src={asset('/images/au-logo.svg')} alt="Aarhus University">
   <img src="https://github.com/user-attachments/assets/3dad5317-aae2-4e7f-9bb8-8c9475c7f53f" alt="Center for Humanities Computing, Aarhus University">
  </div>
 </footer>
{/if}
