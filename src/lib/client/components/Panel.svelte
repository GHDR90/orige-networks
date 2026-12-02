<script>
    import { getContext } from "svelte";
    import { CONTEXT } from "$lib/utils/constants.js";

    let {
        header,
        count = null,
        accent = null,
        isCollapsible = true,
        startCollapsed = true,
        isFilterPanel = false,
        filterOptions = {},
        children
    } = $props();

    let queryState = getContext(CONTEXT.QUERY_STATE);

    let isCollapsed = $state(isCollapsible && startCollapsed);

    function toggleCollapse() {
        isCollapsed = !isCollapsed;
    }

    const titleTextAny = "Match any of the selected filters in the list";
    const titleTextAll = "Match all selected filters in the list";

    let showModes = $derived(isFilterPanel && (filterOptions.filterModes?.length ?? 0) > 1);
</script>

<div class="panel {accent ? `accent-${accent}` : ''}" class:panel-collapsible={isCollapsible}>
    <div class="panel-header">
        {#if isCollapsible}
            <button
                    type="button"
                    class="panel-toggle"
                    aria-expanded={!isCollapsed}
                    onclick={toggleCollapse}
            >
                <svg class="chevron" class:chevron-open={!isCollapsed} aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="9 6 15 12 9 18"></polyline></svg>
                {#if accent}
                    <span class="accent-dot" aria-hidden="true"></span>
                {/if}
                <span class="panel-title">{header}</span>
                {#if count !== null}
                    <span class="count-chip">{count}</span>
                {/if}
            </button>
        {:else if header.length > 0}
            <h2 class="panel-title">{header}</h2>
        {/if}

        {#if showModes}
            <div class="mode-toggle" role="radiogroup" aria-label="Combine the selected filters">
            {#each filterOptions.filterModes as mode}
                <label class="mode-option" title={mode === 'any' ? titleTextAny : titleTextAll}>
                    <input
                            type="radio"
                            value={mode}
                            bind:group={queryState.filterModes[filterOptions.filterType]}
                            name="any-all-{filterOptions.filterType}"
                    />
                    <span>{mode}</span>
                </label>
            {/each}
            </div>
        {/if}
    </div>

    {#if showModes && !isCollapsed}
        <p class="mode-hint">
            {queryState.filterModes[filterOptions.filterType] === 'all'
                ? 'Passages tagged with all the selected items'
                : 'Passages tagged with any of the selected items'}
        </p>
    {/if}

    {#if !isCollapsed}
        <div class="panel-content">
            {@render children()}
        </div>
    {/if}
</div>
