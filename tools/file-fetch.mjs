// Node's fetch() does not read file: addresses. With this one src/lib/i18n.js
// finds its texts in the tests and tools, too.
import { readFile } from 'node:fs/promises';

const webFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => (String(url).startsWith('file:') ? new Response(await readFile(new URL(url))) : webFetch(url, options));
