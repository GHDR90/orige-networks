<script>
    import markdownit from 'markdown-it';
    import aboutPage from "$lib/assets/about.md?raw";

    const md = markdownit();

    /** @param {string} text */
    const slugify = (text) => 'about-' + text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

    // The text of about.md: title, introduction, then "## " sections
    const withoutTitle = aboutPage.replace(/^#\s+([^\n]*)\n/, '');
    const title = aboutPage.match(/^#\s+([^\n]*)/)?.[1] ?? 'About';
    const [intro, ...rest] = withoutTitle.split(/\n(?=## )/);
    const sections = rest.map(block => {
        const heading = block.match(/^##\s+([^\n]*)/)?.[1].trim() ?? '';
        const body = block.replace(/^##\s+[^\n]*\n?/, '');
        return {
            id: slugify(heading),
            heading,
            isCitation: /^how to cite/i.test(heading),
            html: md.render(body)
        };
    });
    const introHtml = md.renderInline(intro.trim());

    /** Text of the citation, for the clipboard */
    let citationElement = $state(/** @type {HTMLElement|null} */ (null));
    let copied = $state(false);

    async function copyCitation() {
        if (!citationElement) return;
        try {
            await navigator.clipboard.writeText(citationElement.innerText.trim());
            copied = true;
            setTimeout(() => { copied = false; }, 2000);
        } catch {
            // Clipboard not available: select the text so it can be copied by hand
            const range = document.createRange();
            range.selectNodeContents(citationElement);
            const selection = window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(range);
        }
    }
</script>

<div class="guide-layout">
    <nav class="guide-index" aria-label="On this page">
        <p class="guide-index-title">On this page</p>
        <ul>
            {#each sections as section (section.id)}
                <li><a href="#{section.id}">{section.heading}</a></li>
            {/each}
        </ul>
    </nav>

    <div class="guide-content about">
        <h1>{title}</h1>
        <p class="guide-lead">{@html introHtml}</p>

        {#each sections as section (section.id)}
            <section id={section.id} class="glossary-section">
                <h2>{section.heading}</h2>
                {#if section.isCitation}
                    <div class="definition-card citation-card">
                        <div class="citation-text" bind:this={citationElement}>{@html section.html}</div>
                        <button type="button" class="copy-button" onclick={copyCitation}>
                            {copied ? 'Copied ✓' : 'Copy citation'}
                        </button>
                    </div>
                {:else}
                    {@html section.html}
                {/if}
            </section>
        {/each}
    </div>
</div>
