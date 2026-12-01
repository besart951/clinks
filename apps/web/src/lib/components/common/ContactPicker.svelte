<script lang="ts">
	import SearchPicker from './SearchPicker.svelte';
	import { byPartyName, type PartyView } from '#lib/data/parties';
	import type { PartyId } from '@clinks/domain/ids';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		id,
		value = $bindable(null),
		contacts,
		invalid = false,
		allowEmpty = true,
		placeholder,
		onchange,
	}: {
		id?: string;
		value?: PartyId | null;
		contacts: PartyView[];
		invalid?: boolean;
		allowEmpty?: boolean;
		placeholder?: string;
		onchange?: (contact: PartyView | null) => void;
	} = $props();

	const workspace = useWorkspace();

	const selected = $derived(contacts.find((contact) => contact.id === value) ?? null);
	const sorted = $derived(contacts.filter((contact) => !contact.party.archived).sort(byPartyName));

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
	{id}
	{options}
	{invalid}
	value={value ?? ''}
	display={selected ? selected.name : (placeholder ?? workspace.t('ui.ws.contact_picker.placeholder'))}
	searchLabel={workspace.t('ui.ws.contact_picker.search')}
	onchange={choose}
/>
