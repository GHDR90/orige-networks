import {bfsFromNode} from 'graphology-traversal/bfs';

class GraphViewModel {
    /**
     * @type {import('graphology').default}
     */
    graph;

    /**
     * @type {FacetListObject}
     */
    #facets;

    /**
     * Creates a new instance
     * @param {import('graphology').default} graph
     * @param {FacetListObject} facets
     */
    constructor(graph, facets){
        this.graph = graph;
        this.#facets = facets;
    }

    /**
     * Returns a set of all node IDs
     * @return {Set<string>}
     */
    getNodeIDSet() {
        return new Set(this.graph.nodes());
    }

    /**
     * Returns all facets
     * @return {FacetListObject}
     */
    getFacets() {
        return this.#facets;
    }

    /**
     * Performs a search in the graph data
     * @param {string} query - A query string
     * @param {Filter[]} filters - A list of applied filters
     * @param {{ work: string, doctrine: string, reference: string }} filterModes
     * @param {string|null} doctrineOnly - With two doctrines: show only the passages tagged with this one and not the other
     * @return {{ resultSet: Set<string> }}
     */
    search(query, filters, filterModes, doctrineOnly = null) {
        let trimmedQueryStr = query.trim();

        let results = new Set(this.graph.nodes());

        if (trimmedQueryStr.length > 0) {
            let searchResults = new Set(this.graph.filterNodes((key, attributes) => {
                return this.#nodeMatchesQueryString(trimmedQueryStr, attributes.data);
            }));
            results = results.intersection(searchResults);
        }

        if (filters.length > 0) {
            let filterResults = new Set(this.graph.filterNodes((key, attributes) => {
                return this.#nodeMatchesFilterList(key, filters, filterModes, doctrineOnly);
            }));
            results = results.intersection(filterResults);
        }

        return {
            resultSet: results,
            // facets
        }
    }

    /**
     * Whether a node matches a query string. Search fields: 'work' and 'reference'
     * @param {string} str
     * @param {NodeObject} data
     * @return {boolean}
     */
    #nodeMatchesQueryString(str, data) {
        let lowerStr = str.toLowerCase();

        if (data.work && data.work.toLowerCase().indexOf(lowerStr) !== -1) {
            return true;
        }
        if (data.reference && data.reference.toLowerCase().indexOf(lowerStr) !== -1) {
            return true;
        }
        return false;
    }

    /**
     * Whether a node matches one or more filters in the list
     * @param {string} nodeID
     * @param {Filter[]} filters
     * @param {{ work: string, doctrine: string, reference: string }} filterModes
     * @param {string|null} doctrineOnly
     * @return {boolean}
     */
    #nodeMatchesFilterList(nodeID, filters, filterModes, doctrineOnly = null) {
        let data = this.graph.getNodeAttribute(nodeID, 'data');

        let match = true;

        const workFilters = filters.filter(f => f.type === 'work');
        if (workFilters.length > 0) {
            const mode = filterModes.work;
            if (mode === 'any') {
                match = match && this.#nodeMatchesAnyFilterInList(nodeID, data, workFilters);
            } else {
                match = match && this.#nodeMatchesAllFiltersInList(nodeID, data, workFilters);
            }
        }

        const doctrineFilters = filters.filter(f => f.type === 'doctrine');
        if (doctrineFilters.length > 0) {
            const doctrines = doctrineFilters.map(f => f.value);
            const mode = filterModes.doctrine === 'all' ? 'all' : 'any';
            const only = doctrineOnly && doctrines.includes(doctrineOnly) ? doctrineOnly : null;
            if (data.type === 'main') {
                match = match && this.#passageMatchesDoctrines(nodeID, doctrines, mode, only);
            } else {
                // A biblical verse matches if at least one passage quoting it matches
                // (for "all": one single passage must carry all the doctrines)
                match = match && this.graph.someNeighbor(nodeID,
                    (passageID) => this.#passageMatchesDoctrines(passageID, doctrines, mode, only));
            }
        }

        const referenceFilters = filters.filter(f => f.type === 'reference');
        if (referenceFilters.length > 0) {
            const mode = filterModes.reference;
            if (mode === 'any') {
                match = match && this.#nodeMatchesAnyFilterInList(nodeID, data, referenceFilters);
            } else {
                match = match && this.#nodeMatchesAllFiltersInList(nodeID, data, referenceFilters);
            }
        }

        return match;
    }

    /**
     * Whether a node matches any of the filters in the provided list
     * @param {string} nodeID
     * @param {Entry} data
     * @param {Filter[]} filters
     * @return {boolean}
     */
    #nodeMatchesAnyFilterInList(nodeID, data, filters) {
        for (let filter of filters) {
            if (this.#nodeMatchesFilter(nodeID, data, filter)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Whether a node matches all of the filters in the provided list
     * @param {string} nodeID
     * @param {Entry} data
     * @param {Filter[]} filters
     * @return {boolean}
     */
    #nodeMatchesAllFiltersInList(nodeID, data, filters) {
        for (let filter of filters) {
            if (!this.#nodeMatchesFilter(nodeID, data, filter)) {
                return false;
            }
        }
        return true;
    }

    /**
     * Whether a nodeID matches the given filter
     * @param {string} nodeID
     * @param {Entry} nodeData
     * @param {Filter} filter
     * @return {boolean}
     */
    #nodeMatchesFilter(nodeID, nodeData, filter) {
        if ((filter.type === 'work' || filter.type === 'reference') && nodeData.work === filter.value) {
            return true;
        }
        if (filter.type === 'doctrine' && this.#getDoctrinesFromNodeID(nodeID).includes(filter.value)) {
            return true;
        }
    }

    /**
     * Retrieves the title of the work (Origen or biblical) from the node ID
     * @param {string} nodeID
     * @return {string}
     */
    getWorkFromNodeID(nodeID) {
        let data = this.graph.getNodeAttribute(nodeID, 'data');
        return data.reference;
    }

    /**
     * Gets details about a single node
     * @param {string} nodeID
     * @return {{data: NodeObject, doctrines: string[], neighbors: Set<string>}}
     */
    getDetailsFromNodeID(nodeID) {
        let data = this.graph.getNodeAttribute(nodeID, 'data');
        let doctrines = this.#getDoctrinesFromNodeID(nodeID);
        let neighbors = new Set(this.#getNeighborsFromNodeID(nodeID));

        return {
            data,
            doctrines,
            neighbors
        }
    }

    /**
     * For a biblical quotation node, counts the other biblical quotations that are
     * cited in the same Origenian passages (co-quotations).
     * Each passage is counted once per pair, so `count` is the number of passages
     * in which both quotations appear together.
     * @param {string} nodeID - ID of a quotation node ("quotedWork")
     * @param {number} minCount - Only return co-quotations shared by at least this many passages
     * @return {{ id: string, reference: string, count: number }[]} - Sorted by count (desc), then reference
     */
    getCoQuotationsFromNodeID(nodeID, minCount = 1) {
        /** @type {Map<string, number>} */
        const counts = new Map();

        for (const passageID of this.graph.neighbors(nodeID)) {
            for (const otherID of this.graph.neighbors(passageID)) {
                if (otherID === nodeID) {
                    continue;
                }
                counts.set(otherID, (counts.get(otherID) ?? 0) + 1);
            }
        }

        return Array.from(counts, ([id, count]) => ({
                id,
                reference: this.graph.getNodeAttribute(id, 'data')?.reference ?? id,
                count
            }))
            .filter(item => item.count >= minCount)
            .sort((a, b) => b.count - a.count || a.reference.localeCompare(b.reference));
    }

    /**
     * Gets all neighbors belonging to the node
     * @param {string} nodeID
     * @return {string[]}
     */
    #getNeighborsFromNodeID(nodeID) {
        return this.graph.neighbors(nodeID);
    }

    /**
     * Gets all nodes within N degrees of the starting node.
     * Starting node = 0, direct neighbors = 1, etc.
     * @param {string} nodeID
     * @param {number} maxDegree
     * @return {Set<string>} - A set of node IDs
     */
    getNDegreeNeighborsFromNodeID(nodeID, maxDegree = 1) {
        let results = new Set();

        bfsFromNode(this.graph, nodeID, function (node, attr, depth) {
            results.add(node);
            return depth >= maxDegree;
        });

        return results;
    }

    /**
     * Retrieves a list of unique doctrines associated with a given node
     * @param {string} nodeID
     * @return {string[]}
     */
    #getDoctrinesFromNodeID(nodeID) {
        let allDoctrines = this.graph.mapEdges(nodeID, (edge, attr) => {
            return attr.data.doctrines;
        }).flat();

        let uniqueDoctrines = new Set(allDoctrines);
        return Array.from(uniqueDoctrines);
    }

    /**
     * Returns metadata about the full dataset
     * @return {{ totalNodes: number, totalEdges: number }}
     */
    /**
     * Doctrines linked to a node, with counts.
     * For a biblical verse: number of distinct passages quoting it that carry each doctrine.
     * For a passage of Origen: its own doctrines (count = 1 each).
     * @param {string} nodeID
     * @return {{ doctrine: string, count: number }[]} - Sorted by count (desc), then name
     */
    getDoctrineCountsFromNodeID(nodeID) {
        const data = this.graph.getNodeAttribute(nodeID, 'data');
        /** @type {Map<string, number>} */
        const counts = new Map();

        if (data.type === 'main') {
            for (const doctrine of this.#getDoctrinesFromNodeID(nodeID)) {
                counts.set(doctrine, 1);
            }
        } else {
            // graph.neighbors() returns each passage once, even if it quotes the verse twice
            for (const passageID of this.graph.neighbors(nodeID)) {
                for (const doctrine of this.#getDoctrinesFromNodeID(passageID)) {
                    counts.set(doctrine, (counts.get(doctrine) ?? 0) + 1);
                }
            }
        }

        return Array.from(counts, ([doctrine, count]) => ({ doctrine, count }))
            .sort((a, b) => b.count - a.count || a.doctrine.localeCompare(b.doctrine));
    }

    /**
     * For a biblical verse: the passages quoting it, grouped by Origen's work.
     * @param {string} nodeID
     * @return {{ work: string, passages: { id: string, reference: string }[] }[]} - Largest groups first
     */
    getPassagesByWorkFromNodeID(nodeID) {
        /** @type {Map<string, { id: string, reference: string }[]>} */
        const groups = new Map();

        for (const passageID of this.graph.neighbors(nodeID)) {
            const data = this.graph.getNodeAttribute(passageID, 'data');
            const list = groups.get(data.work) ?? [];
            list.push({ id: passageID, reference: data.reference });
            groups.set(data.work, list);
        }

        return Array.from(groups, ([work, passages]) => ({
                work,
                passages: passages.sort((a, b) => a.reference.localeCompare(b.reference, 'en', { numeric: true }))
            }))
            .sort((a, b) => b.passages.length - a.passages.length || a.work.localeCompare(b.work));
    }

    /**
     * For a passage of Origen: the biblical verses it quotes, in reading order of the references.
     * @param {string} nodeID
     * @return {{ id: string, reference: string }[]}
     */
    getQuotedVersesFromNodeID(nodeID) {
        return this.graph.neighbors(nodeID)
            .map(id => ({ id, reference: this.graph.getNodeAttribute(id, 'data').reference.trim() }))
            .sort((a, b) => a.reference.localeCompare(b.reference, 'en', { numeric: true }));
    }

    /**
     * Whether a passage of Origen is tagged with the doctrines
     * @param {string} passageID
     * @param {string[]} doctrines
     * @param {'any'|'all'} mode
     * @param {string|null} only - If set: tagged with this doctrine and with none of the others
     * @return {boolean}
     */
    #passageMatchesDoctrines(passageID, doctrines, mode, only = null) {
        const own = this.#getDoctrinesFromNodeID(passageID);
        if (only) {
            return own.includes(only) && doctrines.every(d => d === only || !own.includes(d));
        }
        return mode === 'all'
            ? doctrines.every(d => own.includes(d))
            : doctrines.some(d => own.includes(d));
    }

    /**
     * Overlap of two doctrines: passages tagged with only the first, both, only the second
     * @param {string} first
     * @param {string} second
     * @param {string[]} works - Selected works of Origen (empty = all works)
     * @return {{ onlyFirst: number, both: number, onlySecond: number }}
     */
    getDoctrineOverlap(first, second, works = []) {
        const result = { onlyFirst: 0, both: 0, onlySecond: 0 };
        this.graph.forEachNode((id, attributes) => {
            if (attributes.data.type !== 'main') return;
            if (works.length > 0 && !works.includes(attributes.data.work)) return;
            const own = this.#getDoctrinesFromNodeID(id);
            const a = own.includes(first);
            const b = own.includes(second);
            if (a && b) result.both++;
            else if (a) result.onlyFirst++;
            else if (b) result.onlySecond++;
        });
        return result;
    }

    /**
     * Summary of the passages of Origen tagged with the selected doctrines.
     * Book filters are ignored here: they select verses, not passages.
     * @param {string[]} doctrines - Selected doctrines (at least one)
     * @param {'any'|'all'} mode - Passages tagged with any / all of the doctrines
     * @param {string[]} works - Selected works of Origen (empty = all works)
     * @param {string|null} only - Passages tagged with this doctrine and none of the others
     * @return {{
     *   passageCount: number,
     *   verseCount: number,
     *   verses: { id: string, reference: string, count: number }[],
     *   works: { work: string, count: number }[],
     *   coDoctrines: { doctrine: string, count: number }[]
     * }}
     */
    getDoctrineSummary(doctrines, mode, works = [], only = null) {
        const passages = this.graph.filterNodes((id, attributes) => {
            if (attributes.data.type !== 'main') return false;
            if (works.length > 0 && !works.includes(attributes.data.work)) return false;
            return this.#passageMatchesDoctrines(id, doctrines, mode, only);
        });

        /** @type {Map<string, number>} */
        const verseCounts = new Map();
        /** @type {Map<string, number>} */
        const workCounts = new Map();
        /** @type {Map<string, number>} */
        const coCounts = new Map();

        for (const passageID of passages) {
            const data = this.graph.getNodeAttribute(passageID, 'data');
            workCounts.set(data.work, (workCounts.get(data.work) ?? 0) + 1);
            for (const verseID of this.graph.neighbors(passageID)) {
                verseCounts.set(verseID, (verseCounts.get(verseID) ?? 0) + 1);
            }
            for (const doctrine of this.#getDoctrinesFromNodeID(passageID)) {
                if (!doctrines.includes(doctrine)) {
                    coCounts.set(doctrine, (coCounts.get(doctrine) ?? 0) + 1);
                }
            }
        }

        const verses = Array.from(verseCounts, ([id, count]) => ({
                id,
                reference: this.graph.getNodeAttribute(id, 'data').reference.trim(),
                count
            }))
            .sort((a, b) => b.count - a.count || a.reference.localeCompare(b.reference, 'en', { numeric: true }));

        return {
            passageCount: passages.length,
            verseCount: verseCounts.size,
            verses,
            works: Array.from(workCounts, ([work, count]) => ({ work, count }))
                .sort((a, b) => b.count - a.count || a.work.localeCompare(b.work)),
            coDoctrines: Array.from(coCounts, ([doctrine, count]) => ({ doctrine, count }))
                .sort((a, b) => b.count - a.count || a.doctrine.localeCompare(b.doctrine))
        };
    }

    /**
     * Finds the node whose reference matches exactly (e.g. "1Cor 1:30" or "Princ. 1.2.8")
     * @param {string} reference
     * @return {string|null} - The node ID, or null when there is no such node
     */
    findNodeIDByReference(reference) {
        const target = reference.trim();
        const found = this.graph.filterNodes((key, attributes) => attributes.data?.reference?.trim() === target);
        return found.length > 0 ? found[0] : null;
    }

    getMetadataForDataset() {
        return {
            totalNodes: this.graph.nodes().length,
            totalEdges: this.graph.edges().length
        }
    }
}

export { GraphViewModel }