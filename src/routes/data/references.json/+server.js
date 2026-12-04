import fs from 'node:fs';
import { DATA_FILE_PATH } from '$lib/server/app.js';

// The data file of the repository, copied as it is into the built site
export const prerender = true;

export function GET() {
    return new Response(fs.readFileSync(DATA_FILE_PATH), {
        headers: { 'content-type': 'application/json' }
    });
}
