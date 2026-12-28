<script lang="ts" module>
	import type { FieldMode, InlineFieldSpec } from '@clinks/ui/kit/inline-edit';

	export interface AttributeListSpec {
		fields: InlineFieldSpec[];
		/** For the whole list, e.g. `fieldMode(session, 'contacts.write')`; a field's own mode can only narrow it. */
		mode?: FieldMode;
	}

	/** More things «Feld hinzufügen» offers after the list's own fields, such as hidden sections of the page. */
	export interface AttributeMoreSpec {
		options: readonly { key: string; label: string }[];
		onadd: (key: string) => void;
		/** The menu's id, so a section that hides again can hand the focus back. */
		id?: string;
	}
</script>

<script lang="ts">
	import AddFieldMenu from './AddFieldMenu.svelte';
	import { inlineNavigation } from './inline-navigation';
	import InlineField from './InlineField.svelte';

	let {
		list,
		onsave,
		more,
	}: { list: AttributeListSpec; onsave: (field: InlineFieldSpec, value: string) => unknown; more?: AttributeMoreSpec } =
		$props();
	const morePrefix = 'more:';

	/** Optional fields the user just added; they stay visible (even empty) until removed. */
	let added = $state<string[]>([]);
	const listMode = $derived(list.mode ?? 'edit');
	/** The narrower of the list's and the field's mode. */
	function modeOf(field: InlineFieldSpec): FieldMode {
		const modes: FieldMode[] = [listMode, field.mode ?? 'edit'];
		return modes.includes('hidden') ? 'hidden' : modes.includes('readonly') ? 'readonly' : 'edit';
	}
	const shown = $derived(listMode === 'hidden' ? [] : list.fields.filter((field) => modeOf(field) !== 'hidden'));
	const visible = $derived(
		shown.filter((field) => !field.removable || field.value !== '' || added.includes(field.key)),
	);
	const addable = $derived(
		listMode !== 'edit'
			? []
			: [
					...shown
						.filter(
							(field) =>
								modeOf(field) === 'edit' && field.removable && field.value === '' && !added.includes(field.key),
						)
						.map(({ key, label }) => ({ key, label })),
					...(more?.options ?? []).map(({ key, label }) => ({ key: morePrefix + key, label })),
				],
	);

	function add(key: string) {
		if (key.startsWith(morePrefix)) more?.onadd(key.slice(morePrefix.length));
		else added = [...added, key];
	}

	async function remove(field: InlineFieldSpec) {
		added = added.filter((key) => key !== field.key);
		if (field.value !== '') await onsave(field, '');
	}
</script>

<!-- The rows lay themselves out by this list's width (see `InlineField`). -->
<div
	{@attach (node) => (node.closest('[data-inline-sheet]') ? undefined : inlineNavigation(node))}
	data-attributes
	class="@container grid"
>
	{#each visible as field (field.key)}
		<InlineField
			field={{ ...field, mode: modeOf(field) }}
			onsave={(value) => onsave(field, value)}
			onremove={() => remove(field)}
			autostart={added.includes(field.key) && field.value === ''}
		/>
	{/each}
	<AddFieldMenu id={more?.id} options={addable} onadd={add} />
</div>

<style>
	@media (width < 48rem) {
		[data-attributes] > :global([data-inline-field]) {
			min-width: 0;
			grid-template-columns: minmax(0, 1fr) auto;
			padding: 0.875rem 0 0.375rem;
			border-radius: 0;
			gap: 0;
		}
		[data-attributes] > :global([data-inline-field]:not(:first-child)) {
			border-block-start: 1px solid var(--border);
		}
		[data-attributes] > :global([data-inline-field] > :first-child) {
			grid-column: 1 / -1;
			font-size: 0.875rem;
			line-height: 1.4;
			padding-block: 0;
		}
		[data-attributes] :global([data-field-value]) {
			min-inline-size: 0;
			margin-inline-start: 0;
			font-size: 1rem;
			line-height: 1.4;
		}
		[data-attributes] :global([data-field-value] > :first-child) {
			padding-inline-start: 0;
		}
		[data-attributes] :global([data-field-value] > button),
		[data-attributes] :global([data-inline-field] > :is(button, a)) {
			min-height: 2.75rem;
			min-width: 2.75rem;
		}
		/* Keep copy and edit with the label, giving the value and any contact link the second row. */
		@container (width < 20rem) {
			[data-attributes] > :global([data-inline-field][data-copyable]) {
				grid-template-columns: minmax(0, 1fr) auto auto auto;
				padding-block-start: 0.375rem;
			}
			[data-attributes] :global([data-copyable] > :first-child) {
				grid-column: 1;
				hyphens: auto;
			}
			[data-attributes] :global([data-copyable] > [data-field-value]) {
				display: contents;
			}
			[data-attributes] :global([data-copyable] > [data-field-value] > :first-child) {
				grid-area: 2 / 1 / auto / -1;
			}
			[data-attributes] :global([data-copyable] > [data-field-value]:has(+ :is(button, a)) > :first-child) {
				grid-column-end: 3;
			}
			[data-attributes] :global([data-copyable] > :is(button, a)) {
				grid-area: 2 / 3 / auto / -1;
				justify-self: end;
			}
		}
	}
</style>
