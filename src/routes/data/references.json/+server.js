import { readDataFileText } from '$lib/server/app.js';

// The data file of the repository, copied as it is into the built site
export const prerender = true;

export function GET() {
    return new Response(readDataFileText(), {
        headers: { 'content-type': 'application/json' }
    });
}
