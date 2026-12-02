<script>

    import { onMount, setContext, tick, untrack } from "svelte";
    import { browser } from "$app/environment";
    import { CONTEXT } from "$lib/utils/constants.js";

    import Graph from "graphology";
    import { GraphView } from "$lib/client/GraphView.js";
    import { GraphViewModel } from "$lib/client/GraphViewModel.js";
    import Panel from "$lib/client/components/Panel.svelte";
    import FilterList from "$lib/client/components/FilterList.svelte";

    /** @type {import('./$types').PageProps} */
    let { data } = $props();

    let graphViewModel = new GraphViewModel(Graph.from(data.serializedGraph), data.allFacets);

    /** @type {Set<string>} */
    const allNodes = graphViewModel.getNodeIDSet();

    /**
     * @typedef Filter
     * @prop {"work"|"doctrine"|"reference"} type
     * @prop {string} value
     */

    /**
     * @typedef QueryState
     * @prop {string} queryString
     * @prop {Filter[]} filters
     * @prop {{ work: string, doctrine: string, reference: string }} filterModes
     */

    /**
     * @type {QueryState}
     */
    let queryState = $state({
        queryString: "",
        filters: [],
        filterModes: {
            work: 'any',
            doctrine: 'any',
            reference: 'any'
        }
    });

    /**
     * @typedef GraphViewState
     * @prop {string|null} currentSelection
     * @prop {Set<string>} hiddenNodes
     * @prop {Set<string>} fadedNodes
     * @prop {boolean} unfadeRelatedNodes
     * @prop {boolean} showHiddenNeighbors
     * @prop {Set<string>} revealedNodes
     * @prop {Set<string>} labelledNodes
     */

    /**
     * @type {GraphViewState}
     */
    let graphViewState = $state({
        currentSelection: null,
        hiddenNodes: new Set(),
        fadedNodes: new Set(),
        unfadeRelatedNodes: false,
        showHiddenNeighbors: false,
        revealedNodes: new Set(),
        labelledNodes: new Set()
    });

    /** Below this number of visible nodes, every visible node shows its label */
    const MAX_NODES_FOR_ALL_LABELS = 150;

    /** Number of visible nodes, including those revealed by "extra degree" despite a search or filter */
    let visibleNodeCount = $derived.by(() => {
        let hidden = graphViewState.hiddenNodes;
        let revealedAndHidden = 0;
        for (const id of graphViewState.revealedNodes) {
            if (hidden.has(id)) revealedAndHidden++;
        }
        return allNodes.size - hidden.size + revealedAndHidden;
    });

    /** Label font size in px: LABEL_SIZE.MAX when zoomed in, down to LABEL_SIZE.MIN when zoomed out */
    const LABEL_SIZE = { MIN: 10, MAX: 14 };

    /**
     * Label size for a camera zoom ratio (1 = initial view, smaller = zoomed in)
     * @param {number} ratio
     * @return {number}
     */
    function labelSizeForZoomRatio(ratio) {
        const zoomedIn = 0.35;  // at or below this ratio: full size
        const zoomedOut = 1.2;  // at or above this ratio: minimum size
        const t = Math.min(1, Math.max(0, (ratio - zoomedIn) / (zoomedOut - zoomedIn)));
        return Math.round(LABEL_SIZE.MAX - t * (LABEL_SIZE.MAX - LABEL_SIZE.MIN));
    }

    /** With "extra degree" on a biblical node, label the co-quotations shared by at least this many passages */
    const CO_QUOTATION_LABEL_MIN_COUNT = 2;

    /** @type {{data: NodeObject, doctrines: string[], neighbors: Set<string>}|null} */
    let selectedNodeDetails = $derived.by(() => {
        if (graphViewState.currentSelection === null) {
            return null;
        }
        return graphViewModel.getDetailsFromNodeID(graphViewState.currentSelection);
    });

    /** Minimum number of shared passages for a co-quotation to be listed in the details panel */
    const CO_QUOTATION_MIN_COUNT = 2;

    /**
     * For a selected biblical quotation: the other quotations cited in the same passages,
     * with the number of passages they share.
     * @type {{ listed: { id: string, reference: string, count: number }[], onceOnly: number }|null}
     */
    let selectedCoQuotations = $derived.by(() => {
        if (graphViewState.currentSelection === null || selectedNodeDetails?.data.type === "main") {
            return null;
        }
        let all = graphViewModel.getCoQuotationsFromNodeID(graphViewState.currentSelection);
        return {
            listed: all.filter(item => item.count >= CO_QUOTATION_MIN_COUNT),
            onceOnly: all.filter(item => item.count < CO_QUOTATION_MIN_COUNT).length
        };
    });

    function generatePanelHeaderWithFilterCount(header, filterType) {
        let count = queryState.filters.filter(f => filterType === f.type).length;
        if (count === 0) {
            return header;
        }

        return `${header} (${count} selected)`;
    }

    /**
     * Clears the current query state
     */
    function clearQueryState() {
        queryState.queryString = '';
        queryState.filters = [];
    }

    /**
     * Clears the current graph view state
     */
    function clearGraphViewState() {
        graphViewState.hiddenNodes.clear();
        clearFadedViewState();
        clearHighlightedViewState()
    }

    /**
     * Clears state for highlighted nodes
     */
    function clearHighlightedViewState() {
        graphViewState.currentSelection = null;
    }

    /**
     * Clears state for faded/"background" nodes
     */
    function clearFadedViewState() {
        graphViewState.fadedNodes.clear();
    }

    let facets = graphViewModel.getFacets();

    // Global context
    setContext(CONTEXT.QUERY_STATE, queryState);
    setContext(CONTEXT.GRAPH_STATE, graphViewState);
    setContext(CONTEXT.FACETS, facets);

    /** @type {HTMLDivElement} */
    let container;

    /** The welcome card is shown on an untouched view, until the user closes it */
    let welcomeDismissed = $state(false);
    let showWelcome = $derived(
        !welcomeDismissed
        && queryState.queryString === ''
        && queryState.filters.length === 0
        && graphViewState.currentSelection === null
    );

    /** Figures for the welcome card */
    const datasetFigures = {
        passages: facets.works.reduce((/** @type {number} */ sum, /** @type {{ count: number }} */ f) => sum + f.count, 0),
        works: facets.works.length,
        doctrines: facets.doctrines.length
    };

    /**
     * Starting point: searches a verse or passage, selects it and shows the nodes linked to it
     * @param {string} reference
     */
    function tryReference(reference) {
        queryState.queryString = reference;
        graphViewState.showHiddenNeighbors = true;
        const id = graphViewModel.findNodeIDByReference(reference);
        if (id !== null) {
            graphViewState.currentSelection = id;
            centerOnNode(id);
        }
    }

    /**
     * Moves the camera to a node, after the panels have taken their place
     * @param {string} id
     */
    async function centerOnNode(id) {
        await tick();
        if (!sigma) return;
        sigma.resize();
        // The camera works in "framed graph" coordinates: convert the node's graph position
        const attributes = graphViewModel.graph.getNodeAttributes(id);
        if (typeof attributes.x !== 'number' || typeof attributes.y !== 'number') return;
        const framed = sigma.viewportToFramedGraph(sigma.graphToViewport({ x: attributes.x, y: attributes.y }));
        sigma.getCamera().animate({ x: framed.x, y: framed.y, ratio: 0.35 }, { duration: 400 });
    }

    /**
     * Starting point: filters the network by one doctrine
     * @param {string} doctrine
     */
    function tryDoctrine(doctrine) {
        if (!queryState.filters.some(f => f.type === 'doctrine' && f.value === doctrine)) {
            queryState.filters.push({ type: 'doctrine', value: doctrine });
        }
    }

    /** Zoom controls */
    function zoomIn() { sigma?.getCamera().animatedZoom({ duration: 250 }); }
    function zoomOut() { sigma?.getCamera().animatedUnzoom({ duration: 250 }); }
    function zoomReset() { sigma?.getCamera().animatedReset({ duration: 250 }); }

    /** @type {import('sigma').Sigma} */
    let sigma;

    /**
     * Set up sigma container and listeners
     */
    onMount( async () => {
        if (browser) {

            let { Sigma } = await import("sigma");

            // Instantiate sigma.js and render the graphModel
            sigma = new Sigma(graphViewModel.graph, container, {
                zIndex: true,
                allowInvalidContainer: true,
                labelFont: 'Inter, "Helvetica Neue", sans-serif',
                labelColor: { color: '#1F1B16' }
            });

            // Creates and inserts a new layer between graph

            /**
             * A handler for click events on nodes
             * @param {SigmaNodeEventPayload} event
             */
            function nodeClickedHandler(event) {
                graphViewState.currentSelection = event.node;
            }

            /**
             * Handler for clicks on canvas/stage
             * @param {SigmaEventPayload} event
             */
            function stageClickHandler(event) {
                graphViewState.currentSelection = null;
            }

            // Adds handler for node clicks
            sigma.on('clickNode', nodeClickedHandler);

            // Handler for clicking outside the nodes
            sigma.on('clickStage', stageClickHandler)

            // Labels slightly smaller when zoomed out, full size when zoomed in
            const camera = sigma.getCamera();
            /** @type {number|null} */
            let currentLabelSize = null;
            function updateLabelSize() {
                const size = labelSizeForZoomRatio(camera.getState().ratio);
                if (size !== currentLabelSize) {
                    currentLabelSize = size;
                    sigma.setSetting('labelSize', size);
                }
            }
            camera.on('updated', updateLabelSize);
            updateLabelSize();

            // Preview site only: a handle used to prepare the screenshots of the guide.
            // Not present on the official site.
            if (import.meta.env.VITE_PREVIEW === 'true') {
                // @ts-ignore
                window.__origenetPreview = { sigma, graph: graphViewModel.graph, queryState, graphViewState, tryReference, tryDoctrine };
            }
        }
    })

    // A new free-text search shows by default what the results are linked to
    // (the user can switch it off; filters alone do not switch it on)
    let previousQuery = '';
    $effect(() => {
        const query = queryState.queryString.trim();
        untrack(() => {
            if (query !== '' && previousQuery === '') {
                graphViewState.showHiddenNeighbors = true;
            }
            previousQuery = query;
        });
    });

    // Effect for text and filter queries
    $effect(() => {
        queryState.queryString;
        queryState.filters.length;
        queryState.filterModes.work;
        queryState.filterModes.doctrine;
        queryState.filterModes.reference;
        graphViewState.showHiddenNeighbors;

        untrack(() => {
            let matches = applySearch();

            if (graphViewState.showHiddenNeighbors) {
                let neighbors = new Set();
                for (let match of matches) {
                    graphViewModel.graph.forEachNeighbor(match, (neighbor, attributes) => {
                        neighbors.add(neighbor);
                    });
                }
                matches = matches.union(neighbors);
            }

            graphViewState.hiddenNodes = allNodes.difference(matches);

            render();
        })
    });

    // The details panel takes space from the graph: let sigma adapt to the new size
    $effect(() => {
        graphViewState.currentSelection === null;
        tick().then(() => {
            if (sigma) {
                sigma.resize();
                sigma.refresh();
            }
        });
    });

    // Effect for clicking or unclicking a single node
    $effect(() => {
        graphViewState.currentSelection;
        graphViewState.unfadeRelatedNodes;

        untrack(() => {
            clearFadedViewState();
            graphViewState.revealedNodes = new Set();
            graphViewState.labelledNodes = new Set();

            if (graphViewState.currentSelection === null) {
                render();
                return;
            }

            const selection = graphViewState.currentSelection;
            let shown = new Set();
            shown.add(selection);
            let neighbors = new Set();

            // Show immediate neighbors
            graphViewModel.graph.forEachNeighbor(selection, (neighbor, attributes) => {
                neighbors.add(neighbor);
                shown.add(neighbor);
            });

            // Labels: the selected node and its direct neighbors
            let labelled = new Set(shown);

            if (graphViewState.unfadeRelatedNodes) {
                // Show neighbors of depth 2
                for (let neighbor of neighbors) {
                    graphViewModel.graph.forEachNeighbor(neighbor, (adjecentNeighbor, attributes) => {
                        shown.add(adjecentNeighbor);
                    });
                }

                // Make the extra degree visible even when a search or filter has hidden those nodes
                graphViewState.revealedNodes = shown;

                // For a biblical node, label only the verses quoted with it in several passages
                // (labelling the many one-off co-quotations would make the view unreadable)
                if (graphViewModel.graph.getNodeAttribute(selection, 'data').type !== "main") {
                    labelled = new Set([selection]);
                    for (const item of graphViewModel.getCoQuotationsFromNodeID(selection, CO_QUOTATION_LABEL_MIN_COUNT)) {
                        labelled.add(item.id);
                    }
                }
            }

            graphViewState.labelledNodes = labelled;
            graphViewState.fadedNodes = allNodes.difference(shown);

            render();
        })
    })

    /**
     * Searches through the model based on the current state (query string and filters)
     * @return {Set<string>} - A set of string-based IDs
     */
    function applySearch() {

        let { queryString, filters, filterModes } = $state.snapshot(queryState);
        let results = graphViewModel.search(queryString, filters, filterModes)

        if (graphViewState.currentSelection && !results.resultSet.has(graphViewState.currentSelection)) {
            graphViewState.currentSelection = null;
        }

        return results.resultSet;
    }

    /**
     * Renders the graph view state
     */
    function render() {
        if (!sigma) {
            return;
        }

        // nodeReducer and edgeReducer callback params vary from the documentation. :-(

        const visibleNodeCount = allNodes.size - graphViewState.hiddenNodes.size;
        const showAllLabels = graphViewState.currentSelection === null && visibleNodeCount <= MAX_NODES_FOR_ALL_LABELS;

        // Applies pre-render formatting for nodes
        sigma.setSetting('nodeReducer', (id, node) => {

            // Hides irrelevant nodes (based on filter/search), unless revealed by "extra degree"
            if (graphViewState.hiddenNodes.has(id) && !graphViewState.revealedNodes.has(id)) {
                return {
                    ...node,
                    hidden: true
                };
            }

            // Highlights selected node
            if (graphViewState.currentSelection === id) {
                return {
                    ...node,
                    color: GraphView.COLORS.HIGHLIGHT,
                    forceLabel: true,
                    zIndex: 99
                }
            }

            // Greys out nodes not in selection and neighbors
            if (graphViewState.fadedNodes.has(id)) {
                return {
                    ...node,
                    color: GraphView.COLORS.FADE,
                    label: null,
                    zIndex: 1
                }
            }

            // Labels for the neighborhood of the selected node, or for every node when only a few are visible
            if (graphViewState.labelledNodes.has(id) || showAllLabels) {
                return {
                    ...node,
                    forceLabel: true,
                    zIndex: 10
                };
            }

            // While a node is selected, only the chosen labels are shown (no automatic labels)
            if (graphViewState.currentSelection !== null) {
                return {
                    ...node,
                    label: null,
                    zIndex: 10
                };
            }

            // Everything else shown as usual
            return {
                ...node,
                zIndex: 10
            };
        });

        // Applies pre-render formatting for edges
        sigma.setSetting('edgeReducer', (id, edge) => {

            // Show all edges for non-hidden nodes if no node is selected
            if (graphViewState.currentSelection === null) {
                return edge;
            }

            /**
             * Helper function for edge-node relationships
             * Returns true if at least one node in the edge is faded (grey)
             * @param {string} edgeID
             * @return {boolean}
             */
            function edgeHasFadedExtremityNode(edgeID) {
                let nodes = graphViewModel.graph.extremities(edgeID);

                return (graphViewState.fadedNodes.has(nodes[0]) || graphViewState.fadedNodes.has(nodes[1]));
            }

            /**
             * Helper function for edge-node relationships
             * Returns true if at least one node in the edge is highlighted (grey)
             * @param {string} edgeID
             * @return {boolean}
             */
            function edgeHasHighlightedExtremityNode(edgeID) {
                let nodes = graphViewModel.graph.extremities(edgeID);

                return nodes.some(id => id === graphViewState.currentSelection);
            }

            // Highlights edge if connected to highlighted node
            if (edgeHasHighlightedExtremityNode(id)) {
                return {
                    ...edge,
                    color: GraphView.COLORS.HIGHLIGHT,
                    zIndex:99
                }
            }

            // Hides edge if connected to one or more faded nodes (remove visual clutter)
            if (edgeHasFadedExtremityNode(id)) {
                return {
                    ...edge,
                    hidden: true
                }
            }

            return {
                ...edge,
                color: GraphView.COLORS.HIGHLIGHT,
                zIndex:99
            }



        })

        // Gode eksempler her på brug af reducers til hhv. highlight og mattering
        // https://github.com/jacomyal/sigma.js/blob/main/packages/storybook/stories/1-core-features/4-use-reducers/index.ts

        sigma.scheduleRender(); // (https://www.sigmajs.org/docs/advanced/lifecycle#manual-rendering-triggers)
    }


</script>

{#snippet info(/** @type {string} */ title, /** @type {string} */ text)}
    <div>
        <p class="details-key">{title}</p>
        <p class="details-value">{text.trim().length > 0 ? text : 'None'}</p>
    </div>
{/snippet}

<div class="explore">

    <aside class="explore-sidebar" aria-label="Search and filters">
        <div class="sidebar-section">
            <label class="eyebrow" for="search-input">Search</label>
            <div class="search-field">
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"></circle><line x1="16.5" y1="16.5" x2="21" y2="21"></line></svg>
                <input id="search-input" type="text" bind:value={queryState.queryString} placeholder="A verse (John 1:1) or a passage (Princ. 1.2.8)">
            </div>
        </div>

        <div class="sidebar-section">
            <span class="eyebrow">Show</span>
            <label class="switch-row" class:switch-disabled={graphViewState.hiddenNodes.size === 0}>
                <span class="switch-text">
                    <span>What the results are linked to</span>
                    <span class="switch-hint">The passages that quote a verse found, or the verses quoted in a passage found</span>
                </span>
                <input type="checkbox" class="switch" disabled={graphViewState.hiddenNodes.size === 0} bind:checked={graphViewState.showHiddenNeighbors}>
            </label>
            <label class="switch-row" class:switch-disabled={!graphViewState.currentSelection}>
                <span class="switch-text">
                    <span>Second-degree links</span>
                    <span class="switch-hint">
                        {graphViewState.currentSelection
                            ? 'For the selected dot: e.g. the verses quoted together with a verse'
                            : 'Click a dot first'}
                    </span>
                </span>
                <input type="checkbox" class="switch" disabled={!graphViewState.currentSelection} bind:checked={graphViewState.unfadeRelatedNodes}>
            </label>
        </div>

        <div class="sidebar-section">
            <span class="eyebrow">Filter by</span>

            <Panel
                    header={generatePanelHeaderWithFilterCount("Works of Origen", "work")}
                    accent="work"
                    count={facets.works.length}
                    isFilterPanel={true}
                    filterOptions={{
                        filterType: "work",
                        filterModes: ['any']
                    }}
            >
                <FilterList
                        facetOptions={facets.works}
                        type="work"
                />
            </Panel>

            <Panel
                    header={generatePanelHeaderWithFilterCount("Doctrines", "doctrine")}
                    accent="doctrine"
                    count={facets.doctrines.length}
                    isFilterPanel={true}
                    filterOptions={{
                        filterType: "doctrine",
                        filterModes: ['any', 'all']
                    }}
            >
                <FilterList
                        facetOptions={facets.doctrines}
                        type="doctrine"
                />
            </Panel>

            <Panel
                    header={generatePanelHeaderWithFilterCount("Biblical books", "reference")}
                    accent="reference"
                    count={facets.quotedReferences.length}
                    isFilterPanel={true}
                    filterOptions={{
                        filterType: "reference",
                        filterModes: ['any']
                    }}
            >
                <FilterList
                        facetOptions={facets.quotedReferences}
                        type="reference"
                />
            </Panel>

            {#if queryState.queryString !== '' || queryState.filters.length > 0}
                <button type="button" class="link-button" onclick={clearQueryState}>Clear search and filters</button>
            {/if}
        </div>

        <p class="sidebar-credit">
            Site developed by the <a href="https://chc.au.dk" target="_blank" rel="noopener">Center for Humanities Computing</a>, Aarhus University
        </p>
    </aside>

    <section class="graph-area" aria-label="Network of passages and biblical verses">
        <div id="sigma-container" bind:this={container}></div>

        {#if showWelcome}
            <div class="welcome-card">
                <button type="button" class="close-button" aria-label="Close the introduction" onclick={() => { welcomeDismissed = true; }}>×</button>
                <h1>Explore how Origen thinks with Scripture</h1>
                <p>
                    Each dot is a passage of Origen or a biblical verse he quotes.
                    Search a verse or a passage, or filter by doctrine, to see the clusters of Scripture behind his theology.
                </p>
                <span class="welcome-try">Start from an example:</span>
                <div class="chip-row">
                    <button type="button" class="chip chip-verse" onclick={() => tryReference('2Tim 3:16')}>2Tim 3:16</button>
                    <button type="button" class="chip chip-passage" onclick={() => tryReference('Princ. 4.2.4')}>Princ. 4.2.4</button>
                    <button type="button" class="chip" onclick={() => tryDoctrine('Angel of the Nations')}>Doctrine: Angel of the Nations</button>
                </div>
                <span class="welcome-figures">
                    {datasetFigures.passages.toLocaleString('en')} passages · {datasetFigures.works} works · {datasetFigures.doctrines} doctrines
                </span>
            </div>
        {/if}

        <div class="zoom-controls">
            <button type="button" aria-label="Zoom in" onclick={zoomIn}>+</button>
            <button type="button" aria-label="Zoom out" onclick={zoomOut}>−</button>
            <button type="button" aria-label="Fit the network to the screen" onclick={zoomReset}>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="4 9 4 4 9 4"></polyline><polyline points="20 9 20 4 15 4"></polyline><polyline points="4 15 4 20 9 20"></polyline><polyline points="20 15 20 20 15 20"></polyline></svg>
            </button>
        </div>

        <div class="legend">
            <span class="eyebrow">Legend</span>
            <span class="legend-row"><span class="legend-dot dot-passage"></span>Passage of Origen</span>
            <span class="legend-row"><span class="legend-dot dot-verse"></span>Biblical verse</span>
            <span class="legend-row"><span class="legend-dot dot-selected"></span>Selected</span>
            <span class="legend-note">Larger dot = quoted more often</span>
            <span class="legend-note">Nodes shown: {visibleNodeCount.toLocaleString('en')} of {graphViewModel.getMetadataForDataset().totalNodes.toLocaleString('en')}</span>
        </div>

    </section>

    <div
            id="details-panel"
            class:hidden={!graphViewState.currentSelection}
    >
        {#if graphViewState.currentSelection && selectedNodeDetails}
        <button type="button" class="close-button" aria-label="Close details" onclick={() => { graphViewState.currentSelection = null; }}>×</button>
        <Panel
                header={selectedNodeDetails.data.reference}
                isCollapsible={false}
        >
            {@render info("Work", selectedNodeDetails.data.work)}
            {@render info("Reference", selectedNodeDetails.data.reference)}
            {@render info("ID", graphViewState.currentSelection)}
            {@render info("Doctrines", selectedNodeDetails.doctrines.join(', '))}

            {#if selectedNodeDetails.data.type === "main"}
                {@render info("Biblical quotations", Array.from(selectedNodeDetails.neighbors)
                    .sort((a, b) => a.localeCompare(b))
                    .join(', '))}
            {:else}
                {@render info("Referencing passages", Array.from(selectedNodeDetails.neighbors)
                    .map(nodeID => graphViewModel.getWorkFromNodeID(nodeID))
                    .sort((a, b) => a.localeCompare(b))
                    .join(', '))}

                {#if selectedCoQuotations}
                    {@render info(
                        "Most often quoted with (number of shared passages)",
                        selectedCoQuotations.listed
                            .map(item => `${item.reference} (${item.count})`)
                            .join(', ')
                    )}
                    {#if selectedCoQuotations.onceOnly > 0}
                        <p class="details-value italic">
                            {selectedCoQuotations.onceOnly} other biblical {selectedCoQuotations.onceOnly === 1 ? 'quotation appears' : 'quotations appear'} together with it in only one passage.
                        </p>
                    {/if}
                {/if}
            {/if}

        </Panel>
        {/if}
    </div>
</div>

<style>
    #sigma-container {
        position: absolute;
        inset: 0;
        background-color: var(--graph-background);
    }
</style>
