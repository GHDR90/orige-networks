<script>
    import { onMount } from 'svelte';

    /** Side index of a text page; on narrow screens a box at the top that opens on request */
    let { children } = $props();

    const NARROW = '(max-width: 900px)';
    let open = $state(true);

    onMount(() => {
        open = !window.matchMedia(NARROW).matches;
    });

    /** On narrow screens the box closes after choosing a section */
    /** @param {MouseEvent} event */
    function onClick(event) {
        if (event.target instanceof HTMLAnchorElement && window.matchMedia(NARROW).matches) {
            open = false;
        }
    }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<nav class="guide-index" aria-label="On this page" onclick={onClick}>
    <details bind:open>
        <summary class="guide-index-title">On this page</summary>
        {@render children()}
    </details>
</nav>
