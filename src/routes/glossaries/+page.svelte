<script>
    import PageIndex from '$lib/client/components/PageIndex.svelte';
    import markdownit from 'markdown-it';
    import { resolve } from '$app/paths';

    let { data } = $props();

    const md = markdownit();
    const definitionHtml = md.render(data.definition);
    const exploreBase = resolve('/');

    /**
     * Link to the Explore page with filters
     * @param {string} type - doctrine, work or book
     * @param {string[]} values
     */
    function exploreLink(type, values) {
        const params = new URLSearchParams();
        for (const value of values) params.append(type, value);
        return `${exploreBase}?${params.toString()}`;
    }

    /** @param {number} n */
    const formatNumber = (n) => n.toLocaleString('en');

    /** Plain text of a definition (for searching), without Markdown marks */
    /** @param {string} text */
    const plain = (text) => text.replace(/[*_`]/g, '');

    let query = $state('');
    let normalizedQuery = $derived(query.trim().toLowerCase());

    /** @param {...string} fields */
    function matches(...fields) {
        return normalizedQuery === '' || fields.some(f => plain(f).toLowerCase().includes(normalizedQuery));
    }

    let doctrines = $derived(data.doctrines.filter(d => matches(d.name, d.definition)));
    let books = $derived(data.books.filter(b => matches(b.name, b.abbreviation)));
    let works = $derived(data.works.filter(w => matches(w.name, w.abbreviation)));

    /** Works in the database first; the others only on request (or when searching) */
    let worksInDatabase = $derived(works.filter(w => w.dataName));
    let worksNotInDatabase = $derived(works.filter(w => !w.dataName));
    let showAllWorks = $state(false);

    /** The book list in two columns, read down the first and then the second */
    let bookColumns = $derived([books.slice(0, Math.ceil(books.length / 2)), books.slice(Math.ceil(books.length / 2))]);

    /** Doctrines grouped by first letter */
    let doctrineGroups = $derived.by(() => {
        /** @type {Map<string, typeof data.doctrines>} */
        const groups = new Map();
        for (const d of doctrines) {
            const letter = d.name.charAt(0).toUpperCase();
            groups.set(letter, [...(groups.get(letter) ?? []), d]);
        }
        return Array.from(groups, ([letter, items]) => ({ letter, items }));
    });

    /** Inline Markdown (bold, italics) of a definition */
    /** @param {string} text */
    const inline = (text) => md.renderInline(text);
</script>

<div class="guide-layout">
    <PageIndex>
        <ul>
            <li><a href="#definition">Definition of a quotation</a></li>
            <li><a href="#doctrines">Doctrines</a></li>
            <li><a href="#books">Biblical books</a></li>
            <li><a href="#works">Origen’s works</a></li>
        </ul>
    </PageIndex>

    <div class="guide-content glossary">
        <h1>Glossaries</h1>
        <p class="guide-lead">
            Definitions and abbreviations used in Orige.net: what counts as a quotation, the doctrines,
            the biblical books and Origen’s works. Use “Explore” to open the network of a doctrine, a book or a work.
        </p>

        <div class="search-field glossary-search">
            <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M13 13l4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
            <input type="search" placeholder="Search the glossaries (e.g. Logos, Gen, Comm.Jo.)" aria-label="Search the glossaries" bind:value={query}>
        </div>
        {#if normalizedQuery !== ''}
            <p class="details-note">
                {doctrines.length} {doctrines.length === 1 ? 'doctrine' : 'doctrines'},
                {books.length} {books.length === 1 ? 'book' : 'books'},
                {works.length} {works.length === 1 ? 'work' : 'works'} found.
            </p>
        {/if}

        {#if normalizedQuery === ''}
            <section id="definition" class="glossary-section">
                <h2>Definition of a quotation</h2>
                <div class="definition-card">
                    <p>
                        A quotation is a statement that maintains a degree of “otherness”, indicating its origin
                        in a text perceived as external to the author’s own work. The defining criterion for
                        determining when Origen is quoting a biblical text is <strong>intentionality</strong>.
                    </p>
                    <details class="definition-full">
                        <summary>
                            <span class="when-closed">Read the full definition</span>
                            <span class="when-open">Hide the full definition</span>
                        </summary>
                        <div class="definition-text">
                            {@html definitionHtml}
                        </div>
                    </details>
                </div>
            </section>
        {/if}

        <section id="doctrines" class="glossary-section">
            <h2>Doctrines</h2>
            <p class="details-note">{data.doctrines.length} doctrines · number of passages tagged with each</p>

            {#if normalizedQuery === ''}
                <nav class="letter-bar" aria-label="Doctrines by first letter">
                    {#each doctrineGroups as group (group.letter)}
                        <a href="#letter-{group.letter}">{group.letter}</a>
                    {/each}
                </nav>
            {/if}

            {#each doctrineGroups as group (group.letter)}
                <h3 id="letter-{group.letter}" class="letter-heading">{group.letter}</h3>
                <dl class="doctrine-list">
                    {#each group.items as doctrine (doctrine.name)}
                        <div class="doctrine-item">
                            <dt>
                                <span class="doctrine-name">{doctrine.name}</span>
                                {#if doctrine.dataName}
                                    <a class="explore-link" href={exploreLink('doctrine', [doctrine.dataName])}>
                                        Explore {formatNumber(doctrine.count ?? 0)} {doctrine.count === 1 ? 'passage' : 'passages'} →
                                    </a>
                                {/if}
                            </dt>
                            <dd>{@html inline(doctrine.definition)}</dd>
                        </div>
                    {/each}
                </dl>
            {:else}
                <p class="details-note">No doctrine matches the search.</p>
            {/each}
        </section>

        <section id="books" class="glossary-section">
            <h2>Biblical books and abbreviations</h2>
            {#if books.length > 0}
                <div class="glossary-columns">
                    {#each bookColumns as column, c (c)}
                        {#if column.length > 0}
                            <div class="table-scroll">
                                <table class="glossary-table">
                                    <thead>
                                        <tr><th>Book</th><th><abbr title="Abbreviation">Abbr.</abbr></th><th class="num" title="Passages of Origen quoting the book">Passages</th><th><span class="visually-hidden">Explore</span></th></tr>
                                    </thead>
                                    <tbody>
                                        {#each column as book (book.name)}
                                            <tr>
                                                <td>{book.name}</td>
                                                <td class="abbr">{book.abbreviation}</td>
                                                <td class="num">{book.count === null ? 'not quoted' : formatNumber(book.count)}</td>
                                                <td>{#if book.dataNames.length > 0}<a class="explore-link" href={exploreLink('book', book.dataNames)}>Explore →</a>{/if}</td>
                                            </tr>
                                        {/each}
                                    </tbody>
                                </table>
                            </div>
                        {/if}
                    {/each}
                </div>
                <p class="details-note">Passages: number of passages of Origen quoting the book.</p>
            {:else}
                <p class="details-note">No book matches the search.</p>
            {/if}
        </section>

        <section id="works" class="glossary-section">
            <h2>Origen’s works and abbreviations</h2>
            {#if works.length > 0}
                {#snippet workRows(/** @type {typeof data.works} */ list)}
                    {#each list as work (work.abbreviation + work.name)}
                        <tr class:work-missing={!work.dataName}>
                            <td>{work.name}</td>
                            <td class="abbr">{work.abbreviation}</td>
                            <td class="num">{work.count === null ? '–' : formatNumber(work.count)}</td>
                            <td>{#if work.dataName}<a class="explore-link" href={exploreLink('work', [work.dataName])}>Explore →</a>{/if}</td>
                        </tr>
                    {/each}
                {/snippet}
                <div class="table-scroll">
                    <table class="glossary-table">
                        <thead>
                            <tr><th>Work</th><th>Abbreviation</th><th class="num">Passages</th><th><span class="visually-hidden">Explore</span></th></tr>
                        </thead>
                        <tbody>
                            {@render workRows(worksInDatabase)}
                        </tbody>
                        {#if worksNotInDatabase.length > 0 && (showAllWorks || normalizedQuery !== '')}
                            <tbody>
                                <tr class="table-subheading"><th colspan="4">Not yet in the database</th></tr>
                                {@render workRows(worksNotInDatabase)}
                            </tbody>
                        {/if}
                    </table>
                </div>
                {#if worksNotInDatabase.length > 0 && normalizedQuery === ''}
                    <button type="button" class="link-button" onclick={() => { showAllWorks = !showAllWorks; }}>
                        {showAllWorks ? `Show only the ${worksInDatabase.length} works in the database` : `Show all ${data.works.length} works (including ${worksNotInDatabase.length} not yet in the database)`}
                    </button>
                {/if}
                <p class="details-note">Passages: number of passages of the work in the database.</p>
            {:else}
                <p class="details-note">No work matches the search.</p>
            {/if}
        </section>
    </div>
</div>
