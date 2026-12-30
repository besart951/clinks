<script lang="ts">
	import { untrack } from 'svelte';
	import ContactEntryForm from './ContactEntryForm.svelte';
	import ContactEntryRow from './ContactEntryRow.svelte';
	import ContactEntryActions from './ContactEntryActions.svelte';
	import AddFieldMenu from '#lib/components/kit/AddFieldMenu.svelte';
	import type { SectionReveal } from '#lib/features/contacts/contact-sections.svelte';
	import { EntryEditor, type EntryFields } from '#lib/features/contacts/entry-editor.svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import type { PartyId } from '@clinks/domain/ids';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import ContactPicker from '#lib/components/common/ContactPicker.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import type { PartyView } from '#lib/data/parties/directory';
	import {
		addEmployment,
		employmentCandidates,
		employmentRows,
		removeEmployment,
	} from '#lib/features/contacts/contact-employments';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** Where a person works, or who works for an organisation, and adding such a work relationship. */
	let {
		contact,
		parties,
		readonly = false,
		reveal,
	}: { contact: PartyView; parties: readonly PartyView[]; readonly?: boolean; reveal?: SectionReveal } = $props();
	const workspace = useWorkspace();
	const person = $derived(contact.party.kind === 'person');
	const rows = $derived(employmentRows(contact, parties));
	const candidates = $derived(employmentCandidates(contact, parties));
	const uid = $props.id();
	const addId = `${uid}-add`;
	let showTitle = $state(false);
	const editor = new EntryEditor({
		blank: () => ({ other: null as PartyId | null, roleTitle: '' }),
		check: (draft): EntryFields =>
			candidates.some((party) => party.id === draft.other)
				? {}
				: { other: workspace.t('error.ws.employment_party_required') },
		save: async (draft) => {
			const chosen = candidates.find((party) => party.id === draft.other);
			return chosen ? addEmployment(workspace, contact, chosen, draft.roleTitle) : null;
		},
	});

	function start() {
		showTitle = false;
		editor.add();
	}

	// Opened from «Feld hinzufügen»: the section mounts with its add form open.
	untrack(() => {
		if (reveal?.start) editor.addOnce(reveal.done);
	});
</script>

{#if rows.length > 0}
	<ul class="divide-y">
		{#each rows as row (row.employment.id)}
			{@const name = row.other?.name ?? '…'}
			<li class="px-1 py-1.5 text-sm">
				<ContactEntryRow>
					{#snippet value()}
						{#if row.other}
							<a
								class="touch-target inline-flex min-h-6 max-w-full items-center hover:underline"
								href={href(`/contacts/${row.other.id}`)}
							>
								{name}
							</a>
						{:else}
							{name}
						{/if}
					{/snippet}
					{#snippet caption()}
						{row.employment.roleTitle ||
							workspace.t(person ? 'ui.ws.employment.organization' : 'ui.ws.employment.person')}
					{/snippet}
					{#snippet actions()}
						{#if !readonly}
							<ContactEntryActions
								id="{uid}-{row.employment.id}"
								{name}
								actions={{ remove: () => removeEmployment(workspace, row.employment) }}
							/>
						{/if}
					{/snippet}
				</ContactEntryRow>
			</li>
		{/each}
	</ul>
{/if}

{#if !readonly}
	{#if editor.target === 'new'}
		<div class="mt-2 px-1">
			<ContactEntryForm {editor} returnTo={addId} label={workspace.t('ui.ws.employment.add_title')}>
				<FormField
					id="{uid}-party"
					label={workspace.t(person ? 'ui.ws.employment.organization' : 'ui.ws.employment.person')}
					feedback={{ error: editor.fields.other }}
				>
					<ContactPicker
						field={{
							id: `${uid}-party`,
							allowEmpty: false,
							invalid: !!editor.fields.other,
							placeholder: workspace.t(
								person ? 'ui.ws.employment.choose_organization' : 'ui.ws.employment.choose_person',
							),
						}}
						bind:value={editor.draft.other}
						contacts={candidates}
						onchange={() => editor.clear('other')}
					/>
				</FormField>
				{#if showTitle}
					<FormField id="{uid}-role" label={workspace.t('ui.ws.employment.role_title')}>
						<Input
							id="{uid}-role"
							bind:value={editor.draft.roleTitle}
							maxlength={120}
							autocomplete="organization-title"
							{@attach (input) => {
								input.focus();
							}}
						/>
					</FormField>
				{:else}
					<AddFieldMenu
						options={[{ key: 'role', label: workspace.t('ui.ws.employment.role_title') }]}
						onadd={() => (showTitle = true)}
					/>
				{/if}
			</ContactEntryForm>
		</div>
	{:else}
		<Button id={addId} class="text-muted-foreground mt-1" variant="ghost" size="sm" onclick={start}>
			<Plus class="size-4" />{workspace.t('ui.ws.employment.add_title')}
		</Button>
	{/if}
{/if}
