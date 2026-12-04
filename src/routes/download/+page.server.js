import fs from 'node:fs';
import { DATA_FILE_PATH } from '$lib/server/app.js';

export const prerender = true;

/** @type {import('./$types').PageServerLoad} */
export function load() {
    const text = fs.readFileSync(DATA_FILE_PATH, 'utf-8');
    /** @type {{ entries: { work: string, doctrines: string[], _meta?: { edited?: number } }[] }} */
    const data = JSON.parse(text);
    const entries = data.entries;

    const lastEdited = Math.max(...entries.map(e => e._meta?.edited ?? 0));

    return {
        passages: entries.length,
        works: new Set(entries.map(e => e.work)).size,
        doctrines: new Set(entries.flatMap(e => e.doctrines)).size,
        bytes: Buffer.byteLength(text, 'utf-8'),
        lastEdited: lastEdited > 0
            ? new Date(lastEdited).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
            : null
    };
}
