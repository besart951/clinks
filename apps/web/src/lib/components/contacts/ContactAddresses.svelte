<script lang="ts">
	import { untrack } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import { contactableSources } from '@clinks/domain/party-contactable';
	import { addressField, readAddress } from '#lib/features/contacts/contact-fields';
	import { postalLines, formatAddress } from '@clinks/domain/address';
	import { addressContexts, isAddressContext, toAddress } from '@clinks/domain/party-addresses';
	import { Button } from '@clinks/ui/components/ui/button';
	import AddressFields from '#lib/components/common/AddressFields.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import InlineField from '#lib/components/kit/InlineField.svelte';
	import type { PartyView } from '#lib/data/parties';
	import {
		addressContextLabels,
		ContactAddressesModel,
		type AddressRow,
	} from '#lib/features/contacts/contact-addresses';
	import { useWorkspace } from '#lib/workspace.svelte';
	import ContactEntryActions from './ContactEntryActions.svelte';
	import ContactEntryForm from './ContactEntryForm.svelte';
	import ContactEntryDetails from './ContactEntryDetails.svelte';

	import type { SectionReveal } from '#lib/features/contacts/contact-sections.svelte';

	/** Every address of a contact, each for what it is used: where they live, where the bill or the staff go. */
	let {
		contact,
		parties,
		readonly = false,
		reveal,
	}: { contact: PartyView; parties: readonly PartyView[]; readonly?: boolean; reveal?: SectionReveal } = $props();
	const workspace = useWorkspace();
	const model = new ContactAddressesModel(
		workspace,
		() => contact,
		() => parties,
	);
	const editor = model.editor;
	const text = { t: workspace.t.bind(workspace), date: (value: string) => workspace.i18n.date(value) };
	const rows = $derived(model.rows);
	const main = $derived(contactableSources(contact.aggregate, 'general').address);
	const primary = $derived(rows.find((row) => row.entry.id === main?.id));
	const others = $derived(rows.filter((row) => row !== primary));
	const uid = $props.id();
	const addId = `${uid}-add`;
	// Opened from «Feld hinzufügen»: the section mounts with its add form open.
	untrack(() => {
		if (reveal?.start) editor.addOnce(reveal.done);
	});

	/** The context, the organisation of a work relationship, and the mark of the main entry. */
	function captionOf(row: AddressRow): string {
		return [
			workspace.t(addressContextLabels[row.entry.context]),
			row.employer,
			row.main ? workspace.t('ui.ws.entry.main') : null,
		]
			.filter(Boolean)
			.join(' · ');
	}
</script>

{#snippet form(returnTo: string)}
	{@const streetError = editor.fields.street}
	{@const zipError = editor.fields.zip}
	<ContactEntryForm
		{editor}
		{returnTo}
		label={workspace.t(editor.target === 'new' ? 'ui.ws.party_address.add' : 'ui.ws.party_address.edit')}
	>
		<div class="grid gap-3 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] sm:items-start">
			<FormField id="{uid}-context" label={workspace.t('ui.ws.entry.context')}>
				<Choice
					id="{uid}-context"
					value={editor.draft.context}
					onchange={(next) => {
						if (isAddressContext(next)) {
							editor.draft.context = next;
							if (next !== 'business') editor.draft.employmentId = null;
						}
					}}
					options={addressContexts.map((value) => ({ value, label: workspace.t(addressContextLabels[value]) }))}
				/>
			</FormField>
			<AddressFields
				bind:address={editor.draft}
				id={uid}
				errors={{ street: streetError, zip: zipError }}
				onedit={(part) => {
					if (part === 'zip') editor.clear('zip');
					editor.clear('street');
				}}
			/>
		</div>
		<ContactEntryDetails
			{contact}
			{parties}
			bind:draft={editor.draft}
			kind="address"
			countryError={editor.fields.country}
			onCountryChange={() => {
				editor.clear('country');
				editor.clear('zip');
			}}
		/>
	</ContactEntryForm>
{/snippet}

{#snippet addressRow(row: AddressRow)}
	{@const address = row.entry}
	{@const place = formatAddress(toAddress(address))}
	{@const menuId = uid + '-' + address.id}
	{#if editor.target === address.id}
		{@render form(menuId)}
	{:else}
		{@const spec = addressField(toAddress(address), text)}
		<div class="address-row flex items-center gap-1">
			<div class="@container min-w-0 flex-1">
				<InlineField
					field={{
						...spec,
						label: spec.label + ' · ' + captionOf(row),
						mode: readonly ? 'readonly' : 'edit',
						copyValue: () => postalLines(toAddress(address)).join('\n'),
						validate: (value) => spec.validate?.(value) ?? model.valueError(address, readAddress(value)),
					}}
					onsave={(value) => model.saveValue(address, readAddress(value))}
				/>
			</div>
			{#if !readonly}
				<ContactEntryActions
					id={menuId}
					name={place}
					actions={{
						edit: () => model.edit(address),
						makeMain: row.promotable ? () => model.makeMain(address) : undefined,
						remove: () => model.remove(address),
					}}
				/>
			{/if}
		</div>{/if}
{/snippet}
<div class="mt-1 border-t pt-1">
	{#if primary}<ul><li>{@render addressRow(primary)}</li></ul>{/if}
	{#if others.length}
		<details>
			<summary class="text-muted-foreground hover:text-foreground cursor-pointer py-2 text-[13px]">
				{workspace.t('ui.ws.contact_detail.more_addresses', { count: others.length })}
			</summary>
			<ul>
				{#each others as row (row.entry.id)}<li>{@render addressRow(row)}</li>{/each}
			</ul>
		</details>
	{/if}
</div>
{#if !readonly}
	{#if editor.target === 'new'}
		<div class="mt-2 px-1">{@render form(addId)}</div>
	{:else}
		<Button id={addId} class="text-muted-foreground mt-1" variant="ghost" size="sm" onclick={() => editor.add()}>
			<Plus class="size-4" />{workspace.t('ui.ws.party_address.add')}
		</Button>
	{/if}
{/if}

<style>
	/* Use the full line for the postal address. Copy, edit, map and menu share the next row. */
	@media (width < 48rem) {
		.address-row {
			flex-wrap: wrap;
			gap: 0;
			justify-content: flex-end;
			padding-block-start: 0.625rem;
		}
		.address-row > div:has(:global([data-field-value])),
		.address-row :global([data-inline-field]:not([data-editing])),
		.address-row :global([data-field-value]) {
			display: contents;
		}
		.address-row :global([data-inline-field]:not([data-editing]) > :first-child),
		.address-row :global([data-field-value] > :first-child) {
			flex: 1 0 100%;
			padding: 0;
			font-size: 0.875rem;
			line-height: 1.4;
		}
		.address-row :global([data-field-value] > :first-child) {
			min-height: 2.75rem;
			font-size: 1rem;
		}
		.address-row :global([data-field-value] > :not(:first-child)) {
			width: 2.75rem;
			height: 2.75rem;
			opacity: 1;
		}
		.address-row :global(svg) {
			width: 1.125rem;
			height: 1.125rem;
		}
	}
</style>
