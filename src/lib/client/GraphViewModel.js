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
            // A complete reference (e.g. "John 1:1") finds only that node;
            // otherwise every node containing the text (e.g. "John 1:" or "De principiis")
            const normalized = this.#normalizeReference(trimmedQueryStr);
            let searchResults = new Set(this.graph.filterNodes((key, attributes) =>
                attributes.data.reference && this.#normalizeReference(attributes.data.reference) === normalized));
            if (searchResults.size === 0) {
                searchResults = new Set(this.graph.filterNodes((key, attributes) => {
                    return this.#nodeMatchesQueryString(trimmedQueryStr, attributes.data);
                }));
            }
            results = results.intersection(searchResults);
        }

        if (filters.length > 0) {
            results = results.intersection(this.#filterNodes(this.getFilterSpec(filters, filterModes, doctrineOnly)));
        }

        return {
            resultSet: results,
            // facets
        }
    }

    /**
     * @typedef FilterSpec
     * @prop {string[]} works - Works of Origen (a passage must belong to one of them)
     * @prop {string[]} doctrines - Doctrines
     * @prop {'any'|'all'} mode - How to combine the doctrines
     * @prop {string|null} only - With two doctrines: this one and not the other
     * @prop {string[]} books - Biblical books (a passage must quote at least one of them)
     */

    /**
     * Turns the list of filters into a specification
     * @param {Filter[]} filters
     * @param {{ work: string, doctrine: string, reference: string }} filterModes
     * @param {string|null} doctrineOnly
     * @return {FilterSpec}
     */
    getFilterSpec(filters, filterModes, doctrineOnly = null) {
        const doctrines = filters.filter(f => f.type === 'doctrine').map(f => f.value);
        return {
            works: filters.filter(f => f.type === 'work').map(f => f.value),
            doctrines,
            mode: filterModes.doctrine === 'all' ? 'all' : 'any',
            only: doctrines.length === 2 && doctrineOnly && doctrines.includes(doctrineOnly) ? doctrineOnly : null,
            books: filters.filter(f => f.type === 'reference').map(f => f.value)
        };
    }

    /**
     * Whether a passage of Origen passes the filters:
     * it belongs to a selected work, carries the selected doctrines
     * and quotes at least one verse of the selected books
     * @param {string} passageID
     * @param {FilterSpec} spec
     * @param {boolean} checkDoctrines - false to ignore the doctrines (used for the overlap of two doctrines)
     * @return {boolean}
     */
    #passagePassesFilters(passageID, spec, checkDoctrines = true) {
        const data = this.graph.getNodeAttribute(passageID, 'data');
        if (spec.works.length > 0 && !spec.works.includes(data.work)) return false;
        if (checkDoctrines && spec.doctrines.length > 0
            && !this.#passageMatchesDoctrines(passageID, spec.doctrines, spec.mode, spec.only)) return false;
        if (spec.books.length > 0
            && !this.graph.someNeighbor(passageID, (verseID) => spec.books.includes(this.graph.getNodeAttribute(verseID, 'data').work))) return false;
        return true;
    }

    /**
     * Passages that pass the filters
     * @param {FilterSpec} spec
     * @param {boolean} checkDoctrines
     * @return {string[]}
     */
    #filterPassages(spec, checkDoctrines = true) {
        return this.graph.filterNodes((id, attributes) =>
            attributes.data.type === 'main' && this.#passagePassesFilters(id, spec, checkDoctrines));
    }

    /**
     * Nodes shown by the filters: the passages that pass them,
     * and the verses they quote (only of the selected books, if any)
     * @param {FilterSpec} spec
     * @return {Set<string>}
     */
    #filterNodes(spec) {
        const result = new Set(this.#filterPassages(spec));
        for (const passageID of Array.from(result)) {
            for (const verseID of this.graph.neighbors(passageID)) {
                if (spec.books.length === 0 || spec.books.includes(this.graph.getNodeAttribute(verseID, 'data').work)) {
                    result.add(verseID);
                }
            }
        }
        return result;
    }

    /**
     * Summary of the current selection of filters
     * @param {FilterSpec} spec
     * @return {{
     *   passageCount: number,
     *   verseCount: number,
     *   verses: { id: string, reference: string, count: number }[],
     *   works: { work: string, count: number }[],
     *   doctrines: { doctrine: string, count: number }[],
     *   books: { book: string, count: number }[],
     *   overlap: { onlyFirst: number, both: number, onlySecond: number }|null
     * }}
     */
    getSelectionSummary(spec) {
        const passages = this.#filterPassages(spec);

        /** @type {Map<string, number>} */ const verseCounts = new Map();
        /** @type {Map<string, number>} */ const workCounts = new Map();
        /** @type {Map<string, number>} */ const doctrineCounts = new Map();
        /** @type {Map<string, number>} */ const bookCounts = new Map();

        for (const passageID of passages) {
            const data = this.graph.getNodeAttribute(passageID, 'data');
            workCounts.set(data.work, (workCounts.get(data.work) ?? 0) + 1);
            for (const doctrine of this.#getDoctrinesFromNodeID(passageID)) {
                if (!spec.doctrines.includes(doctrine)) {
                    doctrineCounts.set(doctrine, (doctrineCounts.get(doctrine) ?? 0) + 1);
                }
            }
            /** @type {Set<string>} */
            const booksHere = new Set();
            for (const verseID of this.graph.neighbors(passageID)) {
                const book = this.graph.getNodeAttribute(verseID, 'data').work;
                booksHere.add(book);
                if (spec.books.length === 0 || spec.books.includes(book)) {
                    verseCounts.set(verseID, (verseCounts.get(verseID) ?? 0) + 1);
                }
            }
            for (const book of booksHere) {
                bookCounts.set(book, (bookCounts.get(book) ?? 0) + 1);
            }
        }

        /** @type {{ onlyFirst: number, both: number, onlySecond: number }|null} */
        let overlap = null;
        if (spec.doctrines.length === 2) {
            const [first, second] = spec.doctrines;
            overlap = { onlyFirst: 0, both: 0, onlySecond: 0 };
            for (const passageID of this.#filterPassages(spec, false)) {
                const own = this.#getDoctrinesFromNodeID(passageID);
                const a = own.includes(first);
                const b = own.includes(second);
                if (a && b) overlap.both++;
                else if (a) overlap.onlyFirst++;
                else if (b) overlap.onlySecond++;
            }
        }

        /** @param {Map<string, number>} map */
        const sorted = (map) => Array.from(map).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en', { numeric: true }));

        return {
            passageCount: passages.length,
            verseCount: verseCounts.size,
            verses: Array.from(verseCounts, ([id, count]) => ({
                    id,
                    reference: this.graph.getNodeAttribute(id, 'data').reference.trim(),
                    count
                }))
                .sort((a, b) => b.count - a.count || a.reference.localeCompare(b.reference, 'en', { numeric: true })),
            works: sorted(workCounts).map(([work, count]) => ({ work, count })),
            doctrines: sorted(doctrineCounts).map(([doctrine, count]) => ({ doctrine, count })),
            books: sorted(bookCounts).map(([book, count]) => ({ book, count })),
            overlap
        };
    }

    /**
     * Whether a node matches a query string. Search fields: 'work' and 'reference'
     * @param {string} str
     * @param {NodeObject} data
     * @return {boolean}
     */
    /**
     * Lower case, single spaces, no spaces at the ends
     * @param {string} str
     * @return {string}
     */
    #normalizeReference(str) {
        return str.trim().replace(/\s+/g, ' ').toLowerCase();
    }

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