<script lang="ts">
	import SearchPicker from './SearchPicker.svelte';
	import { contactName } from '#lib/data/workspace-api';
	import type { Contact } from '@clinks/domain/types';
	import type { ContactId } from '@clinks/domain/ids';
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
		value?: ContactId | null;
		contacts: Contact[];
		invalid?: boolean;
		allowEmpty?: boolean;
		placeholder?: string;
		onchange?: (contact: Contact | null) => void;
	} = $props();

	const workspace = useWorkspace();

	const selected = $derived(contacts.find((contact) => contact.id === value) ?? null);
	const sorted = $derived(
		[...contacts]
			.filter((contact) => !contact.archived)
			.sort((left, right) => contactName(left).localeCompare(contactName(right), 'de')),
	);

	const options = $derived([
		...(allowEmpty ? [{ value: '', label: workspace.t('ui.ws.contact_picker.none') }] : []),
		...sorted.map((c) => ({ value: c.id, label: contactName(c), detail: c.address.city, keywords: c.email })),
	]);
	function choose(next: string) {
		const contact = sorted.find((c) => c.id === next) ?? null;
		value = contact?.id ?? null;
		onchange?.(contact);
	}
</script>

<SearchPicker
	{id}
	{options}
	{invalid}
	value={value ?? ''}
	display={selected ? contactName(selected) : (placeholder ?? workspace.t('ui.ws.contact_picker.placeholder'))}
	searchLabel={workspace.t('ui.ws.contact_picker.search')}
	onchange={choose}
/>
