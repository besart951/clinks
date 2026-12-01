<script lang="ts" module>
	import type { InlineFieldSpec } from '@clinks/ui/kit/inline-edit';

	export interface AttributeListSpec {
		fields: InlineFieldSpec[];
		readonly?: boolean;
	}
</script>

<script lang="ts">
	import AddFieldMenu from './AddFieldMenu.svelte';
	import InlineField from './InlineField.svelte';

	let { list, onsave }: { list: AttributeListSpec; onsave: (field: InlineFieldSpec, value: string) => unknown } =
		$props();

	/** Optional fields the user just added; they stay visible (even empty) until removed. */
	let added = $state<string[]>([]);
	const visible = $derived(
		list.fields.filter((field) => !field.removable || field.value !== '' || added.includes(field.key)),
	);
	const addable = $derived(
		list.readonly
			? []
			: list.fields.filter((field) => field.removable && field.value === '' && !added.includes(field.key)),
	);

	function add(key: string) {
		added = [...added, key];
	}

	async function remove(field: InlineFieldSpec) {
		added = added.filter((key) => key !== field.key);
		if (field.value !== '') await onsave(field, '');
	}
</script>

<div class="grid">
	{#each visible as field (field.key)}
		<InlineField
			field={list.readonly ? { ...field, readonly: true } : field}
			onsave={(value) => onsave(field, value)}
			onremove={() => remove(field)}
			autostart={added.includes(field.key) && field.value === ''}
		/>
	{/each}
	<AddFieldMenu options={addable} onadd={add} />
</div>
