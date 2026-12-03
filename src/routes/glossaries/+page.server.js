import { graphModel } from "$lib/server/app.js";
import glossariesPage from "$lib/assets/glossaries.md?raw";

export const prerender = true;

/**
 * Loose form of a name, to match the glossary with the data:
 * case, apostrophes, hyphens and the order of the parts separated by "/" do not count
 * @param {string} name
 * @return {string}
 */
function looseName(name) {
    return name
        .toLowerCase()
        .replace(/[’‘`]/g, "'")
        .replace(/-/g, ' ')
        .split('/')
        .map(part => part.replace(/\s+/g, ' ').trim())
        .sort()
        .join('/');
}

/**
 * Text of one "## " section of the glossary
 * @param {string} title - Beginning of the section title
 * @return {string}
 */
function section(title) {
    const start = glossariesPage.indexOf('## ' + title);
    if (start === -1) return '';
    const bodyStart = glossariesPage.indexOf('\n', start) + 1;
    const end = glossariesPage.indexOf('\n## ', bodyStart);
    return glossariesPage.slice(bodyStart, end === -1 ? undefined : end);
}

/**
 * Rows of a two-column Markdown table (header and separator left out)
 * @param {string} text
 * @return {[string, string][]}
 */
function tableRows(text) {
    return [...text.matchAll(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*$/gm)]
        .map(match => /** @type {[string, string]} */ ([match[1], match[2]]))
        .filter(([first]) => !first.startsWith('**') && !/^-+$/.test(first));
}

/** @type {import('./$types').PageServerLoad} */
export function load() {
    /** @type {import('graphology').default} */
    const graph = graphModel.graph;

    // Counts from the data: passages per doctrine and per work, passages quoting each book
    /** @type {Map<string, number>} */ const doctrineCounts = new Map();
    /** @type {Map<string, number>} */ const workCounts = new Map();
    /** @type {Map<string, Set<string>>} */ const bookPassages = new Map();

    graph.forEachNode((/** @type {string} */ id, /** @type {any} */ attributes) => {
        if (attributes.data.type !== 'main') return;
        workCounts.set(attributes.data.work, (workCounts.get(attributes.data.work) ?? 0) + 1);

        /** @type {Set<string>} */ const doctrines = new Set();
        graph.forEachEdge(id, (/** @type {string} */ edge, /** @type {any} */ edgeAttributes) => {
            for (const doctrine of edgeAttributes.data.doctrines ?? []) doctrines.add(doctrine);
        });
        for (const doctrine of doctrines) {
            doctrineCounts.set(doctrine, (doctrineCounts.get(doctrine) ?? 0) + 1);
        }

        graph.forEachNeighbor(id, (/** @type {string} */ verseID, /** @type {any} */ verseAttributes) => {
            const book = verseAttributes.data.work;
            const passages = bookPassages.get(book) ?? new Set();
            passages.add(id);
            bookPassages.set(book, passages);
        });
    });

    const doctrineByLooseName = new Map(Array.from(doctrineCounts.keys(), name => [looseName(name), name]));

    // Doctrines: "1. **Name**: definition"
    const doctrines = [...section('Doctrine glossary').matchAll(/^\s*\d+\.\s+\*\*(.+?)\*\*\s*:\s*(.*)$/gm)]
        .map(match => {
            const name = match[1].trim();
            const dataName = doctrineByLooseName.get(looseName(name)) ?? null;
            return {
                name,
                definition: match[2].trim(),
                dataName,
                count: dataName ? doctrineCounts.get(dataName) ?? 0 : null
            };
        });

    // Biblical books: "1–2 Samuel" stands for "1 Samuel" and "2 Samuel"
    const books = tableRows(section('Biblical books')).map(([name, abbreviation]) => {
        const grouped = name.match(/^(\d(?:[–-]\d)+)\s+(.+)$/);
        const names = grouped
            ? grouped[1].split(/[–-]/).map(number => `${number} ${grouped[2]}`)
            : [name];
        const dataNames = names.filter(n => bookPassages.has(n));
        /** @type {Set<string>} */ const passages = new Set();
        for (const n of dataNames) for (const p of bookPassages.get(n) ?? []) passages.add(p);
        return { name, abbreviation, dataNames, count: dataNames.length > 0 ? passages.size : null };
    });

    // Origen's works: matched by abbreviation, e.g. "Commentarii in Romanos (Comm.Rom.)"
    const works = tableRows(section("Origen's works")).map(([name, abbreviation]) => {
        const dataName = Array.from(workCounts.keys()).find(w => w.endsWith(`(${abbreviation})`)) ?? null;
        return { name, abbreviation, dataName, count: dataName ? workCounts.get(dataName) ?? 0 : null };
    });

    return {
        definition: section('Definition of a quotation').trim(),
        doctrines,
        books,
        works
    };
}
