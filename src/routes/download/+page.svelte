<script>
    import PageIndex from '$lib/client/components/PageIndex.svelte';
    import markdownit from 'markdown-it';
    import { resolve, asset } from '$app/paths';
    import aboutPage from "$lib/assets/about.md?raw";

    let { data } = $props();

    const md = markdownit();
    const fileHref = resolve('/data/references.json');
    const githubHref = 'https://github.com/GHDR90/orige-networks/blob/main/data/references.json';

    // The citation is taken from the About page, so the two stay the same
    const citationMarkdown = aboutPage.match(/##\s+How to cite[^\n]*\n([\s\S]*?)(?=\n##\s|$)/)?.[1].trim() ?? '';
    const citationHtml = md.render(citationMarkdown);

    /** @param {number} n */
    const formatNumber = (n) => n.toLocaleString('en');
    const size = `${(data.bytes / (1024 * 1024)).toFixed(1)} MB`;

    const fields = [
        { name: 'id', type: 'number', meaning: 'Internal identifier of the passage', example: '4' },
        { name: 'work', type: 'text', meaning: 'Origen’s work, with its abbreviation', example: 'Contra Celsum (Cels.)' },
        { name: 'reference', type: 'text', meaning: 'The passage within the work', example: 'Cels. praef. 1' },
        { name: 'quotations', type: 'list', meaning: 'Biblical verses quoted in the passage', example: 'Matt 26:59' },
        { name: 'doctrines', type: 'list', meaning: 'Doctrinal themes the passage deals with', example: 'Passion/Cross' },
        { name: 'relatedQuotations', type: 'list', meaning: 'Further biblical verses related to the passage; Orige.net treats them as quotations', example: '—' },
        { name: '_meta', type: 'object', meaning: 'When the entry was created and last edited (milliseconds since 1 January 1970)', example: '—' }
    ];
</script>

<div class="guide-layout">
    <PageIndex>
        <ul>
            <li><a href="#download-file">The file</a></li>
            <li><a href="#download-licence">Licence and citation</a></li>
            <li><a href="#download-contents">What the file contains</a></li>
            <li><a href="#download-notes">Please note</a></li>
            <li><a href="#download-logo">Logo</a></li>
        </ul>
    </PageIndex>

    <div class="guide-content download">
        <h1>Download the data</h1>
        <p class="guide-lead">
            The complete Orige.net dataset is freely available as a single JSON file,
            under a Creative Commons Attribution 4.0 licence.
        </p>

        <section id="download-file" class="glossary-section">
            <h2 class="visually-hidden">The file</h2>
            <div class="definition-card file-card">
                <div class="file-info">
                    <p class="file-name">references.json</p>
                    <p class="file-figures">
                        {formatNumber(data.passages)} passages · {data.works} works · {data.doctrines} doctrines · {size}
                    </p>
                    {#if data.lastEdited}
                        <p class="details-note">Last updated {data.lastEdited}</p>
                    {/if}
                </div>
                <div class="file-actions">
                    <a class="download-button" href={fileHref} download="orige-net-references.json">Download JSON</a>
                    <a class="copy-button" href={githubHref} target="_blank" rel="noopener">View on GitHub</a>
                </div>
            </div>
        </section>

        <section id="download-licence" class="glossary-section">
            <h2>Licence and citation</h2>
            <p>
                You may share and adapt the data for any purpose, provided you give appropriate credit
                (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>).
                Please cite:
            </p>
            <div class="definition-card citation-card">
                <div class="citation-text">{@html citationHtml}</div>
            </div>
        </section>

        <section id="download-contents" class="glossary-section">
            <h2>What the file contains</h2>
            <p>
                The file holds a list of <code>entries</code>: each entry is one passage of Origen.
                Biblical references follow the format <em>Book Chapter:Verse</em> (e.g. John 1:10);
                the abbreviations are listed in the <a href={resolve('/glossaries')}>Glossaries</a>.
            </p>
            <div class="table-scroll">
                <table class="glossary-table fields-table">
                    <thead>
                        <tr><th>Field</th><th>Type</th><th>Meaning</th><th>Example</th></tr>
                    </thead>
                    <tbody>
                        {#each fields as field (field.name)}
                            <tr>
                                <td><code>{field.name}</code></td>
                                <td>{field.type}</td>
                                <td>{field.meaning}</td>
                                <td>{field.example}</td>
                            </tr>
                        {/each}
                    </tbody>
                </table>
            </div>
        </section>

        <section id="download-notes" class="glossary-section">
            <h2>Please note</h2>
            <ul>
                <li>Data collection is in progress: the file is updated regularly, and figures may change between versions.</li>
                <li>Doctrines and quotations were assigned manually by one scholar and reflect his interpretive judgment.</li>
                <li>The source code of the site is available on <a href="https://github.com/GHDR90/orige-networks" target="_blank" rel="noopener">GitHub</a>.</li>
            </ul>
        </section>

        <section id="download-logo" class="glossary-section">
            <h2>Logo</h2>
            <p>For presentations, posters and publications that mention Orige.net.</p>
            <div class="definition-card file-card">
                <div class="file-info">
                    <p class="file-name">orige-net-logo.zip</p>
                    <p class="file-figures">Mark and logo with the name · SVG and PNG · light and dark backgrounds</p>
                </div>
                <div class="file-actions">
                    <a class="download-button" href={asset('/orige-net-logo.zip')} download>Download ZIP</a>
                </div>
            </div>
        </section>
    </div>
</div>
