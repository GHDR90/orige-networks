<script>

    let {
        header,
        count = null,
        accent = null,
        isCollapsible = true,
        startCollapsed = true,
        isFilterPanel = false,
        filterOptions = {},
        note = null,
        countTitle = null,
        children
    } = $props();

    let isCollapsed = $state(isCollapsible && startCollapsed);

    function toggleCollapse() {
        isCollapsed = !isCollapsed;
    }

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
                    <span class="count-chip" title={countTitle}>{count}</span>
                {/if}
            </button>
        {:else if header.length > 0}
            <h2 class="panel-title">{header}</h2>
        {/if}

    </div>


    {#if !isCollapsed}
        <div class="panel-content">
            {#if note}
                <p class="panel-note">{note}</p>
            {/if}
            {@render children()}
        </div>
    {/if}
</div>
