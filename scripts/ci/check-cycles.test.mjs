import assert from 'node:assert/strict';
import test from 'node:test';
import { cycles, importsOf } from './check-cycles.mjs';

test('reads value, type and re-export imports of sibling modules', () => {
	const source = `import { a } from './a.ts';
import type { B } from './b.ts';
import { c, type D } from './c.ts';
export { e } from './e.ts';
import { x } from '@clinks/other';`;
	assert.deepEqual(importsOf(source), ['a.ts', 'b.ts', 'c.ts', 'e.ts']);
});

test('finds each circle once, whatever module it is entered from', () => {
	const graph = { 'a.ts': ['b.ts'], 'b.ts': ['c.ts'], 'c.ts': ['a.ts', 'd.ts'], 'd.ts': [], 'e.ts': ['c.ts'] };
	assert.deepEqual(cycles(graph), [['a.ts', 'b.ts', 'c.ts', 'a.ts']]);
	assert.deepEqual(cycles({ 'a.ts': ['b.ts'], 'b.ts': [] }), []);
});
