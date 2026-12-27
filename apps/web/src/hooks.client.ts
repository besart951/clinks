import { config } from 'zod/v4/core';

/** Use the interpreter before any route creates schemas. Even Zod's caught eval probe triggers a CSP violation. */
export function init() {
	config({ jitless: true });
}
