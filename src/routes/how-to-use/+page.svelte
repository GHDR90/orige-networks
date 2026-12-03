<script>
    import markdownit from 'markdown-it';
    import usePage from "$lib/assets/how-to-use.md?raw";

    /** @param {string} text */
    function slugify(text) {
        return 'guide-' + text.toLowerCase()
            .replace(/^\d+\.\s*/, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
    }

    const md = markdownit();

    /** Section titles of the full guide, for the side index */
    /** @type {{ id: string, title: string }[]} */
    const guideSections = [];

    // h2 headings get an id, so the side index can link to them
    md.renderer.rules.heading_open = (tokens, idx, options, env, self) => {
        const token = tokens[idx];
        if (token.tag === 'h2') {
            const title = tokens[idx + 1].content;
            const id = slugify(title);
            token.attrSet('id', id);
        }
        return self.renderToken(tokens, idx, options);
    };

    // The page has its own title: the guide's first heading is left out
    const guideText = usePage.replace(/^#\s+[^\n]*\n/, '');
    const guideTokens = md.parse(guideText, {});
    guideTokens.forEach((token, i) => {
        if (token.type === 'heading_open' && token.tag === 'h2') {
            const title = guideTokens[i + 1].content;
            guideSections.push({ id: slugify(title), title });
        }
    });
    const guideHtml = md.render(guideText);

    const steps = [
        { title: 'Search', text: 'Type a verse (John 1:1) or a passage of Origen (Princ. 1.3.8) in the search box. A complete reference finds only that one; part of a reference (John 1:) finds all those that contain it.' },
        { title: 'Filter', text: 'In the left column, choose one or more works of Origen, doctrines or biblical books. Filters can be combined freely.' },
        { title: 'Explore', text: 'Click a dot to see its details on the right: its doctrines, the passages that quote it, the verses quoted with it.' }
    ];

    const recipes = [
        {
            id: 'quick-doctrine',
            question: 'Which verses does Origen use for a doctrine?',
            steps: [
                'Open <strong>Doctrines</strong> in the left column and tick a doctrine, e.g. <em>Epinoiai (Aspects)</em>.',
                'The summary on the right lists the verses quoted most often in its passages, the works where it appears and the doctrines most often tagged together with it.'
            ],
            image: 'images/how-to-use/quick-1-doctrine.jpg',
            alt: 'The doctrine Epinoiai (Aspects) selected, with its summary on the right'
        },
        {
            id: 'quick-co-quoted',
            question: 'Which verses does Origen quote together with a verse?',
            steps: [
                'Search the verse, e.g. <em>1Cor 1:30</em>, and click its dot.',
                'In the panel on the right, <strong>Most often quoted with</strong> ranks the verses by the number of passages they share with it.',
                'Switch on <strong>Second-degree links</strong> to see them in the network.'
            ],
            image: 'images/how-to-use/quick-2-co-quoted.jpg',
            alt: '1Cor 1:30 selected, with the verses most often quoted with it'
        },
        {
            id: 'quick-two-doctrines',
            question: 'Where do two doctrines meet?',
            steps: [
                'Tick two doctrines, e.g. <em>Epinoiai (Aspects)</em> and <em>Christ/Saviour</em>.',
                'The bar on the right shows how many passages carry only one, only the other, or both. Click a part to show only those passages.'
            ],
            image: 'images/how-to-use/quick-3-two-doctrines.jpg',
            alt: 'Epinoiai (Aspects) and Christ/Saviour, with the bar showing how they overlap'
        },
        {
            id: 'quick-book',
            question: 'Where does Origen quote a biblical book?',
            steps: [
                'Open <strong>Biblical books</strong> and tick a book, e.g. <em>Job</em>.',
                'The summary shows how many passages quote it, the doctrines they carry, its verses quoted most often and the works. Add a work or a doctrine to narrow it down.'
            ],
            image: 'images/how-to-use/quick-4-book.jpg',
            alt: 'The book of Job selected, with its summary on the right'
        }
    ];

    /** Image shown enlarged, if any */
    let enlarged = $state(/** @type {{ src: string, alt: string } | null} */ (null));

    /** @param {MouseEvent} event */
    function onGuideClick(event) {
        const target = /** @type {HTMLElement} */ (event.target);
        if (target instanceof HTMLImageElement) {
            enlarged = { src: target.currentSrc || target.src, alt: target.alt };
        }
    }

    /** @param {KeyboardEvent} event */
    function onKeydown(event) {
        if (event.key === 'Escape') enlarged = null;
    }
</script>

<svelte:window onkeydown={onKeydown} />

<div class="guide-layout">
    <nav class="guide-index" aria-label="On this page">
        <p class="guide-index-title">On this page</p>
        <a href="#quick-start" class="guide-index-group">Quick start</a>
        <ul>
            {#each recipes as recipe (recipe.id)}
                <li><a href="#{recipe.id}">{recipe.question}</a></li>
            {/each}
        </ul>
        <a href="#full-guide" class="guide-index-group">Full guide</a>
        <ul>
            {#each guideSections as section (section.id)}
                <li><a href="#{section.id}">{section.title}</a></li>
            {/each}
        </ul>
    </nav>

    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="guide-content" onclick={onGuideClick}>
        <h1>How to use Orige.net</h1>
        <p class="guide-lead">
            Orige.net lets you explore the relationships between Origen’s writings, his theological doctrines
            and the biblical texts he quotes. No technical knowledge is needed: start with the quick guide below,
            or read the full guide for every detail.
        </p>

        <section id="quick-start" class="quick-start">
            <h2>Quick start</h2>
            <ol class="quick-steps">
                {#each steps as step, i (step.title)}
                    <li>
                        <span class="quick-step-number" aria-hidden="true">{i + 1}</span>
                        <span class="quick-step-title">{step.title}</span>
                        <span class="quick-step-text">{step.text}</span>
                    </li>
                {/each}
            </ol>

            {#each recipes as recipe (recipe.id)}
                <article id={recipe.id} class="recipe">
                    <h3>{recipe.question}</h3>
                    <ol>
                        {#each recipe.steps as step}
                            <li>{@html step}</li>
                        {/each}
                    </ol>
                    <img src={recipe.image} alt={recipe.alt} loading="lazy" title="Click to enlarge">
                </article>
            {/each}
        </section>

        <section id="full-guide" class="full-guide">
            <p class="full-guide-kicker">Full guide</p>
            {@html guideHtml}
        </section>
    </div>
</div>

{#if enlarged}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="lightbox" onclick={() => { enlarged = null; }}>
        <img src={enlarged.src} alt={enlarged.alt}>
        <button type="button" class="lightbox-close" aria-label="Close">×</button>
    </div>
{/if}
