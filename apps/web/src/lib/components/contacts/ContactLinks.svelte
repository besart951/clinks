<script lang="ts">
	import Phone from '@lucide/svelte/icons/phone';
	import ContactEntryForm from './ContactEntryForm.svelte';
	import { EntryEditor, type EntryFields } from '#lib/features/contacts/entry-editor.svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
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
	let { model, readonly = false }: { model: ContactLinksModel; readonly?: boolean } = $props();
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
</script>

{#if model.rows.length > 0}
	<ul class="divide-y">
		{#each model.rows as row (row.link.id)}
			{@const name = row.party?.name ?? '…'}
			{@const phone = row.party ? bestPhone(row.party.contactable) : null}
			<li class="flex min-h-10 items-center gap-2 px-1 py-1.5 text-sm">
				<span class="text-muted-foreground w-36 shrink-0 text-[13px]">
					{workspace.t(row.outgoing ? linkKindLabels[row.link.kind].to : linkKindLabels[row.link.kind].of)}
				</span>
				<span class="min-w-0 flex-1 [overflow-wrap:anywhere]">
					<a class="font-medium hover:underline" href={href(`/contacts/${row.other}`)}>{name}</a>
					{#if row.link.note}<span class="text-muted-foreground"> · {row.link.note}</span>{/if}
				</span>
				{#if phone}
					<Button
						variant="ghost"
						size="icon-sm"
						href="tel:{phone}"
						aria-label={workspace.t('ui.ws.link.call', { name, phone })}
					>
						<Phone class="size-4" />
					</Button>
				{/if}
				{#if !readonly && (!row.link.role || canSetRole(workspace, row.link.role))}
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={workspace.t('ui.ws.link.remove', { name })}
						onclick={() => model.remove(row.link)}
					>
						<X class="size-4" />
					</Button>
				{/if}
			</li>
		{/each}
	</ul>
{:else}
	<p class="text-muted-foreground px-1 text-sm">{workspace.t('ui.ws.link.empty')}</p>
{/if}

{#if !readonly}
	{#if editor.target === 'new'}
		<div class="mt-2 px-1">
			<ContactEntryForm {editor} returnTo={addId} label={workspace.t('ui.ws.link.add_title')}>
				<div class="grid gap-3 sm:grid-cols-2">
					<FormField id="{uid}-kind" label={workspace.t('ui.ws.link.kind')}>
						<Choice
							id="{uid}-kind"
							value={editor.draft.kind}
							onchange={changeKind}
							options={partyLinkKinds.map((value) => ({ value, label: workspace.t(linkKindLabels[value].to) }))}
						/>
					</FormField>
					<FormField id="{uid}-linked" label={workspace.t('ui.ws.link.choose_contact')} error={editor.fields.linked}>
						<ContactPicker
							id="{uid}-linked"
							bind:value={editor.draft.linked}
							contacts={model.candidates(editor.draft.kind)}
							allowEmpty={false}
							invalid={!!editor.fields.linked}
							onchange={() => editor.clear('linked')}
							placeholder={workspace.t('ui.ws.link.choose_contact')}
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
					<Button
						type="button"
						variant="outline"
						size="sm"
						class="justify-self-start"
						onclick={() => (showNote = true)}
					>
						<Plus class="size-4" />{workspace.t('ui.ws.calendar.add_note')}
					</Button>
				{/if}
			</ContactEntryForm>
		</div>
	{:else}
		<Button id={addId} class="mt-2" size="sm" variant="outline" onclick={start}>
			<Plus class="size-4" />{workspace.t('ui.ws.link.add_title')}
		</Button>
	{/if}
{/if}
