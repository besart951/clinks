<script lang="ts">
	import { untrack } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import { formatAddress } from '@clinks/domain/address';
	import { addressContexts, isAddressContext, toAddress } from '@clinks/domain/party-addresses';
	import { Button } from '@clinks/ui/components/ui/button';
	import AddressFields from '#lib/components/common/AddressFields.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import MapLink from '#lib/components/common/MapLink.svelte';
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
	import ContactEntryRow from './ContactEntryRow.svelte';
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

{#if model.rows.length > 0}
	<ul class="divide-y">
		{#each model.rows as row (row.entry.id)}
			{@const address = row.entry}
			{@const place = formatAddress(toAddress(address))}
			{@const menuId = `${uid}-${address.id}`}
			<li class="px-1 py-1.5 text-sm">
				{#if editor.target === address.id}
					{@render form(menuId)}
				{:else}
					<ContactEntryRow>
						{#snippet value()}
							{place}
							{#if place}<MapLink {place} />{/if}
						{/snippet}
						{#snippet caption()}{captionOf(row)}{/snippet}
						{#snippet actions()}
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
						{/snippet}
					</ContactEntryRow>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

{#if !readonly}
	{#if editor.target === 'new'}
		<div class="mt-2 px-1">{@render form(addId)}</div>
	{:else}
		<Button id={addId} class="text-muted-foreground mt-1" variant="ghost" size="sm" onclick={() => editor.add()}>
			<Plus class="size-4" />{workspace.t('ui.ws.party_address.add')}
		</Button>
	{/if}
{/if}
