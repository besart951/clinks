import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { check, measure, propNames } from './check-components.mjs';

const component = `<script lang="ts">
	let {
		label,
		value = $bindable(''),
		options = [{ id: 'a', label: 'A' }],
		onchange = (next: string, meta: { at: number }) => {},
		class: className = '',
		children,
		...rest
	}: Props = $props();
	let open = $state(false);
	let items = $state<string[]>([]);
	let raw = $state.raw({});
	const copy = $state.snapshot(items);
</script>
`;

test('counts destructured props without children and the rest, across defaults with commas', () => {
	assert.deepEqual(propNames(component), ['label', 'value', 'options', 'onchange', 'class']);
	assert.deepEqual(propNames('<p>no props</p>'), []);
});

test('counts $state and $state.raw fields, not $state.snapshot, and the lines', () => {
	assert.deepEqual(measure(component), { props: 5, state: 3, lines: 15 });
});

test('a new component over a limit fails; a listed one may stay or must be written down when it shrank', () => {
	const big = { props: 6, state: 2, lines: 50 };
	assert.match(check({ 'New.svelte': big }, {}).problems[0], /props 6 – over the limit of 4/);
	assert.deepEqual(check({ 'Old.svelte': big }, { 'Old.svelte': { props: 6 } }).problems, []);
	assert.match(check({ 'Old.svelte': big }, { 'Old.svelte': { props: 7 } }).problems[0], /shrank from 7 to 6/);
	assert.match(check({ 'Old.svelte': big }, { 'Old.svelte': { props: 5 } }).problems[0], /grew past its listed 5/);
	assert.deepEqual(check({ 'Old.svelte': big }, { 'Old.svelte': { props: 7 } }).next, { 'Old.svelte': { props: 6 } });
});

test('an entry that is back within the limits or gone drops out of the list', () => {
	const { problems, next } = check(
		{ 'Fixed.svelte': { props: 3, state: 1, lines: 10 } },
		{ 'Fixed.svelte': { props: 6 }, 'Gone.svelte': { lines: 500 } },
	);
	assert.deepEqual(next, {});
	assert.equal(problems.length, 2);
	assert.match(problems[1], /Gone.svelte: listed but gone/);
});
test('counts actual runes across scripts, skipping markup, comments, strings and types', () => {
	const source = `<script module lang="ts">
   const example = "$state(false)";
   // let { phantom } = $props();
   const shared=$state.raw<string[]>([]);
 </script>
 <script lang="ts">
 let
 { class: klass, selection = choose('}', {left:1,right:2}), children, ...rest } : Props
 = $props ();
 const entries = $state <Map<string, Set<string>>>(new Map());
 let note = '$state(';
 </script>
 <pre>literal $state(</pre>`;
	assert.deepEqual(propNames(source), ['class', 'selection']);
	assert.equal(measure(source).state, 2);
});
test('an opaque props object cannot bypass the limit', () => {
	assert.throws(() => measure('<script>let props=$props();</script>'), /destructure/);
});

test('the app and shared kit have no grandfathered component exceptions', () => {
	assert.deepEqual(JSON.parse(readFileSync(new URL('./component-limits.json', import.meta.url), 'utf8')), {});
});
