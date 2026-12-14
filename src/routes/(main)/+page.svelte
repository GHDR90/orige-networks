<script>

    import { onMount, setContext, tick, untrack } from "svelte";
    import { browser } from "$app/environment";
    import { asset } from "$app/paths";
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
     * @prop {string|null} doctrineOnly - With two doctrines: only the passages tagged with this one and not the other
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
        },
        doctrineOnly: null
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
    const MAX_NODES_FOR_ALL_LABELS = 40;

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

    /** Items shown before a "show all" toggle in the details panel */
    const DETAILS_PREVIEW = { CO_QUOTATIONS: 8, DOCTRINES: 8, QUOTED_VERSES: 24 };

    /** Expanded state of the details panel sections (reset when the selection changes) */
    let detailsExpanded = $state({ coQuotations: false, doctrines: false, quotedVerses: false, works: /** @type {string[]} */ ([]) });

    $effect(() => {
        graphViewState.currentSelection; // reset on every new selection
        detailsExpanded = { coQuotations: false, doctrines: false, quotedVerses: false, works: [] };
    });

    /** Doctrines of the selected node, with counts */
    let selectedDoctrineCounts = $derived(
        graphViewState.currentSelection === null ? [] : graphViewModel.getDoctrineCountsFromNodeID(graphViewState.currentSelection)
    );

    /** For a selected verse: the passages quoting it, grouped by work */
    let selectedPassagesByWork = $derived(
        graphViewState.currentSelection === null || selectedNodeDetails?.data.type === "main"
            ? []
            : graphViewModel.getPassagesByWorkFromNodeID(graphViewState.currentSelection)
    );

    /** For a selected passage: the verses it quotes */
    let selectedQuotedVerses = $derived(
        graphViewState.currentSelection === null || selectedNodeDetails?.data.type !== "main"
            ? []
            : graphViewModel.getQuotedVersesFromNodeID(graphViewState.currentSelection)
    );

    /** Highest co-quotation count, to scale the bars */
    let coQuotationMax = $derived(selectedCoQuotations?.listed[0]?.count ?? 1);

    /** Highest doctrine count, to scale the bars */
    let doctrineMax = $derived(selectedDoctrineCounts[0]?.count ?? 1);

    /**
     * Moves the selection to another node from the details panel.
     * If the node is currently hidden, it is searched for so that it appears.
     * @param {string} id
     */
    function goToNode(id) {
        if (graphViewState.hiddenNodes.has(id)) {
            const reference = graphViewModel.graph.getNodeAttribute(id, 'data').reference.trim();
            queryState.queryString = reference;
            graphViewState.showHiddenNeighbors = true;
        }
        graphViewState.currentSelection = id;
        centerOnNode(id);
    }

    /**
     * From the details panel: shows the network of one doctrine
     * (clears the search and the other doctrine filters, keeps work/book filters)
     * @param {string} doctrine
     */
    function goToDoctrine(doctrine) {
        queryState.queryString = '';
        // Only the doctrine's own passages and verses, as when starting from a doctrine
        graphViewState.showHiddenNeighbors = false;
        queryState.filters = [
            ...queryState.filters.filter(f => f.type !== 'doctrine'),
            { type: 'doctrine', value: doctrine }
        ];
        graphViewState.currentSelection = null;
        sigma?.getCamera().animatedReset({ duration: 250 });
    }

    /**
     * @param {string} work
     */
    function toggleWork(work) {
        detailsExpanded.works = detailsExpanded.works.includes(work)
            ? detailsExpanded.works.filter(w => w !== work)
            : [...detailsExpanded.works, work];
    }

    /** Doctrines, works of Origen and biblical books currently used as filters */
    let activeDoctrines = $derived(queryState.filters.filter(f => f.type === 'doctrine').map(f => f.value));
    let activeWorks = $derived(queryState.filters.filter(f => f.type === 'work').map(f => f.value));
    let activeBooks = $derived(queryState.filters.filter(f => f.type === 'reference').map(f => f.value));

    /** The doctrine summary was closed by the user (reopens when the filters change) */
    let doctrineSummaryDismissed = $state(false);

    /** Expanded lists in the summary */
    let summaryExpanded = $state({ verses: false, doctrines: false, books: false });

    $effect(() => {
        queryState.filters.length;
        activeDoctrines.join('|');
        queryState.filterModes.doctrine;
        doctrineSummaryDismissed = false;
        summaryExpanded = { verses: false, doctrines: false, books: false };
        // A different set of doctrines: back to the normal combination
        untrack(() => {
            if (queryState.doctrineOnly && (activeDoctrines.length !== 2 || !activeDoctrines.includes(queryState.doctrineOnly))) {
                queryState.doctrineOnly = null;
            }
        });
    });

    /** Whether the right panel shows the summary of the selected doctrines */
    let showDoctrineSummary = $derived(
        queryState.filters.length > 0
        && queryState.queryString.trim() === ''
        && graphViewState.currentSelection === null
        && !doctrineSummaryDismissed
    );

    /** "Only one of the two doctrines" is in use (two doctrines selected) */
    let doctrineOnlyActive = $derived(
        activeDoctrines.length === 2 && queryState.doctrineOnly && activeDoctrines.includes(queryState.doctrineOnly)
            ? queryState.doctrineOnly
            : null
    );

    /** Summary of the current filters (doctrines, works, books) */
    let doctrineSummary = $derived(
        queryState.filters.length === 0 || queryState.queryString.trim() !== ''
            ? null
            : graphViewModel.getSelectionSummary(
                graphViewModel.getFilterSpec($state.snapshot(queryState.filters), $state.snapshot(queryState.filterModes), doctrineOnlyActive)
            )
    );

    /** With exactly two doctrines: how their passages overlap */
    let doctrineOverlap = $derived(doctrineSummary?.overlap ?? null);

    /**
     * How to combine the selected doctrines
     * @param {'any'|'all'|'only'} choice
     * @param {string|null} doctrine - For 'only'
     */
    function setDoctrineCombination(choice, doctrine = null) {
        if (choice === 'only') {
            queryState.doctrineOnly = doctrine;
        } else {
            queryState.doctrineOnly = null;
            queryState.filterModes.doctrine = choice;
        }
    }

    /** Current combination of two doctrines: 'any', 'all', or the doctrine shown alone */
    let doctrineCombination = $derived(
        doctrineOnlyActive ?? (queryState.filterModes.doctrine === 'all' ? 'all' : 'any')
    );

    /** The summary was closed, and would otherwise be shown: offer to reopen it */
    let canReopenSummary = $derived(
        doctrineSummaryDismissed
        && queryState.filters.length > 0
        && queryState.queryString.trim() === ''
        && graphViewState.currentSelection === null
    );

    /** Whether the right panel is open (node details or doctrine summary) */
    let detailsPanelOpen = $derived(graphViewState.currentSelection !== null || showDoctrineSummary);

    /** Items shown before "show all" in the doctrine summary */
    const SUMMARY_PREVIEW = { VERSES: 8, CO_DOCTRINES: 6, DOCTRINES: 8, BOOKS: 8 };

    /**
     * From the summary: shows one work of Origen or one biblical book
     * (replaces the filters of that kind, keeps the others)
     * @param {'work'|'reference'} type
     * @param {string} value
     */
    function focusFilter(type, value) {
        queryState.queryString = '';
        graphViewState.showHiddenNeighbors = false;
        queryState.filters = [
            ...queryState.filters.filter(f => f.type !== type),
            { type, value }
        ];
        graphViewState.currentSelection = null;
        sigma?.getCamera().animatedReset({ duration: 250 });
    }

    /**
     * From the doctrine summary: adds a doctrine and shows the passages tagged with all of them
     * @param {string} doctrine
     */
    function addDoctrine(doctrine) {
        if (!activeDoctrines.includes(doctrine)) {
            queryState.filters = [...queryState.filters, { type: 'doctrine', value: doctrine }];
        }
        queryState.filterModes.doctrine = 'all';
        queryState.doctrineOnly = null;
    }

    /**
     * Removes one active filter
     * @param {{ type: string, value: string }} filter
     */
    function removeFilter(filter) {
        queryState.filters = queryState.filters.filter(f => !(f.type === filter.type && f.value === filter.value));
    }

    /** Short label of a work of Origen, e.g. "Comm.Rom." from "Commentarii in Romanos (Comm.Rom.)" */
    function shortWork(/** @type {string} */ work) {
        const m = work.match(/\(([^()]*)\)\s*$/);
        return m ? m[1] : work;
    }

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
    /** The introduction was closed, and would otherwise be shown: offer to reopen it */
    let canReopenWelcome = $derived(
        welcomeDismissed
        && queryState.queryString === ''
        && queryState.filters.length === 0
        && graphViewState.currentSelection === null
    );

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

            // Links from other pages (e.g. the glossaries): ?doctrine=…&work=…&book=…&q=…
            // Unknown values are ignored
            const params = new URLSearchParams(window.location.search);
            /** @param {{ key: string }[]} list @param {string} value */
            const known = (list, value) => list.some(f => f.key === value);
            /** @param {Filter['type']} type @return {(value: string) => Filter} */
            const toFilter = (type) => (value) => ({ type, value });
            const linked = [
                ...params.getAll('doctrine').filter(v => known(facets.doctrines, v)).map(toFilter('doctrine')),
                ...params.getAll('work').filter(v => known(facets.works, v)).map(toFilter('work')),
                ...params.getAll('book').filter(v => known(facets.quotedReferences, v)).map(toFilter('reference'))
            ];
            if (linked.length > 0) {
                queryState.filters = linked;
            }
            const linkedQuery = params.get('q');
            if (linkedQuery) {
                tryReference(linkedQuery);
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
        queryState.doctrineOnly;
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
        detailsPanelOpen;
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

        let { queryString, filters, filterModes, doctrineOnly } = $state.snapshot(queryState);
        let results = graphViewModel.search(queryString, filters, filterModes, activeDoctrines.length === 2 ? doctrineOnly : null)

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

<div class="explore">

    <aside class="explore-sidebar" aria-label="Search and filters">
        <div class="sidebar-section">
            <label class="eyebrow" for="search-input">Search</label>
            <div class="search-field">
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"></circle><line x1="16.5" y1="16.5" x2="21" y2="21"></line></svg>
                <input id="search-input" type="text" bind:value={queryState.queryString} placeholder="A verse (John 1:1) or a passage (Princ. 1.2.8)">
            </div>
        </div>

        {#if queryState.filters.length > 0}
            <div class="sidebar-section active-filters">
                <span class="eyebrow">Active filters</span>
                <div class="chip-row">
                    {#each queryState.filters as filter (filter.type + filter.value)}
                        <span class="filter-chip accent-{filter.type}">
                            <span class="accent-dot" aria-hidden="true"></span>
                            <span class="filter-chip-label" title={filter.value}>{filter.type === 'work' ? shortWork(filter.value) : filter.value}</span>
                            <button type="button" aria-label="Remove filter {filter.value}" onclick={() => removeFilter(filter)}>×</button>
                        </span>
                    {/each}
                </div>
                {#if activeDoctrines.length > 1}
                    {@const two = activeDoctrines.length === 2}
                    <div class="combine-row">
                        <span>Passages tagged with</span>
                        <span class="mode-toggle accent-doctrine" role="group" aria-label="How to combine the selected doctrines">
                            <button type="button" class="mode-option" aria-pressed={doctrineCombination === 'any'} onclick={() => setDoctrineCombination('any')}>{two ? 'either' : 'at least one'}</button>
                            <button type="button" class="mode-option" aria-pressed={doctrineCombination === 'all'} onclick={() => setDoctrineCombination('all')}>{two ? 'both' : 'all'}</button>
                        </span>
                        <span>of these doctrines</span>
                    </div>
                    {#if doctrineOnlyActive}
                        <p class="switch-hint">
                            Now showing only <strong>{doctrineOnlyActive}</strong>, without {activeDoctrines.find(d => d !== doctrineOnlyActive)}.
                        </p>
                    {/if}
                {/if}
            </div>
        {/if}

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
                    countTitle="works of Origen in the database"
                    note="Number next to each work: its passages in the database."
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
                    countTitle="doctrines"
                    note="Number next to each doctrine: the passages tagged with it."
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
                    countTitle="biblical books quoted"
                    note="Number next to each book: how many times it is quoted in all. A verse quoted in five passages counts five times, so this is higher than the number of passages quoting the book (shown in the summary on the right)."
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
            <span class="sidebar-credit-pi">A project by Dr. <a href="https://pure.au.dk/portal/en/persons/giovanni.hermanin%40cas.au.dk/publications/" target="_blank" rel="noopener">Giovanni Hermanin de Reichenfeld</a></span>
            Site originally developed by the <a href="https://chc.au.dk" target="_blank" rel="noopener">Center for Humanities Computing</a>, Aarhus University.
            <span class="sidebar-logos">
                <img src="https://github.com/user-attachments/assets/c17a0944-274e-4e30-a3f4-3910f6c4cdde" alt="Funded by the European Union">
                <img src={asset('/images/au-logo.svg')} alt="Aarhus University">
            </span>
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
                    Search a verse or a passage, or filter by doctrine, biblical book or work of Origen, to see the clusters of Scripture behind his theology.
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
                <span class="welcome-byline">
                    A project by Dr. <a href="https://pure.au.dk/portal/en/persons/giovanni.hermanin%40cas.au.dk/publications/" target="_blank" rel="noopener">Giovanni Hermanin de Reichenfeld</a>
                </span>
            </div>
        {/if}

        {#if canReopenWelcome}
            <button type="button" class="reopen-button reopen-left" onclick={() => { welcomeDismissed = false; }}>
                <span aria-hidden="true">?</span> About this map
            </button>
        {/if}
        {#if canReopenSummary}
            <button type="button" class="reopen-button reopen-right" onclick={() => { doctrineSummaryDismissed = false; }}>
                Show summary <span aria-hidden="true">›</span>
            </button>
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
            class:hidden={!detailsPanelOpen}
    >
        {#if graphViewState.currentSelection && selectedNodeDetails}
        <button type="button" class="close-button" aria-label="Close details" onclick={() => { graphViewState.currentSelection = null; }}>×</button>
        {#if queryState.filters.length > 0 && queryState.queryString.trim() === ''}
            <button type="button" class="link-button back-link" onclick={() => { graphViewState.currentSelection = null; }}>← Back to the summary</button>
        {/if}
        {@const isPassage = selectedNodeDetails.data.type === "main"}
        {@const reference = selectedNodeDetails.data.reference.trim()}
        <header class="details-header">
            <p class="details-kicker" class:kicker-passage={isPassage} class:kicker-verse={!isPassage}>
                {isPassage ? 'Passage of Origen' : 'Biblical verse'} · {selectedNodeDetails.data.work}
            </p>
            <h2 class="details-title">{reference}</h2>
            <p class="details-subtitle">
                {#if isPassage}
                    Quotes {selectedQuotedVerses.length} biblical {selectedQuotedVerses.length === 1 ? 'verse' : 'verses'}
                {:else}
                    {@const passageCount = selectedPassagesByWork.reduce((sum, g) => sum + g.passages.length, 0)}
                    Quoted in {passageCount} {passageCount === 1 ? 'passage' : 'passages'}
                    of {selectedPassagesByWork.length} {selectedPassagesByWork.length === 1 ? 'work' : 'works'}
                {/if}
            </p>
        </header>

        <section class="details-section">
            <h3 class="details-key accent-doctrine"><span class="accent-dot" aria-hidden="true"></span>Doctrines</h3>
            {#if selectedDoctrineCounts.length > 0}
                {#if !isPassage}
                    <p class="details-note">Number of passages quoting this verse that carry the doctrine. Click one to see its network.</p>
                    <ul class="bar-list">
                        {#each (detailsExpanded.doctrines ? selectedDoctrineCounts : selectedDoctrineCounts.slice(0, DETAILS_PREVIEW.DOCTRINES)) as item (item.doctrine)}
                            <li>
                                <button type="button" class="bar-row bar-stacked bar-doctrine" onclick={() => goToDoctrine(item.doctrine)} title="See the network of {item.doctrine}">
                                    <span class="bar-label">{item.doctrine}</span>
                                    <span class="bar-count">{item.count}</span>
                                    <span class="bar-track"><span class="bar-fill" style="width: {Math.max(3, (item.count / doctrineMax) * 100)}%"></span></span>
                                </button>
                            </li>
                        {/each}
                    </ul>
                {:else}
                    <p class="details-note">Click one to see its network.</p>
                    <div class="chip-row">
                        {#each selectedDoctrineCounts as item (item.doctrine)}
                            <button type="button" class="chip chip-doctrine chip-small" onclick={() => goToDoctrine(item.doctrine)}>{item.doctrine}</button>
                        {/each}
                    </div>
                {/if}
                {#if !isPassage && selectedDoctrineCounts.length > DETAILS_PREVIEW.DOCTRINES}
                    <button type="button" class="link-button" onclick={() => { detailsExpanded.doctrines = !detailsExpanded.doctrines; }}>
                        {detailsExpanded.doctrines ? 'Show fewer' : `Show all ${selectedDoctrineCounts.length}`}
                    </button>
                {/if}
            {:else}
                <p class="details-note">None</p>
            {/if}
        </section>

        {#if !isPassage && selectedCoQuotations}
            <section class="details-section">
                <h3 class="details-key accent-reference"><span class="accent-dot" aria-hidden="true"></span>Most often quoted with</h3>
                {#if selectedCoQuotations.listed.length > 0}
                    <p class="details-note">Number of passages quoting both verses</p>
                    <ul class="bar-list">
                        {#each (detailsExpanded.coQuotations ? selectedCoQuotations.listed : selectedCoQuotations.listed.slice(0, DETAILS_PREVIEW.CO_QUOTATIONS)) as item (item.id)}
                            <li>
                                <button type="button" class="bar-row" onclick={() => goToNode(item.id)} title="Go to {item.reference.trim()}">
                                    <span class="bar-label">{item.reference.trim()}</span>
                                    <span class="bar-track"><span class="bar-fill" style="width: {Math.max(4, (item.count / coQuotationMax) * 100)}%"></span></span>
                                    <span class="bar-count">{item.count}</span>
                                </button>
                            </li>
                        {/each}
                    </ul>
                    {#if selectedCoQuotations.listed.length > DETAILS_PREVIEW.CO_QUOTATIONS}
                        <button type="button" class="link-button" onclick={() => { detailsExpanded.coQuotations = !detailsExpanded.coQuotations; }}>
                            {detailsExpanded.coQuotations ? 'Show fewer' : `Show all ${selectedCoQuotations.listed.length}`}
                        </button>
                    {/if}
                {:else}
                    <p class="details-note">No verse is quoted together with it in more than one passage.</p>
                {/if}
                {#if selectedCoQuotations.onceOnly > 0}
                    <p class="details-note">
                        + {selectedCoQuotations.onceOnly} other {selectedCoQuotations.onceOnly === 1 ? 'verse' : 'verses'} quoted together with it in a single passage.
                    </p>
                {/if}
            </section>
        {/if}

        {#if isPassage}
            <section class="details-section">
                <h3 class="details-key accent-reference"><span class="accent-dot" aria-hidden="true"></span>Biblical verses quoted</h3>
                {#if selectedQuotedVerses.length > 0}
                    <div class="chip-row">
                        {#each (detailsExpanded.quotedVerses ? selectedQuotedVerses : selectedQuotedVerses.slice(0, DETAILS_PREVIEW.QUOTED_VERSES)) as verse (verse.id)}
                            <button type="button" class="chip chip-verse chip-small" onclick={() => goToNode(verse.id)}>{verse.reference}</button>
                        {/each}
                    </div>
                    {#if selectedQuotedVerses.length > DETAILS_PREVIEW.QUOTED_VERSES}
                        <button type="button" class="link-button" onclick={() => { detailsExpanded.quotedVerses = !detailsExpanded.quotedVerses; }}>
                            {detailsExpanded.quotedVerses ? 'Show fewer' : `Show all ${selectedQuotedVerses.length}`}
                        </button>
                    {/if}
                {:else}
                    <p class="details-note">None</p>
                {/if}
            </section>
        {/if}

        {#if !isPassage}
            <section class="details-section">
                <h3 class="details-key accent-work"><span class="accent-dot" aria-hidden="true"></span>Quoted in</h3>
                <ul class="work-list">
                    {#each selectedPassagesByWork as group (group.work)}
                        {@const open = detailsExpanded.works.includes(group.work)}
                        <li>
                            <button type="button" class="work-row" aria-expanded={open} onclick={() => toggleWork(group.work)}>
                                <span class="work-chevron" class:open>›</span>
                                <span class="work-name">{group.work}</span>
                                <span class="work-count">{group.passages.length}</span>
                            </button>
                            {#if open}
                                <div class="chip-row work-passages">
                                    {#each group.passages as passage (passage.id)}
                                        <button type="button" class="chip chip-passage chip-small" onclick={() => goToNode(passage.id)}>{passage.reference.trim()}</button>
                                    {/each}
                                </div>
                            {/if}
                        </li>
                    {/each}
                </ul>
            </section>
        {/if}
        {:else if showDoctrineSummary && doctrineSummary}
        {@const s = doctrineSummary}
        {@const verseMax = s.verses[0]?.count ?? 1}
        {@const workMax = s.works[0]?.count ?? 1}
        {@const docMax = s.doctrines[0]?.count ?? 1}
        {@const bookMax = s.books[0]?.count ?? 1}
        <button type="button" class="close-button" aria-label="Close summary" onclick={() => { doctrineSummaryDismissed = true; }}>×</button>
        <header class="details-header">
            <p class="details-kicker" class:kicker-doctrine={activeDoctrines.length > 0} class:kicker-verse={activeDoctrines.length === 0 && activeBooks.length > 0} class:kicker-passage={activeDoctrines.length === 0 && activeBooks.length === 0}>
                {#if activeDoctrines.length === 0}
                    {#if activeBooks.length > 0}
                        {activeBooks.length === 1 ? 'Biblical book' : `${activeBooks.length} biblical books · quoting at least one`}
                    {:else}
                        {activeWorks.length === 1 ? 'Work of Origen' : `${activeWorks.length} works of Origen`}
                    {/if}
                {:else if activeDoctrines.length === 1}
                    Doctrine
                {:else}
                    {#if doctrineOnlyActive}
                        2 doctrines · only one of them
                    {:else}
                        {activeDoctrines.length} doctrines · tagged with {queryState.filterModes.doctrine === 'all' ? (activeDoctrines.length === 2 ? 'both' : 'all') : (activeDoctrines.length === 2 ? 'either' : 'at least one')}
                    {/if}
                {/if}
            </p>
            <h2 class="details-title">
                {#if activeDoctrines.length > 0}
                    {activeDoctrines.join(' + ')}
                {:else if activeBooks.length > 0}
                    {activeBooks.join(' + ')}
                {:else}
                    {activeWorks.map(shortWork).join(' + ')}
                {/if}
            </h2>
            {#if (activeDoctrines.length > 0 && activeBooks.length > 0) || ((activeDoctrines.length > 0 || activeBooks.length > 0) && activeWorks.length > 0)}
                <p class="details-context">
                    {#if activeDoctrines.length > 0 && activeBooks.length > 0}
                        <span>Quoting {activeBooks.join(' or ')}</span>
                    {/if}
                    {#if activeWorks.length > 0}
                        <span>In {activeWorks.map(shortWork).join(' or ')}</span>
                    {/if}
                </p>
            {/if}
            <p class="details-subtitle">
                {s.passageCount} {s.passageCount === 1 ? 'passage' : 'passages'}{#if doctrineOnlyActive}{' '}tagged with {doctrineOnlyActive} but not {activeDoctrines.find(d => d !== doctrineOnlyActive)}{:else if activeDoctrines.length > 1}{' '}tagged with {queryState.filterModes.doctrine === 'all' ? (activeDoctrines.length === 2 ? 'both' : 'all of them') : (activeDoctrines.length === 2 ? 'either' : 'at least one of them')}{/if}
                · {s.verseCount} {s.verseCount === 1 ? 'verse' : 'verses'}{activeBooks.length > 0 ? ` of ${activeBooks.length === 1 ? activeBooks[0] : 'these books'}` : ''} quoted
                {#if activeWorks.length !== 1}· {s.works.length} {s.works.length === 1 ? 'work' : 'works'}{/if}
            </p>
        </header>

        {#if doctrineOverlap}
            {@const o = doctrineOverlap}
            {@const total = o.onlyFirst + o.both + o.onlySecond}
            {@const parts = [
                { key: activeDoctrines[0], label: `Only ${activeDoctrines[0]}`, count: o.onlyFirst, cls: 'seg-first', choice: 'only' },
                { key: 'all', label: 'Both', count: o.both, cls: 'seg-both', choice: 'all' },
                { key: activeDoctrines[1], label: `Only ${activeDoctrines[1]}`, count: o.onlySecond, cls: 'seg-second', choice: 'only' }
            ]}
            <section class="details-section">
                <h3 class="details-key accent-doctrine"><span class="accent-dot" aria-hidden="true"></span>How the two doctrines overlap</h3>
                <p class="details-note">Passages tagged with each. Click a part to show only those passages.</p>
                {#if total > 0}
                    <div class="overlap-bar" role="group" aria-label="Overlap of the two doctrines">
                        {#each parts as part (part.cls)}
                            {#if part.count > 0}
                                <button type="button"
                                        class="overlap-seg {part.cls}"
                                        class:seg-active={doctrineCombination === part.key}
                                        style="flex-grow: {part.count}"
                                        title="{part.label}: {part.count}"
                                        aria-pressed={doctrineCombination === part.key}
                                        onclick={() => setDoctrineCombination(part.choice === 'only' ? 'only' : 'all', part.choice === 'only' ? part.key : null)}
                                >{part.count}</button>
                            {/if}
                        {/each}
                    </div>
                    <ul class="overlap-legend">
                        {#each parts as part (part.cls)}
                            <li>
                                <button type="button"
                                        class="overlap-legend-item"
                                        class:seg-active={doctrineCombination === part.key}
                                        disabled={part.count === 0}
                                        onclick={() => setDoctrineCombination(part.choice === 'only' ? 'only' : 'all', part.choice === 'only' ? part.key : null)}
                                >
                                    <span class="overlap-swatch {part.cls}" aria-hidden="true"></span>
                                    <span class="overlap-label">{part.label}</span>
                                    <span class="bar-count">{part.count}</span>
                                </button>
                            </li>
                        {/each}
                    </ul>
                    {#if doctrineCombination !== 'any'}
                        <button type="button" class="link-button" onclick={() => setDoctrineCombination('any')}>Show all {total} passages (either doctrine)</button>
                    {/if}
                {/if}
            </section>
        {/if}

        {#if s.passageCount === 0}
            <p class="details-note">No passage matches all these filters together. Remove one of the active filters{activeDoctrines.length > 1 ? `, or choose “${activeDoctrines.length === 2 ? 'either' : 'at least one'}” for the doctrines` : ''}.</p>
        {:else}
            {#if activeDoctrines.length === 0 && s.doctrines.length > 0}
                <section class="details-section">
                    <h3 class="details-key accent-doctrine"><span class="accent-dot" aria-hidden="true"></span>Doctrines</h3>
                    <p class="details-note">Number of these passages that carry the doctrine. Click one to see its passages here.</p>
                    <ul class="bar-list">
                        {#each (summaryExpanded.doctrines ? s.doctrines : s.doctrines.slice(0, SUMMARY_PREVIEW.DOCTRINES)) as item (item.doctrine)}
                            <li>
                                <button type="button" class="bar-row bar-stacked bar-doctrine" onclick={() => goToDoctrine(item.doctrine)} title="Show the passages tagged with {item.doctrine}">
                                    <span class="bar-label">{item.doctrine}</span>
                                    <span class="bar-count">{item.count}</span>
                                    <span class="bar-track"><span class="bar-fill" style="width: {Math.max(3, (item.count / docMax) * 100)}%"></span></span>
                                </button>
                            </li>
                        {/each}
                    </ul>
                    {#if s.doctrines.length > SUMMARY_PREVIEW.DOCTRINES}
                        <button type="button" class="link-button" onclick={() => { summaryExpanded.doctrines = !summaryExpanded.doctrines; }}>
                            {summaryExpanded.doctrines ? 'Show fewer' : `Show all ${s.doctrines.length}`}
                        </button>
                    {/if}
                </section>
            {/if}

            <section class="details-section">
                <h3 class="details-key accent-reference"><span class="accent-dot" aria-hidden="true"></span>{activeBooks.length === 1 ? `Verses of ${activeBooks[0]} most quoted` : 'Verses most quoted'}</h3>
                <p class="details-note">Number of these passages quoting the verse</p>
                <ul class="bar-list">
                    {#each (summaryExpanded.verses ? s.verses.slice(0, 50) : s.verses.slice(0, SUMMARY_PREVIEW.VERSES)) as item (item.id)}
                        <li>
                            <button type="button" class="bar-row" onclick={() => goToNode(item.id)} title="Go to {item.reference}">
                                <span class="bar-label">{item.reference}</span>
                                <span class="bar-track"><span class="bar-fill" style="width: {Math.max(4, (item.count / verseMax) * 100)}%"></span></span>
                                <span class="bar-count">{item.count}</span>
                            </button>
                        </li>
                    {/each}
                </ul>
                {#if s.verses.length > SUMMARY_PREVIEW.VERSES}
                    <button type="button" class="link-button" onclick={() => { summaryExpanded.verses = !summaryExpanded.verses; }}>
                        {summaryExpanded.verses ? 'Show fewer' : `Show the top ${Math.min(50, s.verses.length)}`}
                    </button>
                {/if}
            </section>

            {#if activeBooks.length !== 1 && s.books.length > 0}
                <section class="details-section">
                    <h3 class="details-key accent-reference"><span class="accent-dot" aria-hidden="true"></span>Biblical books most quoted</h3>
                    <p class="details-note">Number of these passages quoting the book. Click one to see its passages here.</p>
                    <ul class="bar-list">
                        {#each (summaryExpanded.books ? s.books : s.books.slice(0, SUMMARY_PREVIEW.BOOKS)) as item (item.book)}
                            <li>
                                <button type="button" class="bar-row bar-stacked" onclick={() => focusFilter('reference', item.book)} title="Show the passages quoting {item.book}">
                                    <span class="bar-label">{item.book}</span>
                                    <span class="bar-count">{item.count}</span>
                                    <span class="bar-track"><span class="bar-fill" style="width: {Math.max(3, (item.count / bookMax) * 100)}%"></span></span>
                                </button>
                            </li>
                        {/each}
                    </ul>
                    {#if s.books.length > SUMMARY_PREVIEW.BOOKS}
                        <button type="button" class="link-button" onclick={() => { summaryExpanded.books = !summaryExpanded.books; }}>
                            {summaryExpanded.books ? 'Show fewer' : `Show all ${s.books.length}`}
                        </button>
                    {/if}
                </section>
            {/if}

            {#if activeWorks.length !== 1}
                <section class="details-section">
                    <h3 class="details-key accent-work"><span class="accent-dot" aria-hidden="true"></span>In which works</h3>
                    <p class="details-note">Number of passages. Click one to see its passages here.</p>
                    <ul class="bar-list">
                        {#each s.works as item (item.work)}
                            <li>
                                <button type="button" class="bar-row bar-work" onclick={() => focusFilter('work', item.work)} title={item.work}>
                                    <span class="bar-label">{shortWork(item.work)}</span>
                                    <span class="bar-track"><span class="bar-fill" style="width: {Math.max(4, (item.count / workMax) * 100)}%"></span></span>
                                    <span class="bar-count">{item.count}</span>
                                </button>
                            </li>
                        {/each}
                    </ul>
                </section>
            {/if}

            {#if activeDoctrines.length === 1 && s.doctrines.length > 0}
                <section class="details-section">
                    <h3 class="details-key accent-doctrine"><span class="accent-dot" aria-hidden="true"></span>Often tagged together with</h3>
                    <p class="details-note">Number of these passages that also carry the doctrine. Click one to see the passages tagged with both.</p>
                    <ul class="bar-list">
                        {#each s.doctrines.slice(0, SUMMARY_PREVIEW.CO_DOCTRINES) as item (item.doctrine)}
                            <li>
                                <button type="button" class="bar-row bar-stacked bar-doctrine" onclick={() => addDoctrine(item.doctrine)} title="Add {item.doctrine}">
                                    <span class="bar-label">+ {item.doctrine}</span>
                                    <span class="bar-count">{item.count}</span>
                                    <span class="bar-track"><span class="bar-fill" style="width: {Math.max(3, (item.count / docMax) * 100)}%"></span></span>
                                </button>
                            </li>
                        {/each}
                    </ul>
                </section>
            {/if}
        {/if}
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
