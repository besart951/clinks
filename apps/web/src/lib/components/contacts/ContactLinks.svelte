<script lang="ts">
	import { untrack } from 'svelte';
	import ContactEntryForm from './ContactEntryForm.svelte';
	import ContactEntryRow from './ContactEntryRow.svelte';
	import ContactEntryActions from './ContactEntryActions.svelte';
	import AddFieldMenu from '#lib/components/kit/AddFieldMenu.svelte';
	import type { SectionReveal } from '#lib/features/contacts/contact-sections.svelte';
	import { EntryEditor, type EntryFields } from '#lib/features/contacts/entry-editor.svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import { isPartyLinkKind, partyLinkKinds, type PartyLinkKind } from '@clinks/domain/party-links';
	import type { PartyId } from '@clinks/domain/ids';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import FormField from '#lib/components/common/FormField.svelte';
	import Choice from '#lib/components/common/Choice.svelte';
	import ContactPicker from '#lib/components/common/ContactPicker.svelte';
	import { bestPhone } from '@clinks/domain/party-contactable';
	import {
		linkKindLabels,
		organizationOnly,
		type ContactLinksModel,
	} from '#lib/features/contacts/contact-links.svelte';
	import { canSetRole } from '#lib/features/contacts/contact-roles';
	import { href } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** A contact's relationships: who is what to them and what they are to others, and adding one. */
	let {
		model,
		readonly = false,
		reveal,
	}: { model: ContactLinksModel; readonly?: boolean; reveal?: SectionReveal } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const addId = `${uid}-add`;
	let showNote = $state(false);
	const editor = new EntryEditor({
		blank: () => ({ kind: 'relative' as PartyLinkKind, linked: null as PartyId | null, note: '' }),
		check: (draft): EntryFields => (draft.linked ? {} : { linked: workspace.t('error.ws.link_party_required') }),
		save: async (draft) => (draft.linked ? model.add(draft.kind, draft.linked, draft.note) : null),
	});

	function changeKind(next: string) {
		if (!isPartyLinkKind(next)) return;
		editor.draft.kind = next;
		if (organizationOnly(next) && !model.candidates(next).some((candidate) => candidate.id === editor.draft.linked))
			editor.draft.linked = null;
	}

	function start() {
		showNote = false;
		editor.add();
	}

	// Opened from «Feld hinzufügen»: the section mounts with its add form open.
	untrack(() => {
		if (reveal?.start) editor.addOnce(reveal.done);
	});
</script>

{#if model.rows.length > 0}
	<ul class="divide-y">
		{#each model.rows as row (row.link.id)}
			{@const name = row.party?.name ?? '…'}
			{@const phone = row.party ? bestPhone(row.party.contactable) : null}
			<li class="px-1 py-1.5 text-sm">
				<ContactEntryRow>
					{#snippet value()}
						<a
							class="touch-target inline-flex min-h-6 max-w-full items-center hover:underline"
							href={href(`/contacts/${row.other}`)}
						>
							{name}
						</a>
					{/snippet}
					{#snippet caption()}
						<span class="max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-2">
							<span>
								{workspace.t(row.outgoing ? linkKindLabels[row.link.kind].to : linkKindLabels[row.link.kind].of)}
								{#if row.link.note}· {row.link.note}{/if}
							</span>
							{#if phone}<span class="max-md:hidden"> · </span>
								<a
									class="touch-target inline-flex min-h-6 items-center max-md:max-w-full max-md:text-primary hover:text-foreground hover:underline"
									href="tel:{phone}"
									aria-label={workspace.t('ui.ws.link.call', { name, phone })}
								>
									{phone}
								</a>{/if}
						</span>
					{/snippet}
					{#snippet actions()}
						{#if !readonly && (!row.link.role || canSetRole(workspace, row.link.role))}
							<ContactEntryActions id="{uid}-{row.link.id}" {name} actions={{ remove: () => model.remove(row.link) }} />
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
			<ContactEntryForm {editor} returnTo={addId} label={workspace.t('ui.ws.link.add_title')}>
				<div class="grid gap-3 sm:grid-cols-2">
					<FormField id="{uid}-kind" label={workspace.t('ui.ws.link.kind')}>
						<Choice
							field={{ id: `${uid}-kind` }}
							value={editor.draft.kind}
							onchange={changeKind}
							options={partyLinkKinds.map((value) => ({ value, label: workspace.t(linkKindLabels[value].to) }))}
						/>
					</FormField>
					<FormField
						id="{uid}-linked"
						label={workspace.t('ui.ws.link.choose_contact')}
						feedback={{ error: editor.fields.linked }}
					>
						<ContactPicker
							field={{
								id: `${uid}-linked`,
								allowEmpty: false,
								invalid: !!editor.fields.linked,
								placeholder: workspace.t('ui.ws.link.choose_contact'),
							}}
							bind:value={editor.draft.linked}
							contacts={model.candidates(editor.draft.kind)}
							onchange={() => editor.clear('linked')}
						/>
					</FormField>
				</div>
				{#if showNote}
					<FormField id="{uid}-note" label={workspace.t('ui.ws.link.note')}>
						<Input
							id="{uid}-note"
							bind:value={editor.draft.note}
							maxlength={200}
							{@attach (input) => {
								input.focus();
							}}
						/>
					</FormField>
				{:else}
					<AddFieldMenu
						options={[{ key: 'note', label: workspace.t('ui.ws.contacts.section_add.notes') }]}
						onadd={() => (showNote = true)}
					/>
				{/if}
			</ContactEntryForm>
		</div>
	{:else}
		<Button id={addId} class="text-muted-foreground mt-1" variant="ghost" size="sm" onclick={start}>
			<Plus class="size-4" />{workspace.t('ui.ws.link.add_title')}
		</Button>
	{/if}
{/if}
