<script lang="ts" module>
	import type { InlineFieldSpec } from '@clinks/ui/kit/inline-edit';

	export interface AttributeListSpec {
		fields: InlineFieldSpec[];
		readonly?: boolean;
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
	const visible = $derived(
		list.fields.filter((field) => !field.removable || field.value !== '' || added.includes(field.key)),
	);
	const addable = $derived(
		list.readonly
			? []
			: [
					...list.fields
						.filter((field) => field.removable && field.value === '' && !added.includes(field.key))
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
<div class="@container grid">
	{#each visible as field (field.key)}
		<InlineField
			field={list.readonly ? { ...field, readonly: true } : field}
			onsave={(value) => onsave(field, value)}
			onremove={() => remove(field)}
			autostart={added.includes(field.key) && field.value === ''}
		/>
	{/each}
	<AddFieldMenu id={more?.id} options={addable} onadd={add} />
</div>
