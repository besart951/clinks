<script lang="ts">
	import type { PickerField } from './picker-field.ts';
	import SearchPicker from './SearchPicker.svelte';
	import { byPartyName, type PartyView } from '#lib/data/parties/directory';
	import type { PartyId } from '@clinks/domain/ids';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		field = {},
		value = $bindable(null),
		contacts,
		onchange,
	}: {
		field?: Pick<PickerField, 'id' | 'placeholder' | 'invalid'> & { allowEmpty?: boolean };
		value?: PartyId | null;
		contacts: PartyView[];
		onchange?: (contact: PartyView | null) => void;
	} = $props();
	const { id, invalid = false, allowEmpty = true, placeholder } = $derived(field);

	const workspace = useWorkspace();

	const selected = $derived(contacts.find((contact) => contact.id === value) ?? null);
	const sorted = $derived(contacts.filter((contact) => !contact.party.archived).toSorted(byPartyName));

	const options = $derived([
		...(allowEmpty ? [{ value: '', label: workspace.t('ui.ws.contact_picker.none') }] : []),
		...sorted.map((contact) => ({
			value: contact.id,
			label: contact.name,
			detail: contact.contactable.address?.city ?? '',
			keywords: contact.contactable.email ?? '',
		})),
	]);
	function choose(next: string) {
		const contact = sorted.find((candidate) => candidate.id === next) ?? null;
		value = contact?.id ?? null;
		onchange?.(contact);
	}
</script>

<SearchPicker
	field={{
		id,
		invalid,
		display: selected ? selected.name : (placeholder ?? workspace.t('ui.ws.contact_picker.placeholder')),
	}}
	source={{ options, searchLabel: workspace.t('ui.ws.contact_picker.search') }}
	value={value ?? ''}
	onchange={choose}
/>
